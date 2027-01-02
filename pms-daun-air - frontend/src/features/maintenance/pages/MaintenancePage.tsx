import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, History, Plus, Trash2 } from "lucide-react";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
import { DataTable, type ColumnDef } from "@/components/ui/DataTable";
import apiClient, { unwrapApiData, unwrapApiList } from "@/lib/axios";
import { formatDateID, formatDateTimeID } from "@/lib/date";
import { useAuthStore } from "@/stores/auth-store";
import type { ApiSuccess } from "@/types/api";
import { useFacilities } from "@/features/facilities/hooks/useFacilities";
import type { FacilityItem } from "@/features/facilities/types/facility.types";
import {
  createStaffRequest,
  type StaffRequestItem,
} from "@/features/staff-requests/api/staff-request.api";
import {
  DeleteStaffRequestDialog,
  StaffRequestStatusCell,
} from "@/features/staff-requests/components/StaffRequestStatusCell";
import {
  parseStaffRequestPayload,
  useStaffModuleRequests,
} from "@/features/staff-requests/hooks/useStaffModuleRequests";
import {
  useMaintenanceMutations,
  useMaintenancePaginated,
} from "../hooks/useMaintenance";
import type {
  MaintenanceRequestItem,
  MaintenanceStatus,
} from "../types/maintenance.types";

type MaintenanceTableRow = MaintenanceRequestItem & {
  _requestMeta?: {
    variant: "CREATE_PENDING" | "CREATE_REJECTED" | "TARGET_PENDING";
    request: StaffRequestItem;
  };
};

interface PropertyOption {
  id: string;
  propertyCode?: string;
  propertyName?: string;
  name?: string;
}

interface BuildingOption {
  id: string;
  buildingCode?: string;
  buildingName?: string;
  name?: string;
}

interface UnitOption {
  id: string;
  buildingId?: string | number | null;
  unitCode: string;
  unitName?: string;
  name?: string;
}

type FacilityWithRefs = FacilityItem & {
  unitId?: string | number | null;
  buildingId?: string | number | null;
};

function normalizeRefId(val?: string | number | null): string {
  const s = String(val ?? "").trim();
  return !s || s === "0" ? "" : s;
}

function isDeletableMaintenanceStatus(status?: string): boolean {
  const upper = (status ?? "").trim().toUpperCase();
  return upper === "RESOLVED" || upper === "CLOSED" || upper === "CANCELLED";
}

function isCancelledMaintenanceStatus(status?: string): boolean {
  return (status ?? "").trim().toUpperCase() === "CANCELLED";
}

function buildSyntheticMaintenanceRow(
  req: StaffRequestItem,
  variant: "CREATE_PENDING" | "CREATE_REJECTED",
  facilities: FacilityItem[]
): MaintenanceTableRow {
  const p = parseStaffRequestPayload<Record<string, unknown>>(req.payloadJson);
  const facId = String(p.facilityId ?? "");
  const matchedFac = facilities.find((f) => f.id === facId);

  return {
    id: `sr-${req.id}`,
    requestNumber:
      variant === "CREATE_PENDING" ? "PENGAJUAN BARU" : "PENGAJUAN DITOLAK",
    propertyId: req.propertyId,
    facilityId: facId,
    facilityName: matchedFac?.name ?? "Fasilitas Properti",
    unitCode: matchedFac?.unitCode ?? null,
    title: String(p.title ?? p.description ?? req.summary),
    status: "SUBMITTED",
    reportedDate: req.createdDate,
    history: [],
    _requestMeta: { variant, request: req },
  };
}

