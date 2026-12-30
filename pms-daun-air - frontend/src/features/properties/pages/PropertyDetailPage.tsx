import { useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronDown, MapPin, Plus, Search } from "lucide-react";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useFacilities,
  useFacilityMutations,
} from "@/features/facilities/hooks/useFacilities";
import type {
  FacilityCondition,
  FacilityItem,
} from "@/features/facilities/types/facility.types";
import { formatRupiah } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import { PropertyFormDialog } from "../components/PropertyFormDialog";
import { UnitFormDialog } from "../components/UnitFormDialog";
import {
  useBuildings,
  usePropertiesList,
  usePropertyMutations,
  usePropertyTypes,
  useUnits,
  useUnitTypes,
} from "../hooks/useProperties";
import {
  buildingFormSchema,
  type BuildingFormValues,
  type UnitFormValues,
} from "../schemas/property.schema";
import type {
  BuildingItem,
  CreatePropertyPayload,
  PropertyItem,
  PropertyTypeMaster,
  UnitItem,
  UnitStatus,
  UnitTypeMaster,
  UpdatePropertyPayload,
} from "../types/property.types";

const EMPTY_PROPERTIES: PropertyItem[] = [];
const EMPTY_PROPERTY_TYPES: PropertyTypeMaster[] = [];
const EMPTY_BUILDINGS: BuildingItem[] = [];
const EMPTY_UNIT_TYPES: UnitTypeMaster[] = [];
const EMPTY_UNITS: UnitItem[] = [];
const EMPTY_FACILITIES: FacilityItem[] = [];

const DEFAULT_FACILITY_TYPES = [
  "COMMON_AREA",
  "HVAC",
  "FURNITURE",
  "PLUMBING",
  "INTERNET",
  "SECURITY",
];

type ActiveTab = "OVERVIEW" | "BUILDINGS" | "ROOMS" | "FACILITIES";

