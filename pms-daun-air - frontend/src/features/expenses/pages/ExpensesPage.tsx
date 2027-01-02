import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Ban, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DataTable, type ColumnDef } from "@/components/ui/DataTable";
import apiClient from "@/lib/axios";
import { formatDateID } from "@/lib/date";
import { formatRupiah } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import { usePropertiesList } from "@/features/properties/hooks/useProperties";
import { useCreateExpense, useExpensesPaginated } from "../hooks/useExpenses";
import type { ExpenseItem } from "../types/expense.types";

function isVoidedExpense(status?: string): boolean {
  const upper = (status ?? "").trim().toUpperCase();
  return upper === "VOID" || upper === "CANCELLED";
}

export default function ExpensesPage() {
  const queryClient = useQueryClient();
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  const isAdmin = useAuthStore((state) => state.hasRole(["ADMIN"]));
  const { data: properties = [] } = usePropertiesList();

  const [propertyFilter, setPropertyFilter] = useState<string>("ALL");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const { data: expensePage, isLoading } = useExpensesPaginated({
    propertyId: propertyFilter,
    page,
    limit,
  });
  const expenses = useMemo(() => expensePage?.items ?? [], [expensePage]);
  const createExpense = useCreateExpense();

  const voidExpenseMutation = useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
      await apiClient.post(`/expenses/${id}/void`, { reason });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["expenses"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    },
  });

  const propertyMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of properties) {
      map[p.id] = p.name;
    }
    return map;
  }, [properties]);

  const [open, setOpen] = useState(false);
  const [modalPropertyId, setModalPropertyId] = useState<string>("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [category, setCategory] = useState("Utilitas Listrik & Air");
  const [expenseDate, setExpenseDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [description, setDescription] = useState("");
  const [amountInput, setAmountInput] = useState<string>("0");
  const [modalError, setModalError] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  const [voidingExpense, setVoidingExpense] = useState<ExpenseItem | null>(
    null
  );
  const [voidReason, setVoidReason] = useState("");
  const [voidModalError, setVoidModalError] = useState<string | null>(null);

  const resolvedModalPropertyId =
    modalPropertyId ||
    (propertyFilter !== "ALL"
      ? propertyFilter
      : properties[0]?.id ?? activePropertyId);

  const resetForm = () => {
    setCategory("Utilitas Listrik & Air");
    setExpenseDate(new Date().toISOString().slice(0, 10));
    setDescription("");
    setAmountInput("0");
    setModalError(null);
  };

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) {
      resetForm();
    }
  };

  const handleVoidModalChange = (nextOpen: boolean) => {
    if (!nextOpen && voidExpenseMutation.isPending) return;
    if (!nextOpen) {
      setVoidingExpense(null);
      setVoidReason("");
      setVoidModalError(null);
    }
  };

  const filteredExpenses = useMemo(() => {
    if (categoryFilter === "ALL") return expenses;
    return expenses.filter((e) => e.category === categoryFilter);
  }, [expenses, categoryFilter]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createExpense.isPending) return;
    const cleanDesc = description.trim();
    const parsedAmount = amountInput.trim() === "" ? NaN : Number(amountInput);

    if (!resolvedModalPropertyId) {
      setModalError("Pilih properti pengeluaran terlebih dahulu.");
      return;
    }
    if (!cleanDesc) {
      setModalError("Deskripsi pengeluaran wajib diisi.");
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      const msg = "Nominal pengeluaran harus lebih besar dari 0.";
      setModalError(msg);
      setErrorBanner(msg);
      return;
    }

    try {
      setErrorBanner(null);
      setSuccessBanner(null);
      setModalError(null);
      await createExpense.mutateAsync({
        propertyId: resolvedModalPropertyId,
        category,
        expenseDate,
        description: cleanDesc,
        amount: parsedAmount,
      });
      setSuccessBanner("Pengeluaran operasional berhasil dicatat.");
      handleOpenChange(false);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Gagal menyimpan pengeluaran.";
      setModalError(msg);
      setErrorBanner(msg);
    }
  };

  const handleConfirmVoid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidingExpense || voidExpenseMutation.isPending) return;

    const cleanReason = voidReason.trim();
    if (cleanReason.length < 3) {
      setVoidModalError("Alasan pembatalan wajib diisi minimal 3 karakter.");
      return;
    }

    try {
      setVoidModalError(null);
      setErrorBanner(null);
      setSuccessBanner(null);
      await voidExpenseMutation.mutateAsync({
        id: voidingExpense.id,
        reason: cleanReason,
      });
      setSuccessBanner(
        `Pengeluaran "${voidingExpense.description}" berhasil dibatalkan (VOID).`
      );
      setVoidingExpense(null);
      setVoidReason("");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Gagal membatalkan pengeluaran.";
      setVoidModalError(msg);
      setErrorBanner(msg);
    }
  };

  const columns: ColumnDef<ExpenseItem>[] = [
    {
      key: "date",
      header: "Tanggal",
      render: (row) => (
        <div>
          <p>{formatDateID(row.expenseDate)}</p>
          {propertyMap[row.propertyId] && (
            <p className="text-xs text-muted-foreground">
              {propertyMap[row.propertyId]}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "category",
      header: "Kategori",
      render: (row) => <Badge variant="outline">{row.category}</Badge>,
    },
    {
      key: "description",
      header: "Keterangan",
      render: (row) => (
        <span
          className={
            isVoidedExpense(row.status)
              ? "text-muted-foreground line-through"
              : undefined
          }
        >
          {row.description}
        </span>
      ),
    },
    {
      key: "amount",
      header: "Nominal",
      render: (row) => (
        <span
          className={`font-semibold ${isVoidedExpense(row.status)
              ? "text-muted-foreground line-through"
              : ""
            }`}
        >
          {formatRupiah(row.amount)}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (row) => <StatusBadge status={row.status} />,
    },
    ...(isAdmin
      ? [
        {
          key: "actions",
          header: "Aksi",
          className: "text-right",
          render: (row: ExpenseItem) =>
            isVoidedExpense(row.status) ? (
              <span className="text-xs text-muted-foreground">
                Dibatalkan
              </span>
            ) : (
              <Button
                size="sm"
                variant="outline"
                className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={() => {
                  setErrorBanner(null);
                  setSuccessBanner(null);
                  setVoidModalError(null);
                  setVoidReason("");
                  setVoidingExpense(row);
                }}
              >
                <Ban className="mr-1.5 h-3.5 w-3.5" />
                Void
              </Button>
            ),
        },
      ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Operational Expenses
          </h1>
          <p className="text-sm text-muted-foreground">
            Pencatatan biaya operasional properti (status otomatis POSTED).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter properti pengeluaran"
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

          <Button
            onClick={() => {
              setErrorBanner(null);
              setSuccessBanner(null);
              setModalPropertyId(
                propertyFilter !== "ALL"
                  ? propertyFilter
                  : properties[0]?.id ?? activePropertyId
              );
              handleOpenChange(true);
            }}
          >
            <Plus className="mr-1.5 h-4 w-4" />
            Catat Pengeluaran
          </Button>
        </div>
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

      <div className="flex flex-wrap gap-1.5">
        {[
          "ALL",
          "Utilitas Listrik & Air",
          "Pemeliharaan Teknis",
          "Kebersihan & Keamanan",
        ].map((cat) => (
          <Button
            key={cat}
            size="sm"
            variant={categoryFilter === cat ? "default" : "outline"}
            onClick={() => setCategoryFilter(cat)}
          >
            {cat}
          </Button>
        ))}
      </div>

      <DataTable
        columns={columns}
        data={filteredExpenses}
        keyExtractor={(row) => row.id}
        isLoading={isLoading}
        rowClassName={(row) =>
          isVoidedExpense(row.status) ? "bg-slate-50/70 opacity-70" : undefined
        }
        emptyMessage="Belum ada pengeluaran operasional tercatat."
        pagination={{
          page: expensePage?.page ?? page,
          limit: expensePage?.limit ?? limit,
          total: expensePage?.total ?? filteredExpenses.length,
          onPageChange: setPage,
          onLimitChange: (nextLimit) => {
            setLimit(nextLimit);
            setPage(1);
          },
        }}
      />

      {/* Modal Catat Pengeluaran */}
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Catat Pengeluaran Operasional</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-3.5">
            {modalError && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {modalError}
              </div>
            )}
            {properties.length > 0 && (
              <div className="space-y-1">
                <Label htmlFor="expensePropertySelect">Properti</Label>
                <select
                  id="expensePropertySelect"
                  value={resolvedModalPropertyId}
                  onChange={(e) => setModalPropertyId(e.target.value)}
                  className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm"
                >
                  {properties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.propertyCode
                        ? `${p.propertyCode} — ${p.name}`
                        : p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Kategori</Label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm"
                >
                  <option value="Utilitas Listrik & Air">
                    Utilitas Listrik & Air
                  </option>
                  <option value="Pemeliharaan Teknis">
                    Pemeliharaan Teknis
                  </option>
                  <option value="Kebersihan & Keamanan">
                    Kebersihan & Keamanan
                  </option>
                </select>
              </div>
              <div className="space-y-1">
                <Label>Tanggal</Label>
                <Input
                  type="date"
                  value={expenseDate}
                  onChange={(e) => setExpenseDate(e.target.value)}
                  required
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Deskripsi Pengeluaran</Label>
              <Input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1">
              <Label>Nominal (Rp &gt; 0)</Label>
              <Input
                type="number"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                required
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleOpenChange(false)}
                disabled={createExpense.isPending}
              >
                Batal
              </Button>
              <Button type="submit" disabled={createExpense.isPending}>
                {createExpense.isPending
                  ? "Menyimpan..."
                  : "Simpan Pengeluaran"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Konfirmasi Void Pengeluaran */}
      <Dialog
        open={Boolean(voidingExpense)}
        onOpenChange={handleVoidModalChange}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Batalkan (Void) Pengeluaran?</DialogTitle>
            <DialogDescription>
              Pengeluaran{" "}
              <strong>
                {voidingExpense?.description} (
                {formatRupiah(voidingExpense?.amount ?? 0)})
              </strong>{" "}
              akan ditandai sebagai <strong>VOID</strong> dan tetap tersimpan di
              riwayat demi jejak audit keuangan.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmVoid} className="space-y-3.5">
            {voidModalError && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {voidModalError}
              </div>
            )}
            <div className="space-y-1">
              <Label htmlFor="voidReasonInput">
                Alasan Pembatalan (Wajib)
              </Label>
              <Textarea
                id="voidReasonInput"
                rows={3}
                placeholder="Contoh: Salah input nominal / data duplikat / data uji coba..."
                value={voidReason}
                onChange={(e) => {
                  setVoidReason(e.target.value);
                  setVoidModalError(null);
                }}
                required
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleVoidModalChange(false)}
                disabled={voidExpenseMutation.isPending}
              >
                Batal
              </Button>
              <Button
                type="submit"
                variant="destructive"
                disabled={voidExpenseMutation.isPending}
              >
                {voidExpenseMutation.isPending
                  ? "Memproses..."
                  : "Konfirmasi Void"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}