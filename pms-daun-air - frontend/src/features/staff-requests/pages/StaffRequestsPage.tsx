import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Eye, Trash2, XCircle } from "lucide-react";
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
import { DataTable, type ColumnDef } from "@/components/ui/DataTable";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTimeID } from "@/lib/date";
import { useAuthStore } from "@/stores/auth-store";
import { resolveComplaintImageUrl } from "@/features/complaints/api/complaint.api";
import {
  deleteStaffRequest,
  fetchStaffRequests,
  reviewStaffRequest,
  type StaffRequestEntityType,
  type StaffRequestItem,
  type StaffRequestStatus,
} from "../api/staff-request.api";

const ENTITY_LABELS: Record<StaffRequestEntityType, string> = {
  CUSTOMER: "Penghuni (Resident)",
  CONTRACT: "Kontrak Sewa",
  STAY_CHECKIN: "Check-In",
  STAY_CHECKOUT: "Check-Out",
  COMPLAINT: "Keluhan",
  MAINTENANCE: "Maintenance",
};

function renderStatusBadge(status: StaffRequestStatus) {
  switch (status) {
    case "ACCEPTED":
      return (
        <Badge
          variant="outline"
          className="border-emerald-300 bg-emerald-50 text-emerald-700"
        >
          Accepted
        </Badge>
      );
    case "REJECTED":
      return (
        <Badge
          variant="outline"
          className="border-red-300 bg-red-50 text-red-700"
        >
          Rejected
        </Badge>
      );
    default:
      return (
        <Badge
          variant="outline"
          className="border-amber-300 bg-amber-50 text-amber-700"
        >
          Pending
        </Badge>
      );
  }
}

function formatPayloadEntries(payloadJson: string): Array<[string, string]> {
  try {
    const parsed = JSON.parse(payloadJson) as Record<string, unknown>;
    return Object.entries(parsed).map(([k, v]) => [
      k,
      typeof v === "object" && v !== null
        ? JSON.stringify(v, null, 2)
        : String(v ?? "-"),
    ]);
  } catch {
    return [["payload", payloadJson]];
  }
}

function getComplaintPreviewUrl(item: StaffRequestItem | null): string | null {
  if (!item || item.entityType !== "COMPLAINT") return null;
  try {
    const parsed = JSON.parse(item.payloadJson) as { imageUrl?: string };
    return resolveComplaintImageUrl(parsed.imageUrl);
  } catch {
    return null;
  }
}

