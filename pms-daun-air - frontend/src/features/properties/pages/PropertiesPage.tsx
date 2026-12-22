import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQueries } from "@tanstack/react-query";
import { Building2, ChevronDown, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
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

function TableSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="divide-y divide-[#E2E8F0]">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="flex items-center justify-between gap-4 px-6 py-4"
        >
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-44" />
            <Skeleton className="h-3 w-24" />
          </div>
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 w-12" />
          <Skeleton className="h-4 w-12" />
          <Skeleton className="h-4 w-20" />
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
            <Skeleton className="h-4 w-16" />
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
    state.hasRole(["SUPER_ADMIN", "PROPERTY_ADMIN"])
  );

  const { data: properties = EMPTY_PROPERTIES, isLoading: isPropertiesLoading } =
    usePropertiesList();
  const { data: propertyTypes = EMPTY_PROPERTY_TYPES } = usePropertyTypes();
  const {
    createPropertyMutation,
    updatePropertyMutation,
    deletePropertyMutation,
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

  const [propertySearch, setPropertySearch] = useState("");
  const [propertyTypeFilter, setPropertyTypeFilter] = useState("ALL");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingProperty, setEditingProperty] = useState<PropertyItem | null>(
    null
  );
  const [deletingProperty, setDeletingProperty] = useState<PropertyItem | null>(
    null
  );
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const isBuildingsAggLoading =
    isPropertiesLoading || buildingQueries.some((q) => q.isLoading);
  const isUnitsAggLoading =
    isPropertiesLoading || unitQueries.some((q) => q.isLoading);

  const { buildingCountByProp, roomCountByProp, totalBuildings, totalRooms } =
    useMemo(() => {
      const bMap: Record<string, number> = {};
      const rMap: Record<string, number> = {};
      let bSum = 0;
      let rSum = 0;

      properties.forEach((prop, idx) => {
        const bCount = buildingQueries[idx]?.data?.length ?? 0;
        const unitList = unitQueries[idx]?.data;
        const rCount =
          unitList !== undefined ? unitList.length : prop.totalUnits ?? 0;

        bMap[prop.id] = bCount;
        rMap[prop.id] = rCount;
        bSum += bCount;
        rSum += rCount;
      });

      return {
        buildingCountByProp: bMap,
        roomCountByProp: rMap,
        totalBuildings: bSum,
        totalRooms: rSum,
      };
    }, [properties, buildingQueries, unitQueries]);

  const propertyTypeNames = useMemo(() => {
    const names = new Set<string>();
    for (const pt of propertyTypes) {
      if (pt.typeName) names.add(pt.typeName);
    }
    for (const p of properties) {
      if (p.propertyTypeName) names.add(p.propertyTypeName);
    }
    return Array.from(names);
  }, [propertyTypes, properties]);

  const filteredProperties = useMemo(() => {
    const q = propertySearch.trim().toLowerCase();
    return properties.filter((p) => {
      const matchesType =
        propertyTypeFilter === "ALL" ||
        p.propertyTypeName === propertyTypeFilter;
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.propertyCode.toLowerCase().includes(q) ||
        (p.city?.toLowerCase().includes(q) ?? false);
      return matchesType && matchesSearch;
    });
  }, [properties, propertySearch, propertyTypeFilter]);

  const handleOpenAddProperty = () => {
    setErrorBanner(null);
    setEditingProperty(null);
    setDialogOpen(true);
  };

  const handleOpenEditProperty = (prop: PropertyItem) => {
    setErrorBanner(null);
    setEditingProperty(prop);
    setDialogOpen(true);
  };

  const handleSaveProperty = async (
    payload: CreatePropertyPayload | UpdatePropertyPayload
  ) => {
    setErrorBanner(null);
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
    setErrorBanner(null);
    try {
      await deletePropertyMutation.mutateAsync(deletingProperty.id);
      if (activePropertyId === deletingProperty.id) {
        setActivePropertyId(null);
      }
      setDeletingProperty(null);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Gagal menghapus properti."
      );
      setDeletingProperty(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header (Figma Property Management) */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <h2 className="text-[32px] leading-tight font-bold tracking-tight text-[#0F172A]">
            Property Management
          </h2>
          <p className="mt-1 text-base font-normal text-[#64748B]">
            Manage properties, buildings, rooms and facilities.
          </p>
        </div>

        {canManageProperties && (
          <Button
            type="button"
            onClick={handleOpenAddProperty}
            className="h-10 self-start rounded-lg bg-[#166534] px-4 text-sm font-semibold text-[#FFFFFF] hover:bg-[#15803D] sm:self-auto"
          >
            <Plus className="mr-1.5 h-4 w-4" />
            Add Property
          </Button>
        )}
      </div>

      {errorBanner && (
        <div className="rounded-xl border border-[#FECACA] bg-[#FEE2E2]/60 px-4 py-3 text-sm text-[#DC2626]">
          {errorBanner}
        </div>
      )}

      {/* 3-Column Cross-Property KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 md:gap-6">
        <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-6 py-4">
          <p className="text-sm font-normal text-[#64748B]">Total Properties</p>
          {isPropertiesLoading ? (
            <Skeleton className="mt-2 h-9 w-14" />
          ) : (
            <p className="mt-1.5 text-[32px] leading-tight font-bold text-[#0F172A] tabular-nums">
              {properties.length}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-6 py-4">
          <p className="text-sm font-normal text-[#64748B]">Total Buildings</p>
          {isBuildingsAggLoading ? (
            <Skeleton className="mt-2 h-9 w-14" />
          ) : (
            <p className="mt-1.5 text-[32px] leading-tight font-bold text-[#0F172A] tabular-nums">
              {totalBuildings}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-6 py-4">
          <p className="text-sm font-normal text-[#64748B]">Total Rooms</p>
          {isUnitsAggLoading ? (
            <Skeleton className="mt-2 h-9 w-14" />
          ) : (
            <p className="mt-1.5 text-[32px] leading-tight font-bold text-[#0F172A] tabular-nums">
              {totalRooms}
            </p>
          )}
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative w-full sm:w-96">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
          <input
            type="text"
            placeholder="Search property name or code..."
            value={propertySearch}
            onChange={(e) => setPropertySearch(e.target.value)}
            className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] pr-3 pl-10 text-sm text-[#0F172A] placeholder:text-[#64748B] outline-none focus:border-[#166534]"
          />
        </div>

        <div className="relative w-full sm:w-52">
          <select
            aria-label="Filter tipe properti"
            value={propertyTypeFilter}
            onChange={(e) => setPropertyTypeFilter(e.target.value)}
            className="h-10 w-full cursor-pointer appearance-none rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] pr-9 pl-3.5 text-sm text-[#0F172A] outline-none focus:border-[#166534]"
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
      </div>

      {/* Desktop Properties Table */}
      <div className="hidden overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] md:block">
        {isPropertiesLoading ? (
          <TableSkeleton rows={3} />
        ) : filteredProperties.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-[#64748B]">
            Tidak ada properti yang sesuai dengan pencarian.
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-bold text-[#64748B]">
                    <th className="px-6 py-3.5">Property</th>
                    <th className="px-4 py-3.5">Type</th>
                    <th className="px-4 py-3.5">City</th>
                    <th className="px-4 py-3.5">Buildings</th>
                    <th className="px-4 py-3.5">Rooms</th>
                    <th className="px-6 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] text-sm">
                  {filteredProperties.map((prop) => (
                    <tr
                      key={prop.id}
                      className="transition-colors hover:bg-[#F8FAFC]"
                    >
                      <td className="px-6 py-4">
                        <p className="font-bold text-[#0F172A]">{prop.name}</p>
                        <p className="text-xs text-[#64748B]">
                          {prop.propertyCode}
                        </p>
                      </td>
                      <td className="px-4 py-4 text-[#0F172A]">
                        {prop.propertyTypeName}
                      </td>
                      <td className="px-4 py-4 text-[#0F172A]">
                        {prop.city || "—"}
                      </td>
                      <td className="px-4 py-4 text-[#0F172A] tabular-nums">
                        {buildingCountByProp[prop.id] ?? 0}
                      </td>
                      <td className="px-4 py-4 text-[#0F172A] tabular-nums">
                        {roomCountByProp[prop.id] ?? 0}
                      </td>
                      <td className="px-6 py-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2 text-sm">
                          <Link
                            to={`/properties/${prop.id}`}
                            onClick={() => setActivePropertyId(prop.id)}
                            className="font-medium text-[#166534] hover:underline"
                          >
                            View
                          </Link>
                          {canManageProperties && (
                            <>
                              <span className="text-[#CBD5E1]">·</span>
                              <button
                                type="button"
                                onClick={() => handleOpenEditProperty(prop)}
                                className="font-medium text-[#166534] hover:underline"
                              >
                                Edit
                              </button>
                              <span className="text-[#CBD5E1]">·</span>
                              <button
                                type="button"
                                onClick={() => {
                                  setErrorBanner(null);
                                  setDeletingProperty(prop);
                                }}
                                disabled={deletePropertyMutation.isPending}
                                className="font-medium text-[#DC2626] hover:underline disabled:opacity-50"
                              >
                                Delete
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="border-t border-[#E2E8F0] px-6 py-3.5 text-xs text-[#64748B]">
              Showing {filteredProperties.length} records
            </div>
          </>
        )}
      </div>

      {/* Mobile Properties Card List */}
      <div className="md:hidden">
        {isPropertiesLoading ? (
          <MobileCardSkeleton count={3} />
        ) : filteredProperties.length === 0 ? (
          <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-4 py-10 text-center text-sm text-[#64748B]">
            Tidak ada properti yang sesuai dengan pencarian.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredProperties.map((prop) => (
              <div
                key={prop.id}
                className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4"
              >
                <div className="flex items-start gap-2.5">
                  <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-[#166534]" />
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-[#0F172A]">{prop.name}</p>
                    <p className="text-xs text-[#64748B]">
                      {prop.propertyCode} · {prop.propertyTypeName} ·{" "}
                      {prop.city || "—"}
                    </p>
                  </div>
                </div>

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

                <div className="mt-3 flex items-center justify-end gap-2 text-sm">
                  <Link
                    to={`/properties/${prop.id}`}
                    onClick={() => setActivePropertyId(prop.id)}
                    className="font-medium text-[#166534] hover:underline"
                  >
                    View
                  </Link>
                  {canManageProperties && (
                    <>
                      <span className="text-[#CBD5E1]">·</span>
                      <button
                        type="button"
                        onClick={() => handleOpenEditProperty(prop)}
                        className="font-medium text-[#166534] hover:underline"
                      >
                        Edit
                      </button>
                      <span className="text-[#CBD5E1]">·</span>
                      <button
                        type="button"
                        onClick={() => {
                          setErrorBanner(null);
                          setDeletingProperty(prop);
                        }}
                        disabled={deletePropertyMutation.isPending}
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
              Showing {filteredProperties.length} records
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
              Hapus Properti {deletingProperty?.name}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Properti dengan kode {deletingProperty?.propertyCode} akan
              dinonaktifkan (soft-delete) dan tidak lagi muncul di daftar
              properti aktif.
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
              {deletePropertyMutation.isPending ? "Menghapus..." : "Ya, Hapus"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}