function parseActiveTab(tabParam: string | null): ActiveTab {
  switch (tabParam?.toUpperCase()) {
    case "BUILDINGS":
      return "BUILDINGS";
    case "ROOMS":
      return "ROOMS";
    case "FACILITIES":
      return "FACILITIES";
    default:
      return "OVERVIEW";
  }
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

export default function PropertyDetailPage() {
  const { id: propertyId = "" } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = parseActiveTab(searchParams.get("tab"));

  const isSuperAdmin = useAuthStore((state) => state.hasRole(["ADMIN"]));

  const { data: properties = EMPTY_PROPERTIES, isLoading: isPropertiesLoading } =
    usePropertiesList();
  const { data: propertyTypes = EMPTY_PROPERTY_TYPES } = usePropertyTypes();
  const { data: buildings = EMPTY_BUILDINGS, isLoading: isBuildingsLoading } =
    useBuildings(propertyId);
  const { data: unitTypes = EMPTY_UNIT_TYPES } = useUnitTypes();
  const { data: units = EMPTY_UNITS, isLoading: isUnitsLoading } =
    useUnits(propertyId);
  const {
    updatePropertyMutation,
    createBuildingMutation,
    createMutation,
    updateMutation,
    deleteMutation,
  } = usePropertyMutations(propertyId);

  const { data: facilities = EMPTY_FACILITIES, isLoading: isFacilitiesLoading } =
    useFacilities(propertyId);
  const {
    createMutation: createFacilityMutation,
    updateConditionMutation,
  } = useFacilityMutations(propertyId);

  const property = useMemo(
    () => properties.find((p) => p.id === propertyId),
    [properties, propertyId]
  );

  const setActiveTab = (tab: ActiveTab) => {
    const next = new URLSearchParams(searchParams);
    if (tab === "OVERVIEW") {
      next.delete("tab");
    } else {
      next.set("tab", tab);
    }
    setSearchParams(next, { replace: true });
  };

  // Filters & modal states
  const [searchQuery, setSearchQuery] = useState("");
  const [buildingSearch, setBuildingSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | UnitStatus>("ALL");
  const [selectedBuildingId, setSelectedBuildingId] = useState<string>("ALL");
  const [selectedUnitTypeId, setSelectedUnitTypeId] = useState<string>("ALL");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [buildingDialogOpen, setBuildingDialogOpen] = useState(false);
  const [buildingError, setBuildingError] = useState<string | null>(null);
  const [deletingUnit, setDeletingUnit] = useState<UnitItem | null>(null);
  const [editingUnit, setEditingUnit] = useState<UnitItem | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Edit Property modal state
  const [editPropertyOpen, setEditPropertyOpen] = useState(false);

  // General Facilities tab & modal state
  const [facilitySearch, setFacilitySearch] = useState("");
  const [facilityTypeFilter, setFacilityTypeFilter] = useState("ALL");
  const [facilityDialogOpen, setFacilityDialogOpen] = useState(false);
  const [newFacilityType, setNewFacilityType] = useState("COMMON_AREA");
  const [newFacilityName, setNewFacilityName] = useState("");
  const [newFacilityCondition, setNewFacilityCondition] =
    useState<FacilityCondition>("GOOD");
  const [newFacilityDesc, setNewFacilityDesc] = useState("");
  const [facilityFormError, setFacilityFormError] = useState<string | null>(
    null
  );

  const [editingFacility, setEditingFacility] = useState<FacilityItem | null>(
    null
  );
  const [editFacilityCondition, setEditFacilityCondition] =
    useState<FacilityCondition>("GOOD");
  const [editFacilityError, setEditFacilityError] = useState<string | null>(
    null
  );

  const {
    register: registerBuilding,
    handleSubmit: handleBuildingSubmit,
    reset: resetBuildingForm,
    formState: { errors: buildingErrors },
  } = useForm<BuildingFormValues>({
    resolver: zodResolver(buildingFormSchema),
    defaultValues: {
      buildingCode: "",
      name: "",
      totalFloors: 4,
    },
  });

  const handleBuildingModalChange = (nextOpen: boolean) => {
    setBuildingDialogOpen(nextOpen);
    setBuildingError(null);
    resetBuildingForm({
      buildingCode: "",
      name: "",
      totalFloors: property?.totalFloors ?? 4,
    });
  };

  const handleSaveProperty = async (
    payload: CreatePropertyPayload | UpdatePropertyPayload
  ) => {
    if (!("id" in payload)) return;
    setErrorBanner(null);
    try {
      await updatePropertyMutation.mutateAsync(payload);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Gagal memperbarui data properti."
      );
      throw err;
    }
  };

  const filteredBuildings = useMemo(() => {
    const q = buildingSearch.trim().toLowerCase();
    if (!q) return buildings;
    return buildings.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        b.buildingCode.toLowerCase().includes(q)
    );
  }, [buildings, buildingSearch]);

  const filteredUnits = useMemo(() => {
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
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        (u.unitCode?.toLowerCase().includes(q) ?? false) ||
        (u.unitTypeName?.toLowerCase().includes(q) ?? false) ||
        (u.buildingName?.toLowerCase().includes(q) ?? false) ||
        (u.currentTenantName?.toLowerCase().includes(q) ?? false);
      return matchesStatus && matchesBuilding && matchesType && matchesSearch;
    });
  }, [
    units,
    statusFilter,
    selectedBuildingId,
    selectedUnitTypeId,
    searchQuery,
  ]);

  const availableUnitsCount = useMemo(
    () => units.filter((u) => u.status === "AVAILABLE").length,
    [units]
  );

  // Filter strictly shared property-level facilities (unitId == null / empty)
  const generalFacilities = useMemo(
    () => facilities.filter((f) => !f.unitId),
    [facilities]
  );

  const facilityTypeOptions = useMemo(() => {
    const codes = new Set<string>(DEFAULT_FACILITY_TYPES);
    for (const fac of generalFacilities) {
      if (fac.facilityTypeCode) codes.add(fac.facilityTypeCode);
    }
    return Array.from(codes);
  }, [generalFacilities]);

  const filteredGeneralFacilities = useMemo(() => {
    const q = facilitySearch.trim().toLowerCase();
    return generalFacilities.filter((f) => {
      const matchesType =
        facilityTypeFilter === "ALL" ||
        f.facilityTypeCode === facilityTypeFilter;
      const matchesSearch =
        !q ||
        f.name.toLowerCase().includes(q) ||
        f.facilityTypeCode.toLowerCase().includes(q) ||
        (f.description?.toLowerCase().includes(q) ?? false);
      return matchesType && matchesSearch;
    });
  }, [generalFacilities, facilitySearch, facilityTypeFilter]);

  const handleOpenAddFacility = () => {
    setNewFacilityType("COMMON_AREA");
    setNewFacilityName("");
    setNewFacilityCondition("GOOD");
    setNewFacilityDesc("");
    setFacilityFormError(null);
    setFacilityDialogOpen(true);
  };

  const handleCreateGeneralFacility = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createFacilityMutation.isPending) return;
    const cleanName = newFacilityName.trim();
    if (!cleanName) {
      setFacilityFormError("Nama fasilitas wajib diisi.");
      return;
    }
    try {
      setFacilityFormError(null);
      setErrorBanner(null);
      await createFacilityMutation.mutateAsync({
        propertyId,
        unitId: null,
        facilityTypeCode: newFacilityType,
        name: cleanName,
        condition: newFacilityCondition,
        description: newFacilityDesc.trim() || undefined,
      });
      setFacilityDialogOpen(false);
    } catch (err) {
      setFacilityFormError(
        err instanceof Error ? err.message : "Gagal menyimpan fasilitas umum."
      );
    }
  };

  const handleOpenEditFacility = (facility: FacilityItem) => {
    setEditingFacility(facility);
    setEditFacilityCondition(facility.condition);
    setEditFacilityError(null);
  };

  const handleSaveEditFacility = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingFacility || updateConditionMutation.isPending) return;
    try {
      setEditFacilityError(null);
      setErrorBanner(null);
      await updateConditionMutation.mutateAsync({
        id: editingFacility.id,
        condition: editFacilityCondition,
      });
      setEditingFacility(null);
    } catch (err) {
      setEditFacilityError(
        err instanceof Error
          ? err.message
          : "Gagal memperbarui kondisi fasilitas."
      );
    }
  };

  const onSubmitBuilding = async (values: BuildingFormValues) => {
    if (createBuildingMutation.isPending) return;
    try {
      setErrorBanner(null);
      setBuildingError(null);
      await createBuildingMutation.mutateAsync({
        propertyId,
        buildingCode: values.buildingCode.trim().toUpperCase(),
        name: values.name.trim(),
        totalFloors: values.totalFloors,
      });
      handleBuildingModalChange(false);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Gagal menambah gedung.";
      setBuildingError(msg);
      setErrorBanner(msg);
    }
  };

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
          propertyId,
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

  if (isPropertiesLoading && !property) {
    return (
      <div className="space-y-6">
        <div className="space-y-2">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-9 w-80" />
          <Skeleton className="h-4 w-64" />
        </div>
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    );
  }

  if (!isPropertiesLoading && !property) {
    return (
      <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-6 py-12 text-center">
        <p className="text-sm font-medium text-[#0F172A]">
          Properti tidak ditemukan.
        </p>
        <p className="mt-1 text-xs text-[#64748B]">
          Properti dengan ID {propertyId} tidak tersedia atau telah dihapus.
        </p>
        <Link to="/properties" className="mt-4 inline-block">
          <Button
            variant="outline"
            size="sm"
            className="border-[#E2E8F0] bg-[#FFFFFF] text-[#0F172A] hover:bg-[#F8FAFC]"
          >
            Kembali ke Property Management
          </Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header (Figma 14_Property_Detail_Full 1: Breadcrumb + Title + Edit Property Button) */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <p className="mb-1 text-sm font-normal text-[#64748B]">
            <Link
              to="/properties"
              className="transition-colors hover:text-[#166534] hover:underline"
            >
              Properties
            </Link>{" "}
            / {property?.propertyCode}
          </p>
          <h2 className="text-[32px] leading-tight font-bold tracking-tight text-[#0F172A]">
            {property?.name}
          </h2>
          <p className="mt-1 text-base font-normal text-[#64748B]">
            {property?.propertyCode} · {property?.propertyTypeName} ·{" "}
            {property?.city || "—"}
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={() => setEditPropertyOpen(true)}
          disabled={!property}
          className="h-10 self-start rounded-lg border-[#E2E8F0] bg-[#FFFFFF] px-5 text-sm font-bold text-[#0F172A] hover:bg-[#F8FAFC] sm:self-auto"
        >
          Edit Property
        </Button>
      </div>

      {errorBanner && (
        <div className="rounded-xl border border-[#FECACA] bg-[#FEE2E2]/60 px-4 py-3 text-sm text-[#DC2626]">
          {errorBanner}
        </div>
      )}

      {/* Underline Tab Bar directly below header (SCR-03 Hierarchy) */}
      <div className="border-b border-[#E2E8F0]">
        <div className="flex gap-6 overflow-x-auto">
          {(
            [
              { id: "OVERVIEW", label: "Overview" },
              { id: "BUILDINGS", label: "Buildings" },
              { id: "ROOMS", label: "Rooms / Units" },
              { id: "FACILITIES", label: "General Facilities" },
            ] as const
          ).map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative pb-3 text-sm whitespace-nowrap transition-colors ${
                  isActive
                    ? "font-bold text-[#166534]"
                    : "font-normal text-[#64748B] hover:text-[#0F172A]"
                }`}
              >
                {tab.label}
                {isActive && (
                  <span className="absolute right-0 bottom-0 left-0 h-[3px] rounded-t-full bg-[#166534]" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: OVERVIEW (Property Information + 3 Property-Scoped KPI Cards) */}
      {activeTab === "OVERVIEW" && property && (
        <div className="space-y-6">
          <section className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-6 py-5">
            <h3 className="mb-5 text-[18px] font-bold text-[#0F172A]">
              Property Information
            </h3>
            <div className="grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-3">
              <div>
                <p className="text-xs text-[#64748B]">Property Code</p>
                <p className="mt-1 text-base font-bold text-[#0F172A]">
                  {property.propertyCode}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#64748B]">Property Name</p>
                <p className="mt-1 text-base font-bold text-[#0F172A]">
                  {property.name}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#64748B]">Property Type</p>
                <p className="mt-1 text-base font-bold text-[#0F172A]">
                  {property.propertyTypeName}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#64748B]">City</p>
                <p className="mt-1 text-base font-bold text-[#0F172A]">
                  {property.city || "—"}
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs text-[#64748B]">Address</p>
                <p className="mt-1 flex items-center gap-1.5 text-sm text-[#0F172A]">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-[#64748B]" />
                  {property.address || "—"}
                </p>
              </div>
            </div>
          </section>

          {/* 3-Column Property KPI Cards below Property Information */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 md:gap-6">
            <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-6 py-4">
              <p className="text-sm font-normal text-[#64748B]">Buildings</p>
              {isBuildingsLoading ? (
                <Skeleton className="mt-2 h-9 w-14" />
              ) : (
                <p className="mt-1.5 text-[32px] leading-tight font-bold text-[#0F172A] tabular-nums">
                  {buildings.length}
                </p>
              )}
            </div>

            <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-6 py-4">
              <p className="text-sm font-normal text-[#64748B]">Rooms</p>
              {isUnitsLoading ? (
                <Skeleton className="mt-2 h-9 w-14" />
              ) : (
                <p className="mt-1.5 text-[32px] leading-tight font-bold text-[#0F172A] tabular-nums">
                  {units.length}
                </p>
              )}
            </div>

            <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-6 py-4">
              <p className="text-sm font-normal text-[#64748B]">
                Available Rooms
              </p>
              {isUnitsLoading ? (
                <Skeleton className="mt-2 h-9 w-14" />
              ) : (
                <p className="mt-1.5 text-[32px] leading-tight font-bold text-[#0F172A] tabular-nums">
                  {availableUnitsCount}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: BUILDINGS */}
      {activeTab === "BUILDINGS" && (
        <div className="space-y-5">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <h3 className="text-2xl font-bold tracking-tight text-[#0F172A]">
              Buildings
            </h3>
            <Button
              type="button"
              onClick={() => handleBuildingModalChange(true)}
              className="h-10 self-start rounded-lg bg-[#166534] px-4 text-sm font-semibold text-[#FFFFFF] hover:bg-[#15803D] sm:self-auto"
            >
              <Plus className="mr-1.5 h-4 w-4" />
              Add Building
            </Button>
          </div>

          <div className="relative w-full sm:w-96">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
            <input
              type="text"
              placeholder="Search building..."
              value={buildingSearch}
              onChange={(e) => setBuildingSearch(e.target.value)}
              className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] pr-3 pl-10 text-sm text-[#0F172A] placeholder:text-[#64748B] outline-none focus:border-[#166534]"
            />
          </div>

          {/* Desktop Buildings Table */}
          <div className="hidden overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] md:block">
            {isBuildingsLoading ? (
              <TableSkeleton rows={3} />
            ) : filteredBuildings.length === 0 ? (
              <div className="px-6 py-12 text-center text-sm text-[#64748B]">
                Belum ada gedung terdaftar pada properti ini.
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-bold text-[#64748B]">
                        <th className="px-6 py-3.5">Building</th>
                        <th className="px-4 py-3.5">Code</th>
                        <th className="px-4 py-3.5">Floors</th>
                        <th className="px-4 py-3.5">Rooms</th>
                        <th className="px-6 py-3.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0] text-sm">
                      {filteredBuildings.map((bld) => {
                        const roomCount = units.filter(
                          (u) => u.buildingId === bld.id
                        ).length;
                        return (
                          <tr
                            key={bld.id}
                            className="transition-colors hover:bg-[#F8FAFC]"
                          >
                            <td className="px-6 py-4 font-medium text-[#0F172A]">
                              {bld.name}
                            </td>
                            <td className="px-4 py-4 text-[#0F172A]">
                              {bld.buildingCode}
                            </td>
                            <td className="px-4 py-4 text-[#0F172A] tabular-nums">
                              {bld.totalFloors}
                            </td>
                            <td className="px-4 py-4 text-[#0F172A] tabular-nums">
                              {roomCount}
                            </td>
                            <td className="px-6 py-4 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedBuildingId(bld.id);
                                  setActiveTab("ROOMS");
                                }}
                                className="font-medium text-[#166534] hover:underline"
                              >
                                View Rooms
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="border-t border-[#E2E8F0] px-6 py-3.5 text-xs text-[#64748B]">
                  Showing {filteredBuildings.length} records
                </div>
              </>
            )}
          </div>

          {/* Mobile Buildings Card List */}
          <div className="space-y-3 md:hidden">
            {isBuildingsLoading ? (
              <MobileCardSkeleton count={2} />
            ) : filteredBuildings.length === 0 ? (
              <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-4 py-10 text-center text-sm text-[#64748B]">
                Belum ada gedung terdaftar pada properti ini.
              </div>
            ) : (
              filteredBuildings.map((bld) => {
                const roomCount = units.filter(
                  (u) => u.buildingId === bld.id
                ).length;
                return (
                  <div
                    key={bld.id}
                    className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="font-bold text-[#0F172A]">{bld.name}</p>
                        <p className="text-xs text-[#64748B]">
                          {bld.buildingCode} · {bld.totalFloors} Floors ·{" "}
                          {roomCount} Rooms
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedBuildingId(bld.id);
                          setActiveTab("ROOMS");
                        }}
                        className="text-sm font-medium text-[#166534] hover:underline"
                      >
                        View Rooms
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 3: ROOMS / UNITS */}
      {activeTab === "ROOMS" && (
        <div className="space-y-5">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <h3 className="text-2xl font-bold tracking-tight text-[#0F172A]">
              Rooms / Units
            </h3>
            <Button
              type="button"
              onClick={() => {
                setErrorBanner(null);
                setEditingUnit(null);
                setDialogOpen(true);
              }}
              className="h-10 self-start rounded-lg bg-[#166534] px-4 text-sm font-semibold text-[#FFFFFF] hover:bg-[#15803D] sm:self-auto"
            >
              <Plus className="mr-1.5 h-4 w-4" />
              Add Room
            </Button>
          </div>

          {/* Search & Filter Toolbar */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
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

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:flex lg:flex-wrap lg:items-center">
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
                      {filteredUnits.map((row) => (
                        <tr
                          key={row.id}
                          className="transition-colors hover:bg-[#F8FAFC]"
                        >
                          <td className="px-6 py-4">
                            <p className="font-bold text-[#0F172A]">
                              {row.unitCode}
                            </p>
                            {(row.currentTenantName || row.notes) && (
                              <p className="mt-0.5 max-w-44 truncate text-xs text-[#64748B]">
                                {row.currentTenantName
                                  ? `Penghuni: ${row.currentTenantName}`
                                  : row.notes}
                              </p>
                            )}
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
                      ))}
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
                          {row.buildingName ?? "Tanpa Gedung"} · Lantai{" "}
                          {row.floor}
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
        </div>
      )}

      {/* TAB 4: GENERAL FACILITIES (SRS FR-29, FR-32 & UAT 3.3.3.1 #2) */}
      {activeTab === "FACILITIES" && (
        <div className="space-y-5">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
            <div>
              <h3 className="text-2xl font-bold tracking-tight text-[#0F172A]">
                General Facilities
              </h3>
              <p className="mt-1 text-sm text-[#64748B]">
                Shared facilities only. Room-specific facilities are managed in
                Room Detail.
              </p>
            </div>
            <Button
              type="button"
              onClick={handleOpenAddFacility}
              className="h-10 self-start rounded-lg bg-[#166534] px-4 text-sm font-semibold text-[#FFFFFF] hover:bg-[#15803D] sm:self-auto"
            >
              <Plus className="mr-1.5 h-4 w-4" />
              Add Facility
            </Button>
          </div>

          {/* Search & Filter Toolbar */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative w-full sm:w-96">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
              <input
                type="text"
                placeholder="Search facility..."
                value={facilitySearch}
                onChange={(e) => setFacilitySearch(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] pr-3 pl-10 text-sm text-[#0F172A] placeholder:text-[#64748B] outline-none focus:border-[#166534]"
              />
            </div>

            <div className="relative w-full sm:w-52">
              <select
                aria-label="Filter tipe fasilitas"
                value={facilityTypeFilter}
                onChange={(e) => setFacilityTypeFilter(e.target.value)}
                className="h-10 w-full cursor-pointer appearance-none rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] pr-9 pl-3.5 text-sm text-[#0F172A] outline-none focus:border-[#166534]"
              >
                <option value="ALL">All facility types</option>
                {facilityTypeOptions.map((typeCode) => (
                  <option key={typeCode} value={typeCode}>
                    {typeCode}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={15}
                className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[#64748B]"
              />
            </div>
          </div>

          {/* Desktop General Facilities Table */}
          <div className="hidden overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] md:block">
            {isFacilitiesLoading ? (
              <TableSkeleton rows={3} />
            ) : filteredGeneralFacilities.length === 0 ? (
              <div className="px-6 py-12 text-center text-sm text-[#64748B]">
                Belum ada fasilitas umum properti yang tercatat.
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-bold text-[#64748B]">
                        <th className="px-6 py-3.5">Facility</th>
                        <th className="px-4 py-3.5">Type</th>
                        <th className="px-4 py-3.5">Location</th>
                        <th className="px-4 py-3.5">Condition</th>
                        <th className="px-6 py-3.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0] text-sm">
                      {filteredGeneralFacilities.map((fac) => (
                        <tr
                          key={fac.id}
                          className="transition-colors hover:bg-[#F8FAFC]"
                        >
                          <td className="px-6 py-4">
                            <p className="font-medium text-[#0F172A]">
                              {fac.name}
                            </p>
                            {fac.description && (
                              <p className="mt-0.5 max-w-xs truncate text-xs text-[#64748B]">
                                {fac.description}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-4 text-[#0F172A]">
                            {fac.facilityTypeCode}
                          </td>
                          <td className="px-4 py-4 text-[#0F172A]">
                            General property
                          </td>
                          <td className="px-4 py-4">
                            <StatusBadge status={fac.condition} />
                          </td>
                          <td className="px-6 py-4 text-right">
                            <button
                              type="button"
                              onClick={() => handleOpenEditFacility(fac)}
                              className="font-medium text-[#166534] hover:underline"
                            >
                              Edit
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="border-t border-[#E2E8F0] px-6 py-3.5 text-xs text-[#64748B]">
                  Showing {filteredGeneralFacilities.length} records
                </div>
              </>
            )}
          </div>

          {/* Mobile General Facilities Card List */}
          <div className="space-y-3 md:hidden">
            {isFacilitiesLoading ? (
              <MobileCardSkeleton count={2} />
            ) : filteredGeneralFacilities.length === 0 ? (
              <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-4 py-10 text-center text-sm text-[#64748B]">
                Belum ada fasilitas umum properti yang tercatat.
              </div>
            ) : (
              filteredGeneralFacilities.map((fac) => (
                <div
                  key={fac.id}
                  className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-[#0F172A]">{fac.name}</p>
                      <p className="text-xs text-[#64748B]">
                        {fac.facilityTypeCode} · General property
                      </p>
                    </div>
                    <StatusBadge status={fac.condition} />
                  </div>
                  {fac.description && (
                    <p className="mt-2 text-xs text-[#64748B]">
                      {fac.description}
                    </p>
                  )}
                  <div className="mt-3 flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleOpenEditFacility(fac)}
                      className="text-sm font-medium text-[#166534] hover:underline"
                    >
                      Edit
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Unit Add/Edit Dialog */}
      <UnitFormDialog
        open={dialogOpen}
        onOpenChange={(nextOpen) => {
          setDialogOpen(nextOpen);
          if (!nextOpen) setEditingUnit(null);
        }}
        buildings={buildings}
        unitTypes={unitTypes}
        editingUnit={editingUnit}
        onSubmitForm={handleSaveUnit}
        isSubmitting={createMutation.isPending || updateMutation.isPending}
      />

      {/* Add Building Dialog */}
      <Dialog open={buildingDialogOpen} onOpenChange={handleBuildingModalChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Tambah Gedung / Blok Baru</DialogTitle>
            <DialogDescription>
              Daftarkan gedung baru di bawah properti {property?.name}.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={handleBuildingSubmit(onSubmitBuilding)}
            className="space-y-3.5"
          >
            {buildingError && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {buildingError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="buildingCode">Kode Gedung</Label>
                <Input
                  id="buildingCode"
                  placeholder="BLD-C"
                  {...registerBuilding("buildingCode")}
                />
                {buildingErrors.buildingCode && (
                  <p className="text-xs text-destructive">
                    {buildingErrors.buildingCode.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="totalFloors">Jumlah Lantai</Label>
                <Input
                  id="totalFloors"
                  type="number"
                  min={1}
                  {...registerBuilding("totalFloors", { valueAsNumber: true })}
                />
                {buildingErrors.totalFloors && (
                  <p className="text-xs text-destructive">
                    {buildingErrors.totalFloors.message}
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="buildingName">Nama Gedung</Label>
              <Input
                id="buildingName"
                placeholder="Tower Gamma"
                {...registerBuilding("name")}
              />
              {buildingErrors.name && (
                <p className="text-xs text-destructive">
                  {buildingErrors.name.message}
                </p>
              )}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleBuildingModalChange(false)}
                disabled={createBuildingMutation.isPending}
              >
                Batal
              </Button>
              <Button
                type="submit"
                disabled={createBuildingMutation.isPending}
                className="bg-[#166534] text-white hover:bg-[#15803D]"
              >
                {createBuildingMutation.isPending
                  ? "Menyimpan..."
                  : "Simpan Gedung"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Property Dialog (SRS FR-11) */}
      <PropertyFormDialog
        open={editPropertyOpen}
        onOpenChange={setEditPropertyOpen}
        propertyTypes={propertyTypes}
        editingProperty={property ?? null}
        onSubmitForm={handleSaveProperty}
        isSubmitting={updatePropertyMutation.isPending}
      />

      {/* Add General Facility Dialog (unitId = null) */}
      <Dialog
        open={facilityDialogOpen}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !createFacilityMutation.isPending) {
            setFacilityDialogOpen(false);
            setFacilityFormError(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add General Facility</DialogTitle>
            <DialogDescription>
              Fasilitas umum bersama untuk {property?.name} (terikat ke
              properti tanpa unit kamar).
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateGeneralFacility} className="space-y-3.5">
            {facilityFormError && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {facilityFormError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="newFacilityType">Tipe Fasilitas</Label>
                <select
                  id="newFacilityType"
                  value={newFacilityType}
                  onChange={(e) => setNewFacilityType(e.target.value)}
                  className="flex h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring"
                >
                  {facilityTypeOptions.map((typeCode) => (
                    <option key={typeCode} value={typeCode}>
                      {typeCode}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="newFacilityCondition">Kondisi Awal</Label>
                <select
                  id="newFacilityCondition"
                  value={newFacilityCondition}
                  onChange={(e) =>
                    setNewFacilityCondition(e.target.value as FacilityCondition)
                  }
                  className="flex h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring"
                >
                  <option value="GOOD">GOOD</option>
                  <option value="FAIR">FAIR</option>
                  <option value="UNDER_REPAIR">UNDER_REPAIR</option>
                  <option value="DAMAGED">DAMAGED</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="newFacilityName">Nama Fasilitas</Label>
              <Input
                id="newFacilityName"
                placeholder="Contoh: Wi-Fi Utama / Lobby Lounge"
                value={newFacilityName}
                onChange={(e) => setNewFacilityName(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="newFacilityDesc">Keterangan (Opsional)</Label>
              <Input
                id="newFacilityDesc"
                placeholder="Area bersama lantai dasar"
                value={newFacilityDesc}
                onChange={(e) => setNewFacilityDesc(e.target.value)}
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setFacilityDialogOpen(false)}
                disabled={createFacilityMutation.isPending}
              >
                Batal
              </Button>
              <Button
                type="submit"
                disabled={createFacilityMutation.isPending}
                className="bg-[#166534] text-white hover:bg-[#15803D]"
              >
                {createFacilityMutation.isPending
                  ? "Menyimpan..."
                  : "Simpan Fasilitas"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit General Facility Condition Dialog */}
      <Dialog
        open={Boolean(editingFacility)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !updateConditionMutation.isPending) {
            setEditingFacility(null);
            setEditFacilityError(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Edit Facility Condition</DialogTitle>
            <DialogDescription>
              Perbarui kondisi fasilitas umum {editingFacility?.name}.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveEditFacility} className="space-y-3.5">
            {editFacilityError && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {editFacilityError}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="editFacilityCondition">Kondisi</Label>
              <select
                id="editFacilityCondition"
                value={editFacilityCondition}
                onChange={(e) =>
                  setEditFacilityCondition(e.target.value as FacilityCondition)
                }
                className="flex h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring"
              >
                <option value="GOOD">GOOD</option>
                <option value="FAIR">FAIR</option>
                <option value="UNDER_REPAIR">UNDER_REPAIR</option>
                <option value="DAMAGED">DAMAGED</option>
              </select>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingFacility(null)}
                disabled={updateConditionMutation.isPending}
              >
                Batal
              </Button>
              <Button
                type="submit"
                disabled={updateConditionMutation.isPending}
                className="bg-[#166534] text-white hover:bg-[#15803D]"
              >
                {updateConditionMutation.isPending
                  ? "Menyimpan..."
                  : "Simpan Kondisi"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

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
              Pindahkan Unit {deletingUnit?.unitCode} ke Tempat Sampah?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Unit kamar berstatus {deletingUnit?.status} ini akan dipindahkan
              ke Tempat Sampah (Trash) dan dapat dipulihkan kembali.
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
    </div>
  );
}
