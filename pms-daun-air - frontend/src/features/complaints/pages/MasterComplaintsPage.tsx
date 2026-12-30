import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Image as ImageIcon, RotateCcw } from "lucide-react";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { DataTable, type ColumnDef } from "@/components/ui/DataTable";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatDateID } from "@/lib/date";
import {
  fetchMasterComplaints,
  resolveComplaint,
  resolveComplaintImageUrl,
} from "../api/complaint.api";
import type { ComplaintItem } from "../types/complaint.types";

export default function MasterComplaintsPage() {
  const queryClient = useQueryClient();
  const [propertyId, setPropertyId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [severity, setSeverity] = useState("");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [resolvingTicket, setResolvingTicket] = useState<ComplaintItem | null>(
    null
  );
  const [investigationNotes, setInvestigationNotes] = useState("");
  const [resolutionSummary, setResolutionSummary] = useState("");
  const [submittingResolve, setSubmittingResolve] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: [
      "master-complaints",
      { propertyId, categoryId, severity, status, search },
    ],
    queryFn: () =>
      fetchMasterComplaints({
        propertyId: propertyId || undefined,
        categoryId: categoryId || undefined,
        severity: severity || undefined,
        status: status || undefined,
        search: search || undefined,
      }),
  });

  const items = data?.items ?? [];
  const summary = data?.summary;

  const resetFilters = () => {
    setPropertyId("");
    setCategoryId("");
    setSeverity("");
    setStatus("");
    setSearch("");
  };

  const handleResolveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvingTicket || submittingResolve || !resolutionSummary.trim())
      return;
    try {
      setSubmittingResolve(true);
      setErrorBanner(null);
      await resolveComplaint({
        id: resolvingTicket.id,
        investigationNotes: investigationNotes.trim() || undefined,
        resolutionSummary: resolutionSummary.trim(),
      });
      queryClient.invalidateQueries({ queryKey: ["master-complaints"] });
      queryClient.invalidateQueries({ queryKey: ["complaints"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
      setResolvingTicket(null);
      setInvestigationNotes("");
      setResolutionSummary("");
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Gagal menyelesaikan keluhan."
      );
    } finally {
      setSubmittingResolve(false);
    }
  };

  const columns: ColumnDef<ComplaintItem>[] = [
    {
      key: "ticket",
      header: "Tiket & Tanggal",
      render: (row) => (
        <div>
          <p className="font-semibold text-[#0F172A]">{row.ticketNumber}</p>
          <p className="text-xs text-[#64748B]">
            {formatDateID(row.createdAt)}
          </p>
        </div>
      ),
    },
    {
      key: "property",
      header: "Properti & Unit",
      render: (row) => (
        <div>
          <p className="font-medium text-[#0F172A]">
            {row.propertyName || `Properti #${row.propertyId}`}
          </p>
          <p className="text-xs text-[#64748B]">
            Unit {row.unitCode} · {row.reporterName}
          </p>
        </div>
      ),
    },
    {
      key: "category",
      header: "Kategori & Keluhan",
      render: (row) => (
        <div>
          <p className="text-xs font-semibold text-[#166534]">
            {row.categoryName}
          </p>
          <p className="max-w-xs truncate text-xs text-[#475569]">
            {row.description}
          </p>
        </div>
      ),
    },
    {
      key: "image",
      header: "Foto",
      render: (row) => {
        const src = resolveComplaintImageUrl(row.imageUrl);
        if (!src) {
          return <ImageIcon className="h-4 w-4 text-[#CBD5E1]" />;
        }
        return (
          <button
            type="button"
            onClick={() => setPreviewUrl(src)}
            className="overflow-hidden rounded border border-[#E2E8F0]"
          >
            <img
              src={src}
              alt={row.ticketNumber}
              className="h-10 w-12 object-cover"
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
            <p className="mt-1 text-[11px] text-[#64748B]">
              {formatDateID(row.resolvedDate)}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "actions",
      header: "Aksi",
      className: "text-right",
      render: (row) =>
        row.status !== "RESOLVED" ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setResolvingTicket(row);
              setInvestigationNotes(row.investigationNotes ?? "");
              setResolutionSummary("");
            }}
          >
            <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
            Selesaikan
          </Button>
        ) : (
          <span className="text-xs text-[#64748B]">
            {row.resolutionSummary || "Selesai"}
          </span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Master Complaint</h1>
        <p className="text-sm text-muted-foreground">
          Pusat pantauan seluruh keluhan lintas properti, diurutkan dari status
          aktif dan prioritas tertinggi.
        </p>
      </div>

      {/* Kartu Ringkasan */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <p className="text-xs text-[#64748B]">Total Keluhan</p>
          <p className="mt-1 text-2xl font-bold text-[#0F172A]">
            {summary?.total ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-red-200 bg-red-50/50 p-4">
          <p className="text-xs text-red-700">Open (Perlu Tindakan)</p>
          <p className="mt-1 text-2xl font-bold text-red-700">
            {summary?.open ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
          <p className="text-xs text-amber-700">In Progress</p>
          <p className="mt-1 text-2xl font-bold text-amber-700">
            {summary?.inProgress ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
          <p className="text-xs text-emerald-700">Resolved</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">
            {summary?.resolved ?? 0}
          </p>
        </div>
      </div>

      {/* Ringkasan Pengelompokan Cepat per Properti & Kategori */}
      {summary && (summary.byProperty.length > 0 || summary.byCategory.length > 0) && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
            <p className="mb-2.5 text-xs font-semibold tracking-wide text-[#64748B] uppercase">
              Ringkasan per Properti
            </p>
            <div className="flex flex-wrap gap-2">
              {summary.byProperty.map((g) => (
                <button
                  key={g.key}
                  type="button"
                  onClick={() =>
                    setPropertyId(propertyId === g.key ? "" : g.key)
                  }
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    propertyId === g.key
                      ? "bg-[#166534] text-white"
                      : "bg-[#F1F5F9] text-[#334155] hover:bg-[#E2E8F0]"
                  }`}
                >
                  {g.label} ({g.total})
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
            <p className="mb-2.5 text-xs font-semibold tracking-wide text-[#64748B] uppercase">
              Ringkasan per Kategori
            </p>
            <div className="flex flex-wrap gap-2">
              {summary.byCategory.map((g) => (
                <button
                  key={g.key}
                  type="button"
                  onClick={() =>
                    setCategoryId(categoryId === g.key ? "" : g.key)
                  }
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    categoryId === g.key
                      ? "bg-[#166534] text-white"
                      : "bg-[#F1F5F9] text-[#334155] hover:bg-[#E2E8F0]"
                  }`}
                >
                  {g.label} ({g.total})
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="grid gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4 sm:grid-cols-2 lg:grid-cols-5">
        <Input
          placeholder="Cari tiket, pelapor, properti..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        <select
          value={propertyId}
          onChange={(e) => setPropertyId(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="">Semua Properti</option>
          {(summary?.byProperty ?? []).map((p) => (
            <option key={p.key} value={p.key}>
              {p.label}
            </option>
          ))}
        </select>

        <select
          value={severity}
          onChange={(e) => setSeverity(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="">Semua Prioritas</option>
          <option value="CRITICAL">CRITICAL</option>
          <option value="HIGH">HIGH</option>
          <option value="MEDIUM">MEDIUM</option>
          <option value="LOW">LOW</option>
        </select>

        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="">Semua Status</option>
          <option value="OPEN">OPEN</option>
          <option value="IN_PROGRESS">IN_PROGRESS</option>
          <option value="RESOLVED">RESOLVED</option>
        </select>

        <Button
          type="button"
          variant="outline"
          onClick={resetFilters}
          className="h-9"
        >
          <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
          Reset Filter
        </Button>
      </div>

      {errorBanner && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {errorBanner}
        </div>
      )}

      <DataTable
        columns={columns}
        data={items}
        keyExtractor={(row) => row.id}
        isLoading={isLoading}
        emptyMessage="Tidak ada keluhan yang sesuai filter."
      />

      {/* Modal Pratinjau Foto */}
      <Dialog
        open={Boolean(previewUrl)}
        onOpenChange={(open) => {
          if (!open) setPreviewUrl(null);
        }}
      >
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Bukti Foto Keluhan</DialogTitle>
          </DialogHeader>
          {previewUrl && (
            <img
              src={previewUrl}
              alt="Bukti keluhan"
              className="max-h-[70vh] w-full rounded-lg object-contain"
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Modal Penyelesaian */}
      <Dialog
        open={Boolean(resolvingTicket)}
        onOpenChange={(open) => {
          if (!open) setResolvingTicket(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              Selesaikan Tiket {resolvingTicket?.ticketNumber}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleResolveSubmit} className="space-y-3.5">
            <div className="space-y-1">
              <Label>Catatan Investigasi Internal</Label>
              <Textarea
                rows={2}
                value={investigationNotes}
                onChange={(e) => setInvestigationNotes(e.target.value)}
              />
            </div>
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
                onClick={() => setResolvingTicket(null)}
                disabled={submittingResolve}
              >
                Batal
              </Button>
              <Button type="submit" disabled={submittingResolve}>
                {submittingResolve ? "Memproses..." : "Tandai RESOLVED"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}