import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQueries, useQuery } from "@tanstack/react-query";
import {
  Building2,
  ChevronDown,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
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
  fetchDeletedUnitsByProperty,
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
  const isSuperAdmin = useAuthStore((state) => state.hasRole(["ADMIN"]));

  const { data: properties = EMPTY_PROPERTIES, isLoading: isPropertiesLoading } =
    usePropertiesList();
  const { data: unitTypes = EMPTY_UNIT_TYPES } = useUnitTypes();

  const [activeTab, setActiveTab] = useState<"ACTIVE" | "TRASH">("ACTIVE");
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
  const [permanentDeletingUnit, setPermanentDeletingUnit] =
    useState<UnitItem | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  const isTrashTab = isSuperAdmin && activeTab === "TRASH";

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

  const deletedUnitQueries = useQueries({
    queries: targetProperties.map((p) => ({
      queryKey: ["units", "trash", p.id],
      queryFn: () => fetchDeletedUnitsByProperty(p.id),
      enabled: isSuperAdmin,
      staleTime: 60 * 1000,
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

  const deletedUnits = useMemo(() => {
    const list: UnitItem[] = [];
    for (const q of deletedUnitQueries) {
      if (q.data) list.push(...q.data);
    }
    return list;
  }, [deletedUnitQueries]);

  const defaultPropertyId =
    selectedPropertyId !== "ALL"
      ? selectedPropertyId
      : properties.find((p) => p.id === activePropertyId)?.id ??
      properties[0]?.id ??
      activePropertyId;

  const effectiveDialogPropertyId =
    editingUnit?.propertyId ?? (dialogPropertyId || defaultPropertyId);

  const mutationPropertyId =
    permanentDeletingUnit?.propertyId ??
    deletingUnit?.propertyId ??
    effectiveDialogPropertyId;

  const {
    data: dialogBuildings = EMPTY_BUILDINGS,
    isLoading: isDialogBuildingsLoading,
  } = useQuery({
    queryKey: ["buildings", effectiveDialogPropertyId],
    queryFn: () => fetchBuildingsByProperty(effectiveDialogPropertyId),
    enabled: dialogOpen && Boolean(effectiveDialogPropertyId),
    staleTime: 5 * 60 * 1000,
  });

  const {
    createMutation,
    updateMutation,
    deleteMutation,
    restoreUnitMutation,
    permanentDeleteUnitMutation,
  } = usePropertyMutations(mutationPropertyId);

  const sourceUnits = isTrashTab ? deletedUnits : units;

  const filteredUnits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sourceUnits.filter((u) => {
      const matchesStatus =
        isTrashTab || statusFilter === "ALL" || u.status === statusFilter;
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
    sourceUnits,
    isTrashTab,
    statusFilter,
    selectedBuildingId,
    selectedUnitTypeId,
    searchQuery,
    propertyMap,
  ]);

  const isUnitsLoading = isTrashTab
    ? isPropertiesLoading || deletedUnitQueries.some((q) => q.isLoading)
    : isPropertiesLoading || unitQueries.some((q) => q.isLoading);

  const handleSaveUnit = async (values: UnitFormValues) => {
    if (createMutation.isPending || updateMutation.isPending) return;
    try {
      setErrorBanner(null);
      setSuccessBanner(null);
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
    setSuccessBanner(null);
    setDeletingUnit(unit);
  };

  const handleConfirmDeleteUnit = async () => {
    if (!deletingUnit || deleteMutation.isPending) return;
    try {
      setErrorBanner(null);
      setSuccessBanner(null);
      await deleteMutation.mutateAsync(deletingUnit.id);
      setSuccessBanner(
        `Unit "${deletingUnit.unitCode}" dipindahkan ke Tempat Sampah (Trash).`
      );
      setDeletingUnit(null);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Gagal menghapus unit."
      );
      setDeletingUnit(null);
    }
  };

  const handleRestoreUnit = async (unit: UnitItem) => {
    if (restoreUnitMutation.isPending) return;
    setErrorBanner(null);
    setSuccessBanner(null);
    setRestoringId(unit.id);
    try {
      await restoreUnitMutation.mutateAsync(unit.id);
      setSuccessBanner(
        `Unit "${unit.unitCode}" berhasil dipulihkan dengan status AVAILABLE.`
      );
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Gagal memulihkan unit."
      );
    } finally {
      setRestoringId(null);
    }
  };

  const handleConfirmPermanentDeleteUnit = async () => {
    if (!permanentDeletingUnit || permanentDeleteUnitMutation.isPending) return;
    try {
      setErrorBanner(null);
      setSuccessBanner(null);
      await permanentDeleteUnitMutation.mutateAsync(permanentDeletingUnit.id);
      setSuccessBanner(
        `Unit "${permanentDeletingUnit.unitCode}" berhasil dihapus secara permanen.`
      );
      setPermanentDeletingUnit(null);
    } catch (err) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : "Gagal menghapus unit secara permanen."
      );
      setPermanentDeletingUnit(null);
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

        {isSuperAdmin && (
          <Button
            type="button"
            onClick={() => {
              setErrorBanner(null);
              setSuccessBanner(null);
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
        )}
      </div>

      {errorBanner && (
        <div className="rounded-xl border border-[#FECACA] bg-[#FEE2E2]/60 px-4 py-3 text-sm text-[#DC2626]">
          {errorBanner}
        </div>
      )}

      {successBanner && (
        <div className="rounded-xl border border-[#BBF7D0] bg-[#DCFCE7]/60 px-4 py-3 text-sm text-[#166534]">
          {successBanner}
        </div>
      )}

      {/* Tab Switcher: Aktif vs Tempat Sampah (Trash) */}
      {isSuperAdmin && (
        <div className="flex flex-wrap items-center gap-2 border-b border-[#E2E8F0] pb-3">
          <button
            type="button"
            onClick={() => {
              setActiveTab("ACTIVE");
              setErrorBanner(null);
            }}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${!isTrashTab
                ? "bg-[#166534] text-[#FFFFFF]"
                : "bg-[#F1F5F9] text-[#475569] hover:bg-[#E2E8F0]"
              }`}
          >
            <Building2 className="h-4 w-4" />
            Kamar Aktif
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${!isTrashTab
                  ? "bg-white/20 text-white"
                  : "bg-white text-[#475569]"
                }`}
            >
              {units.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab("TRASH");
              setErrorBanner(null);
            }}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${isTrashTab
                ? "bg-[#DC2626] text-[#FFFFFF]"
                : "bg-[#F1F5F9] text-[#475569] hover:bg-[#E2E8F0]"
              }`}
          >
            <Trash2 className="h-4 w-4" />
            Tempat Sampah (Trash)
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${isTrashTab
                  ? "bg-white/20 text-white"
                  : deletedUnits.length > 0
                    ? "bg-[#FEE2E2] text-[#DC2626]"
                    : "bg-white text-[#475569]"
                }`}
            >
              {deletedUnits.length}
            </span>
          </button>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
        <div className="relative w-full lg:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
          <input
            type="text"
            placeholder={
              isTrashTab
                ? "Cari unit di Tempat Sampah..."
                : "Search room code, building, type..."
            }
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

          {!isTrashTab && (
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
          )}
        </div>
      </div>

      {/* Desktop Table */}
      <div className="hidden overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] md:block">
        {isUnitsLoading ? (
          <TableSkeleton rows={4} />
        ) : filteredUnits.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm text-[#64748B]">
              {isTrashTab
                ? "Tempat Sampah kosong. Tidak ada unit kamar yang dihapus."
                : "Tidak ada unit kamar yang sesuai dengan filter."}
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
                          {isTrashTab ? (
                            <div className="inline-flex items-center gap-2 text-sm">
                              <button
                                type="button"
                                onClick={() => void handleRestoreUnit(row)}
                                disabled={restoreUnitMutation.isPending}
                                className="inline-flex items-center gap-1 font-medium text-[#166534] hover:underline disabled:opacity-50"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                {restoringId === row.id
                                  ? "Memulihkan..."
                                  : "Pulihkan"}
                              </button>
                              <span className="text-[#CBD5E1]">·</span>
                              <button
                                type="button"
                                onClick={() => {
                                  setErrorBanner(null);
                                  setSuccessBanner(null);
                                  setPermanentDeletingUnit(row);
                                }}
                                disabled={permanentDeleteUnitMutation.isPending}
                                className="inline-flex items-center gap-1 font-medium text-[#DC2626] hover:underline disabled:opacity-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Hapus Permanen
                              </button>
                            </div>
                          ) : (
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
                                  setSuccessBanner(null);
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
                          )}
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
            {isTrashTab
              ? "Tempat Sampah kosong. Tidak ada unit kamar yang dihapus."
              : "Tidak ada unit kamar yang sesuai dengan filter."}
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
                  {isTrashTab ? (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleRestoreUnit(row)}
                        disabled={restoreUnitMutation.isPending}
                        className="inline-flex items-center gap-1 font-medium text-[#166534] hover:underline disabled:opacity-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        {restoringId === row.id ? "Memulihkan..." : "Pulihkan"}
                      </button>
                      <span className="text-[#CBD5E1]">·</span>
                      <button
                        type="button"
                        onClick={() => {
                          setErrorBanner(null);
                          setSuccessBanner(null);
                          setPermanentDeletingUnit(row);
                        }}
                        disabled={permanentDeleteUnitMutation.isPending}
                        className="inline-flex items-center gap-1 font-medium text-[#DC2626] hover:underline disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Hapus Permanen
                      </button>
                    </>
                  ) : (
                    <>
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
                          setSuccessBanner(null);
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

      {/* Soft-Delete Unit Confirmation Dialog */}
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
              Pindahkan Unit {deletingUnit?.unitCode} ke Tempat Sampah?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Unit kamar berstatus {deletingUnit?.status} ini akan dipindahkan
              ke Tempat Sampah (Trash) dan dapat dipulihkan sewaktu-waktu.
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
              {deleteMutation.isPending
                ? "Memindahkan..."
                : "Ya, Pindahkan ke Trash"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Permanent-Delete Unit Confirmation Dialog */}
      <AlertDialog
        open={Boolean(permanentDeletingUnit)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !permanentDeleteUnitMutation.isPending) {
            setPermanentDeletingUnit(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Hapus Permanen Unit {permanentDeletingUnit?.unitCode}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Tindakan ini tidak dapat dibatalkan. Unit{" "}
              {permanentDeletingUnit?.unitCode} akan dihapus permanen dari
              database. (Ditolak otomatis jika unit memiliki riwayat kontrak
              atau masih terhubung dengan fasilitas.)
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={permanentDeleteUnitMutation.isPending}
            >
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={handleConfirmPermanentDeleteUnit}
              disabled={permanentDeleteUnitMutation.isPending}
            >
              {permanentDeleteUnitMutation.isPending
                ? "Menghapus Permanen..."
                : "Ya, Hapus Permanen"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}