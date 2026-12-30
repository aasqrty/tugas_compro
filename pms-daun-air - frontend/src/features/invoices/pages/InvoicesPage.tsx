import { useMemo, useState } from "react";
import { CreditCard, FilePlus2, ListPlus, Printer, Send } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import { formatDateID } from "@/lib/date";
import { formatRupiah } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import { usePropertiesList } from "@/features/properties/hooks/useProperties";
import { useContracts } from "@/features/contracts/hooks/useContracts";
import {
  useInvoiceMutations,
  useInvoicesPaginated,
} from "../hooks/useInvoices";
import type { InvoiceItem } from "../types/invoice.types";
import { printInvoicePdf } from "../utils/printInvoicePdf";

function getInvoiceRemaining(inv: InvoiceItem): number {
  if (typeof inv.balanceAmount === "number") {
    return Math.max(0, inv.balanceAmount);
  }
  const paid = typeof inv.paidAmount === "number" ? inv.paidAmount : 0;
  return Math.max(0, inv.totalAmount - paid);
}

export default function InvoicesPage() {
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  const { data: properties = [] } = usePropertiesList();

  const [propertyFilter, setPropertyFilter] = useState<string>("ALL");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const { data: invoicePage, isLoading } = useInvoicesPaginated({
    propertyId: propertyFilter,
    page,
    limit,
  });
  const invoices = invoicePage?.items ?? [];

  const propertyMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of properties) {
      map[p.id] = p.name;
    }
    return map;
  }, [properties]);

  const {
    createDraftMutation,
    addItemMutation,
    issueMutation,
    recordPaymentMutation,
  } = useInvoiceMutations();

  const [createOpen, setCreateOpen] = useState(false);
  const [modalPropertyId, setModalPropertyId] = useState("");
  const resolvedModalPropertyId =
    modalPropertyId ||
    (propertyFilter !== "ALL"
      ? propertyFilter
      : properties[0]?.id ?? activePropertyId);
  const { data: modalContracts = [] } = useContracts(resolvedModalPropertyId);
  const activeContracts = useMemo(
    () => modalContracts.filter((c) => c.contractStatus === "ACTIVE"),
    [modalContracts]
  );

  const [selectedContractId, setSelectedContractId] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [dueDate, setDueDate] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);

  const [detailInvoice, setDetailInvoice] = useState<InvoiceItem | null>(null);
  const [itemDesc, setItemDesc] = useState("");
  const [itemQtyInput, setItemQtyInput] = useState("1");
  const [itemPriceInput, setItemPriceInput] = useState("0");
  const [detailError, setDetailError] = useState<string | null>(null);

  const [paymentInvoice, setPaymentInvoice] = useState<InvoiceItem | null>(
    null
  );
  const [paymentAmountInput, setPaymentAmountInput] = useState("");
  const [paymentRefInput, setPaymentRefInput] = useState("");
  const [paymentError, setPaymentError] = useState<string | null>(null);

  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const handleCreateModalChange = (nextOpen: boolean) => {
    setCreateOpen(nextOpen);
    setCreateError(null);
    if (!nextOpen) {
      setSelectedContractId("");
      setInvoiceDate(new Date().toISOString().slice(0, 10));
      setDueDate("");
    }
  };

  const handleDetailModalChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setDetailInvoice(null);
      setItemDesc("");
      setItemQtyInput("1");
      setItemPriceInput("0");
      setDetailError(null);
    }
  };

  const handlePaymentModalChange = (nextOpen: boolean) => {
    if (!nextOpen && !recordPaymentMutation.isPending) {
      setPaymentInvoice(null);
      setPaymentAmountInput("");
      setPaymentRefInput("");
      setPaymentError(null);
    }
  };

  const activeInvoice = detailInvoice
    ? invoices.find((i) => i.id === detailInvoice.id) ?? detailInvoice
    : null;

  const activePaymentInvoice = paymentInvoice
    ? invoices.find((i) => i.id === paymentInvoice.id) ?? paymentInvoice
    : null;

  const handleCreateDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createDraftMutation.isPending) return;
    const contract = activeContracts.find((c) => c.id === selectedContractId);
    if (!contract) {
      const msg = "Pilih kontrak sewa aktif terlebih dahulu.";
      setCreateError(msg);
      setErrorBanner(msg);
      return;
    }
    if (!invoiceDate || !dueDate) {
      const msg = "Tanggal tagihan dan jatuh tempo wajib diisi.";
      setCreateError(msg);
      setErrorBanner(msg);
      return;
    }
    try {
      setErrorBanner(null);
      setCreateError(null);
      const members = contract.members ?? [];
      const primary = members.find((m) => m.isPrimary) ?? members[0];
      await createDraftMutation.mutateAsync({
        propertyId: contract.propertyId || resolvedModalPropertyId,
        contractId: contract.id,
        contractNumber: contract.contractNumber,
        customerName: primary?.customerName ?? "Penghuni",
        unitCode: contract.unitCode,
        invoiceDate,
        dueDate,
      });
      handleCreateModalChange(false);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Gagal membuat draft invoice.";
      setCreateError(msg);
      setErrorBanner(msg);
    }
  };

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeInvoice || addItemMutation.isPending) return;
    const cleanDesc = itemDesc.trim();
    const parsedQty = itemQtyInput.trim() === "" ? NaN : Number(itemQtyInput);
    const parsedPrice =
      itemPriceInput.trim() === "" ? NaN : Number(itemPriceInput);

    if (!cleanDesc) {
      const msg = "Deskripsi rincian item wajib diisi.";
      setDetailError(msg);
      return;
    }
    if (
      !Number.isFinite(parsedQty) ||
      parsedQty <= 0 ||
      !Number.isFinite(parsedPrice) ||
      parsedPrice < 0
    ) {
      const msg =
        "Kuantitas harus lebih besar dari 0 dan tarif satuan tidak boleh negatif.";
      setDetailError(msg);
      setErrorBanner(msg);
      return;
    }

    try {
      setErrorBanner(null);
      setDetailError(null);
      await addItemMutation.mutateAsync({
        invoiceId: activeInvoice.id,
        item: {
          description: cleanDesc,
          quantity: parsedQty,
          unitPrice: parsedPrice,
        },
      });
      setItemDesc("");
      setItemQtyInput("1");
      setItemPriceInput("0");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Gagal menambah item tagihan.";
      setDetailError(msg);
      setErrorBanner(msg);
    }
  };

  const handleIssue = async (invoice: InvoiceItem) => {
    if (issueMutation.isPending) return;
    try {
      setErrorBanner(null);
      await issueMutation.mutateAsync(invoice.id);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Gagal menerbitkan invoice."
      );
    }
  };

  const openPaymentModal = (invoice: InvoiceItem) => {
    const remaining = getInvoiceRemaining(invoice);
    setErrorBanner(null);
    setPaymentError(null);
    setPaymentInvoice(invoice);
    setPaymentAmountInput(remaining > 0 ? String(remaining) : "");
    setPaymentRefInput("");
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePaymentInvoice || recordPaymentMutation.isPending) return;

    const remaining = getInvoiceRemaining(activePaymentInvoice);
    const parsedAmount =
      paymentAmountInput.trim() === "" ? NaN : Number(paymentAmountInput);

    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setPaymentError("Nominal pembayaran harus lebih besar dari Rp 0.");
      return;
    }
    if (parsedAmount > remaining + 0.01) {
      setPaymentError(
        `Nominal pembayaran melebihi sisa tagihan (${formatRupiah(remaining)}).`
      );
      return;
    }

    try {
      setErrorBanner(null);
      setPaymentError(null);
      await recordPaymentMutation.mutateAsync({
        invoiceId: activePaymentInvoice.id,
        amount: parsedAmount,
        referenceNo: paymentRefInput.trim() || undefined,
      });
      setPaymentInvoice(null);
      setPaymentAmountInput("");
      setPaymentRefInput("");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Gagal mencatat pembayaran.";
      setPaymentError(msg);
      setErrorBanner(msg);
    }
  };

  const columns: ColumnDef<InvoiceItem>[] = [
    {
      key: "invoiceNumber",
      header: "No. Invoice & Kontrak",
      render: (row) => (
        <div>
          <p className="font-semibold">{row.invoiceNumber}</p>
          <p className="text-xs text-muted-foreground">
            {row.contractNumber || "-"} • Unit {row.unitCode || "-"}
            {row.propertyId && propertyMap[row.propertyId]
              ? ` • ${propertyMap[row.propertyId]}`
              : ""}
          </p>
        </div>
      ),
    },
    {
      key: "customer",
      header: "Penghuni",
      render: (row) => row.customerName,
    },
    {
      key: "dates",
      header: "Tanggal / Jatuh Tempo",
      render: (row) => (
        <div className="text-xs">
          <p>Terbit: {formatDateID(row.invoiceDate)}</p>
          <p className="text-muted-foreground">
            Tempo: {formatDateID(row.dueDate)}
          </p>
        </div>
      ),
    },
    {
      key: "totalAmount",
      header: "Total Tagihan",
      render: (row) => {
        const paid = row.paidAmount ?? 0;
        const remaining = getInvoiceRemaining(row);
        return (
          <div>
            <p className="font-semibold">{formatRupiah(row.totalAmount)}</p>
            {row.status !== "DRAFT" && paid > 0 ? (
              <p className="text-xs text-emerald-700">
                Terbayar: {formatRupiah(paid)}
                {remaining > 0 ? ` • Sisa: ${formatRupiah(remaining)}` : ""}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                {(row.items ?? []).length} baris rincian
              </p>
            )}
          </div>
        );
      },
    },
    {
      key: "status",
      header: "Status",
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "actions",
      header: "Aksi",
      className: "text-right",
      render: (row) => {
        const remaining = getInvoiceRemaining(row);
        const canPay =
          (row.status === "ISSUED" || row.status === "OVERDUE") &&
          remaining > 0;

        return (
          <div className="flex flex-wrap justify-end gap-1.5">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setErrorBanner(null);
                setDetailError(null);
                setDetailInvoice(row);
              }}
            >
              <ListPlus className="mr-1.5 h-3.5 w-3.5" />
              Rincian ({(row.items ?? []).length})
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => printInvoicePdf(row)}
              title="Cetak atau simpan invoice sebagai PDF"
            >
              <Printer className="mr-1.5 h-3.5 w-3.5" />
              Cetak PDF
            </Button>
            {row.status === "DRAFT" && (
              <Button
                size="sm"
                onClick={() => handleIssue(row)}
                disabled={issueMutation.isPending}
              >
                <Send className="mr-1.5 h-3.5 w-3.5" />
                Issue Invoice
              </Button>
            )}
            {canPay && (
              <Button
                size="sm"
                onClick={() => openPaymentModal(row)}
                disabled={recordPaymentMutation.isPending}
                className="bg-[#166534] text-white hover:bg-[#15803D]"
              >
                <CreditCard className="mr-1.5 h-3.5 w-3.5" />
                Catat Pembayaran
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Billing & Invoices
          </h1>
          <p className="text-sm text-muted-foreground">
            Pembuatan draft tagihan, penerbitan invoice, serta pencatatan
            pembayaran penghuni.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter properti tagihan"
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
              const nextProp =
                propertyFilter !== "ALL"
                  ? propertyFilter
                  : properties[0]?.id ?? activePropertyId;
              setModalPropertyId(nextProp);
              setSelectedContractId("");
              setCreateOpen(true);
            }}
          >
            <FilePlus2 className="mr-1.5 h-4 w-4" />
            Create Invoice
          </Button>
        </div>
      </div>

      {errorBanner && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {errorBanner}
        </div>
      )}

      <DataTable
        columns={columns}
        data={invoices}
        keyExtractor={(row) => row.id}
        isLoading={isLoading}
        emptyMessage="Belum ada data tagihan."
        pagination={{
          page: invoicePage?.page ?? page,
          limit: invoicePage?.limit ?? limit,
          total: invoicePage?.total ?? invoices.length,
          onPageChange: setPage,
          onLimitChange: (nextLimit) => {
            setLimit(nextLimit);
            setPage(1);
          },
        }}
      />

      {/* Modal Create Draft Invoice */}
      <Dialog open={createOpen} onOpenChange={handleCreateModalChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Buat Draft Tagihan Baru</DialogTitle>
            <DialogDescription>
              Tagihan awal disimpan sebagai DRAFT sebelum rincian item diisi dan
              diterbitkan.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateDraft} className="space-y-4">
            {createError && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {createError}
              </div>
            )}
            {properties.length > 0 && (
              <div className="space-y-1.5">
                <Label htmlFor="invoicePropertySelect">Properti</Label>
                <select
                  id="invoicePropertySelect"
                  value={resolvedModalPropertyId}
                  onChange={(e) => {
                    setModalPropertyId(e.target.value);
                    setSelectedContractId("");
                  }}
                  className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none"
                >
                  {properties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.propertyCode ? `${p.propertyCode} — ${p.name}` : p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="contractSelect">Kontrak Sewa Aktif</Label>
              <select
                id="contractSelect"
                value={selectedContractId}
                onChange={(e) => setSelectedContractId(e.target.value)}
                className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none"
              >
                <option value="">-- Pilih Kontrak --</option>
                {activeContracts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.contractNumber} — Unit {c.unitCode}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="invDate">Tanggal Tagihan</Label>
                <Input
                  id="invDate"
                  type="date"
                  value={invoiceDate}
                  onChange={(e) => setInvoiceDate(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="dueDate">Jatuh Tempo</Label>
                <Input
                  id="dueDate"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  required
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleCreateModalChange(false)}
                disabled={createDraftMutation.isPending}
              >
                Batal
              </Button>
              <Button type="submit" disabled={createDraftMutation.isPending}>
                {createDraftMutation.isPending ? "Menyimpan..." : "Simpan Draft"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Catat Pembayaran */}
      <Dialog
        open={Boolean(activePaymentInvoice)}
        onOpenChange={handlePaymentModalChange}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              Catat Pembayaran — {activePaymentInvoice?.invoiceNumber}
            </DialogTitle>
            <DialogDescription>
              Penghuni: {activePaymentInvoice?.customerName} • Unit{" "}
              {activePaymentInvoice?.unitCode || "-"}
            </DialogDescription>
          </DialogHeader>

          {activePaymentInvoice && (
            <form onSubmit={handleRecordPayment} className="space-y-4">
              {paymentError && (
                <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  {paymentError}
                </div>
              )}

              <div className="grid grid-cols-3 gap-2 rounded-lg border bg-muted/30 p-3 text-xs">
                <div>
                  <p className="text-muted-foreground">Total Tagihan</p>
                  <p className="font-semibold text-foreground">
                    {formatRupiah(activePaymentInvoice.totalAmount)}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Sudah Dibayar</p>
                  <p className="font-semibold text-emerald-700">
                    {formatRupiah(activePaymentInvoice.paidAmount ?? 0)}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Sisa Tagihan</p>
                  <p className="font-semibold text-amber-700">
                    {formatRupiah(getInvoiceRemaining(activePaymentInvoice))}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="paymentAmount">Nominal Pembayaran (Rp)</Label>
                  <button
                    type="button"
                    onClick={() =>
                      setPaymentAmountInput(
                        String(getInvoiceRemaining(activePaymentInvoice))
                      )
                    }
                    className="text-xs font-medium text-[#166534] hover:underline"
                  >
                    Lunasi Penuh
                  </button>
                </div>
                <Input
                  id="paymentAmount"
                  type="number"
                  min={1}
                  step="any"
                  value={paymentAmountInput}
                  onChange={(e) => setPaymentAmountInput(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="paymentRef">
                  Nomor Referensi / Catatan (Opsional)
                </Label>
                <Input
                  id="paymentRef"
                  placeholder="Misal: TRF-BCA-20261230"
                  value={paymentRefInput}
                  onChange={(e) => setPaymentRefInput(e.target.value)}
                />
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handlePaymentModalChange(false)}
                  disabled={recordPaymentMutation.isPending}
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  disabled={recordPaymentMutation.isPending}
                  className="bg-[#166534] text-white hover:bg-[#15803D]"
                >
                  {recordPaymentMutation.isPending
                    ? "Menyimpan..."
                    : "Simpan Pembayaran"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal Rincian Item Tagihan (InvoiceDetail) */}
      <Dialog
        open={Boolean(activeInvoice)}
        onOpenChange={handleDetailModalChange}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Rincian Item — {activeInvoice?.invoiceNumber}
            </DialogTitle>
            <DialogDescription>
              Status: {activeInvoice?.status} • Total:{" "}
              {formatRupiah(activeInvoice?.totalAmount ?? 0)}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Daftar Komponen Biaya</CardTitle>
                <CardDescription>
                  Subtotal & total dihitung otomatis dari kuantitas &times;
                  harga satuan.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {(activeInvoice?.items ?? []).length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Belum ada baris item pada draft ini.
                  </p>
                ) : (
                  (activeInvoice?.items ?? []).map((it) => (
                    <div
                      key={it.id}
                      className="flex items-center justify-between border-b pb-1.5 last:border-none"
                    >
                      <div>
                        <p className="font-medium">{it.description}</p>
                        <p className="text-xs text-muted-foreground">
                          {it.quantity} x {formatRupiah(it.unitPrice)}
                        </p>
                      </div>
                      <span className="font-semibold">
                        {formatRupiah(it.subtotal)}
                      </span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            {activeInvoice?.status === "DRAFT" && (
              <form
                onSubmit={handleAddItem}
                className="space-y-3 rounded-lg border p-3"
              >
                <p className="text-xs font-semibold">Tambah Baris Rincian</p>
                {detailError && (
                  <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                    {detailError}
                  </div>
                )}
                <Input
                  placeholder="Deskripsi (misal: Sewa Kamar / Kebersihan)"
                  value={itemDesc}
                  onChange={(e) => setItemDesc(e.target.value)}
                  required
                />
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label className="text-xs">Qty</Label>
                    <Input
                      type="number"
                      value={itemQtyInput}
                      onChange={(e) => setItemQtyInput(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Harga Satuan (Rp)</Label>
                    <Input
                      type="number"
                      value={itemPriceInput}
                      onChange={(e) => setItemPriceInput(e.target.value)}
                    />
                  </div>
                </div>
                <Button
                  type="submit"
                  size="sm"
                  disabled={addItemMutation.isPending}
                >
                  {addItemMutation.isPending ? "Menambahkan..." : "Tambah Item"}
                </Button>
              </form>
            )}

            {activeInvoice && (
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => printInvoicePdf(activeInvoice)}
                >
                  <Printer className="mr-1.5 h-4 w-4" />
                  Cetak / Simpan PDF
                </Button>
              </DialogFooter>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}