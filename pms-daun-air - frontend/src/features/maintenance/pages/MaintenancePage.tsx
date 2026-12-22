import { useState } from "react";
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
import { useAuthStore } from "@/stores/auth-store";
import { useFacilities } from "@/features/facilities/hooks/useFacilities";
import {
  useMaintenance,
  useMaintenanceMutations,
} from "../hooks/useMaintenance";
import type { MaintenanceRequestItem } from "../types/maintenance.types";

export default function MaintenancePage() {
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  const { data: requests = [], isLoading } = useMaintenance();
  const { data: facilities = [] } = useFacilities();
  const { createMutation, statusMutation } = useMaintenanceMutations();

  const [createOpen, setOpenCreate] = useState(false);
  const [facilityId, setFacilityId] = useState("");
  const [title, setTitle] = useState("");
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [historyItem, setHistoryItem] =
    useState<MaintenanceRequestItem | null>(null);

  const handleOpenCreateChange = (nextOpen: boolean) => {
    setOpenCreate(nextOpen);
    if (!nextOpen) {
      setTitle("");
    }
  };

  const activeHistoryItem = historyItem
    ? requests.find((r) => r.id === historyItem.id) ?? historyItem
    : null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createMutation.isPending || !facilityId || !title.trim()) return;
    try {
      setErrorBanner(null);
      await createMutation.mutateAsync({
        propertyId: activePropertyId,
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
    }
  };

  const columns: ColumnDef<MaintenanceRequestItem>[] = [
    {
      key: "number",
      header: "Tiket & Fasilitas",
      render: (row) => (
        <div>
          <p className="font-semibold">{row.requestNumber}</p>
          <p className="text-xs text-muted-foreground">
            {row.facilityName} {row.unitCode ? `(Unit ${row.unitCode})` : "(Umum)"}
          </p>
        </div>
      ),
    },
    {
      key: "title",
      header: "Pekerjaan Pemeliharaan",
      render: (row) => (
        <div>
          <p className="font-medium">{row.title}</p>
          <p className="text-xs text-muted-foreground">
            Dilaporkan: {row.reportedDate}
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
      render: (row) => (
        <div className="flex justify-end gap-1.5">
          {row.status === "SUBMITTED" && (
            <Button
              size="sm"
              variant="outline"
              disabled={statusMutation.isPending}
              onClick={() => {
                setErrorBanner(null);
                statusMutation.mutate(
                  {
                    id: row.id,
                    nextStatus: "IN_PROGRESS",
                    note: "Pengerjaan teknis dimulai",
                  },
                  {
                    onError: (err) =>
                      setErrorBanner(
                        err instanceof Error
                          ? err.message
                          : "Gagal memperbarui status pemeliharaan."
                      ),
                  }
                );
              }}
            >
              Mulai (IN_PROGRESS)
            </Button>
          )}
          {row.status === "IN_PROGRESS" && (
            <Button
              size="sm"
              disabled={statusMutation.isPending}
              onClick={() => {
                setErrorBanner(null);
                statusMutation.mutate(
                  {
                    id: row.id,
                    nextStatus: "RESOLVED",
                    note: "Perbaikan selesai diverifikasi",
                  },
                  {
                    onError: (err) =>
                      setErrorBanner(
                        err instanceof Error
                          ? err.message
                          : "Gagal memperbarui status pemeliharaan."
                      ),
                  }
                );
              }}
            >
              Selesai (RESOLVED)
            </Button>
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
      ),
    },
  ];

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
        <Button
          onClick={() => {
            setErrorBanner(null);
            setFacilityId(facilities[0]?.id ?? "");
            handleOpenCreateChange(true);
          }}
        >
          <Plus className="mr-1.5 h-4 w-4" />
          Buat Tiket Pemeliharaan
        </Button>
      </div>

      {errorBanner && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {errorBanner}
        </div>
      )}

      <DataTable
        columns={columns}
        data={requests}
        keyExtractor={(row) => row.id}
        isLoading={isLoading}
        emptyMessage="Belum ada permintaan pemeliharaan."
      />

      {/* Modal Buat Tiket */}
      <Dialog open={createOpen} onOpenChange={handleOpenCreateChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Buat Tiket Pemeliharaan</DialogTitle>
            <DialogDescription>
              Pilih fasilitas di dalam properti aktif. Status awal otomatis
              SUBMITTED.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-3.5">
            <div className="space-y-1">
              <Label>Fasilitas Terkait</Label>
              <select
                value={facilityId}
                onChange={(e) => setFacilityId(e.target.value)}
                className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm"
                required
              >
                <option value="">-- Pilih Fasilitas --</option>
                {facilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} {f.unitCode ? `(Unit ${f.unitCode})` : "(Umum)"}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label>Deskripsi Pekerjaan</Label>
              <Input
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
                disabled={createMutation.isPending}
              >
                Batal
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? "Menyimpan..." : "Simpan Tiket"}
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
              Catatan otomatis dari trigger MaintenanceStatusHistory.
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
                  <span className="text-muted-foreground">{log.changedAt}</span>
                </div>
                <p className="mt-1.5 font-medium">{log.note}</p>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}