export default function MaintenancePage() {
  const queryClient = useQueryClient();
  const isAdmin = useAuthStore((state) => state.hasRole(["ADMIN"]));
  const user = useAuthStore((state) => state.user);
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  const targetPropertyId =
    !isAdmin && user?.assignedPropertyId
      ? String(user.assignedPropertyId)
      : activePropertyId;

  const {
    isStaff,
    isRequestsLoading,
    pendingCreateRequests,
    rejectedCreateRequests,
    pendingTargetRequests,
    deletingRequest,
    setDeletingRequest,
    confirmDeleteRequest,
    isDeletingRequest,
    deleteError,
    clearDeleteError,
  } = useStaffModuleRequests("MAINTENANCE");

  const [propertyFilter, setPropertyFilter] = useState<string>("ALL");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const { data: maintenancePage, isLoading } = useMaintenancePaginated({
    propertyId: isAdmin ? propertyFilter : targetPropertyId,
    page,
    limit,
  });
  const requests = useMemo(
    () => maintenancePage?.items ?? [],
    [maintenancePage]
  );
  const { createMutation, statusMutation } = useMaintenanceMutations();

  const cancelMaintenanceMutation = useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
      await apiClient.post(`/maintenances/${id}/cancel`, { reason });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["maintenance"] });
      void queryClient.invalidateQueries({ queryKey: ["facilities"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["trash-dependencies"] });
    },
  });

  const deleteMaintenanceMutation = useMutation({
    mutationFn: async (requestId: string) => {
      await apiClient.delete(`/maintenance/${requestId}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["maintenance"] });
      void queryClient.invalidateQueries({ queryKey: ["facilities"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["trash-dependencies"] });
    },
  });

  const { data: properties = [] } = useQuery<PropertyOption[]>({
    queryKey: ["properties"],
    queryFn: async () => {
      const res = await apiClient.get<ApiSuccess<unknown>>("/properties", {
        params: { limit: 100 },
      });
      return unwrapApiList<PropertyOption>(unwrapApiData(res));
    },
    enabled: isAdmin,
    staleTime: 60 * 1000,
  });

  const propertyMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of properties) {
      map[String(p.id)] = p.propertyName || p.name || `Properti #${p.id}`;
    }
    return map;
  }, [properties]);

  const [createOpen, setOpenCreate] = useState(false);
  const [selectedPropertyId, setSelectedPropertyId] =
    useState(targetPropertyId);
  const [selectedBuildingId, setSelectedBuildingId] = useState("ALL");
  const [selectedUnitId, setSelectedUnitId] = useState("ALL");
  const [facilityId, setFacilityId] = useState("");
  const [title, setTitle] = useState("");
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [requestNotice, setRequestNotice] = useState<string | null>(null);
  const [isSubmittingRequest, setIsSubmittingRequest] = useState(false);
  const [historyItem, setHistoryItem] =
    useState<MaintenanceRequestItem | null>(null);
  const [deletingTicket, setDeletingTicket] =
    useState<MaintenanceRequestItem | null>(null);

  const [cancellingTicket, setCancellingTicket] =
    useState<MaintenanceRequestItem | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelModalError, setCancelModalError] = useState<string | null>(null);

  const formPropertyId = isAdmin
    ? selectedPropertyId ||
    (properties[0]?.id ? String(properties[0].id) : activePropertyId)
    : targetPropertyId;

  const { data: facilities = [] } = useFacilities(formPropertyId);

  const { data: buildings = [], isFetching: isBuildingsFetching } = useQuery<
    BuildingOption[]
  >({
    queryKey: ["buildings", formPropertyId],
    queryFn: async () => {
      const res = await apiClient.get<ApiSuccess<unknown>>(
        `/properties/${formPropertyId}/buildings`,
        { params: { limit: 100 } }
      );
      return unwrapApiList<BuildingOption>(unwrapApiData(res));
    },
    enabled: Boolean(formPropertyId),
    staleTime: 0,
    refetchOnMount: "always",
  });

  const { data: units = [], isFetching: isUnitsFetching } = useQuery<
    UnitOption[]
  >({
    queryKey: ["units", formPropertyId],
    queryFn: async () => {
      const res = await apiClient.get<ApiSuccess<unknown>>(
        `/properties/${formPropertyId}/units`,
        { params: { limit: 100 } }
      );
      return unwrapApiList<UnitOption>(unwrapApiData(res));
    },
    enabled: Boolean(formPropertyId),
    staleTime: 0,
    refetchOnMount: "always",
  });

  const activeBuildingIds = useMemo(
    () => new Set(buildings.map((b) => normalizeRefId(b.id)).filter(Boolean)),
    [buildings]
  );

  // Peta bantu untuk mencocokkan fasilitas ke unit & gedung
  const unitLookup = useMemo(() => {
    const byId = new Map<string, UnitOption>();
    const byCode = new Map<string, UnitOption>();
    for (const u of units) {
      byId.set(normalizeRefId(u.id), u);
      if (u.unitCode) {
        byCode.set(u.unitCode.trim().toLowerCase(), u);
      }
    }
    return { byId, byCode };
  }, [units]);

  const enrichedFacilities = useMemo(() => {
    return facilities.map((raw) => {
      const f = raw as FacilityWithRefs;
      const rawUnitId = normalizeRefId(f.unitId);
      const matchedUnit =
        (rawUnitId ? unitLookup.byId.get(rawUnitId) : undefined) ??
        (f.unitCode
          ? unitLookup.byCode.get(f.unitCode.trim().toLowerCase())
          : undefined);
      const resolvedUnitId =
        rawUnitId || (matchedUnit ? normalizeRefId(matchedUnit.id) : "");
      const rawBuildingId =
        normalizeRefId(f.buildingId) || normalizeRefId(matchedUnit?.buildingId);
      const resolvedBuildingId =
        rawBuildingId && activeBuildingIds.has(rawBuildingId)
          ? rawBuildingId
          : "";
      return {
        facility: raw,
        unitId: resolvedUnitId,
        buildingId: resolvedBuildingId,
        isGeneral: !resolvedUnitId && !raw.unitCode,
      };
    });
  }, [facilities, unitLookup, activeBuildingIds]);

  const hasUnassignedLocation = useMemo(
    () =>
      units.some((u) => {
        const bId = normalizeRefId(u.buildingId);
        return !bId || !activeBuildingIds.has(bId);
      }) || enrichedFacilities.some((item) => !item.buildingId),
    [units, activeBuildingIds, enrichedFacilities]
  );

  const filteredUnits = useMemo(() => {
    if (selectedBuildingId === "ALL") return units;
    if (selectedBuildingId === "NONE") {
      return units.filter((u) => {
        const bId = normalizeRefId(u.buildingId);
        return !bId || !activeBuildingIds.has(bId);
      });
    }
    return units.filter(
      (u) => normalizeRefId(u.buildingId) === selectedBuildingId
    );
  }, [units, selectedBuildingId, activeBuildingIds]);

  const filteredFacilities = useMemo(() => {
    return enrichedFacilities.filter((item) => {
      if (selectedUnitId === "GENERAL") {
        return item.isGeneral;
      }
      if (selectedUnitId !== "ALL") {
        return item.unitId === selectedUnitId;
      }
      if (selectedBuildingId === "NONE") {
        return !item.buildingId;
      }
      if (selectedBuildingId !== "ALL") {
        return item.buildingId === selectedBuildingId;
      }
      return true;
    });
  }, [enrichedFacilities, selectedBuildingId, selectedUnitId]);

  const displayRequests = useMemo<MaintenanceTableRow[]>(() => {
    if (!isStaff) return requests;

    const pendingRows =
      page === 1
        ? pendingCreateRequests.map((req) =>
          buildSyntheticMaintenanceRow(req, "CREATE_PENDING", facilities)
        )
        : [];
    const rejectedRows =
      page === 1
        ? rejectedCreateRequests.map((req) =>
          buildSyntheticMaintenanceRow(req, "CREATE_REJECTED", facilities)
        )
        : [];
    const mappedExisting = requests.map<MaintenanceTableRow>((row) => {
      const matched = pendingTargetRequests.find((r) => {
        const p = parseStaffRequestPayload<Record<string, unknown>>(
          r.payloadJson
        );
        return (
          String(r.targetEntityId ?? "") === row.id ||
          String(p.requestId ?? "") === row.id ||
          String(p.id ?? "") === row.id
        );
      });
      if (!matched) return row;
      return {
        ...row,
        _requestMeta: {
          variant: "TARGET_PENDING",
          request: matched,
        },
      };
    });

    return [...pendingRows, ...rejectedRows, ...mappedExisting];
  }, [
    isStaff,
    page,
    requests,
    facilities,
    pendingCreateRequests,
    rejectedCreateRequests,
    pendingTargetRequests,
  ]);

  const resetCreateForm = () => {
    const defaultPropId =
      isAdmin && properties.length > 0
        ? propertyFilter !== "ALL"
          ? propertyFilter
          : properties.some((p) => String(p.id) === String(activePropertyId))
            ? String(activePropertyId)
            : String(properties[0].id)
        : targetPropertyId;
    setSelectedPropertyId(defaultPropId);
    setSelectedBuildingId("ALL");
    setSelectedUnitId("ALL");
    setFacilityId("");
    setTitle("");
  };

  const handleOpenCreateChange = (nextOpen: boolean) => {
    setOpenCreate(nextOpen);
    if (nextOpen) {
      void queryClient.invalidateQueries({ queryKey: ["buildings"] });
      void queryClient.invalidateQueries({ queryKey: ["units"] });
      void queryClient.invalidateQueries({ queryKey: ["facilities"] });
    } else {
      resetCreateForm();
    }
  };

  const handleCancelModalChange = (nextOpen: boolean) => {
    if (!nextOpen && cancelMaintenanceMutation.isPending) return;
    if (!nextOpen) {
      setCancellingTicket(null);
      setCancelReason("");
      setCancelModalError(null);
    }
  };

  const handlePropertyChange = (nextPropertyId: string) => {
    setSelectedPropertyId(nextPropertyId);
    setSelectedBuildingId("ALL");
    setSelectedUnitId("ALL");
    setFacilityId("");
  };

  const handleBuildingChange = (nextBuildingId: string) => {
    setSelectedBuildingId(nextBuildingId);
    setSelectedUnitId("ALL");
    setFacilityId("");
  };

  const handleUnitChange = (nextUnitId: string) => {
    setSelectedUnitId(nextUnitId);
    setFacilityId("");
  };

  const activeHistoryItem = historyItem
    ? requests.find((r) => r.id === historyItem.id) ?? historyItem
    : null;

  const isCreating = createMutation.isPending || isSubmittingRequest;
  const isUpdatingStatus = statusMutation.isPending || isSubmittingRequest;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreating || !formPropertyId || !facilityId || !title.trim()) return;
    try {
      setErrorBanner(null);
      clearDeleteError();
      setRequestNotice(null);

      if (!isAdmin) {
        setIsSubmittingRequest(true);
        const selectedEntry = enrichedFacilities.find(
          (item) => item.facility.id === facilityId
        );
        const selectedFac = selectedEntry?.facility;
        const resolvedUnitId =
          selectedEntry?.unitId ||
          (selectedUnitId !== "ALL" && selectedUnitId !== "GENERAL"
            ? selectedUnitId
            : "");
        const facLabel = selectedFac
          ? `${selectedFac.name}${selectedFac.unitCode ? ` (Unit ${selectedFac.unitCode})` : ""}`
          : "Fasilitas";
        await createStaffRequest({
          propertyId: targetPropertyId,
          entityType: "MAINTENANCE",
          actionType: "CREATE",
          summary: `Pengajuan maintenance ${facLabel} - ${title.trim()}`,
          payload: {
            propertyId: targetPropertyId,
            facilityId,
            ...(resolvedUnitId ? { unitId: resolvedUnitId } : {}),
            title: title.trim(),
            description: title.trim(),
          },
        });
        await queryClient.invalidateQueries({ queryKey: ["staff-requests"] });
        setRequestNotice(
          "Pengajuan tiket pemeliharaan berhasil dikirim ke Admin (PENDING)."
        );
        handleOpenCreateChange(false);
        return;
      }

      await createMutation.mutateAsync({
        propertyId: formPropertyId,
        facilityId,
        title: title.trim(),
      });
      handleOpenCreateChange(false);
    } catch (err) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : "Gagal membuat tiket pemeliharaan."
      );
    } finally {
      setIsSubmittingRequest(false);
    }
  };

  const handleTransitionStatus = async (
    row: MaintenanceRequestItem,
    nextStatus: MaintenanceStatus,
    note: string
  ) => {
    if (isUpdatingStatus) return;
    try {
      setErrorBanner(null);
      clearDeleteError();
      setRequestNotice(null);

      if (!isAdmin) {
        setIsSubmittingRequest(true);
        await createStaffRequest({
          propertyId: row.propertyId || targetPropertyId,
          entityType: "MAINTENANCE",
          actionType: nextStatus === "RESOLVED" ? "RESOLVE" : "UPDATE",
          targetEntityId: row.id,
          summary: `Pengajuan pembaruan maintenance ${row.requestNumber} menjadi ${nextStatus}`,
          payload: {
            requestId: row.id,
            status: nextStatus,
            note,
          },
        });
        await queryClient.invalidateQueries({ queryKey: ["staff-requests"] });
        setRequestNotice(
          `Pengajuan perubahan status ${row.requestNumber} ke ${nextStatus} berhasil dikirim ke Admin (PENDING).`
        );
        return;
      }

      await statusMutation.mutateAsync({
        id: row.id,
        nextStatus,
        note,
      });
    } catch (err) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : "Gagal memperbarui status pemeliharaan."
      );
    } finally {
      setIsSubmittingRequest(false);
    }
  };

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancellingTicket || cancelMaintenanceMutation.isPending) return;

    const cleanReason = cancelReason.trim();
    if (cleanReason.length < 3) {
      setCancelModalError("Alasan pembatalan wajib diisi minimal 3 karakter.");
      return;
    }

    try {
      setCancelModalError(null);
      setErrorBanner(null);
      setRequestNotice(null);
      await cancelMaintenanceMutation.mutateAsync({
        id: cancellingTicket.id,
        reason: cleanReason,
      });
      setRequestNotice(
        `Tiket pemeliharaan ${cancellingTicket.requestNumber} berhasil dibatalkan (CANCELLED).`
      );
      setCancellingTicket(null);
      setCancelReason("");
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Gagal membatalkan tiket pemeliharaan.";
      setCancelModalError(msg);
      setErrorBanner(msg);
    }
  };

  const columns: ColumnDef<MaintenanceTableRow>[] = [
    {
      key: "number",
      header: "Tiket & Fasilitas",
      render: (row) => {
        const propLabel = row.propertyName || propertyMap[row.propertyId];
        return (
          <div>
            <p className="font-semibold">{row.requestNumber}</p>
            <p className="text-xs text-muted-foreground">
              {row.facilityName}{" "}
              {row.unitCode ? `(Unit ${row.unitCode})` : "(Umum)"}
              {isAdmin && propLabel ? ` • ${propLabel}` : ""}
            </p>
          </div>
        );
      },
    },
    {
      key: "title",
      header: "Pekerjaan Pemeliharaan",
      render: (row) => (
        <div>
          <p
            className={
              isCancelledMaintenanceStatus(row.status)
                ? "font-medium text-muted-foreground line-through"
                : "font-medium"
            }
          >
            {row.title}
          </p>
          <p className="text-xs text-muted-foreground">
            Dilaporkan: {formatDateID(row.reportedDate)}
            {row.completedDate
              ? ` · Selesai: ${formatDateID(row.completedDate)}`
              : ""}
          </p>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "actions",
      header: "Transisi & Riwayat",
      className: "text-right",
      render: (row) => {
        if (
          row._requestMeta?.variant === "CREATE_PENDING" ||
          row._requestMeta?.variant === "CREATE_REJECTED"
        ) {
          return <span className="text-xs text-muted-foreground">-</span>;
        }

        const hasTargetPending = row._requestMeta?.variant === "TARGET_PENDING";
        const isActiveTicket =
          row.status === "SUBMITTED" || row.status === "IN_PROGRESS";

        return (
          <div className="flex flex-wrap justify-end gap-1.5">
            {hasTargetPending ? (
              <Button size="sm" variant="outline" disabled>
                Menunggu Review
              </Button>
            ) : (
              <>
                {row.status === "SUBMITTED" && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isUpdatingStatus}
                    onClick={() =>
                      void handleTransitionStatus(
                        row,
                        "IN_PROGRESS",
                        "Pengerjaan teknis dimulai"
                      )
                    }
                  >
                    {isAdmin ? "Mulai (IN_PROGRESS)" : "Ajukan Mulai"}
                  </Button>
                )}
                {row.status === "IN_PROGRESS" && (
                  <Button
                    size="sm"
                    disabled={isUpdatingStatus}
                    onClick={() =>
                      void handleTransitionStatus(
                        row,
                        "RESOLVED",
                        "Perbaikan selesai diverifikasi"
                      )
                    }
                  >
                    {isAdmin ? "Selesai (RESOLVED)" : "Ajukan Selesai"}
                  </Button>
                )}
                {isAdmin && isActiveTicket && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    disabled={isUpdatingStatus || cancelMaintenanceMutation.isPending}
                    onClick={() => {
                      setErrorBanner(null);
                      setRequestNotice(null);
                      setCancelModalError(null);
                      setCancelReason("");
                      setCancellingTicket(row);
                    }}
                  >
                    <Ban className="mr-1.5 h-3.5 w-3.5" />
                    Batalkan
                  </Button>
                )}
              </>
            )}
            <Button
              size="icon-sm"
              variant="outline"
              onClick={() => setHistoryItem(row)}
              title="Linimasa Riwayat Status"
            >
              <History className="h-3.5 w-3.5" />
            </Button>
            {isAdmin && isDeletableMaintenanceStatus(row.status) && (
              <Button
                size="sm"
                variant="outline"
                className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                disabled={deleteMaintenanceMutation.isPending}
                onClick={() => {
                  setErrorBanner(null);
                  setRequestNotice(null);
                  setDeletingTicket(row);
                }}
              >
                <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                Hapus
              </Button>
            )}
          </div>
        );
      },
    },
    ...(isStaff
      ? [
        {
          key: "requestStatus",
          header: "Status Request",
          className: "text-right",
          render: (row: MaintenanceTableRow) =>
            row._requestMeta ? (
              <StaffRequestStatusCell
                variant={row._requestMeta.variant}
                request={row._requestMeta.request}
                onDelete={(req) => {
                  clearDeleteError();
                  setDeletingRequest(req);
                }}
                isDeleting={isDeletingRequest}
              />
            ) : (
              <StaffRequestStatusCell variant="APPROVED" />
            ),
        },
      ]
      : []),
  ];

  const activeError = errorBanner || deleteError;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Maintenance Requests
          </h1>
          <p className="text-sm text-muted-foreground">
            Tiket pemeliharaan fasilitas & audit linimasa perubahan status.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {isAdmin && (
            <select
              aria-label="Filter properti pemeliharaan"
              value={propertyFilter}
              onChange={(e) => {
                setPropertyFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-lg border border-input bg-background px-3 text-sm"
            >
              <option value="ALL">Semua Properti</option>
              {properties.map((p) => {
                const label = p.propertyName || p.name || `Properti #${p.id}`;
                return (
                  <option key={p.id} value={String(p.id)}>
                    {label}
                  </option>
                );
              })}
            </select>
          )}

          <Button
            onClick={() => {
              setErrorBanner(null);
              clearDeleteError();
              setRequestNotice(null);
              resetCreateForm();
              handleOpenCreateChange(true);
            }}
          >
            <Plus className="mr-1.5 h-4 w-4" />
            {isAdmin ? "Buat Tiket Pemeliharaan" : "Ajukan Tiket Pemeliharaan"}
          </Button>
        </div>
      </div>

      {activeError && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {activeError}
        </div>
      )}

      {requestNotice && (
        <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {requestNotice}
        </div>
      )}

      <DataTable
        columns={columns}
        data={displayRequests}
        keyExtractor={(row) => row.id}
        isLoading={isLoading || isRequestsLoading}
        rowClassName={(row) => {
          if (
            row._requestMeta?.variant === "CREATE_PENDING" ||
            row._requestMeta?.variant === "TARGET_PENDING"
          ) {
            return "bg-amber-50/40";
          }
          if (isCancelledMaintenanceStatus(row.status)) {
            return "bg-slate-50/70 opacity-75";
          }
          return undefined;
        }}
        emptyMessage="Belum ada permintaan pemeliharaan."
        pagination={{
          page: maintenancePage?.page ?? page,
          limit: maintenancePage?.limit ?? limit,
          total: maintenancePage?.total ?? requests.length,
          onPageChange: setPage,
          onLimitChange: (nextLimit) => {
            setLimit(nextLimit);
            setPage(1);
          },
        }}
      />

      {/* Modal Buat / Ajukan Tiket */}
      <Dialog open={createOpen} onOpenChange={handleOpenCreateChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {isAdmin
                ? "Buat Tiket Pemeliharaan"
                : "Ajukan Tiket Pemeliharaan"}
            </DialogTitle>
            <DialogDescription>
              {isAdmin
                ? "Pilih properti, gedung, ruangan, lalu fasilitas terkait. Status awal otomatis SUBMITTED."
                : "Pilih gedung, ruangan, lalu fasilitas terkait. Pengajuan akan dikirim ke Admin untuk disetujui."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-3.5">
            {isAdmin && (
              <div className="space-y-1">
                <Label htmlFor="maint-property">Properti</Label>
                <select
                  id="maint-property"
                  value={formPropertyId}
                  onChange={(e) => handlePropertyChange(e.target.value)}
                  className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm"
                  required
                >
                  {properties.length === 0 ? (
                    <option value="">-- Memuat properti... --</option>
                  ) : (
                    properties.map((p) => {
                      const label =
                        p.propertyName || p.name || `Properti #${p.id}`;
                      return (
                        <option key={p.id} value={String(p.id)}>
                          {p.propertyCode
                            ? `${p.propertyCode} — ${label}`
                            : label}
                        </option>
                      );
                    })
                  )}
                </select>
              </div>
            )}

            <div className="space-y-1">
              <Label htmlFor="maint-building">Gedung</Label>
              <select
                id="maint-building"
                value={selectedBuildingId}
                onChange={(e) => handleBuildingChange(e.target.value)}
                disabled={isBuildingsFetching}
                className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm disabled:opacity-60"
              >
                <option value="ALL">
                  {isBuildingsFetching ? "Memuat gedung..." : "Semua Gedung"}
                </option>
                {buildings.map((b) => {
                  const label = b.buildingName || b.name || `Gedung #${b.id}`;
                  return (
                    <option key={b.id} value={normalizeRefId(b.id)}>
                      {b.buildingCode ? `${b.buildingCode} — ${label}` : label}
                    </option>
                  );
                })}
                {hasUnassignedLocation && (
                  <option value="NONE">Tanpa Gedung / Area Umum</option>
                )}
              </select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="maint-unit">Ruangan / Unit</Label>
              <select
                id="maint-unit"
                value={selectedUnitId}
                onChange={(e) => handleUnitChange(e.target.value)}
                disabled={isUnitsFetching}
                className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm disabled:opacity-60"
              >
                <option value="ALL">
                  {isUnitsFetching
                    ? "Memuat ruangan..."
                    : `Semua Ruangan (${filteredUnits.length} tersedia)`}
                </option>
                {(selectedBuildingId === "ALL" ||
                  selectedBuildingId === "NONE") && (
                    <option value="GENERAL">
                      Fasilitas Umum (Tanpa Ruangan)
                    </option>
                  )}
                {filteredUnits.map((u) => {
                  const extra = u.unitName || u.name;
                  return (
                    <option key={u.id} value={normalizeRefId(u.id)}>
                      Unit {u.unitCode}
                      {extra && extra !== u.unitCode ? ` — ${extra}` : ""}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="maint-facility">Fasilitas Terkait</Label>
              <select
                id="maint-facility"
                value={facilityId}
                onChange={(e) => setFacilityId(e.target.value)}
                className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm"
                required
              >
                <option value="">
                  {filteredFacilities.length > 0
                    ? `-- Pilih Fasilitas (${filteredFacilities.length} tersedia) --`
                    : "-- Tidak ada fasilitas pada pilihan ini --"}
                </option>
                {filteredFacilities.map(({ facility: f }) => (
                  <option key={f.id} value={f.id}>
                    {f.name} {f.unitCode ? `(Unit ${f.unitCode})` : "(Umum)"}
                  </option>
                ))}
              </select>
              {filteredFacilities.length === 0 && (
                <p className="text-[11px] text-muted-foreground">
                  Belum ada fasilitas terdaftar untuk gedung/ruangan yang
                  dipilih.
                </p>
              )}
            </div>

            <div className="space-y-1">
              <Label htmlFor="maint-title">Deskripsi Pekerjaan</Label>
              <Input
                id="maint-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Servis berkala pompa air"
                required
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleOpenCreateChange(false)}
                disabled={isCreating}
              >
                Batal
              </Button>
              <Button
                type="submit"
                disabled={isCreating || !formPropertyId || !facilityId}
              >
                {isCreating
                  ? "Menyimpan..."
                  : isAdmin
                    ? "Simpan Tiket"
                    : "Kirim Pengajuan"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Konfirmasi Batalkan Tiket */}
      <Dialog
        open={Boolean(cancellingTicket)}
        onOpenChange={handleCancelModalChange}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              Batalkan Tiket {cancellingTicket?.requestNumber}?
            </DialogTitle>
            <DialogDescription>
              Tiket{" "}
              <strong>
                {cancellingTicket?.title} ({cancellingTicket?.facilityName})
              </strong>{" "}
              akan ditandai sebagai <strong>CANCELLED</strong> dan dicatat ke
              riwayat status. Setelah dibatalkan, tiket juga dapat dihapus
              permanen bila diperlukan.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmCancel} className="space-y-3.5">
            {cancelModalError && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {cancelModalError}
              </div>
            )}
            <div className="space-y-1">
              <Label htmlFor="cancelMaintenanceReason">
                Alasan Pembatalan (Wajib)
              </Label>
              <Textarea
                id="cancelMaintenanceReason"
                rows={3}
                placeholder="Contoh: Salah pilih unit/fasilitas, tiket duplikat, atau laporan dibatalkan..."
                value={cancelReason}
                onChange={(e) => {
                  setCancelReason(e.target.value);
                  setCancelModalError(null);
                }}
                required
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleCancelModalChange(false)}
                disabled={cancelMaintenanceMutation.isPending}
              >
                Batal
              </Button>
              <Button
                type="submit"
                variant="destructive"
                disabled={cancelMaintenanceMutation.isPending}
              >
                {cancelMaintenanceMutation.isPending
                  ? "Memproses..."
                  : "Konfirmasi Batalkan"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Linimasa Riwayat Status */}
      <Dialog
        open={Boolean(activeHistoryItem)}
        onOpenChange={(o) => !o && setHistoryItem(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              Linimasa Status — {activeHistoryItem?.requestNumber}
            </DialogTitle>
            <DialogDescription>
              Catatan otomatis riwayat perubahan status tiket pemeliharaan.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {(activeHistoryItem?.history ?? []).map((log) => (
              <div
                key={log.id}
                className="rounded-lg border bg-muted/30 p-3 text-xs"
              >
                <div className="flex items-center justify-between">
                  <StatusBadge status={log.status} />
                  <span className="text-muted-foreground">
                    {formatDateTimeID(log.changedAt)}
                  </span>
                </div>
                <p className="mt-1.5 font-medium">{log.note}</p>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* Konfirmasi Hapus Tiket Pemeliharaan */}
      <AlertDialog
        open={Boolean(deletingTicket)}
        onOpenChange={(open) => {
          if (!open && !deleteMaintenanceMutation.isPending) {
            setDeletingTicket(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Hapus Permanen Tiket {deletingTicket?.requestNumber}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Tindakan ini tidak dapat dibatalkan. Tiket pemeliharaan{" "}
              <strong>{deletingTicket?.requestNumber}</strong> beserta linimasa
              riwayat statusnya akan dihapus permanen dari database.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMaintenanceMutation.isPending}>
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleteMaintenanceMutation.isPending}
              onClick={async () => {
                if (!deletingTicket || deleteMaintenanceMutation.isPending)
                  return;
                const target = deletingTicket;
                try {
                  setErrorBanner(null);
                  await deleteMaintenanceMutation.mutateAsync(target.id);
                  setRequestNotice(
                    `Tiket pemeliharaan ${target.requestNumber} berhasil dihapus secara permanen.`
                  );
                  setDeletingTicket(null);
                } catch (err) {
                  setErrorBanner(
                    err instanceof Error
                      ? err.message
                      : "Gagal menghapus tiket pemeliharaan."
                  );
                  setDeletingTicket(null);
                }
              }}
            >
              {deleteMaintenanceMutation.isPending
                ? "Menghapus..."
                : "Ya, Hapus Permanen"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <DeleteStaffRequestDialog
        request={deletingRequest}
        isDeleting={isDeletingRequest}
        onOpenChange={(open) => {
          if (!open) setDeletingRequest(null);
        }}
        onConfirm={confirmDeleteRequest}
      />
    </div>
  );
}