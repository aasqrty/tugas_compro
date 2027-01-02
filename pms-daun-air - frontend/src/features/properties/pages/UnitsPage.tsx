import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQueries, useQuery } from "@tanstack/react-query";
import {
  ChevronDown,
  DoorOpen,
  Eye,
  GitBranch,
  Pencil,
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
import { TrashDependenciesDialog } from "@/components/shared/TrashDependenciesDialog";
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
          <div className="flex items-center gap-3">
            <Skeleton className="h-9 w-9 rounded-lg" />
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-3 w-28" />
            </div>
          </div>
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 w-16" />
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-6 w-20 rounded-full" />
          <Skeleton className="h-6 w-36 rounded-md" />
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
  const [inspectingUnit, setInspectingUnit] = useState<UnitItem | null>(null);
  const [failedPermanentTarget, setFailedPermanentTarget] =
    useState<UnitItem | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  const isTrashTab = isSuperAdmin && activeTab === "TRASH";

  const resetBanners = () => {
    setErrorBanner(null);
    setSuccessBanner(null);
    setFailedPermanentTarget(null);
  };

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
      resetBanners();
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
      resetBanners();
      setErrorBanner(
        `Unit ${unit.unitCode} berstatus OCCUPIED dan tidak dapat dihapus.`
      );
      return;
    }
    resetBanners();
    setDeletingUnit(unit);
  };

  const handleConfirmDeleteUnit = async () => {
    if (!deletingUnit || deleteMutation.isPending) return;
    try {
      resetBanners();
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
    resetBanners();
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
    const target = permanentDeletingUnit;
    try {
      resetBanners();
      await permanentDeleteUnitMutation.mutateAsync(target.id);
      setSuccessBanner(
        `Unit "${target.unitCode}" berhasil dihapus secara permanen.`
      );
      setPermanentDeletingUnit(null);
    } catch (err) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : "Gagal menghapus unit secara permanen."
      );
      setFailedPermanentTarget(target);
      setPermanentDeletingUnit(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-[26px] leading-tight font-bold tracking-tight text-[#0F172A]">
            Rooms / Units
          </h2>
          <p className="mt-0.5 text-sm font-normal text-[#64748B]">
            Manage rooms and units across properties.
          </p>
        </div>

        {isSuperAdmin && (
          <Button
            type="button"
            onClick={() => {
              resetBanners();
              setEditingUnit(null);
              setDialogPropertyId(defaultPropertyId);
              setDialogOpen(true);
            }}
            disabled={properties.length === 0}
            className="h-10 self-start rounded-lg bg-[#166534] px-4 text-sm font-semibold text-[#FFFFFF] shadow-xs hover:bg-[#15803D] sm:self-auto"
          >
            <Plus className="mr-1.5 h-4 w-4" />
            Add Room
          </Button>
        )}
      </div>

      {errorBanner && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FECACA] bg-[#FEE2E2]/60 px-4 py-3 text-sm text-[#DC2626]">
          <span>{errorBanner}</span>
          {failedPermanentTarget && (
            <button
              type="button"
              onClick={() => {
                setInspectingUnit(failedPermanentTarget);
                setFailedPermanentTarget(null);
              }}
              className="font-semibold underline hover:text-[#991B1B]"
            >
              Lihat Item Terkait →
            </button>
          )}
        </div>
      )}

      {successBanner && (
        <div className="rounded-xl border border-[#BBF7D0] bg-[#DCFCE7]/60 px-4 py-3 text-sm text-[#166534]">
          {successBanner}
        </div>
      )}

      {/* Tab Switcher: Kamar Aktif vs Tempat Sampah (Trash) */}
      {isSuperAdmin && (
        <div className="flex flex-wrap items-center gap-2.5 border-b border-[#E2E8F0] pb-4">
          <button
            type="button"
            onClick={() => {
              setActiveTab("ACTIVE");
              resetBanners();
            }}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${!isTrashTab
                ? "bg-[#166534] text-[#FFFFFF] shadow-2xs"
                : "bg-transparent text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
              }`}
          >
            <DoorOpen className="h-4 w-4" />
            Kamar Aktif
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${!isTrashTab
                  ? "bg-white/20 text-white"
                  : "bg-[#F1F5F9] text-[#64748B]"
                }`}
            >
              {units.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab("TRASH");
              resetBanners();
            }}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${isTrashTab
                ? "bg-[#DC2626] text-[#FFFFFF] shadow-2xs"
                : "bg-transparent text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
              }`}
          >
            <Trash2 className="h-4 w-4" />
            Tempat Sampah (Trash)
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${isTrashTab
                  ? "bg-white/20 text-white"
                  : deletedUnits.length > 0
                    ? "bg-[#FEE2E2] text-[#DC2626]"
                    : "bg-[#F1F5F9] text-[#64748B]"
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
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
          <input
            type="text"
            placeholder={
              isTrashTab
                ? "Cari unit di Tempat Sampah..."
                : "Search room code, building, type..."
            }
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] pr-3 pl-10 text-sm text-[#0F172A] placeholder:text-[#94A3B8] shadow-2xs outline-none focus:border-[#166534]"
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
              className="h-10 w-full cursor-pointer appearance-none rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] pr-9 pl-3.5 text-sm text-[#0F172A] shadow-2xs outline-none focus:border-[#166534] lg:w-48"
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
              className="h-10 w-full cursor-pointer appearance-none rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] pr-9 pl-3.5 text-sm text-[#0F172A] shadow-2xs outline-none focus:border-[#166534] lg:w-44"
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
              className="h-10 w-full cursor-pointer appearance-none rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] pr-9 pl-3.5 text-sm text-[#0F172A] shadow-2xs outline-none focus:border-[#166534] lg:w-44"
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
                className="h-10 w-full cursor-pointer appearance-none rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] pr-9 pl-3.5 text-sm text-[#0F172A] shadow-2xs outline-none focus:border-[#166534] lg:w-40"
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
      <div className="hidden overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] shadow-2xs md:block">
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
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-medium text-[#64748B]">
                    <th className="px-6 py-3.5 font-medium">Room</th>
                    <th className="px-4 py-3.5 font-medium">
                      Property / Building
                    </th>
                    <th className="px-4 py-3.5 font-medium">Type</th>
                    <th className="px-4 py-3.5 font-medium">Floor</th>
                    <th className="px-4 py-3.5 font-medium">Base Rent</th>
                    <th className="px-4 py-3.5 font-medium">Status</th>
                    <th className="px-6 py-3.5 text-right font-medium">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] text-sm">
                  {filteredUnits.map((row) => {
                    const prop = propertyMap[row.propertyId];
                    const propertyBuildingLabel = prop?.name
                      ? `${prop.name} • ${row.buildingName ?? "Tanpa Gedung"}`
                      : row.buildingName ?? "Tanpa Gedung";

                    return (
                      <tr
                        key={row.id}
                        className="transition-colors hover:bg-[#F8FAFC]"
                      >
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <div
                              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${isTrashTab
                                  ? "border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]"
                                  : "border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]"
                                }`}
                            >
                              <DoorOpen className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold text-[#0F172A]">
                                {row.unitCode}
                              </p>
                              {row.currentTenantName ? (
                                <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[#64748B]">
                                  <span>Penghuni:</span>
                                  <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#E2E8F0] text-[10px] font-semibold text-[#334155]">
                                    {row.currentTenantName
                                      .charAt(0)
                                      .toUpperCase()}
                                  </span>
                                  <span className="max-w-32 truncate font-medium text-[#334155]">
                                    {row.currentTenantName}
                                  </span>
                                </p>
                              ) : (
                                <p className="mt-0.5 max-w-44 truncate text-xs text-[#64748B]">
                                  {prop ? prop.propertyCode : row.notes || "—"}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-4 font-medium text-[#334155]">
                          {propertyBuildingLabel}
                        </td>
                        <td className="px-4 py-4">
                          <p className="font-medium text-[#0F172A]">
                            {row.unitTypeName}
                          </p>
                          <p className="text-xs text-[#64748B]">
                            Maks. {row.capacity} penghuni
                          </p>
                        </td>
                        <td className="px-4 py-4 text-[#334155] tabular-nums">
                          Floor {row.floor}
                        </td>
                        <td className="px-4 py-4 font-semibold text-[#0F172A] tabular-nums">
                          {formatRupiah(row.baseRent)}
                        </td>
                        <td className="px-4 py-4">
                          <StatusBadge status={row.status} />
                        </td>
                        <td className="px-6 py-4 text-right whitespace-nowrap">
                          {isTrashTab ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  resetBanners();
                                  setInspectingUnit(row);
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#475569] transition hover:bg-[#F8FAFC] hover:text-[#0F172A]"
                              >
                                <GitBranch className="h-3.5 w-3.5" />
                                Item Terkait
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleRestoreUnit(row)}
                                disabled={restoreUnitMutation.isPending}
                                className="inline-flex items-center gap-1 rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-2.5 py-1 text-xs font-medium text-[#166534] transition hover:bg-[#DCFCE7] disabled:opacity-50"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                {restoringId === row.id
                                  ? "Memulihkan..."
                                  : "Pulihkan"}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  resetBanners();
                                  setPermanentDeletingUnit(row);
                                }}
                                disabled={permanentDeleteUnitMutation.isPending}
                                className="inline-flex items-center gap-1 rounded-md border border-[#FECACA] bg-white px-2.5 py-1 text-xs font-medium text-[#DC2626] transition hover:bg-[#FEF2F2] disabled:opacity-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Hapus Permanen
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <Link
                                to={`/units/${row.id}`}
                                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#166534] transition hover:bg-[#F0FDF4]"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                View
                              </Link>
                              <button
                                type="button"
                                onClick={() => {
                                  resetBanners();
                                  setEditingUnit(row);
                                  setDialogPropertyId(row.propertyId);
                                  setDialogOpen(true);
                                }}
                                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#166534] transition hover:bg-[#F0FDF4]"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                Edit
                              </button>
                              {isSuperAdmin && (
                                <button
                                  type="button"
                                  onClick={() => handleRequestDeleteUnit(row)}
                                  disabled={deleteMutation.isPending}
                                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#DC2626] transition hover:bg-[#FEF2F2] disabled:opacity-50"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  Delete
                                </button>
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
            {filteredUnits.map((row) => {
              const prop = propertyMap[row.propertyId];
              return (
                <div
                  key={row.id}
                  className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${isTrashTab
                            ? "border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]"
                            : "border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]"
                          }`}
                      >
                        <DoorOpen className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-base font-semibold text-[#0F172A]">
                          {row.unitCode}
                        </p>
                        <p className="truncate text-xs text-[#64748B]">
                          {prop?.name ? `${prop.name} • ` : ""}
                          {row.buildingName ?? "Tanpa Gedung"} · Floor{" "}
                          {row.floor}
                        </p>
                      </div>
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
                      <p className="mt-0.5 font-semibold text-[#0F172A] tabular-nums">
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

                  <div className="mt-3 flex flex-wrap items-center justify-end gap-1.5">
                    {isTrashTab ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            resetBanners();
                            setInspectingUnit(row);
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#475569]"
                        >
                          <GitBranch className="h-3.5 w-3.5" />
                          Item Terkait
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRestoreUnit(row)}
                          disabled={restoreUnitMutation.isPending}
                          className="inline-flex items-center gap-1 rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-2.5 py-1 text-xs font-medium text-[#166534] disabled:opacity-50"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          {restoringId === row.id
                            ? "Memulihkan..."
                            : "Pulihkan"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            resetBanners();
                            setPermanentDeletingUnit(row);
                          }}
                          disabled={permanentDeleteUnitMutation.isPending}
                          className="inline-flex items-center gap-1 rounded-md border border-[#FECACA] bg-white px-2.5 py-1 text-xs font-medium text-[#DC2626] disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Hapus Permanen
                        </button>
                      </>
                    ) : (
                      <>
                        <Link
                          to={`/units/${row.id}`}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#166534] hover:bg-[#F0FDF4]"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          View
                        </Link>
                        <button
                          type="button"
                          onClick={() => {
                            resetBanners();
                            setEditingUnit(row);
                            setDialogPropertyId(row.propertyId);
                            setDialogOpen(true);
                          }}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#166534] hover:bg-[#F0FDF4]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        {isSuperAdmin && (
                          <button
                            type="button"
                            onClick={() => handleRequestDeleteUnit(row)}
                            disabled={deleteMutation.isPending}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#DC2626] hover:bg-[#FEF2F2] disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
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

      {/* Trash Dependencies Inspector Dialog */}
      <TrashDependenciesDialog
        open={Boolean(inspectingUnit)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setInspectingUnit(null);
        }}
        entityType="UNIT"
        entityId={inspectingUnit?.id ?? null}
        entityName={
          inspectingUnit ? `Unit ${inspectingUnit.unitCode}` : undefined
        }
        onDeleted={() => {
          if (inspectingUnit) {
            setSuccessBanner(
              `Unit "${inspectingUnit.unitCode}" berhasil dihapus secara permanen.`
            );
          }
          setFailedPermanentTarget(null);
          setInspectingUnit(null);
        }}
      />
    </div>
  );
}