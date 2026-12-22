import { useState } from "react";
import { CheckCircle2, Plus } from "lucide-react";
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
import { useAuthStore } from "@/stores/auth-store";
import { useComplaintMutations, useComplaints } from "../hooks/useComplaints";
import type {
  ComplaintItem,
  ComplaintSeverity,
} from "../types/complaint.types";

export default function ComplaintsPage() {
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  const canViewInvestigation = useAuthStore((state) =>
    state.hasRole(["SUPER_ADMIN", "PROPERTY_ADMIN"])
  );

  const { data: complaints = [], isLoading } = useComplaints();
  const { createMutation, resolveMutation } = useComplaintMutations();

  const [openCreate, setOpenCreate] = useState(false);
  const [categoryName, setCategoryName] = useState("AC & Pendingin");
  const [reporterName, setReporterName] = useState("");
  const [unitCode, setUnitCode] = useState("");
  const [severity, setSeverity] = useState<ComplaintSeverity>("MEDIUM");
  const [description, setDescription] = useState("");

  const [resolvingTicket, setResolvingTicket] = useState<ComplaintItem | null>(
    null
  );
  const [investigationNotes, setInvestigationNotes] = useState("");
  const [resolutionSummary, setResolutionSummary] = useState("");
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const resetCreateForm = () => {
    setCategoryName("AC & Pendingin");
    setReporterName("");
    setUnitCode("");
    setSeverity("MEDIUM");
    setDescription("");
  };

  const handleOpenCreateChange = (nextOpen: boolean) => {
    setOpenCreate(nextOpen);
    if (!nextOpen) {
      resetCreateForm();
    }
  };

  const handleResolveModalChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setResolvingTicket(null);
      setInvestigationNotes("");
      setResolutionSummary("");
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createMutation.isPending) return;
    if (!reporterName.trim() || !unitCode.trim() || !description.trim()) return;
    try {
      setErrorBanner(null);
      await createMutation.mutateAsync({
        propertyId: activePropertyId,
        categoryName: categoryName.trim(),
        reporterName: reporterName.trim(),
        unitCode: unitCode.trim(),
        severity,
        description: description.trim(),
      });
      handleOpenCreateChange(false);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Gagal menyimpan keluhan."
      );
    }
  };

  const handleResolve = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvingTicket || resolveMutation.isPending) return;
    if (!resolutionSummary.trim()) return;
    try {
      setErrorBanner(null);
      await resolveMutation.mutateAsync({
        id: resolvingTicket.id,
        investigationNotes: canViewInvestigation
          ? investigationNotes.trim()
          : undefined,
        resolutionSummary: resolutionSummary.trim(),
      });
      handleResolveModalChange(false);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Gagal menyelesaikan keluhan."
      );
    }
  };

  const columns: ColumnDef<ComplaintItem>[] = [
    {
      key: "ticket",
      header: "Tiket & Kategori",
      render: (row) => (
        <div>
          <p className="font-semibold">{row.ticketNumber}</p>
          <p className="text-xs text-muted-foreground">{row.categoryName}</p>
        </div>
      ),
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
          {canViewInvestigation && row.investigationNotes && (
            <p className="mt-1 text-[11px] text-amber-700">
              Investigasi: {row.investigationNotes}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "severity",
      header: "Keparahan",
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
              Selesai: {row.resolvedDate}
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
              setResolvingTicket(row);
              setInvestigationNotes(
                canViewInvestigation ? row.investigationNotes ?? "" : ""
              );
              setResolutionSummary("");
            }}
          >
            <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
            Selesaikan
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">
            {row.resolutionSummary}
          </span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Resident Complaints
          </h1>
          <p className="text-sm text-muted-foreground">
            Pencatatan keluhan penghuni, investigasi internal, dan penyelesaian
            tiket.
          </p>
        </div>
        <Button
          onClick={() => {
            setErrorBanner(null);
            handleOpenCreateChange(true);
          }}
        >
          <Plus className="mr-1.5 h-4 w-4" />
          Laporkan Keluhan
        </Button>
      </div>

      {errorBanner && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {errorBanner}
        </div>
      )}

      <DataTable
        columns={columns}
        data={complaints}
        keyExtractor={(row) => row.id}
        isLoading={isLoading}
        emptyMessage="Belum ada keluhan tercatat."
      />

      {/* Modal Laporkan Keluhan */}
      <Dialog open={openCreate} onOpenChange={handleOpenCreateChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Laporkan Keluhan Penghuni</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-3.5">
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
                <Label>Tingkat Keparahan</Label>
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
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleOpenCreateChange(false)}
                disabled={createMutation.isPending}
              >
                Batal
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? "Menyimpan..." : "Simpan Keluhan"}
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
              Selesaikan Tiket {resolvingTicket?.ticketNumber}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleResolve} className="space-y-3.5">
            {canViewInvestigation && (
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
                disabled={resolveMutation.isPending}
              >
                Batal
              </Button>
              <Button type="submit" disabled={resolveMutation.isPending}>
                {resolveMutation.isPending ? "Memproses..." : "Tandai RESOLVED"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}