import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { History, Plus } from "lucide-react";
import { StatusBadge } from "@/components/shared/StatusBadge";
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
  buildingId?: string | null;
  unitCode: string;
  unitName?: string;
  name?: string;
}

type FacilityWithRefs = FacilityItem & {
  unitId?: string | null;
  buildingId?: string | null;
};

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

  const formPropertyId = isAdmin
    ? selectedPropertyId ||
    (properties[0]?.id ? String(properties[0].id) : activePropertyId)
    : targetPropertyId;

  const { data: facilities = [] } = useFacilities(formPropertyId);

  const { data: buildings = [] } = useQuery<BuildingOption[]>({
    queryKey: ["buildings", formPropertyId],
    queryFn: async () => {
      const res = await apiClient.get<ApiSuccess<unknown>>(
        `/properties/${formPropertyId}/buildings`,
        { params: { limit: 100 } }
      );
      return unwrapApiList<BuildingOption>(unwrapApiData(res));
    },
    enabled: Boolean(formPropertyId),
    staleTime: 60 * 1000,
  });

  const { data: units = [] } = useQuery<UnitOption[]>({
    queryKey: ["units", formPropertyId],
    queryFn: async () => {
      const res = await apiClient.get<ApiSuccess<unknown>>(
        `/properties/${formPropertyId}/units`,
        { params: { limit: 100 } }
      );
      return unwrapApiList<UnitOption>(unwrapApiData(res));
    },
    enabled: Boolean(formPropertyId),
    staleTime: 60 * 1000,
  });

  // Peta bantu untuk mencocokkan fasilitas ke unit & gedung
  const unitLookup = useMemo(() => {
    const byId = new Map<string, UnitOption>();
    const byCode = new Map<string, UnitOption>();
    for (const u of units) {
      byId.set(String(u.id), u);
      if (u.unitCode) {
        byCode.set(u.unitCode.trim().toLowerCase(), u);
      }
    }
    return { byId, byCode };
  }, [units]);

  const enrichedFacilities = useMemo(() => {
    return facilities.map((raw) => {
      const f = raw as FacilityWithRefs;
      const rawUnitId = f.unitId ? String(f.unitId) : "";
      const matchedUnit =
        (rawUnitId ? unitLookup.byId.get(rawUnitId) : undefined) ??
        (f.unitCode
          ? unitLookup.byCode.get(f.unitCode.trim().toLowerCase())
          : undefined);
      const resolvedUnitId =
        rawUnitId || (matchedUnit ? String(matchedUnit.id) : "");
      const resolvedBuildingId = f.buildingId
        ? String(f.buildingId)
        : matchedUnit?.buildingId
          ? String(matchedUnit.buildingId)
          : "";
      return {
        facility: raw,
        unitId: resolvedUnitId,
        buildingId: resolvedBuildingId,
        isGeneral: !resolvedUnitId && !raw.unitCode,
      };
    });
  }, [facilities, unitLookup]);

  const hasUnassignedLocation = useMemo(
    () =>
      units.some((u) => !u.buildingId) ||
      enrichedFacilities.some((item) => !item.buildingId),
    [units, enrichedFacilities]
  );

  const filteredUnits = useMemo(() => {
    if (selectedBuildingId === "ALL") return units;
    if (selectedBuildingId === "NONE") {
      return units.filter((u) => !u.buildingId);
    }
    return units.filter(
      (u) => String(u.buildingId ?? "") === selectedBuildingId
    );
  }, [units, selectedBuildingId]);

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
    if (!nextOpen) {
      resetCreateForm();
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
          <p className="font-medium">{row.title}</p>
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

        return (
          <div className="flex justify-end gap-1.5">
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
        rowClassName={(row) =>
          row._requestMeta?.variant === "CREATE_PENDING" ||
            row._requestMeta?.variant === "TARGET_PENDING"
            ? "bg-amber-50/40"
            : undefined
        }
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
                className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm"
              >
                <option value="ALL">Semua Gedung</option>
                {buildings.map((b) => {
                  const label = b.buildingName || b.name || `Gedung #${b.id}`;
                  return (
                    <option key={b.id} value={String(b.id)}>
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
                className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm"
              >
                <option value="ALL">Semua Ruangan</option>
                {(selectedBuildingId === "ALL" ||
                  selectedBuildingId === "NONE") && (
                    <option value="GENERAL">
                      Fasilitas Umum (Tanpa Ruangan)
                    </option>
                  )}
                {filteredUnits.map((u) => {
                  const extra = u.unitName || u.name;
                  return (
                    <option key={u.id} value={String(u.id)}>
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