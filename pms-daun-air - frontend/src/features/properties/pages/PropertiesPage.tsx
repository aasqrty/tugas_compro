import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQueries } from "@tanstack/react-query";
import {
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  DoorOpen,
  Eye,
  GitBranch,
  LayoutGrid,
  MapPin,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TrashDependenciesDialog } from "@/components/shared/TrashDependenciesDialog";
import { useAuthStore } from "@/stores/auth-store";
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
import {
  fetchBuildingsByProperty,
  fetchUnitsByProperty,
} from "../api/property.api";
import { PropertyFormDialog } from "../components/PropertyFormDialog";
import {
  useDeletedPropertiesList,
  usePropertiesList,
  usePropertyMutations,
  usePropertyTypes,
} from "../hooks/useProperties";
import type {
  CreatePropertyPayload,
  PropertyItem,
  PropertyTypeMaster,
  UpdatePropertyPayload,
} from "../types/property.types";

const EMPTY_PROPERTIES: PropertyItem[] = [];
const EMPTY_PROPERTY_TYPES: PropertyTypeMaster[] = [];
const PAGE_SIZE = 10;

function calcPercent(part: number, total: number) {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

function MiniSparkline({ variant = "wave" }: { variant?: "wave" | "rise" }) {
  const path =
    variant === "wave"
      ? "M2 22 L16 14 L32 17 L48 11 L66 4"
      : "M2 22 L28 21 L44 16 L66 3";

  return (
    <svg
      viewBox="0 0 68 26"
      className="h-6 w-16 shrink-0 overflow-visible"
      fill="none"
      aria-hidden="true"
    >
      <path
        d={path}
        stroke="#16A34A"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function TableSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="divide-y divide-[#E2E8F0]">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="flex items-center justify-between gap-4 px-6 py-4"
        >
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3 w-16" />
          </div>
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-4 w-10" />
          <Skeleton className="h-4 w-12" />
          <Skeleton className="h-5 w-14 rounded-full" />
          <Skeleton className="h-7 w-40 rounded-md" />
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
            <Skeleton className="h-5 w-44" />
            <Skeleton className="h-5 w-14 rounded-full" />
          </div>
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-4 w-28" />
        </div>
      ))}
    </div>
  );
}

