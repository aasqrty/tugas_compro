import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Image as ImageIcon, Plus, Upload } from "lucide-react";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DataTable, type ColumnDef } from "@/components/ui/DataTable";
import { formatDateID } from "@/lib/date";
import { useAuthStore } from "@/stores/auth-store";
import { usePropertiesList } from "@/features/properties/hooks/useProperties";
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
  resolveComplaintImageUrl,
  uploadComplaintDraftImage,
  uploadComplaintImage,
} from "../api/complaint.api";
import {
  useComplaintMutations,
  useComplaintsPaginated,
} from "../hooks/useComplaints";
import type {
  ComplaintItem,
  ComplaintSeverity,
} from "../types/complaint.types";

type ComplaintTableRow = ComplaintItem & {
  _requestMeta?: {
    variant: "CREATE_PENDING" | "CREATE_REJECTED" | "TARGET_PENDING";
    request: StaffRequestItem;
  };
};

function normalizeSeverity(raw?: unknown): ComplaintSeverity {
  const s = String(raw ?? "MEDIUM").toUpperCase();
  if (s === "LOW" || s === "HIGH" || s === "CRITICAL") return s;
  return "MEDIUM";
}

function buildSyntheticComplaintRow(
  req: StaffRequestItem,
  variant: "CREATE_PENDING" | "CREATE_REJECTED"
): ComplaintTableRow {
  const p = parseStaffRequestPayload<Record<string, unknown>>(req.payloadJson);
  const rawImageUrl =
    typeof p.imageUrl === "string" && p.imageUrl.trim() !== ""
      ? p.imageUrl.trim()
      : null;

  return {
    id: `sr-${req.id}`,
    ticketNumber:
      variant === "CREATE_PENDING" ? "PENGAJUAN BARU" : "PENGAJUAN DITOLAK",
    propertyId: req.propertyId,
    propertyName: req.propertyName,
    categoryName: String(p.categoryName ?? "Keluhan"),
    reporterName: String(p.reporterName ?? req.requesterName),
    unitCode: String(p.unitCode ?? "-"),
    severity: normalizeSeverity(p.severity),
    description: String(p.description ?? req.summary),
    status: "OPEN",
    createdAt: req.createdDate,
    imageUrl: rawImageUrl,
    _requestMeta: { variant, request: req },
  };
}

