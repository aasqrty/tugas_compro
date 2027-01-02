import { useEffect, useMemo, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import {
  Building2,
  ChevronDown,
  GitBranch,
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DataTable, type ColumnDef } from "@/components/ui/DataTable";
import { TrashDependenciesDialog } from "@/components/shared/TrashDependenciesDialog";
import { useAuthStore } from "@/stores/auth-store";
import {
  fetchBuildingsByProperty,
  fetchUnitsByProperty,
} from "@/features/properties/api/property.api";
import {
  usePropertiesList,
  useUnits,
} from "@/features/properties/hooks/useProperties";
import type {
  BuildingItem,
  UnitItem,
} from "@/features/properties/types/property.types";
import {
  fetchDeletedFacilitiesByProperty,
  fetchFacilitiesByProperty,
} from "../api/facility.api";
import { useFacilityMutations, useFacilityTypes } from "../hooks/useFacilities";
import type {
  FacilityCondition,
  FacilityItem,
} from "../types/facility.types";

export default function FacilitiesPage() {
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  const canDeleteFacility = useAuthStore((state) =>
    state.hasRole(["ADMIN"])
  );

  const { data: properties = [], isLoading: isPropertiesLoading } =
    usePropertiesList();
  const { data: facilityTypes = [] } = useFacilityTypes();
  const {
    createMutation,
    updateMutation,
    updateConditionMutation,
    deleteMutation,
    restoreMutation,
    permanentDeleteMutation,
  } = useFacilityMutations();

  const [activeTab, setActiveTab] = useState<"ACTIVE" | "TRASH">("ACTIVE");
  const [searchQuery, setSearchQuery] = useState("");
  const [propertyFilter, setPropertyFilter] = useState<string>("ALL");
  const [buildingFilter, setBuildingFilter] = useState<string>("ALL");
  const [unitFilter, setUnitFilter] = useState<string>("ALL");
  const [conditionFilter, setConditionFilter] = useState<
    "ALL" | FacilityCondition
  >("ALL");

  const [open, setOpen] = useState(false);
  const [editingFacility, setEditingFacility] = useState<FacilityItem | null>(
    null
  );
  const [modalPropertyId, setModalPropertyId] = useState<string>("");
  const [modalBuildingId, setModalBuildingId] = useState<string>("ALL");
  const [unitId, setUnitId] = useState<string>("");
  const [typeCode, setTypeCode] = useState("FURNITURE");
  const [name, setName] = useState("");
  const [condition, setCondition] = useState<FacilityCondition>("GOOD");
  const [description, setDescription] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);
  const [deletingFacility, setDeletingFacility] =
    useState<FacilityItem | null>(null);
  const [permanentDeletingFacility, setPermanentDeletingFacility] =
    useState<FacilityItem | null>(null);
  const [inspectingFacility, setInspectingFacility] =
    useState<FacilityItem | null>(null);
  const [failedPermanentTarget, setFailedPermanentTarget] =
    useState<FacilityItem | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const isTrashTab = canDeleteFacility && activeTab === "TRASH";

  const resetBanners = () => {
    setErrorBanner(null);
    setSuccessBanner(null);
    setFailedPermanentTarget(null);
  };

  const targetProperties = useMemo(() => {
    if (propertyFilter === "ALL") return properties;
    return properties.filter((p) => p.id === propertyFilter);
  }, [properties, propertyFilter]);

  const facilityQueries = useQueries({
    queries: properties.map((p) => ({
      queryKey: ["facilities", p.id],
      queryFn: () => fetchFacilitiesByProperty(p.id),
      staleTime: 60 * 1000,
    })),
  });

  const deletedFacilityQueries = useQueries({
    queries: properties.map((p) => ({
      queryKey: ["facilities", "trash", p.id],
      queryFn: () => fetchDeletedFacilitiesByProperty(p.id),
      enabled: canDeleteFacility,
      staleTime: 60 * 1000,
    })),
  });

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

  const isLoading = isTrashTab
    ? isPropertiesLoading || deletedFacilityQueries.some((q) => q.isLoading)
    : isPropertiesLoading || facilityQueries.some((q) => q.isLoading);
  const isSubmitting = createMutation.isPending || updateMutation.isPending;

  const propertyMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of properties) {
      map[p.id] = p.name;
    }
    return map;
  }, [properties]);

  const allFacilities = useMemo(() => {
    const combined: FacilityItem[] = [];
    for (const q of facilityQueries) {
      if (q.data) combined.push(...q.data);
    }
    return combined;
  }, [facilityQueries]);

  const allDeletedFacilities = useMemo(() => {
    const combined: FacilityItem[] = [];
    for (const q of deletedFacilityQueries) {
      if (q.data) combined.push(...q.data);
    }
    return combined;
  }, [deletedFacilityQueries]);

  const filterBuildings = useMemo(() => {
    const list: BuildingItem[] = [];
    for (const q of buildingQueries) {
      if (q.data) list.push(...q.data);
    }
    return list;
  }, [buildingQueries]);

  const buildingMapById = useMemo(() => {
    const map: Record<string, BuildingItem> = {};
    for (const b of filterBuildings) {
      map[b.id] = b;
    }
    return map;
  }, [filterBuildings]);

  const filterUnits = useMemo(() => {
    const list: UnitItem[] = [];
    for (const q of unitQueries) {
      if (q.data) list.push(...q.data);
    }
    return list;
  }, [unitQueries]);

  const { unitMapById, unitMapByPropAndCode } = useMemo(() => {
    const byId: Record<string, UnitItem> = {};
    const byPropAndCode: Record<string, UnitItem> = {};
    for (const u of filterUnits) {
      byId[u.id] = u;
      if (u.unitCode) {
        byPropAndCode[`${u.propertyId}:${u.unitCode}`] = u;
      }
    }
    return { unitMapById: byId, unitMapByPropAndCode: byPropAndCode };
  }, [filterUnits]);

  const resolveLinkedUnit = (row: FacilityItem): UnitItem | undefined => {
    if (row.unitId && unitMapById[row.unitId]) {
      return unitMapById[row.unitId];
    }
    if (row.unitCode) {
      return unitMapByPropAndCode[`${row.propertyId}:${row.unitCode}`];
    }
    return undefined;
  };

  const resolveBuildingInfo = (
    row: FacilityItem,
    linkedUnit?: UnitItem
  ): { buildingId: string | null; buildingName: string | null } => {
    const bId = row.buildingId || linkedUnit?.buildingId || null;
    const bName =
      row.buildingName ||
      linkedUnit?.buildingName ||
      (bId ? buildingMapById[bId]?.name ?? null : null);
    return { buildingId: bId, buildingName: bName };
  };

  const sourceFacilities = isTrashTab ? allDeletedFacilities : allFacilities;

  const hasUnassignedFilterItems = useMemo(
    () =>
      filterUnits.some((u) => !u.buildingId) ||
      sourceFacilities.some((f) => {
        if (propertyFilter !== "ALL" && f.propertyId !== propertyFilter) {
          return false;
        }
        const linkedUnit = resolveLinkedUnit(f);
        return !f.buildingId && !linkedUnit?.buildingId;
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      filterUnits,
      sourceFacilities,
      propertyFilter,
      unitMapById,
      unitMapByPropAndCode,
    ]
  );

  const availableUnitOptions = useMemo(() => {
    if (buildingFilter === "ALL") return filterUnits;
    if (buildingFilter === "UNASSIGNED") {
      return filterUnits.filter((u) => !u.buildingId);
    }
    return filterUnits.filter((u) => u.buildingId === buildingFilter);
  }, [filterUnits, buildingFilter]);

  const filteredFacilities = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sourceFacilities.filter((f) => {
      const linkedUnit = resolveLinkedUnit(f);
      const {
        buildingId: resolvedBuildingId,
        buildingName: resolvedBuildingName,
      } = resolveBuildingInfo(f, linkedUnit);
      const isCommonFacility = !f.unitId && !f.unitCode;

      const matchesProperty =
        propertyFilter === "ALL" || f.propertyId === propertyFilter;

      const matchesBuilding =
        buildingFilter === "ALL" ||
        (buildingFilter === "UNASSIGNED"
          ? !resolvedBuildingId
          : resolvedBuildingId === buildingFilter);

      const matchesUnit =
        unitFilter === "ALL" ||
        (unitFilter === "COMMON"
          ? isCommonFacility
          : f.unitId === unitFilter || linkedUnit?.id === unitFilter);

      const matchesCondition =
        conditionFilter === "ALL" || f.condition === conditionFilter;

      const propName = propertyMap[f.propertyId] ?? "";
      const matchesSearch =
        !q ||
        f.name.toLowerCase().includes(q) ||
        f.facilityTypeCode.toLowerCase().includes(q) ||
        (f.description?.toLowerCase().includes(q) ?? false) ||
        (f.unitCode?.toLowerCase().includes(q) ?? false) ||
        (resolvedBuildingName?.toLowerCase().includes(q) ?? false) ||
        propName.toLowerCase().includes(q);

      return (
        matchesProperty &&
        matchesBuilding &&
        matchesUnit &&
        matchesCondition &&
        matchesSearch
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    sourceFacilities,
    propertyFilter,
    buildingFilter,
    unitFilter,
    conditionFilter,
    searchQuery,
    unitMapById,
    unitMapByPropAndCode,
    buildingMapById,
    propertyMap,
  ]);

  const resolvedModalPropertyId =
    editingFacility?.propertyId ||
    modalPropertyId ||
    properties[0]?.id ||
    activePropertyId;

  const {
    data: modalBuildings = [],
    isLoading: isModalBuildingsLoading,
  } = useQuery({
    queryKey: ["buildings", resolvedModalPropertyId],
    queryFn: () => fetchBuildingsByProperty(resolvedModalPropertyId),
    enabled: open && Boolean(resolvedModalPropertyId),
    staleTime: 5 * 60 * 1000,
  });

  const { data: modalUnits = [], isLoading: isModalUnitsLoading } = useUnits(
    resolvedModalPropertyId
  );

  // Sinkronkan gedung otomatis menyesuaikan unit kamar yang terpilih di modal
  useEffect(() => {
    if (!open || !unitId || modalUnits.length === 0) return;
    const matchedUnit = modalUnits.find((u) => u.id === unitId);
    if (!matchedUnit) return;
    const expectedBuildingId = matchedUnit.buildingId || "UNASSIGNED";
    if (modalBuildingId !== expectedBuildingId) {
      setModalBuildingId(expectedBuildingId);
    }
  }, [open, unitId, modalUnits, modalBuildingId]);

  const hasUnassignedModalUnits = useMemo(
    () => modalUnits.some((u) => !u.buildingId),
    [modalUnits]
  );

  const filteredModalUnits = useMemo(() => {
    if (modalBuildingId === "ALL") return modalUnits;
    if (modalBuildingId === "UNASSIGNED") {
      return modalUnits.filter((u) => !u.buildingId);
    }
    return modalUnits.filter((u) => u.buildingId === modalBuildingId);
  }, [modalUnits, modalBuildingId]);

  const resetModalState = () => {
    setEditingFacility(null);
    setModalPropertyId("");
    setModalBuildingId("ALL");
    setUnitId("");
    setTypeCode(facilityTypes[0]?.typeCode ?? "FURNITURE");
    setName("");
    setCondition("GOOD");
    setDescription("");
    setFormError(null);
  };

  const handleOpenCreateModal = () => {
    resetBanners();
    setFormError(null);
    setEditingFacility(null);
    const defaultPropId =
      propertyFilter !== "ALL"
        ? propertyFilter
        : properties.some((p) => p.id === activePropertyId)
          ? activePropertyId
          : (properties[0]?.id ?? "");

    const preselectedUnitId =
      unitFilter !== "ALL" && unitFilter !== "COMMON" ? unitFilter : "";
    const preselectedUnit = preselectedUnitId
      ? unitMapById[preselectedUnitId]
      : undefined;
    const preselectedBuildingId = preselectedUnit
      ? preselectedUnit.buildingId || "UNASSIGNED"
      : propertyFilter !== "ALL" && buildingFilter !== "ALL"
        ? buildingFilter
        : "ALL";

    setModalPropertyId(defaultPropId);
    setModalBuildingId(preselectedBuildingId);
    setUnitId(preselectedUnitId);
    setTypeCode(facilityTypes[0]?.typeCode ?? "FURNITURE");
    setName("");
    setCondition("GOOD");
    setDescription("");
    setOpen(true);
  };

  const handleOpenEditModal = (row: FacilityItem) => {
    resetBanners();
    setFormError(null);
    const linkedUnit = resolveLinkedUnit(row);
    const resolvedBId = row.buildingId || linkedUnit?.buildingId || "";
    setEditingFacility(row);
    setModalPropertyId(row.propertyId);
    setModalBuildingId(
      resolvedBId
        ? resolvedBId
        : row.unitId || linkedUnit?.id
          ? "UNASSIGNED"
          : "ALL"
    );
    setUnitId(row.unitId ?? linkedUnit?.id ?? "");
    setTypeCode(row.facilityTypeCode);
    setName(row.name);
    setCondition(row.condition);
    setDescription(row.description ?? "");
    setOpen(true);
  };

  const handleModalUnitChange = (nextUnitId: string) => {
    setUnitId(nextUnitId);
    if (!nextUnitId) return;
    const chosenUnit = modalUnits.find((u) => u.id === nextUnitId);
    if (chosenUnit) {
      setModalBuildingId(chosenUnit.buildingId || "UNASSIGNED");
    }
  };

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) {
      resetModalState();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!resolvedModalPropertyId) {
      setFormError("Pilih properti terlebih dahulu.");
      return;
    }
    if (!name.trim()) {
      setFormError("Nama fasilitas wajib diisi.");
      return;
    }

    const selectedUnit = unitId
      ? modalUnits.find((u) => u.id === unitId)
      : undefined;
    const selectedBuildingId =
      selectedUnit?.buildingId ||
      (modalBuildingId !== "ALL" && modalBuildingId !== "UNASSIGNED"
        ? modalBuildingId
        : null);

    try {
      setFormError(null);
      resetBanners();

      if (editingFacility) {
        await updateMutation.mutateAsync({
          id: editingFacility.id,
          payload: {
            buildingId: selectedBuildingId,
            unitId: unitId || null,
            facilityTypeCode: typeCode,
            name: name.trim(),
            condition,
            description: description.trim() || undefined,
          },
        });
      } else {
        await createMutation.mutateAsync({
          propertyId: resolvedModalPropertyId,
          buildingId: selectedBuildingId,
          unitId: unitId || null,
          facilityTypeCode: typeCode,
          name: name.trim(),
          condition,
          description: description.trim() || undefined,
        });
      }

      handleOpenChange(false);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Gagal menyimpan fasilitas.";
      setFormError(msg);
      setErrorBanner(msg);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingFacility || deleteMutation.isPending) return;
    try {
      resetBanners();
      await deleteMutation.mutateAsync(deletingFacility.id);
      setSuccessBanner(
        `Fasilitas "${deletingFacility.name}" dipindahkan ke Tempat Sampah (Trash).`
      );
      setDeletingFacility(null);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Gagal menghapus fasilitas."
      );
      setDeletingFacility(null);
    }
  };

  const handleRestoreFacility = async (row: FacilityItem) => {
    if (restoreMutation.isPending) return;
    resetBanners();
    setRestoringId(row.id);
    try {
      await restoreMutation.mutateAsync(row.id);
      setSuccessBanner(
        `Fasilitas "${row.name}" berhasil dipulihkan ke daftar fasilitas aktif.`
      );
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Gagal memulihkan fasilitas."
      );
    } finally {
      setRestoringId(null);
    }
  };

  const handleConfirmPermanentDelete = async () => {
    if (!permanentDeletingFacility || permanentDeleteMutation.isPending) return;
    const target = permanentDeletingFacility;
    try {
      resetBanners();
      await permanentDeleteMutation.mutateAsync(target.id);
      setSuccessBanner(
        `Fasilitas "${target.name}" berhasil dihapus secara permanen.`
      );
      setPermanentDeletingFacility(null);
    } catch (err) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : "Gagal menghapus fasilitas secara permanen."
      );
      setFailedPermanentTarget(target);
      setPermanentDeletingFacility(null);
    }
  };

  const columns: ColumnDef<FacilityItem>[] = [
    {
      key: "name",
      header: "Nama & Tipe Fasilitas",
      render: (row) => (
        <div>
          <p className="font-semibold">{row.name}</p>
          <p className="text-xs text-muted-foreground">
            {row.facilityTypeCode}
          </p>
        </div>
      ),
    },
    {
      key: "scope",
      header: "Cakupan Lokasi",
      render: (row) => {
        const linkedUnit = resolveLinkedUnit(row);
        const { buildingName } = resolveBuildingInfo(row, linkedUnit);
        const propName =
          propertyMap[row.propertyId] ?? `Property #${row.propertyId}`;
        return (
          <div className="space-y-1">
            {row.unitCode ? (
              <Badge variant="outline">Unit {row.unitCode}</Badge>
            ) : (
              <Badge variant="secondary">Fasilitas Umum</Badge>
            )}
            <p className="text-xs text-muted-foreground">
              {buildingName ? `${propName} · ${buildingName}` : propName}
            </p>
          </div>
        );
      },
    },
    {
      key: "condition",
      header: "Kondisi",
      render: (row) =>
        isTrashTab ? (
          <Badge variant="outline">{row.condition}</Badge>
        ) : (
          <select
            value={row.condition}
            disabled={updateConditionMutation.isPending}
            onChange={(e) => {
              resetBanners();
              updateConditionMutation.mutate(
                {
                  id: row.id,
                  condition: e.target.value as FacilityCondition,
                },
                {
                  onError: (err) => {
                    setErrorBanner(
                      err instanceof Error
                        ? err.message
                        : "Gagal memperbarui kondisi fasilitas."
                    );
                  },
                }
              );
            }}
            className="h-7 rounded-md border border-input bg-background px-2 text-xs disabled:opacity-50"
          >
            <option value="GOOD">GOOD</option>
            <option value="FAIR">FAIR</option>
            <option value="UNDER_REPAIR">UNDER_REPAIR</option>
            <option value="DAMAGED">DAMAGED</option>
          </select>
        ),
    },
    {
      key: "desc",
      header: "Keterangan",
      render: (row) => (
        <span className="text-xs text-muted-foreground">
          {row.description || "-"}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Aksi",
      render: (row) =>
        isTrashTab ? (
          <div className="inline-flex flex-wrap items-center gap-2 text-sm">
            <button
              type="button"
              onClick={() => {
                resetBanners();
                setInspectingFacility(row);
              }}
              className="inline-flex items-center gap-1 font-medium text-[#475569] hover:text-[#0F172A] hover:underline"
            >
              <GitBranch className="h-3.5 w-3.5" />
              Item Terkait
            </button>
            <span className="text-[#CBD5E1]">·</span>
            <button
              type="button"
              onClick={() => void handleRestoreFacility(row)}
              disabled={restoreMutation.isPending}
              className="inline-flex items-center gap-1 font-medium text-[#166534] hover:underline disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {restoringId === row.id ? "Memulihkan..." : "Pulihkan"}
            </button>
            <span className="text-[#CBD5E1]">·</span>
            <button
              type="button"
              onClick={() => {
                resetBanners();
                setPermanentDeletingFacility(row);
              }}
              disabled={permanentDeleteMutation.isPending}
              className="inline-flex items-center gap-1 font-medium text-[#DC2626] hover:underline disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Hapus Permanen
            </button>
          </div>
        ) : (
          <div className="inline-flex items-center gap-2 text-sm whitespace-nowrap">
            <button
              type="button"
              onClick={() => handleOpenEditModal(row)}
              disabled={isSubmitting || deleteMutation.isPending}
              className="font-medium text-[#166534] hover:underline disabled:opacity-50"
            >
              Edit
            </button>
            {canDeleteFacility && (
              <>
                <span className="text-[#CBD5E1]">·</span>
                <button
                  type="button"
                  onClick={() => {
                    resetBanners();
                    setDeletingFacility(row);
                  }}
                  disabled={deleteMutation.isPending}
                  className="font-medium text-[#DC2626] hover:underline disabled:opacity-50"
                >
                  Delete
                </button>
              </>
            )}
          </div>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Facilities Management
          </h1>
          <p className="text-sm text-muted-foreground">
            Inventaris fasilitas umum bersama maupun fasilitas khusus unit
            kamar.
          </p>
        </div>
        <Button
          onClick={handleOpenCreateModal}
          className="h-10 self-start rounded-lg bg-[#166534] px-4 text-sm font-semibold text-[#FFFFFF] hover:bg-[#15803D] sm:self-auto"
        >
          <Plus className="mr-1.5 h-4 w-4" />
          Catat Fasilitas
        </Button>
      </div>

      {errorBanner && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <span>{errorBanner}</span>
          {failedPermanentTarget && (
            <button
              type="button"
              onClick={() => {
                setInspectingFacility(failedPermanentTarget);
                setFailedPermanentTarget(null);
              }}
              className="font-semibold underline hover:opacity-80"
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

      {/* Tab Switcher: Aktif vs Tempat Sampah (Trash) */}
      {canDeleteFacility && (
        <div className="flex flex-wrap items-center gap-2 border-b border-[#E2E8F0] pb-3">
          <button
            type="button"
            onClick={() => {
              setActiveTab("ACTIVE");
              resetBanners();
            }}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${!isTrashTab
              ? "bg-[#166534] text-[#FFFFFF]"
              : "bg-[#F1F5F9] text-[#475569] hover:bg-[#E2E8F0]"
              }`}
          >
            <Building2 className="h-4 w-4" />
            Fasilitas Aktif
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${!isTrashTab
                ? "bg-white/20 text-white"
                : "bg-white text-[#475569]"
                }`}
            >
              {allFacilities.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab("TRASH");
              resetBanners();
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
                : allDeletedFacilities.length > 0
                  ? "bg-[#FEE2E2] text-[#DC2626]"
                  : "bg-white text-[#475569]"
                }`}
            >
              {allDeletedFacilities.length}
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
                ? "Cari fasilitas di Tempat Sampah..."
                : "Search facility, room, building..."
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
              value={propertyFilter}
              onChange={(e) => {
                setPropertyFilter(e.target.value);
                setBuildingFilter("ALL");
                setUnitFilter("ALL");
              }}
              className="h-10 w-full cursor-pointer appearance-none rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] pr-9 pl-3.5 text-sm text-[#0F172A] outline-none focus:border-[#166534] lg:w-48"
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
              value={buildingFilter}
              onChange={(e) => {
                setBuildingFilter(e.target.value);
                setUnitFilter("ALL");
              }}
              className="h-10 w-full cursor-pointer appearance-none rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] pr-9 pl-3.5 text-sm text-[#0F172A] outline-none focus:border-[#166534] lg:w-48"
            >
              <option value="ALL">All buildings</option>
              {filterBuildings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.buildingCode})
                </option>
              ))}
              {hasUnassignedFilterItems && (
                <option value="UNASSIGNED">Tanpa Gedung</option>
              )}
            </select>
            <ChevronDown
              size={15}
              className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[#64748B]"
            />
          </div>

          <div className="relative">
            <select
              aria-label="Filter ruangan"
              value={unitFilter}
              onChange={(e) => {
                const nextUnitId = e.target.value;
                setUnitFilter(nextUnitId);
                if (nextUnitId !== "ALL" && nextUnitId !== "COMMON") {
                  const chosen = unitMapById[nextUnitId];
                  if (chosen) {
                    setBuildingFilter(chosen.buildingId || "UNASSIGNED");
                  }
                }
              }}
              className="h-10 w-full cursor-pointer appearance-none rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] pr-9 pl-3.5 text-sm text-[#0F172A] outline-none focus:border-[#166534] lg:w-52"
            >
              <option value="ALL">All rooms</option>
              <option value="COMMON">Fasilitas Umum (Tanpa Unit)</option>
              {availableUnitOptions.map((u) => (
                <option key={u.id} value={u.id}>
                  Unit {u.unitCode}
                  {buildingFilter === "ALL" && u.buildingName
                    ? ` (${u.buildingName})`
                    : ""}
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
              aria-label="Filter kondisi fasilitas"
              value={conditionFilter}
              onChange={(e) =>
                setConditionFilter(e.target.value as "ALL" | FacilityCondition)
              }
              className="h-10 w-full cursor-pointer appearance-none rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] pr-9 pl-3.5 text-sm text-[#0F172A] outline-none focus:border-[#166534] lg:w-44"
            >
              <option value="ALL">All conditions</option>
              <option value="GOOD">GOOD</option>
              <option value="FAIR">FAIR</option>
              <option value="UNDER_REPAIR">UNDER_REPAIR</option>
              <option value="DAMAGED">DAMAGED</option>
            </select>
            <ChevronDown
              size={15}
              className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[#64748B]"
            />
          </div>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={filteredFacilities}
        keyExtractor={(row) => row.id}
        isLoading={isLoading}
        emptyMessage={
          isTrashTab
            ? "Tempat Sampah kosong. Tidak ada fasilitas yang dihapus."
            : "Tidak ada data fasilitas yang sesuai dengan filter."
        }
      />

      {/* Create / Edit Facility Modal */}
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingFacility
                ? `Edit Fasilitas: ${editingFacility.name}`
                : "Catat Fasilitas Baru"}
            </DialogTitle>
            <DialogDescription>
              {editingFacility
                ? "Perbarui informasi, lokasi gedung/unit kamar, atau kondisi fasilitas."
                : "Pilih Properti dan Gedung, lalu pilih kamar atau kosongkan unit kamar untuk mencatat Fasilitas Umum pada gedung/properti tersebut."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-3.5">
            {formError && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {formError}
              </div>
            )}

            <div className="space-y-1">
              <Label htmlFor="facility-property">Properti</Label>
              <select
                id="facility-property"
                value={resolvedModalPropertyId}
                disabled={Boolean(editingFacility) || isSubmitting}
                onChange={(e) => {
                  setModalPropertyId(e.target.value);
                  setModalBuildingId("ALL");
                  setUnitId("");
                }}
                className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-60"
                required
              >
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.propertyCode})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="facility-building">
                Gedung / Blok (Opsional)
              </Label>
              <select
                id="facility-building"
                value={modalBuildingId}
                disabled={isModalBuildingsLoading || isSubmitting}
                onChange={(e) => {
                  setModalBuildingId(e.target.value);
                  setUnitId("");
                }}
                className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-60"
              >
                <option value="ALL">
                  {isModalBuildingsLoading
                    ? "Memuat gedung..."
                    : "-- Semua / Tanpa Gedung Spesifik --"}
                </option>
                {modalBuildings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.buildingCode} — {b.name}
                  </option>
                ))}
                {hasUnassignedModalUnits && (
                  <option value="UNASSIGNED">
                    Tanpa Gedung (Langsung Properti)
                  </option>
                )}
              </select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="facility-unit">
                Lokasi Unit Kamar (Opsional)
              </Label>
              <select
                id="facility-unit"
                value={unitId}
                disabled={isModalUnitsLoading || isSubmitting}
                onChange={(e) => handleModalUnitChange(e.target.value)}
                className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-60"
              >
                <option value="">
                  {isModalUnitsLoading
                    ? "Memuat unit kamar..."
                    : "-- Fasilitas Umum (Tanpa Unit) --"}
                </option>
                {filteredModalUnits.map((u) => (
                  <option key={u.id} value={u.id}>
                    Unit {u.unitCode}
                    {modalBuildingId === "ALL"
                      ? ` (${u.buildingName ?? "Tanpa Gedung"})`
                      : ""}
                  </option>
                ))}
              </select>
              {!isModalUnitsLoading &&
                modalBuildingId !== "ALL" &&
                filteredModalUnits.length === 0 && (
                  <p className="text-xs text-muted-foreground">
                    Belum ada unit kamar pada gedung ini. Fasilitas akan dicatat
                    sebagai Fasilitas Umum di gedung terpilih.
                  </p>
                )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Tipe Fasilitas</Label>
                <select
                  value={typeCode}
                  disabled={isSubmitting}
                  onChange={(e) => setTypeCode(e.target.value)}
                  className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm disabled:opacity-60"
                >
                  {facilityTypes.length > 0 ? (
                    facilityTypes.map((ft) => (
                      <option key={ft.id} value={ft.typeCode}>
                        {ft.typeName} ({ft.typeCode})
                      </option>
                    ))
                  ) : (
                    <>
                      <option value="FURNITURE">Furnitur (FURNITURE)</option>
                      <option value="COOLING">
                        Pendingin Ruangan (COOLING)
                      </option>
                      <option value="INTERNET">
                        Internet & Wi-Fi (INTERNET)
                      </option>
                      <option value="SANITATION">Sanitasi (SANITATION)</option>
                      <option value="SECURITY">Keamanan (SECURITY)</option>
                    </>
                  )}
                </select>
              </div>
              <div className="space-y-1">
                <Label>{editingFacility ? "Kondisi" : "Kondisi Awal"}</Label>
                <select
                  value={condition}
                  disabled={isSubmitting}
                  onChange={(e) =>
                    setCondition(e.target.value as FacilityCondition)
                  }
                  className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm disabled:opacity-60"
                >
                  <option value="GOOD">GOOD</option>
                  <option value="FAIR">FAIR</option>
                  <option value="UNDER_REPAIR">UNDER_REPAIR</option>
                  <option value="DAMAGED">DAMAGED</option>
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <Label>Nama Fasilitas</Label>
              <Input
                value={name}
                disabled={isSubmitting}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Water Heater / Wi-Fi Router"
                required
              />
            </div>

            <div className="space-y-1">
              <Label>Deskripsi</Label>
              <Input
                value={description}
                disabled={isSubmitting}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleOpenChange(false)}
                disabled={isSubmitting}
              >
                Batal
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting
                  ? "Menyimpan..."
                  : editingFacility
                    ? "Simpan Perubahan"
                    : "Simpan Fasilitas"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Soft-Delete Facility Confirmation Dialog */}
      <AlertDialog
        open={Boolean(deletingFacility)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !deleteMutation.isPending) {
            setDeletingFacility(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Pindahkan Fasilitas {deletingFacility?.name} ke Tempat Sampah?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Fasilitas ini akan dipindahkan ke Tempat Sampah (Trash) dan dapat
              dipulihkan sewaktu-waktu.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMutation.isPending}>
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={handleConfirmDelete}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending
                ? "Memindahkan..."
                : "Ya, Pindahkan ke Trash"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Permanent-Delete Facility Confirmation Dialog */}
      <AlertDialog
        open={Boolean(permanentDeletingFacility)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !permanentDeleteMutation.isPending) {
            setPermanentDeletingFacility(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Hapus Permanen Fasilitas {permanentDeletingFacility?.name}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Tindakan ini tidak dapat dibatalkan. Fasilitas ini akan dihapus
              permanen dari database. (Ditolak otomatis jika fasilitas memiliki
              riwayat tiket pemeliharaan / Maintenance.)
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={permanentDeleteMutation.isPending}>
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={handleConfirmPermanentDelete}
              disabled={permanentDeleteMutation.isPending}
            >
              {permanentDeleteMutation.isPending
                ? "Menghapus Permanen..."
                : "Ya, Hapus Permanen"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Trash Dependencies Inspector Dialog */}
      <TrashDependenciesDialog
        open={Boolean(inspectingFacility)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setInspectingFacility(null);
        }}
        entityType="FACILITY"
        entityId={inspectingFacility?.id ?? null}
        entityName={inspectingFacility?.name}
        onDeleted={() => {
          if (inspectingFacility) {
            setSuccessBanner(
              `Fasilitas "${inspectingFacility.name}" berhasil dihapus secara permanen.`
            );
          }
          setFailedPermanentTarget(null);
          setInspectingFacility(null);
        }}
      />
    </div>
  );
}