import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQueries, useQuery } from "@tanstack/react-query";
import { ChevronDown, Plus, Search } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatRupiah } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import {
  fetchBuildingsByProperty,
  fetchUnitsByProperty,
} from "../api/property.api";
import { UnitFormDialog } from "../components/UnitFormDialog";
import {
  usePropertiesList,
  usePropertyMutations,
  useUnitTypes,
} from "../hooks/useProperties";
import type { UnitFormValues } from "../schemas/property.schema";
import type {
  BuildingItem,
  PropertyItem,
  UnitItem,
  UnitStatus,
  UnitTypeMaster,
} from "../types/property.types";

const EMPTY_PROPERTIES: PropertyItem[] = [];
const EMPTY_BUILDINGS: BuildingItem[] = [];
const EMPTY_UNIT_TYPES: UnitTypeMaster[] = [];

function TableSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="divide-y divide-[#E2E8F0]">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="flex items-center justify-between gap-4 px-6 py-4"
        >
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-3 w-16" />
          </div>
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-6 w-20 rounded-full" />
          <Skeleton className="h-4 w-24" />
        </div>
      ))}
    </div>
  );
}

function MobileCardSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="space-y-3 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4"
        >
          <div className="flex items-center justify-between">
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-6 w-20 rounded-full" />
          </div>
          <Skeleton className="h-4 w-48" />
          <Skeleton className="h-4 w-32" />
        </div>
      ))}
    </div>
  );
}