export default function ComplaintsPage() {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  const isAdmin = useAuthStore((state) => state.hasRole(["ADMIN"]));
  const assignedPropertyId =
    !isAdmin && user?.assignedPropertyId
      ? String(user.assignedPropertyId)
      : activePropertyId;

  const { data: properties = [] } = usePropertiesList();
  const [propertyFilter, setPropertyFilter] = useState<string>("ALL");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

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
  } = useStaffModuleRequests("COMPLAINT");

  const { data: complaintPage, isLoading } = useComplaintsPaginated({
    propertyId: isAdmin ? propertyFilter : assignedPropertyId,
    page,
    limit,
  });
  const complaints = useMemo(
    () => complaintPage?.items ?? [],
    [complaintPage]
  );
  const { createMutation, resolveMutation } = useComplaintMutations();

  const propertyMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of properties) {
      map[p.id] = p.name;
    }
    return map;
  }, [properties]);

  const [openCreate, setOpenCreate] = useState(false);
  const [modalPropertyId, setModalPropertyId] = useState<string>("");
  const [categoryName, setCategoryName] = useState("AC & Pendingin");
  const [reporterName, setReporterName] = useState("");
  const [unitCode, setUnitCode] = useState("");
  const [severity, setSeverity] = useState<ComplaintSeverity>("MEDIUM");
  const [description, setDescription] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [createModalError, setCreateModalError] = useState<string | null>(null);

  const [previewModalUrl, setPreviewModalUrl] = useState<string | null>(null);

  const [resolvingTicket, setResolvingTicket] = useState<ComplaintItem | null>(
    null
  );
  const [investigationNotes, setInvestigationNotes] = useState("");
  const [resolutionSummary, setResolutionSummary] = useState("");
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [requestNotice, setRequestNotice] = useState<string | null>(null);
  const [isSubmittingRequest, setIsSubmittingRequest] = useState(false);

  const resolvedCreatePropertyId = isAdmin
    ? modalPropertyId ||
      (propertyFilter !== "ALL"
        ? propertyFilter
        : properties[0]?.id ?? activePropertyId)
    : assignedPropertyId;

  const displayComplaints = useMemo<ComplaintTableRow[]>(() => {
    if (!isStaff) return complaints;

    const pendingRows =
      page === 1
        ? pendingCreateRequests.map((req) =>
            buildSyntheticComplaintRow(req, "CREATE_PENDING")
          )
        : [];
    const rejectedRows =
      page === 1
        ? rejectedCreateRequests.map((req) =>
            buildSyntheticComplaintRow(req, "CREATE_REJECTED")
          )
        : [];
    const mappedExisting = complaints.map<ComplaintTableRow>((row) => {
      const matched = pendingTargetRequests.find(
        (r) => String(r.targetEntityId ?? "") === row.id
      );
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
    complaints,
    pendingCreateRequests,
    rejectedCreateRequests,
    pendingTargetRequests,
  ]);

  const resetCreateForm = () => {
    setCategoryName("AC & Pendingin");
    setReporterName("");
    setUnitCode("");
    setSeverity("MEDIUM");
    setDescription("");
    setCreateModalError(null);
    setImageFile(null);
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImagePreview(null);
  };

  const handleOpenCreateChange = (nextOpen: boolean) => {
    setOpenCreate(nextOpen);
    if (!nextOpen) {
      resetCreateForm();
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    if (!file) {
      setImageFile(null);
      setImagePreview(null);
      return;
    }
    if (!/\.(jpe?g|png|webp)$/i.test(file.name)) {
      const msg = "Format gambar harus JPG, JPEG, PNG, atau WEBP.";
      setCreateModalError(msg);
      setErrorBanner(msg);
      setImageFile(null);
      setImagePreview(null);
      e.target.value = "";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      const msg = "Ukuran gambar maksimal 5 MB.";
      setCreateModalError(msg);
      setErrorBanner(msg);
      setImageFile(null);
      setImagePreview(null);
      e.target.value = "";
      return;
    }
    setCreateModalError(null);
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const handleResolveModalChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setResolvingTicket(null);
      setInvestigationNotes("");
      setResolutionSummary("");
    }
  };

  const isSaving =
    createMutation.isPending || uploadingImage || isSubmittingRequest;
  const isResolving = resolveMutation.isPending || isSubmittingRequest;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    if (!reporterName.trim() || !unitCode.trim() || !description.trim()) return;
    try {
      setErrorBanner(null);
      setCreateModalError(null);
      clearDeleteError();
      setRequestNotice(null);

      if (!isAdmin) {
        setIsSubmittingRequest(true);
        let draftImageUrl: string | undefined;
        if (imageFile) {
          setUploadingImage(true);
          const uploaded = await uploadComplaintDraftImage(imageFile);
          draftImageUrl = uploaded.imageUrl;
          setUploadingImage(false);
        }

        await createStaffRequest({
          propertyId: assignedPropertyId,
          entityType: "COMPLAINT",
          actionType: "CREATE",
          summary: `Keluhan Unit ${unitCode.trim()} - ${categoryName.trim()} (${reporterName.trim()})`,
          payload: {
            propertyId: assignedPropertyId,
            categoryName: categoryName.trim(),
            reporterName: reporterName.trim(),
            unitCode: unitCode.trim(),
            severity,
            description: description.trim(),
            ...(draftImageUrl ? { imageUrl: draftImageUrl } : {}),
          },
        });
        await queryClient.invalidateQueries({ queryKey: ["staff-requests"] });
        setRequestNotice(
          "Pengajuan keluhan berhasil dikirim ke Admin (PENDING)."
        );
        handleOpenCreateChange(false);
        return;
      }

      const created = await createMutation.mutateAsync({
        propertyId: resolvedCreatePropertyId,
        categoryName: categoryName.trim(),
        reporterName: reporterName.trim(),
        unitCode: unitCode.trim(),
        severity,
        description: description.trim(),
      });

      if (imageFile && created?.id) {
        setUploadingImage(true);
        await uploadComplaintImage(created.id, imageFile);
        await queryClient.invalidateQueries({ queryKey: ["complaints"] });
        await queryClient.invalidateQueries({
          queryKey: ["master-complaints"],
        });
      }

      handleOpenCreateChange(false);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Gagal menyimpan keluhan.";
      setCreateModalError(msg);
      setErrorBanner(msg);
    } finally {
      setUploadingImage(false);
      setIsSubmittingRequest(false);
    }
  };

  const handleResolve = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvingTicket || isResolving) return;
    if (!resolutionSummary.trim()) return;
    try {
      setErrorBanner(null);
      clearDeleteError();
      setRequestNotice(null);

      if (!isAdmin) {
        setIsSubmittingRequest(true);
        await createStaffRequest({
          propertyId: resolvingTicket.propertyId || assignedPropertyId,
          entityType: "COMPLAINT",
          actionType: "RESOLVE",
          targetEntityId: resolvingTicket.id,
          summary: `Pengajuan penyelesaian keluhan ${resolvingTicket.ticketNumber}`,
          payload: {
            resolutionSummary: resolutionSummary.trim(),
          },
        });
        await queryClient.invalidateQueries({ queryKey: ["staff-requests"] });
        setRequestNotice(
          "Pengajuan penyelesaian keluhan berhasil dikirim ke Admin (PENDING)."
        );
        handleResolveModalChange(false);
        return;
      }

      await resolveMutation.mutateAsync({
        id: resolvingTicket.id,
        investigationNotes: investigationNotes.trim(),
        resolutionSummary: resolutionSummary.trim(),
      });
      await queryClient.invalidateQueries({ queryKey: ["master-complaints"] });
      handleResolveModalChange(false);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Gagal menyelesaikan keluhan."
      );
    } finally {
      setIsSubmittingRequest(false);
    }
  };

  const columns: ColumnDef<ComplaintTableRow>[] = [
    {
      key: "ticket",
      header: "Tiket & Tanggal",
      render: (row) => {
        const propLabel = row.propertyName || propertyMap[row.propertyId];
        return (
          <div>
            <p className="font-semibold">{row.ticketNumber}</p>
            <p className="text-xs text-muted-foreground">
              {row.categoryName}
              {isAdmin && propLabel ? ` • ${propLabel}` : ""}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {formatDateID(row.createdAt)}
            </p>
          </div>
        );
      },
    },
    {
      key: "detail",
      header: "Pelapor & Keluhan",
      render: (row) => (
        <div>
          <p className="font-medium">
            Unit {row.unitCode} — {row.reporterName}
          </p>
          <p className="max-w-xs truncate text-xs text-muted-foreground">
            {row.description}
          </p>
          {isAdmin && row.investigationNotes && (
            <p className="mt-1 text-[11px] text-amber-700">
              Investigasi: {row.investigationNotes}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "evidence",
      header: "Bukti Foto",
      render: (row) => {
        const imgSrc = resolveComplaintImageUrl(row.imageUrl);
        if (!imgSrc) {
          return (
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <ImageIcon className="h-3.5 w-3.5" />-
            </span>
          );
        }
        return (
          <button
            type="button"
            onClick={() => setPreviewModalUrl(imgSrc)}
            className="group relative overflow-hidden rounded-md border border-[#E2E8F0]"
            title="Klik untuk memperbesar"
          >
            <img
              src={imgSrc}
              alt={`Bukti ${row.ticketNumber}`}
              className="h-11 w-14 object-cover transition-transform group-hover:scale-105"
            />
          </button>
        );
      },
    },
    {
      key: "severity",
      header: "Prioritas",
      render: (row) => <StatusBadge status={row.severity} />,
    },
    {
      key: "status",
      header: "Status",
      render: (row) => (
        <div>
          <StatusBadge status={row.status} />
          {row.resolvedDate && (
            <p className="mt-1 text-[11px] text-muted-foreground">
              Selesai: {formatDateID(row.resolvedDate)}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "actions",
      header: "Aksi",
      className: "text-right",
      render: (row) => {
        if (
          row._requestMeta?.variant === "CREATE_PENDING" ||
          row._requestMeta?.variant === "CREATE_REJECTED"
        ) {
          return <span className="text-xs text-muted-foreground">-</span>;
        }
        if (row._requestMeta?.variant === "TARGET_PENDING") {
          return (
            <Button size="sm" variant="outline" disabled>
              Menunggu Review
            </Button>
          );
        }
        return row.status !== "RESOLVED" ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setErrorBanner(null);
              clearDeleteError();
              setRequestNotice(null);
              setResolvingTicket(row);
              setInvestigationNotes(
                isAdmin ? row.investigationNotes ?? "" : ""
              );
              setResolutionSummary("");
            }}
          >
            <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
            {isAdmin ? "Selesaikan" : "Ajukan Selesai"}
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">
            {row.resolutionSummary}
          </span>
        );
      },
    },
    ...(isStaff
      ? [
          {
            key: "requestStatus",
            header: "Status Request",
            className: "text-right",
            render: (row: ComplaintTableRow) =>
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
            Resident Complaints
          </h1>
          <p className="text-sm text-muted-foreground">
            Pencatatan keluhan penghuni, bukti foto pendukung, dan penyelesaian
            tiket.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isAdmin && (
            <select
              aria-label="Filter properti keluhan"
              value={propertyFilter}
              onChange={(e) => {
                setPropertyFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-lg border border-input bg-background px-3 text-sm"
            >
              <option value="ALL">Semua Properti</option>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}

          <Button
            onClick={() => {
              setErrorBanner(null);
              clearDeleteError();
              setRequestNotice(null);
              if (isAdmin) {
                setModalPropertyId(
                  propertyFilter !== "ALL"
                    ? propertyFilter
                    : properties[0]?.id ?? activePropertyId
                );
              }
              handleOpenCreateChange(true);
            }}
          >
            <Plus className="mr-1.5 h-4 w-4" />
            {isAdmin ? "Laporkan Keluhan" : "Ajukan Keluhan"}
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
        data={displayComplaints}
        keyExtractor={(row) => row.id}
        isLoading={isLoading || isRequestsLoading}
        rowClassName={(row) =>
          row._requestMeta?.variant === "CREATE_PENDING" ||
          row._requestMeta?.variant === "TARGET_PENDING"
            ? "bg-amber-50/40"
            : undefined
        }
        emptyMessage="Belum ada keluhan tercatat."
        pagination={{
          page: complaintPage?.page ?? page,
          limit: complaintPage?.limit ?? limit,
          total: complaintPage?.total ?? complaints.length,
          onPageChange: setPage,
          onLimitChange: (nextLimit) => {
            setLimit(nextLimit);
            setPage(1);
          },
        }}
      />

      {/* Modal Laporkan Keluhan */}
      <Dialog open={openCreate} onOpenChange={handleOpenCreateChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {isAdmin
                ? "Laporkan Keluhan Penghuni"
                : "Ajukan Keluhan Penghuni"}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-3.5">
            {createModalError && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {createModalError}
              </div>
            )}

            {isAdmin && properties.length > 0 && (
              <div className="space-y-1">
                <Label htmlFor="complaintPropertySelect">Properti</Label>
                <select
                  id="complaintPropertySelect"
                  value={resolvedCreatePropertyId}
                  onChange={(e) => setModalPropertyId(e.target.value)}
                  className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm"
                >
                  {properties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.propertyCode ? `${p.propertyCode} — ${p.name}` : p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Kategori Keluhan</Label>
                <Input
                  value={categoryName}
                  onChange={(e) => setCategoryName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Prioritas / Keparahan</Label>
                <select
                  value={severity}
                  onChange={(e) =>
                    setSeverity(e.target.value as ComplaintSeverity)
                  }
                  className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm"
                >
                  <option value="LOW">LOW</option>
                  <option value="MEDIUM">MEDIUM</option>
                  <option value="HIGH">HIGH</option>
                  <option value="CRITICAL">CRITICAL</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Nama Pelapor</Label>
                <Input
                  value={reporterName}
                  onChange={(e) => setReporterName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Kode Unit</Label>
                <Input
                  value={unitCode}
                  onChange={(e) => setUnitCode(e.target.value)}
                  placeholder="A-102"
                  required
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Deskripsi Keluhan</Label>
              <Textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="complaint-image">
                Bukti Gambar (Opsional, JPG/PNG/WEBP maks. 5 MB)
              </Label>
              <label
                htmlFor="complaint-image"
                className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2.5 text-xs font-medium text-[#475569] hover:border-[#166534] hover:text-[#166534]"
              >
                <Upload className="h-4 w-4" />
                <span>
                  {imageFile ? imageFile.name : "Pilih gambar bukti keluhan"}
                </span>
              </label>
              <input
                id="complaint-image"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleFileChange}
                className="hidden"
              />
              {imagePreview && (
                <div className="relative mt-2 overflow-hidden rounded-lg border border-[#E2E8F0]">
                  <img
                    src={imagePreview}
                    alt="Pratinjau bukti"
                    className="max-h-40 w-full object-cover"
                  />
                </div>
              )}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleOpenCreateChange(false)}
                disabled={isSaving}
              >
                Batal
              </Button>
              <Button type="submit" disabled={isSaving}>
                {isSaving
                  ? "Menyimpan..."
                  : isAdmin
                    ? "Simpan Keluhan"
                    : "Kirim Pengajuan"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Penyelesaian Keluhan */}
      <Dialog
        open={Boolean(resolvingTicket)}
        onOpenChange={handleResolveModalChange}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {isAdmin
                ? `Selesaikan Tiket ${resolvingTicket?.ticketNumber}`
                : `Ajukan Penyelesaian ${resolvingTicket?.ticketNumber}`}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleResolve} className="space-y-3.5">
            {isAdmin && (
              <div className="space-y-1">
                <Label>Catatan Investigasi Internal</Label>
                <Textarea
                  rows={2}
                  value={investigationNotes}
                  onChange={(e) => setInvestigationNotes(e.target.value)}
                />
              </div>
            )}
            <div className="space-y-1">
              <Label>Rangkuman Solusi (Wajib)</Label>
              <Textarea
                rows={2}
                value={resolutionSummary}
                onChange={(e) => setResolutionSummary(e.target.value)}
                required
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleResolveModalChange(false)}
                disabled={isResolving}
              >
                Batal
              </Button>
              <Button type="submit" disabled={isResolving}>
                {isResolving
                  ? "Memproses..."
                  : isAdmin
                    ? "Tandai RESOLVED"
                    : "Ajukan RESOLVED"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Pratinjau Foto Penuh */}
      <Dialog
        open={Boolean(previewModalUrl)}
        onOpenChange={(open) => {
          if (!open) setPreviewModalUrl(null);
        }}
      >
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Bukti Foto Keluhan</DialogTitle>
          </DialogHeader>
          {previewModalUrl && (
            <img
              src={previewModalUrl}
              alt="Bukti keluhan"
              className="max-h-[70vh] w-full rounded-lg object-contain"
            />
          )}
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
