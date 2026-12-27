import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DataTable, type ColumnDef } from "@/components/ui/DataTable";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createMasterItem,
  deactivateMasterItem,
  fetchMasterItems,
  updateMasterItem,
  type MasterDataItem,
  type MasterDataPayload,
  type MasterKind,
} from "../api/master.api";

const TABS: {
  key: MasterKind;
  label: string;
  singular: string;
  hasDescription: boolean;
}[] = [
  {
    key: "property-types",
    label: "Tipe Properti",
    singular: "Tipe Properti",
    hasDescription: true,
  },
  {
    key: "unit-types",
    label: "Tipe Kamar",
    singular: "Tipe Kamar",
    hasDescription: true,
  },
  {
    key: "facility-types",
    label: "Tipe Fasilitas",
    singular: "Tipe Fasilitas",
    hasDescription: true,
  },
  {
    key: "complaint-categories",
    label: "Kategori Keluhan",
    singular: "Kategori Keluhan",
    hasDescription: false,
  },
];

export default function MasterDataPage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<MasterKind>("property-types");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MasterDataItem | null>(null);
  const [deactivatingItem, setDeactivatingItem] =
    useState<MasterDataItem | null>(null);

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const currentTab = TABS.find((t) => t.key === activeTab) ?? TABS[0];

  const { data: items = [], isLoading } = useQuery({
    queryKey: ["master-data", activeTab],
    queryFn: () => fetchMasterItems(activeTab),
  });

  const invalidateMaster = () => {
    queryClient.invalidateQueries({ queryKey: ["master-data", activeTab] });
    queryClient.invalidateQueries({ queryKey: ["property-types"] });
    queryClient.invalidateQueries({ queryKey: ["unit-types"] });
    queryClient.invalidateQueries({ queryKey: ["facility-types"] });
    queryClient.invalidateQueries({ queryKey: ["complaint-categories"] });
  };

  const createMutation = useMutation({
    mutationFn: (payload: MasterDataPayload) =>
      createMasterItem(activeTab, payload),
    onSuccess: invalidateMaster,
  });

  const updateMutation = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: Partial<MasterDataPayload>;
    }) => updateMasterItem(activeTab, id, payload),
    onSuccess: invalidateMaster,
  });

  const deactivateMutation = useMutation({
    mutationFn: (id: string) => deactivateMasterItem(activeTab, id),
    onSuccess: invalidateMaster,
  });

  const isSubmitting = createMutation.isPending || updateMutation.isPending;

  const resetForm = () => {
    setEditingItem(null);
    setCode("");
    setName("");
    setDescription("");
    setFormError(null);
  };

  const handleOpenCreate = () => {
    setErrorBanner(null);
    resetForm();
    setDialogOpen(true);
  };

  const handleOpenEdit = (item: MasterDataItem) => {
    setErrorBanner(null);
    setFormError(null);
    setEditingItem(item);
    setCode(item.typeCode || item.code);
    setName(item.typeName || item.name);
    setDescription(item.description ?? "");
    setDialogOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const cleanCode = code.trim().toUpperCase();
    const cleanName = name.trim();
    if (!cleanCode || !cleanName) {
      setFormError("Kode dan nama wajib diisi.");
      return;
    }

    try {
      setFormError(null);
      setErrorBanner(null);
      const payload: MasterDataPayload = {
        typeCode: cleanCode,
        typeName: cleanName,
        ...(currentTab.hasDescription
          ? { description: description.trim() || undefined }
          : {}),
      };

      if (editingItem) {
        await updateMutation.mutateAsync({ id: editingItem.id, payload });
      } else {
        await createMutation.mutateAsync({ ...payload, isActive: true });
      }
      setDialogOpen(false);
      resetForm();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Gagal menyimpan master data.";
      setFormError(msg);
    }
  };

  const handleReactivate = async (item: MasterDataItem) => {
    try {
      setErrorBanner(null);
      await updateMutation.mutateAsync({
        id: item.id,
        payload: { isActive: true },
      });
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Gagal mengaktifkan kembali data."
      );
    }
  };

  const handleConfirmDeactivate = async () => {
    if (!deactivatingItem || deactivateMutation.isPending) return;
    try {
      setErrorBanner(null);
      await deactivateMutation.mutateAsync(deactivatingItem.id);
      setDeactivatingItem(null);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Gagal menonaktifkan data."
      );
      setDeactivatingItem(null);
    }
  };

  const columns: ColumnDef<MasterDataItem>[] = [
    {
      key: "code",
      header: "Kode",
      render: (row) => (
        <span className="font-mono text-xs font-semibold text-[#0F172A]">
          {row.typeCode || row.code}
        </span>
      ),
    },
    {
      key: "name",
      header: "Nama",
      render: (row) => (
        <span className="font-medium text-[#0F172A]">
          {row.typeName || row.name}
        </span>
      ),
    },
    ...(currentTab.hasDescription
      ? [
          {
            key: "description",
            header: "Deskripsi",
            render: (row: MasterDataItem) => (
              <span className="text-xs text-muted-foreground">
                {row.description || "-"}
              </span>
            ),
          },
        ]
      : []),
    {
      key: "status",
      header: "Status",
      render: (row) =>
        row.isActive ? (
          <Badge variant="outline" className="border-emerald-300 bg-emerald-50 text-emerald-700">
            Aktif
          </Badge>
        ) : (
          <Badge variant="secondary">Nonaktif</Badge>
        ),
    },
    {
      key: "actions",
      header: "Aksi",
      render: (row) => (
        <div className="inline-flex items-center gap-2 text-sm whitespace-nowrap">
          <button
            type="button"
            onClick={() => handleOpenEdit(row)}
            disabled={isSubmitting || deactivateMutation.isPending}
            className="font-medium text-[#166534] hover:underline disabled:opacity-50"
          >
            Edit
          </button>
          <span className="text-[#CBD5E1]">·</span>
          {row.isActive ? (
            <button
              type="button"
              onClick={() => {
                setErrorBanner(null);
                setDeactivatingItem(row);
              }}
              disabled={deactivateMutation.isPending}
              className="font-medium text-[#DC2626] hover:underline disabled:opacity-50"
            >
              Nonaktifkan
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleReactivate(row)}
              disabled={updateMutation.isPending}
              className="font-medium text-blue-600 hover:underline disabled:opacity-50"
            >
              Aktifkan
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Master Data</h1>
          <p className="text-sm text-muted-foreground">
            Kelola referensi tipe properti, tipe kamar, tipe fasilitas, dan
            kategori keluhan.
          </p>
        </div>
        <Button
          onClick={handleOpenCreate}
          className="h-10 self-start rounded-lg bg-[#166534] px-4 text-sm font-semibold text-white hover:bg-[#15803D] sm:self-auto"
        >
          <Plus className="mr-1.5 h-4 w-4" />
          Tambah {currentTab.singular}
        </Button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#E2E8F0] pb-2">
        {TABS.map((tab) => {
          const isActive = tab.key === activeTab;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setActiveTab(tab.key);
                setErrorBanner(null);
              }}
              className={`rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? "bg-[#166534] text-white"
                  : "bg-[#F1F5F9] text-[#475569] hover:bg-[#E2E8F0]"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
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
        emptyMessage={`Belum ada data ${currentTab.label.toLowerCase()}.`}
      />

      {/* Create / Edit Modal */}
      <Dialog
        open={dialogOpen}
        onOpenChange={(nextOpen) => {
          setDialogOpen(nextOpen);
          if (!nextOpen) resetForm();
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingItem
                ? `Edit ${currentTab.singular}`
                : `Tambah ${currentTab.singular}`}
            </DialogTitle>
            <DialogDescription>
              Kode harus unik. Perubahan data referensi tidak merusak riwayat
              transaksi lama.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {formError && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {formError}
              </div>
            )}

            <div className="space-y-1">
              <Label htmlFor="master-code">Kode</Label>
              <Input
                id="master-code"
                value={code}
                disabled={isSubmitting}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="Contoh: KOS / DLX / COOLING"
                required
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="master-name">Nama</Label>
              <Input
                id="master-name"
                value={name}
                disabled={isSubmitting}
                onChange={(e) => setName(e.target.value)}
                placeholder={`Nama ${currentTab.singular.toLowerCase()}`}
                required
              />
            </div>

            {currentTab.hasDescription && (
              <div className="space-y-1">
                <Label htmlFor="master-desc">Deskripsi (Opsional)</Label>
                <Input
                  id="master-desc"
                  value={description}
                  disabled={isSubmitting}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Keterangan singkat..."
                />
              </div>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
                disabled={isSubmitting}
              >
                Batal
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? "Menyimpan..." : "Simpan"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Deactivate Confirmation */}
      <AlertDialog
        open={Boolean(deactivatingItem)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !deactivateMutation.isPending) {
            setDeactivatingItem(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Nonaktifkan {deactivatingItem?.typeName || deactivatingItem?.name}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Status akan diubah menjadi tidak aktif (`IsActive = 0`). Data
              riwayat yang sudah menggunakan referensi ini tetap terjaga.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deactivateMutation.isPending}>
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={handleConfirmDeactivate}
              disabled={deactivateMutation.isPending}
            >
              {deactivateMutation.isPending
                ? "Memproses..."
                : "Ya, Nonaktifkan"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}