export default function PropertiesPage() {
  const activePropertyId = useAuthStore((state) => state.activePropertyId);
  const setActivePropertyId = useAuthStore(
    (state) => state.setActivePropertyId
  );
  const canManageProperties = useAuthStore((state) =>
    state.hasRole(["ADMIN"])
  );

  const { data: properties = EMPTY_PROPERTIES, isLoading: isPropertiesLoading } =
    usePropertiesList();
  const {
    data: deletedProperties = EMPTY_PROPERTIES,
    isLoading: isDeletedLoading,
  } = useDeletedPropertiesList(canManageProperties);
  const { data: propertyTypes = EMPTY_PROPERTY_TYPES } = usePropertyTypes();
  const {
    createPropertyMutation,
    updatePropertyMutation,
    deletePropertyMutation,
    restorePropertyMutation,
    permanentDeletePropertyMutation,
  } = usePropertyMutations();

  const buildingQueries = useQueries({
    queries: properties.map((p) => ({
      queryKey: ["buildings", p.id],
      queryFn: () => fetchBuildingsByProperty(p.id),
      staleTime: 5 * 60 * 1000,
    })),
  });

  const unitQueries = useQueries({
    queries: properties.map((p) => ({
      queryKey: ["units", p.id],
      queryFn: () => fetchUnitsByProperty(p.id),
      staleTime: 5 * 60 * 1000,
    })),
  });

  const [activeTab, setActiveTab] = useState<"ACTIVE" | "TRASH">("ACTIVE");
  const [propertySearch, setPropertySearch] = useState("");
  const [propertyTypeFilter, setPropertyTypeFilter] = useState("ALL");
  const [cityFilter, setCityFilter] = useState("ALL");
  const [currentPage, setCurrentPage] = useState(1);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingProperty, setEditingProperty] = useState<PropertyItem | null>(
    null
  );
  const [deletingProperty, setDeletingProperty] = useState<PropertyItem | null>(
    null
  );
  const [permanentDeletingProperty, setPermanentDeletingProperty] =
    useState<PropertyItem | null>(null);
  const [inspectingProperty, setInspectingProperty] =
    useState<PropertyItem | null>(null);
  const [failedPermanentTarget, setFailedPermanentTarget] =
    useState<PropertyItem | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  const isTrashTab = canManageProperties && activeTab === "TRASH";

  const isBuildingsAggLoading =
    isPropertiesLoading || buildingQueries.some((q) => q.isLoading);
  const isUnitsAggLoading =
    isPropertiesLoading || unitQueries.some((q) => q.isLoading);

  const {
    buildingCountByProp,
    roomCountByProp,
    totalBuildings,
    totalRooms,
    totalAvailableRooms,
    totalOccupiedRooms,
    buildingNamesPreview,
  } = useMemo(() => {
    const bMap: Record<string, number> = {};
    const rMap: Record<string, number> = {};
    const bNames: string[] = [];

    let bSum = 0;
    let rSum = 0;
    let availSum = 0;
    let occSum = 0;

    properties.forEach((prop, idx) => {
      const bList = buildingQueries[idx]?.data ?? [];
      const bCount = bList.length;

      for (const b of bList) {
        const raw = b as unknown as Record<string, unknown>;
        const label =
          (typeof raw.name === "string" && raw.name) ||
          (typeof raw.buildingName === "string" && raw.buildingName) ||
          (typeof raw.buildingCode === "string" && raw.buildingCode) ||
          "";
        if (label) bNames.push(label);
      }

      const unitList = unitQueries[idx]?.data;
      const rCount =
        unitList !== undefined ? unitList.length : prop.totalUnits ?? 0;

      const occupiedInProp = unitList
        ? unitList.filter((u) => String(u.status).toUpperCase() === "OCCUPIED")
          .length
        : 0;
      const availableInProp = unitList
        ? unitList.filter((u) => String(u.status).toUpperCase() === "AVAILABLE")
          .length
        : 0;

      bMap[prop.id] = bCount;
      rMap[prop.id] = rCount;

      bSum += bCount;
      rSum += rCount;
      availSum += availableInProp;
      occSum += occupiedInProp;
    });

    const preview =
      bNames.length === 0
        ? "No buildings registered"
        : bNames.length <= 2
          ? bNames.join(" & ")
          : `${bNames.slice(0, 2).join(", ")} +${bNames.length - 2} more`;

    return {
      buildingCountByProp: bMap,
      roomCountByProp: rMap,
      totalBuildings: bSum,
      totalRooms: rSum,
      totalAvailableRooms: availSum,
      totalOccupiedRooms: occSum,
      buildingNamesPreview: preview,
    };
  }, [properties, buildingQueries, unitQueries]);

  const activeCitiesSummary = useMemo(() => {
    const uniqueCities = Array.from(
      new Set(
        properties
          .map((p) => p.city?.trim())
          .filter((city): city is string => Boolean(city))
      )
    );
    if (uniqueCities.length === 0) return "No cities recorded";
    const listText =
      uniqueCities.length <= 3
        ? uniqueCities.join(", ")
        : `${uniqueCities.slice(0, 3).join(", ")} +${uniqueCities.length - 3}`;
    return `Across ${uniqueCities.length} ${uniqueCities.length === 1 ? "city" : "cities"
      } (${listText})`;
  }, [properties]);

  const propertyTypeNames = useMemo(() => {
    const names = new Set<string>();
    for (const pt of propertyTypes) {
      if (pt.typeName) names.add(pt.typeName);
    }
    for (const p of [...properties, ...deletedProperties]) {
      if (p.propertyTypeName) names.add(p.propertyTypeName);
    }
    return Array.from(names);
  }, [propertyTypes, properties, deletedProperties]);

  const cityNames = useMemo(() => {
    const cities = new Set<string>();
    for (const p of [...properties, ...deletedProperties]) {
      if (p.city?.trim()) cities.add(p.city.trim());
    }
    return Array.from(cities).sort((a, b) => a.localeCompare(b));
  }, [properties, deletedProperties]);

  const sourceList = isTrashTab ? deletedProperties : properties;
  const isCurrentTabLoading = isTrashTab
    ? isDeletedLoading
    : isPropertiesLoading;

  const filteredProperties = useMemo(() => {
    const q = propertySearch.trim().toLowerCase();
    return sourceList.filter((p) => {
      const matchesType =
        propertyTypeFilter === "ALL" ||
        p.propertyTypeName === propertyTypeFilter;
      const matchesCity =
        cityFilter === "ALL" || (p.city?.trim() ?? "") === cityFilter;
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.propertyCode.toLowerCase().includes(q) ||
        (p.city?.toLowerCase().includes(q) ?? false);
      return matchesType && matchesCity && matchesSearch;
    });
  }, [sourceList, propertySearch, propertyTypeFilter, cityFilter]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredProperties.length / PAGE_SIZE)
  );
  const safePage = Math.min(currentPage, totalPages);
  const paginatedProperties = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredProperties.slice(start, start + PAGE_SIZE);
  }, [filteredProperties, safePage]);

  const availableRatio = calcPercent(totalAvailableRooms, totalRooms);
  const occupiedRatio = calcPercent(totalOccupiedRooms, totalRooms);

  const resetBanners = () => {
    setErrorBanner(null);
    setSuccessBanner(null);
    setFailedPermanentTarget(null);
  };

  const handleOpenAddProperty = () => {
    resetBanners();
    setEditingProperty(null);
    setDialogOpen(true);
  };

  const handleOpenEditProperty = (prop: PropertyItem) => {
    resetBanners();
    setEditingProperty(prop);
    setDialogOpen(true);
  };

  const handleSaveProperty = async (
    payload: CreatePropertyPayload | UpdatePropertyPayload
  ) => {
    resetBanners();
    try {
      if ("id" in payload) {
        await updatePropertyMutation.mutateAsync(payload);
      } else {
        await createPropertyMutation.mutateAsync(payload);
      }
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Gagal menyimpan data properti."
      );
      throw err;
    }
  };

  const handleConfirmDeleteProperty = async () => {
    if (!deletingProperty || deletePropertyMutation.isPending) return;
    resetBanners();
    try {
      await deletePropertyMutation.mutateAsync(deletingProperty.id);
      if (activePropertyId === deletingProperty.id) {
        setActivePropertyId(null);
      }
      setSuccessBanner(
        `Properti "${deletingProperty.name}" dipindahkan ke Tempat Sampah (Trash). Akses login staff properti ini otomatis dihentikan.`
      );
      setDeletingProperty(null);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Gagal menghapus properti."
      );
      setDeletingProperty(null);
    }
  };

  const handleRestoreProperty = async (prop: PropertyItem) => {
    if (restorePropertyMutation.isPending) return;
    resetBanners();
    setRestoringId(prop.id);
    try {
      await restorePropertyMutation.mutateAsync(prop.id);
      setSuccessBanner(
        `Properti "${prop.name}" berhasil dipulihkan ke daftar properti aktif.`
      );
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Gagal memulihkan properti."
      );
    } finally {
      setRestoringId(null);
    }
  };

  const handleConfirmPermanentDelete = async () => {
    if (
      !permanentDeletingProperty ||
      permanentDeletePropertyMutation.isPending
    )
      return;
    const target = permanentDeletingProperty;
    resetBanners();
    try {
      await permanentDeletePropertyMutation.mutateAsync(target.id);
      setSuccessBanner(
        `Properti "${target.name}" berhasil dihapus secara permanen.`
      );
      setPermanentDeletingProperty(null);
    } catch (err) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : "Gagal menghapus properti secara permanen."
      );
      setFailedPermanentTarget(target);
      setPermanentDeletingProperty(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-[26px] leading-tight font-bold tracking-tight text-[#0F172A]">
            Property Management
          </h2>
          <p className="mt-0.5 text-sm font-normal text-[#64748B]">
            Manage properties, buildings, rooms, and facilities.
          </p>
        </div>

        {canManageProperties && (
          <Button
            type="button"
            onClick={handleOpenAddProperty}
            className="h-10 self-start rounded-lg bg-[#166534] px-4 text-sm font-semibold text-[#FFFFFF] shadow-xs hover:bg-[#15803D] sm:self-auto"
          >
            <Plus className="mr-1.5 h-4 w-4" />
            Add Property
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
                setInspectingProperty(failedPermanentTarget);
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

      {/* 3-Column KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {/* Card 1: Total Properties */}
        <div className="rounded-xl border border-[#E2E8F0] bg-gradient-to-r from-[#FFFFFF] via-[#FFFFFF] to-[#F0FDF4]/70 p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-[#334155]">
              Total Properties
            </span>
            <Building2 className="h-4 w-4 text-[#166534]" />
          </div>
          <div className="mt-2.5 flex items-end justify-between gap-3">
            <div className="min-w-0">
              {isPropertiesLoading ? (
                <Skeleton className="my-1 h-8 w-12" />
              ) : (
                <p className="text-[28px] leading-none font-bold text-[#0F172A] tabular-nums">
                  {properties.length}
                </p>
              )}
              <p className="mt-2 truncate text-xs text-[#64748B]">
                {activeCitiesSummary}
              </p>
            </div>
            <MiniSparkline variant="wave" />
          </div>
        </div>

        {/* Card 2: Total Buildings */}
        <div className="rounded-xl border border-[#E2E8F0] bg-gradient-to-r from-[#FFFFFF] via-[#FFFFFF] to-[#F0FDF4]/70 p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-[#334155]">
              Total Buildings
            </span>
            <Building2 className="h-4 w-4 text-[#166534]" />
          </div>
          <div className="mt-2.5 flex items-end justify-between gap-3">
            <div className="min-w-0">
              {isBuildingsAggLoading ? (
                <Skeleton className="my-1 h-8 w-12" />
              ) : (
                <p className="text-[28px] leading-none font-bold text-[#0F172A] tabular-nums">
                  {totalBuildings}
                </p>
              )}
              <p className="mt-2 truncate text-xs text-[#64748B]">
                {buildingNamesPreview}
              </p>
            </div>
            <MiniSparkline variant="rise" />
          </div>
        </div>

        {/* Card 3: Total Rooms / Units */}
        <div className="rounded-xl border border-[#E2E8F0] bg-gradient-to-r from-[#FFFFFF] via-[#FFFFFF] to-[#F0FDF4]/70 p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-[#334155]">
              Total Rooms / Units
            </span>
            <DoorOpen className="h-4 w-4 text-[#166534]" />
          </div>
          <div className="mt-2.5 flex items-end justify-between gap-3">
            <div className="min-w-0">
              {isUnitsAggLoading ? (
                <Skeleton className="my-1 h-8 w-12" />
              ) : (
                <p className="text-[28px] leading-none font-bold text-[#0F172A] tabular-nums">
                  {totalRooms}
                </p>
              )}
              <p className="mt-2 truncate text-xs text-[#64748B]">
                {totalAvailableRooms} Available • {totalOccupiedRooms} Occupied
              </p>
            </div>

            {/* Mini horizontal split bar */}
            <div className="mb-1 flex h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-[#E2E8F0]">
              {availableRatio > 0 && (
                <div
                  className="h-full bg-[#16A34A]"
                  style={{ width: `${availableRatio}%` }}
                />
              )}
              {occupiedRatio > 0 && (
                <div
                  className="h-full bg-[#2563EB]"
                  style={{ width: `${occupiedRatio}%` }}
                />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Tab Switcher (Underline Style) — khusus Admin */}
      {canManageProperties && (
        <div className="flex flex-wrap items-center gap-6 border-b border-[#E2E8F0]">
          <button
            type="button"
            onClick={() => {
              setActiveTab("ACTIVE");
              setCurrentPage(1);
              resetBanners();
            }}
            className={`-mb-px inline-flex items-center gap-2 border-b-2 px-1 pb-3 text-sm font-semibold transition-colors ${!isTrashTab
                ? "border-[#166534] text-[#0F172A]"
                : "border-transparent text-[#64748B] hover:text-[#0F172A]"
              }`}
          >
            <Building2
              className={`h-4 w-4 ${!isTrashTab ? "text-[#166534]" : "text-[#94A3B8]"
                }`}
            />
            Properti Aktif
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${!isTrashTab
                  ? "bg-[#166534] text-white"
                  : "bg-[#F1F5F9] text-[#64748B]"
                }`}
            >
              {properties.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab("TRASH");
              setCurrentPage(1);
              resetBanners();
            }}
            className={`-mb-px inline-flex items-center gap-2 border-b-2 px-1 pb-3 text-sm font-semibold transition-colors ${isTrashTab
                ? "border-[#DC2626] text-[#DC2626]"
                : "border-transparent text-[#64748B] hover:text-[#0F172A]"
              }`}
          >
            <Trash2
              className={`h-4 w-4 ${isTrashTab ? "text-[#DC2626]" : "text-[#94A3B8]"
                }`}
            />
            Tempat Sampah (Trash)
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${isTrashTab
                  ? "bg-[#DC2626] text-white"
                  : deletedProperties.length > 0
                    ? "bg-[#FEE2E2] text-[#DC2626]"
                    : "bg-[#F1F5F9] text-[#64748B]"
                }`}
            >
              {deletedProperties.length}
            </span>
          </button>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
          <input
            type="text"
            placeholder={
              isTrashTab
                ? "Cari properti di Tempat Sampah..."
                : "Search property name, code, or city..."
            }
            value={propertySearch}
            onChange={(e) => {
              setPropertySearch(e.target.value);
              setCurrentPage(1);
            }}
            className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] pr-3 pl-10 text-sm text-[#0F172A] placeholder:text-[#94A3B8] shadow-2xs outline-none focus:border-[#166534]"
          />
        </div>

        <div className="relative w-full sm:w-48">
          <LayoutGrid
            size={15}
            className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[#94A3B8]"
          />
          <select
            aria-label="Filter tipe properti"
            value={propertyTypeFilter}
            onChange={(e) => {
              setPropertyTypeFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="h-10 w-full cursor-pointer appearance-none rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] pr-9 pl-9 text-sm text-[#0F172A] shadow-2xs outline-none focus:border-[#166534]"
          >
            <option value="ALL">All property types</option>
            {propertyTypeNames.map((typeName) => (
              <option key={typeName} value={typeName}>
                {typeName}
              </option>
            ))}
          </select>
          <ChevronDown
            size={15}
            className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[#64748B]"
          />
        </div>

        <div className="relative w-full sm:w-44">
          <MapPin
            size={15}
            className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[#94A3B8]"
          />
          <select
            aria-label="Filter lokasi properti"
            value={cityFilter}
            onChange={(e) => {
              setCityFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="h-10 w-full cursor-pointer appearance-none rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] pr-9 pl-9 text-sm text-[#0F172A] shadow-2xs outline-none focus:border-[#166534]"
          >
            <option value="ALL">All locations</option>
            {cityNames.map((city) => (
              <option key={city} value={city}>
                {city}
              </option>
            ))}
          </select>
          <ChevronDown
            size={15}
            className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[#64748B]"
          />
        </div>
      </div>

      {/* Desktop Properties Table */}
      <div className="hidden overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] shadow-2xs md:block">
        {isCurrentTabLoading ? (
          <TableSkeleton rows={4} />
        ) : filteredProperties.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-[#64748B]">
            {isTrashTab
              ? "Tempat Sampah kosong. Tidak ada properti yang dihapus."
              : "Tidak ada properti yang sesuai dengan pencarian."}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-medium text-[#64748B]">
                    <th className="px-6 py-3.5 font-medium">Property</th>
                    <th className="px-4 py-3.5 font-medium">Type</th>
                    <th className="px-4 py-3.5 font-medium">City</th>
                    {!isTrashTab && (
                      <th className="px-4 py-3.5 font-medium">Buildings</th>
                    )}
                    <th className="px-4 py-3.5 font-medium">Rooms</th>
                    <th className="px-4 py-3.5 font-medium">Status</th>
                    <th className="px-6 py-3.5 text-right font-medium">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] text-sm">
                  {paginatedProperties.map((prop) => {
                    const roomCount = isTrashTab
                      ? (prop.totalUnits ?? 0)
                      : (roomCountByProp[prop.id] ?? 0);

                    return (
                      <tr
                        key={prop.id}
                        className="transition-colors hover:bg-[#F8FAFC]"
                      >
                        <td className="px-6 py-4">
                          <p className="font-semibold text-[#0F172A]">
                            {prop.name}
                          </p>
                          <p className="text-xs text-[#64748B]">
                            {prop.propertyCode}
                          </p>
                        </td>
                        <td className="px-4 py-4 text-[#334155]">
                          {prop.propertyTypeName}
                        </td>
                        <td className="px-4 py-4 text-[#334155]">
                          {prop.city || "—"}
                        </td>
                        {!isTrashTab && (
                          <td className="px-4 py-4 text-[#334155] tabular-nums">
                            {buildingCountByProp[prop.id] ?? 0}
                          </td>
                        )}
                        <td className="px-4 py-4 font-medium text-[#0F172A] tabular-nums">
                          {roomCount}
                        </td>
                        <td className="px-4 py-4">
                          {isTrashTab ? (
                            <span className="inline-flex items-center rounded-full bg-[#FEE2E2] px-2.5 py-0.5 text-xs font-medium text-[#DC2626]">
                              Deleted
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-xs font-medium text-[#166534]">
                              Active
                            </span>
                          )}
                        </td>
                        <td className="px-6 py-4 text-right whitespace-nowrap">
                          {isTrashTab ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  resetBanners();
                                  setInspectingProperty(prop);
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#475569] transition hover:bg-[#F8FAFC] hover:text-[#0F172A]"
                              >
                                <GitBranch className="h-3.5 w-3.5" />
                                Item Terkait
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleRestoreProperty(prop)}
                                disabled={restorePropertyMutation.isPending}
                                className="inline-flex items-center gap-1 rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-2.5 py-1 text-xs font-medium text-[#166534] transition hover:bg-[#DCFCE7] disabled:opacity-50"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                {restoringId === prop.id
                                  ? "Memulihkan..."
                                  : "Pulihkan"}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  resetBanners();
                                  setPermanentDeletingProperty(prop);
                                }}
                                disabled={
                                  permanentDeletePropertyMutation.isPending
                                }
                                className="inline-flex items-center gap-1 rounded-md border border-[#FECACA] bg-white px-2.5 py-1 text-xs font-medium text-[#DC2626] transition hover:bg-[#FEF2F2] disabled:opacity-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Hapus Permanen
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <Link
                                to={`/properties/${prop.id}`}
                                onClick={() => setActivePropertyId(prop.id)}
                                className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#334155] transition hover:bg-[#F8FAFC]"
                              >
                                <Eye className="h-3.5 w-3.5 text-[#64748B]" />
                                View
                              </Link>
                              {canManageProperties && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditProperty(prop)}
                                    className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#334155] transition hover:bg-[#F8FAFC]"
                                  >
                                    <Pencil className="h-3.5 w-3.5 text-[#64748B]" />
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      resetBanners();
                                      setDeletingProperty(prop);
                                    }}
                                    disabled={deletePropertyMutation.isPending}
                                    className="inline-flex items-center gap-1 rounded-md border border-[#FECACA] bg-white px-2.5 py-1 text-xs font-medium text-[#DC2626] transition hover:bg-[#FEF2F2] disabled:opacity-50"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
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

            {/* Table Footer + Pagination */}
            <div className="flex items-center justify-between border-t border-[#E2E8F0] px-6 py-3.5 text-xs text-[#64748B]">
              <span>
                Showing {paginatedProperties.length} of{" "}
                {filteredProperties.length} properties
              </span>

              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={safePage <= 1}
                  aria-label="Halaman sebelumnya"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#E2E8F0] bg-white text-[#475569] transition hover:bg-[#F8FAFC] disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2 font-semibold text-[#0F172A] tabular-nums">
                  {safePage}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setCurrentPage((p) => Math.min(totalPages, p + 1))
                  }
                  disabled={safePage >= totalPages}
                  aria-label="Halaman berikutnya"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#E2E8F0] bg-white text-[#475569] transition hover:bg-[#F8FAFC] disabled:opacity-40"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Mobile Properties Card List */}
      <div className="md:hidden">
        {isCurrentTabLoading ? (
          <MobileCardSkeleton count={3} />
        ) : filteredProperties.length === 0 ? (
          <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-4 py-10 text-center text-sm text-[#64748B]">
            {isTrashTab
              ? "Tempat Sampah kosong. Tidak ada properti yang dihapus."
              : "Tidak ada properti yang sesuai dengan pencarian."}
          </div>
        ) : (
          <div className="space-y-3">
            {paginatedProperties.map((prop) => (
              <div
                key={prop.id}
                className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <Building2
                      className={`mt-0.5 h-4 w-4 shrink-0 ${isTrashTab ? "text-[#DC2626]" : "text-[#166534]"
                        }`}
                    />
                    <div className="min-w-0">
                      <p className="font-semibold text-[#0F172A]">
                        {prop.name}
                      </p>
                      <p className="text-xs text-[#64748B]">
                        {prop.propertyCode} · {prop.propertyTypeName} ·{" "}
                        {prop.city || "—"}
                      </p>
                    </div>
                  </div>

                  {isTrashTab ? (
                    <span className="shrink-0 rounded-full bg-[#FEE2E2] px-2 py-0.5 text-[11px] font-medium text-[#DC2626]">
                      Deleted
                    </span>
                  ) : (
                    <span className="shrink-0 rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[11px] font-medium text-[#166534]">
                      Active
                    </span>
                  )}
                </div>

                {!isTrashTab && (
                  <div className="mt-3 grid grid-cols-2 gap-2 border-y border-[#E2E8F0] py-2.5 text-xs">
                    <div>
                      <p className="text-[#64748B]">Buildings</p>
                      <p className="mt-0.5 font-semibold text-[#0F172A] tabular-nums">
                        {buildingCountByProp[prop.id] ?? 0}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[#64748B]">Rooms</p>
                      <p className="mt-0.5 font-semibold text-[#0F172A] tabular-nums">
                        {roomCountByProp[prop.id] ?? 0}
                      </p>
                    </div>
                  </div>
                )}

                <div className="mt-3 flex flex-wrap items-center justify-end gap-1.5">
                  {isTrashTab ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          resetBanners();
                          setInspectingProperty(prop);
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#475569]"
                      >
                        <GitBranch className="h-3.5 w-3.5" />
                        Item Terkait
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRestoreProperty(prop)}
                        disabled={restorePropertyMutation.isPending}
                        className="inline-flex items-center gap-1 rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-2.5 py-1 text-xs font-medium text-[#166534] disabled:opacity-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        {restoringId === prop.id ? "Memulihkan..." : "Pulihkan"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          resetBanners();
                          setPermanentDeletingProperty(prop);
                        }}
                        disabled={permanentDeletePropertyMutation.isPending}
                        className="inline-flex items-center gap-1 rounded-md border border-[#FECACA] bg-white px-2.5 py-1 text-xs font-medium text-[#DC2626] disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Hapus Permanen
                      </button>
                    </>
                  ) : (
                    <>
                      <Link
                        to={`/properties/${prop.id}`}
                        onClick={() => setActivePropertyId(prop.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#334155]"
                      >
                        <Eye className="h-3.5 w-3.5 text-[#64748B]" />
                        View
                      </Link>
                      {canManageProperties && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleOpenEditProperty(prop)}
                            className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#334155]"
                          >
                            <Pencil className="h-3.5 w-3.5 text-[#64748B]" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              resetBanners();
                              setDeletingProperty(prop);
                            }}
                            disabled={deletePropertyMutation.isPending}
                            className="inline-flex items-center gap-1 rounded-md border border-[#FECACA] bg-white px-2.5 py-1 text-xs font-medium text-[#DC2626] disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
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
              Showing {paginatedProperties.length} of{" "}
              {filteredProperties.length} properties
            </p>
          </div>
        )}
      </div>

      {/* Add / Edit Property Dialog */}
      <PropertyFormDialog
        open={dialogOpen}
        onOpenChange={(nextOpen) => {
          setDialogOpen(nextOpen);
          if (!nextOpen) setEditingProperty(null);
        }}
        propertyTypes={propertyTypes}
        editingProperty={editingProperty}
        onSubmitForm={handleSaveProperty}
        isSubmitting={
          createPropertyMutation.isPending || updatePropertyMutation.isPending
        }
      />

      {/* Soft-Delete Property Confirmation Dialog */}
      <AlertDialog
        open={Boolean(deletingProperty)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !deletePropertyMutation.isPending) {
            setDeletingProperty(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Pindahkan {deletingProperty?.name} ke Tempat Sampah?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Properti dengan kode {deletingProperty?.propertyCode} akan
              dipindahkan ke Tempat Sampah (Trash) dan dapat dipulihkan
              sewaktu-waktu. Akun staff yang ditugaskan pada properti ini tidak
              akan bisa login selama properti berada di Tempat Sampah.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletePropertyMutation.isPending}>
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={handleConfirmDeleteProperty}
              disabled={deletePropertyMutation.isPending}
            >
              {deletePropertyMutation.isPending
                ? "Memindahkan..."
                : "Ya, Pindahkan ke Trash"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Permanent-Delete Property Confirmation Dialog */}
      <AlertDialog
        open={Boolean(permanentDeletingProperty)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !permanentDeletePropertyMutation.isPending) {
            setPermanentDeletingProperty(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Hapus Permanen {permanentDeletingProperty?.name}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Tindakan ini tidak dapat dibatalkan. Properti{" "}
              {permanentDeletingProperty?.propertyCode} beserta gedung, unit,
              dan fasilitas kosong di dalamnya akan dihapus permanen, serta
              penugasan akun staff terkait akan dilepas. (Ditolak otomatis oleh
              sistem jika properti sudah memiliki riwayat kontrak atau
              transaksi.)
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={permanentDeletePropertyMutation.isPending}
            >
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={handleConfirmPermanentDelete}
              disabled={permanentDeletePropertyMutation.isPending}
            >
              {permanentDeletePropertyMutation.isPending
                ? "Menghapus Permanen..."
                : "Ya, Hapus Permanen"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Trash Dependencies Inspector Dialog */}
      <TrashDependenciesDialog
        open={Boolean(inspectingProperty)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setInspectingProperty(null);
        }}
        entityType="PROPERTY"
        entityId={inspectingProperty?.id ?? null}
        entityName={inspectingProperty?.name}
        onDeleted={() => {
          if (inspectingProperty) {
            setSuccessBanner(
              `Properti "${inspectingProperty.name}" berhasil dihapus secara permanen.`
            );
          }
          setFailedPermanentTarget(null);
          setInspectingProperty(null);
        }}
      />
    </div>
  );
}