export default function StaffRequestsPage() {
  const queryClient = useQueryClient();
  const isAdmin = useAuthStore((state) => state.isAdmin());

  const [statusFilter, setStatusFilter] = useState("");
  const [entityFilter, setEntityFilter] = useState("");
  const [detailItem, setDetailItem] = useState<StaffRequestItem | null>(null);
  const [reviewTarget, setReviewTarget] = useState<{
    item: StaffRequestItem;
    decision: "ACCEPTED" | "REJECTED";
  } | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const [deletingItem, setDeletingItem] = useState<StaffRequestItem | null>(
    null
  );
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  const detailImageUrl = useMemo(
    () => getComplaintPreviewUrl(detailItem),
    [detailItem]
  );

  const { data: requests = [], isLoading } = useQuery({
    queryKey: ["staff-requests", { statusFilter, entityFilter }],
    queryFn: () =>
      fetchStaffRequests({
        status: statusFilter || undefined,
        entityType: entityFilter || undefined,
      }),
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ["staff-requests"] });
    queryClient.invalidateQueries({ queryKey: ["contracts"] });
    queryClient.invalidateQueries({ queryKey: ["customers"] });
    queryClient.invalidateQueries({ queryKey: ["complaints"] });
    queryClient.invalidateQueries({ queryKey: ["master-complaints"] });
    queryClient.invalidateQueries({ queryKey: ["maintenance"] });
    queryClient.invalidateQueries({ queryKey: ["units"] });
    queryClient.invalidateQueries({ queryKey: ["unit-detail"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    queryClient.invalidateQueries({ queryKey: ["notifications"] });
  };

  const reviewMutation = useMutation({
    mutationFn: ({
      id,
      decision,
      note,
    }: {
      id: string;
      decision: "ACCEPTED" | "REJECTED";
      note?: string;
    }) => reviewStaffRequest(id, decision, note),
    onSuccess: invalidateAll,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteStaffRequest(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["staff-requests"] });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const stats = useMemo(() => {
    let pending = 0;
    let accepted = 0;
    let rejected = 0;
    for (const r of requests) {
      if (r.status === "PENDING") pending++;
      else if (r.status === "ACCEPTED") accepted++;
      else if (r.status === "REJECTED") rejected++;
    }
    return { total: requests.length, pending, accepted, rejected };
  }, [requests]);

  const handleConfirmReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget || reviewMutation.isPending) return;
    try {
      setErrorBanner(null);
      setSuccessBanner(null);
      await reviewMutation.mutateAsync({
        id: reviewTarget.item.id,
        decision: reviewTarget.decision,
        note: reviewNote,
      });
      setSuccessBanner(
        reviewTarget.decision === "ACCEPTED"
          ? "Request disetujui dan perubahan telah diterapkan ke data utama."
          : "Request telah ditolak."
      );
      setReviewTarget(null);
      setReviewNote("");
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Gagal memproses review request."
      );
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingItem || deleteMutation.isPending) return;
    try {
      setErrorBanner(null);
      setSuccessBanner(null);
      await deleteMutation.mutateAsync(deletingItem.id);
      setSuccessBanner("Request pending berhasil dibatalkan dan dihapus.");
      setDeletingItem(null);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Gagal menghapus request."
      );
      setDeletingItem(null);
    }
  };

  const columns: ColumnDef<StaffRequestItem>[] = [
    {
      key: "createdDate",
      header: "Waktu & Pengaju",
      render: (row) => (
        <div>
          <p className="font-medium text-[#0F172A]">{row.requesterName}</p>
          <p className="text-xs text-[#64748B]">
            {formatDateTimeID(row.createdDate)}
          </p>
        </div>
      ),
    },
    {
      key: "property",
      header: "Properti & Modul",
      render: (row) => (
        <div>
          <p className="font-medium text-[#0F172A]">{row.propertyName}</p>
          <p className="text-xs font-medium text-[#166534]">
            {ENTITY_LABELS[row.entityType] ?? row.entityType} · {row.actionType}
          </p>
        </div>
      ),
    },
    {
      key: "summary",
      header: "Ringkasan Pengajuan",
      render: (row) => (
        <div className="max-w-xs">
          <p className="truncate text-sm text-[#0F172A]">{row.summary}</p>
          {row.reviewNote && (
            <p className="mt-0.5 text-xs text-[#64748B]">
              Catatan Admin: {row.reviewNote}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (row) => (
        <div>
          {renderStatusBadge(row.status)}
          {row.reviewedDate && (
            <p className="mt-1 text-[11px] text-[#64748B]">
              {formatDateTimeID(row.reviewedDate)}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "actions",
      header: "Aksi",
      className: "text-right",
      render: (row) => (
        <div className="inline-flex items-center justify-end gap-1.5">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setDetailItem(row)}
          >
            <Eye className="mr-1 h-3.5 w-3.5" />
            Detail
          </Button>

          {isAdmin && row.status === "PENDING" && (
            <>
              <Button
                size="sm"
                className="bg-[#166534] text-white hover:bg-[#15803D]"
                onClick={() => {
                  setReviewNote("");
                  setReviewTarget({ item: row, decision: "ACCEPTED" });
                }}
              >
                <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                Accept
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={() => {
                  setReviewNote("");
                  setReviewTarget({ item: row, decision: "REJECTED" });
                }}
              >
                <XCircle className="mr-1 h-3.5 w-3.5" />
                Reject
              </Button>
            </>
          )}

          {!isAdmin && row.status === "PENDING" && (
            <Button
              size="sm"
              variant="destructive"
              onClick={() => setDeletingItem(row)}
            >
              <Trash2 className="mr-1 h-3.5 w-3.5" />
              Hapus
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          {isAdmin ? "Approval Requests" : "My Requests"}
        </h1>
        <p className="text-sm text-muted-foreground">
          {isAdmin
            ? "Tinjau dan setujui atau tolak pengajuan perubahan data dari staff properti."
            : "Pantau status pengajuan Anda. Request hanya dapat dihapus selama statusnya masih Pending."}
        </p>
      </div>

      {/* Ringkasan */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <p className="text-xs text-[#64748B]">Total Request</p>
          <p className="mt-1 text-2xl font-bold text-[#0F172A]">
            {stats.total}
          </p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
          <p className="text-xs text-amber-700">Pending (Menunggu Review)</p>
          <p className="mt-1 text-2xl font-bold text-amber-700">
            {stats.pending}
          </p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
          <p className="text-xs text-emerald-700">Accepted</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">
            {stats.accepted}
          </p>
        </div>
        <div className="rounded-xl border border-red-200 bg-red-50/60 p-4">
          <p className="text-xs text-red-700">Rejected</p>
          <p className="mt-1 text-2xl font-bold text-red-700">
            {stats.rejected}
          </p>
        </div>
      </div>

      {/* Filter */}
      <div className="flex flex-wrap gap-3">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="">Semua Status</option>
          <option value="PENDING">PENDING</option>
          <option value="ACCEPTED">ACCEPTED</option>
          <option value="REJECTED">REJECTED</option>
        </select>

        <select
          value={entityFilter}
          onChange={(e) => setEntityFilter(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="">Semua Modul</option>
          <option value="CONTRACT">Kontrak Sewa</option>
          <option value="CUSTOMER">Penghuni</option>
          <option value="STAY_CHECKIN">Check-In</option>
          <option value="STAY_CHECKOUT">Check-Out</option>
          <option value="COMPLAINT">Keluhan</option>
          <option value="MAINTENANCE">Maintenance</option>
        </select>
      </div>

      {errorBanner && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {errorBanner}
        </div>
      )}

      {successBanner && (
        <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {successBanner}
        </div>
      )}

      <DataTable
        columns={columns}
        data={requests}
        keyExtractor={(row) => row.id}
        isLoading={isLoading}
        emptyMessage="Belum ada request pengajuan."
      />

      {/* Modal Detail Payload */}
      <Dialog
        open={Boolean(detailItem)}
        onOpenChange={(open) => {
          if (!open) setDetailItem(null);
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Detail Request #{detailItem?.id}</DialogTitle>
            <DialogDescription>
              {detailItem?.propertyName} ·{" "}
              {detailItem ? ENTITY_LABELS[detailItem.entityType] : ""} (
              {detailItem?.actionType})
            </DialogDescription>
          </DialogHeader>

          {detailItem && (
            <div className="space-y-3 text-sm">
              <div className="rounded-lg bg-[#F8FAFC] p-3">
                <p className="text-xs text-[#64748B]">Ringkasan</p>
                <p className="font-medium text-[#0F172A]">
                  {detailItem.summary}
                </p>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-[#64748B] uppercase">
                  Data yang Diajukan
                </p>
                <div className="divide-y divide-[#E2E8F0] rounded-lg border border-[#E2E8F0]">
                  {formatPayloadEntries(detailItem.payloadJson).map(
                    ([k, v]) => (
                      <div key={k} className="grid grid-cols-3 gap-2 p-2 text-xs">
                        <span className="font-medium text-[#475569]">{k}</span>
                        <pre className="col-span-2 whitespace-pre-wrap break-all font-sans text-[#0F172A]">
                          {v}
                        </pre>
                      </div>
                    )
                  )}
                </div>
              </div>

              {detailImageUrl && (
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[#64748B] uppercase">
                    Pratinjau Bukti Foto
                  </p>
                  <img
                    src={detailImageUrl}
                    alt="Bukti keluhan"
                    className="max-h-64 w-full rounded-lg border border-[#E2E8F0] object-contain"
                  />
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal Konfirmasi Review Admin */}
      <Dialog
        open={Boolean(reviewTarget)}
        onOpenChange={(open) => {
          if (!open && !reviewMutation.isPending) setReviewTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {reviewTarget?.decision === "ACCEPTED"
                ? "Setujui Request Staff?"
                : "Tolak Request Staff?"}
            </DialogTitle>
            <DialogDescription>
              {reviewTarget?.decision === "ACCEPTED"
                ? "Data yang diajukan akan langsung disimpan ke data utama."
                : "Pengajuan ini akan ditandai REJECTED dan tidak mengubah data utama."}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleConfirmReview} className="space-y-3.5">
            <div className="space-y-1">
              <Label htmlFor="reviewNote">Catatan Review (Opsional)</Label>
              <Textarea
                id="reviewNote"
                rows={3}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder="Tambahkan catatan untuk staff..."
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setReviewTarget(null)}
                disabled={reviewMutation.isPending}
              >
                Batal
              </Button>
              <Button
                type="submit"
                variant={
                  reviewTarget?.decision === "REJECTED"
                    ? "destructive"
                    : "default"
                }
                disabled={reviewMutation.isPending}
              >
                {reviewMutation.isPending
                  ? "Memproses..."
                  : reviewTarget?.decision === "ACCEPTED"
                    ? "Ya, Setujui"
                    : "Ya, Tolak"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Konfirmasi Hapus Request Pending (Staff) */}
      <AlertDialog
        open={Boolean(deletingItem)}
        onOpenChange={(open) => {
          if (!open && !deleteMutation.isPending) setDeletingItem(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus Request Pending?</AlertDialogTitle>
            <AlertDialogDescription>
              Pengajuan &ldquo;{deletingItem?.summary}&rdquo; akan dibatalkan
              dan dihapus permanen sebelum ditinjau Admin.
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
              {deleteMutation.isPending ? "Menghapus..." : "Ya, Hapus"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}