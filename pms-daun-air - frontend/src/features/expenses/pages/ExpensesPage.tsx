import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DataTable, type ColumnDef } from "@/components/ui/DataTable";
import { formatDateID } from "@/lib/date";
import { formatRupiah } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import { useCreateExpense, useExpenses } from "../hooks/useExpenses";
import type { ExpenseItem } from "../types/expense.types";

export default function ExpensesPage() {
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  const { data: expenses = [], isLoading } = useExpenses();
  const createExpense = useCreateExpense();

  const [open, setOpen] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [category, setCategory] = useState("Utilitas Listrik & Air");
  const [expenseDate, setExpenseDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [description, setDescription] = useState("");
  const [amountInput, setAmountInput] = useState<string>("0");
  const [modalError, setModalError] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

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

  const filteredExpenses = useMemo(() => {
    if (categoryFilter === "ALL") return expenses;
    return expenses.filter((e) => e.category === categoryFilter);
  }, [expenses, categoryFilter]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createExpense.isPending) return;
    const cleanDesc = description.trim();
    const parsedAmount =
      amountInput.trim() === "" ? NaN : Number(amountInput);

    if (!cleanDesc) {
      setModalError("Deskripsi pengeluaran wajib diisi.");
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      const msg =
        "Nominal pengeluaran harus lebih besar dari 0 (CK_Expense_Amount).";
      setModalError(msg);
      setErrorBanner(msg);
      return;
    }

    try {
      setErrorBanner(null);
      setModalError(null);
      await createExpense.mutateAsync({
        propertyId: activePropertyId,
        category,
        expenseDate,
        description: cleanDesc,
        amount: parsedAmount,
      });
      handleOpenChange(false);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Gagal menyimpan pengeluaran.";
      setModalError(msg);
      setErrorBanner(msg);
    }
  };

  const columns: ColumnDef<ExpenseItem>[] = [
    {
      key: "date",
      header: "Tanggal",
      render: (row) => formatDateID(row.expenseDate),
    },
    {
      key: "category",
      header: "Kategori",
      render: (row) => <Badge variant="outline">{row.category}</Badge>,
    },
    {
      key: "description",
      header: "Keterangan",
      render: (row) => row.description,
    },
    {
      key: "amount",
      header: "Nominal",
      render: (row) => (
        <span className="font-semibold">{formatRupiah(row.amount)}</span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (row) => <StatusBadge status={row.status} />,
    },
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
        <Button
          onClick={() => {
            setErrorBanner(null);
            handleOpenChange(true);
          }}
        >
          <Plus className="mr-1.5 h-4 w-4" />
          Catat Pengeluaran
        </Button>
      </div>

      {errorBanner && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {errorBanner}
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
        emptyMessage="Belum ada pengeluaran operasional tercatat."
      />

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
    </div>
  );
}