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
import { DataTable, type ColumnDef } from "@/components/ui/DataTable";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDateTimeID } from "@/lib/date";
import {
  createStaffAccount,
  deleteStaffAccount,
  fetchPropertyOptions,
  fetchStaffAccounts,
  toggleStaffStatus,
  updateStaffAccount,
  type StaffAccount,
  type StaffPayload,
} from "../api/staff.api";

export default function StaffPage() {
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffAccount | null>(null);
  const [togglingStaff, setTogglingStaff] = useState<StaffAccount | null>(null);
  const [deletingStaff, setDeletingStaff] = useState<StaffAccount | null>(null);

  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [assignedPropertyId, setAssignedPropertyId] = useState("");
  const [status, setStatus] = useState("ACTIVE");
  const [formError, setFormError] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const { data: staffList = [], isLoading } = useQuery({
    queryKey: ["staff-accounts"],
    queryFn: fetchStaffAccounts,
  });

  const { data: properties = [] } = useQuery({
    queryKey: ["property-options"],
    queryFn: fetchPropertyOptions,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["staff-accounts"] });
  };

  const createMutation = useMutation({
    mutationFn: (payload: StaffPayload) => createStaffAccount(payload),
    onSuccess: invalidate,
  });

  const updateMutation = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: Partial<StaffPayload>;
    }) => updateStaffAccount(id, payload),
    onSuccess: invalidate,
  });

  const toggleStatusMutation = useMutation({
    mutationFn: ({
      id,
      nextStatus,
    }: {
      id: string;
      nextStatus: "ACTIVE" | "INACTIVE";
    }) => toggleStaffStatus(id, nextStatus),
    onSuccess: invalidate,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteStaffAccount(id),
    onSuccess: invalidate,
  });

  const isSubmitting = createMutation.isPending || updateMutation.isPending;

  const resetForm = () => {
    setEditingStaff(null);
    setUsername("");
    setEmail("");
    setPassword("");
    setAssignedPropertyId(properties[0]?.id ?? "");
    setStatus("ACTIVE");
    setFormError(null);
  };

  const handleOpenCreate = () => {
    setErrorBanner(null);
    resetForm();
    setDialogOpen(true);
  };

  const handleOpenEdit = (item: StaffAccount) => {
    setErrorBanner(null);
    setFormError(null);
    setEditingStaff(item);
    setUsername(item.username);
    setEmail(item.email);
    setPassword("");
    setAssignedPropertyId(item.assignedPropertyId ?? "");
    setStatus(item.status || "ACTIVE");
    setDialogOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (!username.trim() || !assignedPropertyId) {
      setFormError("Nama staff dan properti penugasan wajib diisi.");
      return;
    }

    if (!editingStaff && (!email.trim() || password.trim().length < 6)) {
      setFormError("Email dan kata sandi (minimal 6 karakter) wajib diisi.");
      return;
    }

    if (editingStaff && password.trim() && password.trim().length < 6) {
      setFormError("Kata sandi baru minimal 6 karakter.");
      return;
    }

    try {
      setFormError(null);
      setErrorBanner(null);

      if (editingStaff) {
        await updateMutation.mutateAsync({
          id: editingStaff.id,
          payload: {
            username: username.trim(),
            assignedPropertyId,
            status,
            ...(password.trim() ? { password: password.trim() } : {}),
          },
        });
      } else {
        await createMutation.mutateAsync({
          username: username.trim(),
          email: email.trim().toLowerCase(),
          password: password.trim(),
          assignedPropertyId,
        });
      }

      setDialogOpen(false);
      resetForm();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Gagal menyimpan akun staff."
      );
    }
  };

  const handleConfirmToggleStatus = async () => {
    if (!togglingStaff || toggleStatusMutation.isPending) return;
    const nextStatus =
      togglingStaff.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    try {
      setErrorBanner(null);
      await toggleStatusMutation.mutateAsync({
        id: togglingStaff.id,
        nextStatus,
      });
      setTogglingStaff(null);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Gagal mengubah status akun staff."
      );
      setTogglingStaff(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingStaff || deleteMutation.isPending) return;
    try {
      setErrorBanner(null);
      await deleteMutation.mutateAsync(deletingStaff.id);
      setDeletingStaff(null);
    } catch (err) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : "Gagal menghapus permanen akun staff."
      );
      setDeletingStaff(null);
    }
  };

  const columns: ColumnDef<StaffAccount>[] = [
    {
      key: "username",
      header: "Nama Staff",
      render: (row) => (
        <div>
          <p className="font-medium text-[#0F172A]">{row.username}</p>
          <p className="text-xs text-[#64748B]">{row.email}</p>
        </div>
      ),
    },
    {
      key: "property",
      header: "Properti Penugasan",
      render: (row) => (
        <span className="text-sm font-medium text-[#0F172A]">
          {row.assignedPropertyName || "Belum ditugaskan"}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (row) =>
        row.status === "ACTIVE" ? (
          <Badge
            variant="outline"
            className="border-emerald-300 bg-emerald-50 text-emerald-700"
          >
            Aktif
          </Badge>
        ) : (
          <Badge variant="secondary">Nonaktif</Badge>
        ),
    },
    {
      key: "lastLogin",
      header: "Login Terakhir",
      render: (row) => (
        <span className="text-xs text-[#64748B]">
          {formatDateTimeID(row.lastLoginDate, "Belum pernah login")}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Aksi",
      render: (row) => {
        const isActive = row.status === "ACTIVE";
        return (
          <div className="inline-flex items-center gap-2 text-sm whitespace-nowrap">
            <button
              type="button"
              onClick={() => handleOpenEdit(row)}
              className="font-medium text-[#166534] hover:underline"
            >
              Edit
            </button>
            <span className="text-[#CBD5E1]">·</span>
            <button
              type="button"
              onClick={() => setTogglingStaff(row)}
              className={
                isActive
                  ? "font-medium text-amber-600 hover:underline"
                  : "font-medium text-blue-600 hover:underline"
              }
            >
              {isActive ? "Nonaktifkan" : "Aktifkan"}
            </button>
            <span className="text-[#CBD5E1]">·</span>
            <button
              type="button"
              onClick={() => setDeletingStaff(row)}
              className="font-medium text-[#DC2626] hover:underline"
            >
              Hapus Permanen
            </button>
          </div>
        );
      },
    },
  ];

  const isDeactivating = togglingStaff?.status === "ACTIVE";

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Akun Staff</h1>
          <p className="text-sm text-muted-foreground">
            Buat akun staff baru dan pasangkan dengan properti yang menjadi
            tanggung jawabnya.
          </p>
        </div>
        <Button
          onClick={handleOpenCreate}
          className="h-10 self-start rounded-lg bg-[#166534] px-4 text-sm font-semibold text-white hover:bg-[#15803D] sm:self-auto"
        >
          <Plus className="mr-1.5 h-4 w-4" />
          Tambah Staff
        </Button>
      </div>

      {errorBanner && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {errorBanner}
        </div>
      )}

      <DataTable
        columns={columns}
        data={staffList}
        keyExtractor={(row) => row.id}
        isLoading={isLoading}
        emptyMessage="Belum ada akun staff yang terdaftar."
      />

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
              {editingStaff ? "Edit Akun Staff" : "Tambah Akun Staff"}
            </DialogTitle>
            <DialogDescription>
              Setiap akun staff hanya dapat mengakses data pada properti yang
              ditugaskan.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {formError && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {formError}
              </div>
            )}

            <div className="space-y-1">
              <Label htmlFor="staff-name">Nama Lengkap</Label>
              <Input
                id="staff-name"
                value={username}
                disabled={isSubmitting}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Contoh: Budi Santoso"
                required
              />
            </div>

            {!editingStaff && (
              <div className="space-y-1">
                <Label htmlFor="staff-email">Email Login</Label>
                <Input
                  id="staff-email"
                  type="email"
                  value={email}
                  disabled={isSubmitting}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="budi@daunair.corp"
                  required
                />
              </div>
            )}

            <div className="space-y-1">
              <Label htmlFor="staff-password">
                {editingStaff
                  ? "Kata Sandi Baru (Kosongkan jika tidak diubah)"
                  : "Kata Sandi"}
              </Label>
              <Input
                id="staff-password"
                type="password"
                value={password}
                disabled={isSubmitting}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                required={!editingStaff}
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="staff-property">Properti Penugasan</Label>
              <select
                id="staff-property"
                value={assignedPropertyId}
                disabled={isSubmitting}
                onChange={(e) => setAssignedPropertyId(e.target.value)}
                required
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="">-- Pilih Properti --</option>
                {properties.map((prop) => (
                  <option key={prop.id} value={prop.id}>
                    {prop.name}
                  </option>
                ))}
              </select>
            </div>

            {editingStaff && (
              <div className="space-y-1">
                <Label htmlFor="staff-status">Status Akun</Label>
                <select
                  id="staff-status"
                  value={status}
                  disabled={isSubmitting}
                  onChange={(e) => setStatus(e.target.value)}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="ACTIVE">Aktif</option>
                  <option value="INACTIVE">Nonaktif</option>
                </select>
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

      {/* Konfirmasi Nonaktifkan / Aktifkan */}
      <AlertDialog
        open={Boolean(togglingStaff)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !toggleStatusMutation.isPending) {
            setTogglingStaff(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {isDeactivating
                ? `Nonaktifkan akun ${togglingStaff?.username}?`
                : `Aktifkan kembali akun ${togglingStaff?.username}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {isDeactivating
                ? "Akun staff akan berstatus Nonaktif dan tidak dapat login ke sistem, namun data serta riwayatnya tetap tersimpan."
                : "Akun staff akan kembali berstatus Aktif dan dapat login kembali ke sistem."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={toggleStatusMutation.isPending}>
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmToggleStatus}
              disabled={toggleStatusMutation.isPending}
              className={
                isDeactivating
                  ? "bg-amber-600 text-white hover:bg-amber-700"
                  : "bg-[#166534] text-white hover:bg-[#15803D]"
              }
            >
              {toggleStatusMutation.isPending
                ? "Memproses..."
                : isDeactivating
                  ? "Ya, Nonaktifkan"
                  : "Ya, Aktifkan"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Konfirmasi Hapus Permanen */}
      <AlertDialog
        open={Boolean(deletingStaff)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !deleteMutation.isPending) {
            setDeletingStaff(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Hapus permanen akun {deletingStaff?.username}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Tindakan ini tidak dapat dibatalkan. Data akun staff akan dihapus
              secara permanen dari database. Jika hanya ingin memblokir akses
              login, gunakan opsi Nonaktifkan.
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
              {deleteMutation.isPending ? "Menghapus..." : "Ya, Hapus Permanen"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}