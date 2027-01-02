import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Clock,
  Image as ImageIcon,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Search,
  Tag,
} from "lucide-react";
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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatDateID } from "@/lib/date";
import {
  fetchMasterComplaints,
  resolveComplaint,
  resolveComplaintImageUrl,
} from "../api/complaint.api";
import type { ComplaintItem } from "../types/complaint.types";

/** Warna badge pembeda untuk 7 kategori standar keluhan */
function getCategoryBadgeClass(categoryName?: string): string {
  const lower = (categoryName ?? "").trim().toLowerCase();

  if (lower.includes("hama") || lower.includes("kebersihan")) {
    return "border-amber-200 bg-amber-50 text-amber-800";
  }
  if (
    lower.includes("utilitas") ||
    lower.includes("listrik") ||
    lower.includes("wi-fi") ||
    lower.includes("wifi")
  ) {
    return "border-sky-200 bg-sky-50 text-sky-800";
  }
  if (lower.includes("kenyamanan") || lower.includes("ketertiban")) {
    return "border-purple-200 bg-purple-50 text-purple-800";
  }
  if (lower.includes("keamanan") || lower.includes("akses")) {
    return "border-rose-200 bg-rose-50 text-rose-800";
  }
  if (lower.includes("administrasi") || lower.includes("layanan")) {
    return "border-indigo-200 bg-indigo-50 text-indigo-800";
  }
  if (lower.includes("kerusakan") || lower.includes("fasilitas")) {
    return "border-emerald-200 bg-emerald-50 text-emerald-800";
  }
  return "border-slate-200 bg-slate-100 text-slate-700";
}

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
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  const { data, isLoading, isFetching, refetch } = useQuery({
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
  const hasActiveFilters = Boolean(
    propertyId || categoryId || severity || status || search.trim()
  );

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
    const targetTicket = resolvingTicket;
    try {
      setSubmittingResolve(true);
      setErrorBanner(null);
      setSuccessBanner(null);
      await resolveComplaint({
        id: targetTicket.id,
        investigationNotes: investigationNotes.trim() || undefined,
        resolutionSummary: resolutionSummary.trim(),
      });
      void queryClient.invalidateQueries({ queryKey: ["master-complaints"] });
      void queryClient.invalidateQueries({ queryKey: ["complaints"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
      setSuccessBanner(
        `Tiket ${targetTicket.ticketNumber} berhasil ditandai selesai (RESOLVED).`
      );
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
            Unit {row.unitCode || "-"} · {row.reporterName}
          </p>
        </div>
      ),
    },
    {
      key: "category",
      header: "Kategori & Keluhan",
      render: (row) => (
        <div className="space-y-1">
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${getCategoryBadgeClass(
              row.categoryName
            )}`}
          >
            <Tag className="h-2.5 w-2.5" />
            {row.categoryName || "Lainnya"}
          </span>
          <p
            className="max-w-xs truncate text-xs text-[#334155]"
            title={row.description}
          >
            {row.description}
          </p>
          {row.investigationNotes && (
            <p className="max-w-xs truncate text-[11px] text-amber-700">
              Investigasi: {row.investigationNotes}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "image",
      header: "Foto",
      render: (row) => {
        const src = resolveComplaintImageUrl(row.imageUrl);
        if (!src) {
          return (
            <span className="inline-flex h-10 w-12 items-center justify-center rounded-md border border-dashed border-[#E2E8F0] bg-[#F8FAFC]">
              <ImageIcon className="h-4 w-4 text-[#CBD5E1]" />
            </span>
          );
        }
        return (
          <button
            type="button"
            onClick={() => setPreviewUrl(src)}
            className="group overflow-hidden rounded-md border border-[#E2E8F0]"
            title="Klik untuk memperbesar"
          >
            <img
              src={src}
              alt={row.ticketNumber}
              className="h-10 w-12 object-cover transition-transform group-hover:scale-105"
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
              setErrorBanner(null);
              setSuccessBanner(null);
              setResolvingTicket(row);
              setInvestigationNotes(row.investigationNotes ?? "");
              setResolutionSummary("");
            }}
            className="h-8 border-[#E2E8F0] bg-white text-xs font-medium text-[#334155] hover:bg-[#F8FAFC]"
          >
            <CheckCircle2 className="mr-1.5 h-3.5 w-3.5 text-[#166534]" />
            Selesaikan
          </Button>
        ) : (
          <span
            className="inline-block max-w-44 truncate text-xs text-[#64748B]"
            title={row.resolutionSummary || "Selesai"}
          >
            {row.resolutionSummary || "Selesai"}
          </span>
        ),
    },
  ];

  return (
    <div className="space-y-5">
      {/* Header & Refresh */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-[26px] leading-tight font-bold tracking-tight text-[#0F172A]">
            Master Complaint
          </h1>
          <p className="mt-0.5 text-sm text-[#64748B]">
            Pusat pantauan seluruh keluhan lintas properti, diurutkan dari
            status aktif dan prioritas tertinggi.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void refetch()}
          disabled={isFetching}
          className="h-9 self-start border-[#E2E8F0] bg-white text-[#0F172A] shadow-2xs hover:bg-[#F8FAFC] sm:self-auto"
        >
          <RefreshCw
            className={`mr-2 h-3.5 w-3.5 text-[#64748B] ${isFetching ? "animate-spin" : ""
              }`}
          />
          Muat Ulang
        </Button>
      </div>

      {/* Banners */}
      {errorBanner && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#FECACA] bg-[#FEE2E2]/60 px-4 py-3 text-sm text-[#DC2626]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorBanner}</span>
        </div>
      )}

      {successBanner && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#BBF7D0] bg-[#DCFCE7]/60 px-4 py-3 text-sm text-[#166534]">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{successBanner}</span>
        </div>
      )}

      {/* 4 Kartu Ringkasan KPI */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-[#64748B]">Total Keluhan</p>
            <MessageSquare className="h-4 w-4 text-[#64748B]" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#0F172A] tabular-nums">
            {summary?.total ?? 0}
          </p>
        </div>

        <div className="rounded-xl border border-red-200 bg-red-50/50 p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-red-700">
              Open (Perlu Tindakan)
            </p>
            <AlertCircle className="h-4 w-4 text-red-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-red-700 tabular-nums">
            {summary?.open ?? 0}
          </p>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-amber-700">In Progress</p>
            <Clock className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-amber-700 tabular-nums">
            {summary?.inProgress ?? 0}
          </p>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-emerald-700">Resolved</p>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-emerald-700 tabular-nums">
            {summary?.resolved ?? 0}
          </p>
        </div>
      </div>

      {/* Ringkasan Pengelompokan Cepat per Properti & Kategori */}
      {summary &&
        (summary.byProperty.length > 0 || summary.byCategory.length > 0) && (
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-2xs">
              <p className="mb-2.5 text-[11px] font-semibold tracking-wider text-[#64748B] uppercase">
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
                    className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${propertyId === g.key
                        ? "bg-[#166534] text-white"
                        : "bg-[#F1F5F9] text-[#334155] hover:bg-[#E2E8F0]"
                      }`}
                  >
                    {g.label} ({g.total})
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-2xs">
              <p className="mb-2.5 text-[11px] font-semibold tracking-wider text-[#64748B] uppercase">
                Ringkasan per Kategori
              </p>
              <div className="flex flex-wrap gap-2">
                {summary.byCategory.map((g) => {
                  const isSelected = categoryId === g.key;
                  return (
                    <button
                      key={g.key}
                      type="button"
                      onClick={() => setCategoryId(isSelected ? "" : g.key)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${isSelected
                          ? "border-[#166534] bg-[#166534] text-white"
                          : `${getCategoryBadgeClass(g.label)} hover:opacity-85`
                        }`}
                    >
                      <span>{g.label}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.2 text-[10px] font-semibold tabular-nums ${isSelected ? "bg-white/20 text-white" : "bg-white/70"
                          }`}
                      >
                        {g.total}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

      {/* Filter Bar (termasuk Filter Kategori) */}
      <div className="grid gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-2xs sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
          <input
            type="text"
            placeholder="Cari tiket, pelapor, properti..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 w-full rounded-lg border border-[#E2E8F0] bg-white pr-3 pl-9 text-sm text-[#0F172A] placeholder:text-[#94A3B8] outline-none focus:border-[#166534]"
          />
        </div>

        <div className="relative">
          <select
            aria-label="Filter properti"
            value={propertyId}
            onChange={(e) => setPropertyId(e.target.value)}
            className="h-9 w-full cursor-pointer appearance-none rounded-lg border border-[#E2E8F0] bg-white pr-8 pl-3 text-sm text-[#0F172A] outline-none focus:border-[#166534]"
          >
            <option value="">Semua Properti</option>
            {(summary?.byProperty ?? []).map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </select>
          <ChevronDown
            size={14}
            className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[#64748B]"
          />
        </div>

        <div className="relative">
          <select
            aria-label="Filter kategori keluhan"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="h-9 w-full cursor-pointer appearance-none rounded-lg border border-[#E2E8F0] bg-white pr-8 pl-3 text-sm text-[#0F172A] outline-none focus:border-[#166534]"
          >
            <option value="">Semua Kategori</option>
            {(summary?.byCategory ?? []).map((c) => (
              <option key={c.key} value={c.key}>
                {c.label} ({c.total})
              </option>
            ))}
          </select>
          <ChevronDown
            size={14}
            className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[#64748B]"
          />
        </div>

        <div className="relative">
          <select
            aria-label="Filter prioritas"
            value={severity}
            onChange={(e) => setSeverity(e.target.value)}
            className="h-9 w-full cursor-pointer appearance-none rounded-lg border border-[#E2E8F0] bg-white pr-8 pl-3 text-sm text-[#0F172A] outline-none focus:border-[#166534]"
          >
            <option value="">Semua Prioritas</option>
            <option value="CRITICAL">CRITICAL</option>
            <option value="HIGH">HIGH</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="LOW">LOW</option>
          </select>
          <ChevronDown
            size={14}
            className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[#64748B]"
          />
        </div>

        <div className="relative">
          <select
            aria-label="Filter status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="h-9 w-full cursor-pointer appearance-none rounded-lg border border-[#E2E8F0] bg-white pr-8 pl-3 text-sm text-[#0F172A] outline-none focus:border-[#166534]"
          >
            <option value="">Semua Status</option>
            <option value="OPEN">OPEN</option>
            <option value="IN_PROGRESS">IN_PROGRESS</option>
            <option value="RESOLVED">RESOLVED</option>
          </select>
          <ChevronDown
            size={14}
            className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[#64748B]"
          />
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={resetFilters}
          disabled={!hasActiveFilters}
          className="h-9 border-[#E2E8F0] bg-white text-[#334155] hover:bg-[#F8FAFC]"
        >
          <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
          Reset Filter
        </Button>
      </div>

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
          if (!open && !submittingResolve) setResolvingTicket(null);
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
                placeholder="Catatan hasil pengecekan tim operasional (opsional)..."
                value={investigationNotes}
                onChange={(e) => setInvestigationNotes(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>Rangkuman Solusi (Wajib)</Label>
              <Textarea
                rows={2}
                placeholder="Jelaskan tindakan penyelesaian yang sudah dilakukan..."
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
              <Button
                type="submit"
                disabled={submittingResolve}
                className="bg-[#166534] text-white hover:bg-[#15803D]"
              >
                {submittingResolve ? "Memproses..." : "Tandai RESOLVED"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}