export default function UnitsPage() {
  const [searchParams] = useSearchParams();
  const initialPropertyId = searchParams.get("propertyId") || "ALL";
  const initialBuildingId = searchParams.get("buildingId") || "ALL";

  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  const isSuperAdmin = useAuthStore((state) => state.hasRole(["SUPER_ADMIN"]));

  const { data: properties = EMPTY_PROPERTIES, isLoading: isPropertiesLoading } =
    usePropertiesList();
  const { data: unitTypes = EMPTY_UNIT_TYPES } = useUnitTypes();

  const [selectedPropertyId, setSelectedPropertyId] =
    useState<string>(initialPropertyId);
  const [selectedBuildingId, setSelectedBuildingId] =
    useState<string>(initialBuildingId);
  const [selectedUnitTypeId, setSelectedUnitTypeId] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | UnitStatus>("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogPropertyId, setDialogPropertyId] = useState<string>("");
  const [editingUnit, setEditingUnit] = useState<UnitItem | null>(null);
  const [deletingUnit, setDeletingUnit] = useState<UnitItem | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const targetProperties = useMemo(() => {
    if (selectedPropertyId === "ALL") return properties;
    return properties.filter((p) => p.id === selectedPropertyId);
  }, [properties, selectedPropertyId]);

  const buildingQueries = useQueries({
    queries: targetProperties.map((p) => ({
      queryKey: ["buildings", p.id],
      queryFn: () => fetchBuildingsByProperty(p.id),
      staleTime: 5 * 60 * 1000,
    })),
  });

  const unitQueries = useQueries({
    queries: targetProperties.map((p) => ({
      queryKey: ["units", p.id],
      queryFn: () => fetchUnitsByProperty(p.id),
      staleTime: 5 * 60 * 1000,
    })),
  });

  const propertyMap = useMemo(() => {
    const map: Record<string, PropertyItem> = {};
    for (const p of properties) {
      map[p.id] = p;
    }
    return map;
  }, [properties]);

  const buildings = useMemo(() => {
    const list: BuildingItem[] = [];
    for (const q of buildingQueries) {
      if (q.data) list.push(...q.data);
    }
    return list;
  }, [buildingQueries]);

  const units = useMemo(() => {
    const list: UnitItem[] = [];
    for (const q of unitQueries) {
      if (q.data) list.push(...q.data);
    }
    return list;
  }, [unitQueries]);

  const defaultPropertyId =
    selectedPropertyId !== "ALL"
      ? selectedPropertyId
      : properties.find((p) => p.id === activePropertyId)?.id ??
        properties[0]?.id ??
        activePropertyId;

  const effectiveDialogPropertyId =
    editingUnit?.propertyId ?? (dialogPropertyId || defaultPropertyId);

  const mutationPropertyId =
    deletingUnit?.propertyId ?? effectiveDialogPropertyId;

  const {
    data: dialogBuildings = EMPTY_BUILDINGS,
    isLoading: isDialogBuildingsLoading,
  } = useQuery({
    queryKey: ["buildings", effectiveDialogPropertyId],
    queryFn: () => fetchBuildingsByProperty(effectiveDialogPropertyId),
    enabled: dialogOpen && Boolean(effectiveDialogPropertyId),
    staleTime: 5 * 60 * 1000,
  });

  const { createMutation, updateMutation, deleteMutation } =
    usePropertyMutations(mutationPropertyId);

  const filteredUnits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return units.filter((u) => {
      const matchesStatus =
        statusFilter === "ALL" || u.status === statusFilter;
      const matchesBuilding =
        selectedBuildingId === "ALL" ||
        (selectedBuildingId === "UNASSIGNED"
          ? !u.buildingId
          : u.buildingId === selectedBuildingId);
      const matchesType =
        selectedUnitTypeId === "ALL" || u.unitTypeId === selectedUnitTypeId;
      const prop = propertyMap[u.propertyId];
      const matchesSearch =
        !q ||
        (u.unitCode?.toLowerCase().includes(q) ?? false) ||
        (u.unitTypeName?.toLowerCase().includes(q) ?? false) ||
        (u.buildingName?.toLowerCase().includes(q) ?? false) ||
        (u.currentTenantName?.toLowerCase().includes(q) ?? false) ||
        (prop?.name.toLowerCase().includes(q) ?? false) ||
        (prop?.propertyCode.toLowerCase().includes(q) ?? false);
      return matchesStatus && matchesBuilding && matchesType && matchesSearch;
    });
  }, [
    units,
    statusFilter,
    selectedBuildingId,
    selectedUnitTypeId,
    searchQuery,
    propertyMap,
  ]);

  const isUnitsLoading =
    isPropertiesLoading || unitQueries.some((q) => q.isLoading);

  const handleSaveUnit = async (values: UnitFormValues) => {
    if (createMutation.isPending || updateMutation.isPending) return;
    try {
      setErrorBanner(null);
      if (editingUnit) {
        await updateMutation.mutateAsync({
          id: editingUnit.id,
          ...values,
        });
      } else {
        await createMutation.mutateAsync({
          propertyId: effectiveDialogPropertyId,
          ...values,
        });
      }
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Gagal menyimpan unit."
      );
      throw err;
    }
  };

  const handleRequestDeleteUnit = (unit: UnitItem) => {
    if (unit.status === "OCCUPIED") {
      setErrorBanner(
        `Unit ${unit.unitCode} berstatus OCCUPIED dan tidak dapat dihapus.`
      );
      return;
    }
    setErrorBanner(null);
    setDeletingUnit(unit);
  };

  const handleConfirmDeleteUnit = async () => {
    if (!deletingUnit || deleteMutation.isPending) return;
    try {
      setErrorBanner(null);
      await deleteMutation.mutateAsync(deletingUnit.id);
      setDeletingUnit(null);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Gagal menghapus unit."
      );
      setDeletingUnit(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <h2 className="text-[32px] leading-tight font-bold tracking-tight text-[#0F172A]">
            Rooms / Units
          </h2>
          <p className="mt-1 text-base font-normal text-[#64748B]">
            Manage rooms and units across properties.
          </p>
        </div>

        <Button
          type="button"
          onClick={() => {
            setErrorBanner(null);
            setEditingUnit(null);
            setDialogPropertyId(defaultPropertyId);
            setDialogOpen(true);
          }}
          disabled={properties.length === 0}
          className="h-10 self-start rounded-lg bg-[#166534] px-4 text-sm font-semibold text-[#FFFFFF] hover:bg-[#15803D] sm:self-auto"
        >
          <Plus className="mr-1.5 h-4 w-4" />
          Add Room
        </Button>
      </div>

      {errorBanner && (
        <div className="rounded-xl border border-[#FECACA] bg-[#FEE2E2]/60 px-4 py-3 text-sm text-[#DC2626]">
          {errorBanner}
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
        <div className="relative w-full lg:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
          <input
            type="text"
            placeholder="Search room code, building, type..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] pr-3 pl-10 text-sm text-[#0F172A] placeholder:text-[#64748B] outline-none focus:border-[#166534]"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center">
          <div className="relative">
            <select
              aria-label="Filter properti"
              value={selectedPropertyId}
              onChange={(e) => {
                setSelectedPropertyId(e.target.value);
                setSelectedBuildingId("ALL");
              }}
              className="h-10 w-full cursor-pointer appearance-none rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] pr-9 pl-3.5 text-sm text-[#0F172A] outline-none focus:border-[#166534] lg:w-52"
            >
              <option value="ALL">All properties</option>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <ChevronDown
              size={15}
              className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[#64748B]"
            />
          </div>

          <div className="relative">
            <select
              aria-label="Filter gedung"
              value={selectedBuildingId}
              onChange={(e) => setSelectedBuildingId(e.target.value)}
              className="h-10 w-full cursor-pointer appearance-none rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] pr-9 pl-3.5 text-sm text-[#0F172A] outline-none focus:border-[#166534] lg:w-48"
            >
              <option value="ALL">All buildings</option>
              {buildings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.buildingCode})
                </option>
              ))}
              <option value="UNASSIGNED">Tanpa Gedung</option>
            </select>
            <ChevronDown
              size={15}
              className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[#64748B]"
            />
          </div>

          <div className="relative">
            <select
              aria-label="Filter tipe kamar"
              value={selectedUnitTypeId}
              onChange={(e) => setSelectedUnitTypeId(e.target.value)}
              className="h-10 w-full cursor-pointer appearance-none rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] pr-9 pl-3.5 text-sm text-[#0F172A] outline-none focus:border-[#166534] lg:w-44"
            >
              <option value="ALL">All room types</option>
              {unitTypes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.typeName}
                </option>
              ))}
            </select>
            <ChevronDown
              size={15}
              className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[#64748B]"
            />
          </div>

          <div className="relative">
            <select
              aria-label="Filter status kamar"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as "ALL" | UnitStatus)
              }
              className="h-10 w-full cursor-pointer appearance-none rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] pr-9 pl-3.5 text-sm text-[#0F172A] outline-none focus:border-[#166534] lg:w-40"
            >
              <option value="ALL">All statuses</option>
              <option value="AVAILABLE">Available</option>
              <option value="OCCUPIED">Occupied</option>
              <option value="MAINTENANCE">Maintenance</option>
            </select>
            <ChevronDown
              size={15}
              className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[#64748B]"
            />
          </div>
        </div>
      </div>

      {/* Desktop Table */}
      <div className="hidden overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] md:block">
        {isUnitsLoading ? (
          <TableSkeleton rows={4} />
        ) : filteredUnits.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm text-[#64748B]">
              Tidak ada unit kamar yang sesuai dengan filter.
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-bold text-[#64748B]">
                    <th className="px-6 py-3.5">Room</th>
                    <th className="px-4 py-3.5">Building</th>
                    <th className="px-4 py-3.5">Type</th>
                    <th className="px-4 py-3.5">Floor</th>
                    <th className="px-4 py-3.5">Base Rent</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-6 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] text-sm">
                  {filteredUnits.map((row) => {
                    const prop = propertyMap[row.propertyId];
                    return (
                      <tr
                        key={row.id}
                        className="transition-colors hover:bg-[#F8FAFC]"
                      >
                        <td className="px-6 py-4">
                          <p className="font-bold text-[#0F172A]">
                            {row.unitCode}
                          </p>
                          <p className="mt-0.5 max-w-44 truncate text-xs text-[#64748B]">
                            {row.currentTenantName
                              ? `Penghuni: ${row.currentTenantName}`
                              : prop
                                ? prop.propertyCode
                                : row.notes || "—"}
                          </p>
                        </td>
                        <td className="px-4 py-4 text-[#0F172A]">
                          {row.buildingName ?? "Tanpa Gedung"}
                        </td>
                        <td className="px-4 py-4">
                          <p className="text-[#0F172A]">{row.unitTypeName}</p>
                          <p className="text-xs text-[#64748B]">
                            Maks. {row.capacity} penghuni
                          </p>
                        </td>
                        <td className="px-4 py-4 text-[#0F172A] tabular-nums">
                          {row.floor}
                        </td>
                        <td className="px-4 py-4 font-medium text-[#0F172A] tabular-nums">
                          {formatRupiah(row.baseRent)}
                        </td>
                        <td className="px-4 py-4">
                          <StatusBadge status={row.status} />
                        </td>
                        <td className="px-6 py-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2 text-sm">
                            <Link
                              to={`/units/${row.id}`}
                              className="font-medium text-[#166534] hover:underline"
                            >
                              View
                            </Link>
                            <span className="text-[#CBD5E1]">·</span>
                            <button
                              type="button"
                              onClick={() => {
                                setErrorBanner(null);
                                setEditingUnit(row);
                                setDialogPropertyId(row.propertyId);
                                setDialogOpen(true);
                              }}
                              className="font-medium text-[#166534] hover:underline"
                            >
                              Edit
                            </button>
                            {isSuperAdmin && (
                              <>
                                <span className="text-[#CBD5E1]">·</span>
                                <button
                                  type="button"
                                  onClick={() => handleRequestDeleteUnit(row)}
                                  disabled={deleteMutation.isPending}
                                  className="font-medium text-[#DC2626] hover:underline disabled:opacity-50"
                                >
                                  Delete
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="border-t border-[#E2E8F0] px-6 py-3.5 text-xs text-[#64748B]">
              Showing {filteredUnits.length} records
            </div>
          </>
        )}
      </div>

      {/* Mobile Responsive Card List */}
      <div className="md:hidden">
        {isUnitsLoading ? (
          <MobileCardSkeleton count={3} />
        ) : filteredUnits.length === 0 ? (
          <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-4 py-10 text-center text-sm text-[#64748B]">
            Tidak ada unit kamar yang sesuai dengan filter.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredUnits.map((row) => (
              <div
                key={row.id}
                className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-base font-bold text-[#0F172A]">
                      {row.unitCode}
                    </p>
                    <p className="text-xs text-[#64748B]">
                      {row.buildingName ?? "Tanpa Gedung"} · Lantai {row.floor}
                    </p>
                  </div>
                  <StatusBadge status={row.status} />
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 border-y border-[#E2E8F0] py-3 text-xs">
                  <div>
                    <p className="text-[#64748B]">Type</p>
                    <p className="mt-0.5 font-medium text-[#0F172A]">
                      {row.unitTypeName} ({row.capacity} org)
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[#64748B]">Base Rent</p>
                    <p className="mt-0.5 font-semibold text-[#0F172A]">
                      {formatRupiah(row.baseRent)}
                    </p>
                  </div>
                </div>

                {(row.currentTenantName || row.notes) && (
                  <p className="mt-2.5 truncate text-xs text-[#64748B]">
                    {row.currentTenantName
                      ? `Penghuni: ${row.currentTenantName}`
                      : row.notes}
                  </p>
                )}

                <div className="mt-3 flex items-center justify-end gap-3 text-sm">
                  <Link
                    to={`/units/${row.id}`}
                    className="font-medium text-[#166534] hover:underline"
                  >
                    View
                  </Link>
                  <span className="text-[#CBD5E1]">·</span>
                  <button
                    type="button"
                    onClick={() => {
                      setErrorBanner(null);
                      setEditingUnit(row);
                      setDialogPropertyId(row.propertyId);
                      setDialogOpen(true);
                    }}
                    className="font-medium text-[#166534] hover:underline"
                  >
                    Edit
                  </button>
                  {isSuperAdmin && (
                    <>
                      <span className="text-[#CBD5E1]">·</span>
                      <button
                        type="button"
                        onClick={() => handleRequestDeleteUnit(row)}
                        disabled={deleteMutation.isPending}
                        className="font-medium text-[#DC2626] hover:underline disabled:opacity-50"
                      >
                        Delete
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
            <p className="pt-1 text-center text-xs text-[#64748B]">
              Showing {filteredUnits.length} records
            </p>
          </div>
        )}
      </div>

      {/* Unit Add/Edit Dialog */}
      <UnitFormDialog
        open={dialogOpen}
        onOpenChange={(nextOpen) => {
          setDialogOpen(nextOpen);
          if (!nextOpen) {
            setEditingUnit(null);
            setDialogPropertyId("");
          }
        }}
        properties={properties}
        selectedPropertyId={effectiveDialogPropertyId}
        onPropertyChange={setDialogPropertyId}
        buildings={dialogBuildings}
        isBuildingsLoading={isDialogBuildingsLoading}
        unitTypes={unitTypes}
        editingUnit={editingUnit}
        onSubmitForm={handleSaveUnit}
        isSubmitting={createMutation.isPending || updateMutation.isPending}
      />

      {/* Delete Unit Confirmation Dialog */}
      <AlertDialog
        open={Boolean(deletingUnit)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !deleteMutation.isPending) {
            setDeletingUnit(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Hapus Unit {deletingUnit?.unitCode}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Unit kamar berstatus {deletingUnit?.status} ini akan dihapus
              secara permanen dari daftar unit properti.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMutation.isPending}>
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={handleConfirmDeleteUnit}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? "Menghapus..." : "Hapus Permanen"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}