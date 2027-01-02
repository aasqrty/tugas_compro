import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Ban,
  Building2,
  CheckCircle2,
  ChevronDown,
  Clock,
  CreditCard,
  FileEdit,
  FilePlus2,
  ListPlus,
  Printer,
  ReceiptText,
  Search,
  Send,
  Sparkles,
} from "lucide-react";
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
import { useContracts } from "@/features/contracts/hooks/useContracts";
import {
  useInvoiceMutations,
  useInvoicesPaginated,
} from "../hooks/useInvoices";
import type { InvoiceItem } from "../types/invoice.types";
import { printInvoicePdf } from "../utils/printInvoicePdf";

type StatusTab = "ALL" | "DRAFT" | "ISSUED" | "PAID" | "OVERDUE" | "VOID";

function isVoidedInvoice(status?: string): boolean {
  const upper = (status ?? "").trim().toUpperCase();
  return upper === "VOID" || upper === "CANCELLED";
}

function getInvoiceRemaining(inv: InvoiceItem): number {
  if (isVoidedInvoice(inv.status)) return 0;
  if (typeof inv.balanceAmount === "number") {
    return Math.max(0, inv.balanceAmount);
  }
  const paid = typeof inv.paidAmount === "number" ? inv.paidAmount : 0;
  return Math.max(0, inv.totalAmount - paid);
}

/** Membaca tarif sewa dari objek kontrak secara aman tanpa merusak tipe TypeScript */
function extractContractRent(contract: unknown): number {
  if (!contract || typeof contract !== "object") return 0;
  const rec = contract as Record<string, unknown>;
  const candidates = [
    rec.rentAmount,
    rec.baseRent,
    rec.agreedRent,
    rec.rentPrice,
    rec.price,
    rec.rate,
    rec.monthlyRent,
  ];
  for (const val of candidates) {
    if (typeof val === "number" && Number.isFinite(val) && val > 0) {
      return val;
    }
    if (typeof val === "string" && val.trim() !== "") {
      const parsed = Number(val);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }
  return 0;
}

/** Membaca ID invoice baru dari hasil mutasi secara aman */
function extractCreatedInvoiceId(result: unknown): string | null {
  if (!result || typeof result !== "object") return null;
  const rec = result as Record<string, unknown>;
  if (typeof rec.id === "string" && rec.id) return rec.id;
  if (typeof rec.id === "number") return String(rec.id);
  if (rec.data && typeof rec.data === "object") {
    const nested = rec.data as Record<string, unknown>;
    if (typeof nested.id === "string" && nested.id) return nested.id;
    if (typeof nested.id === "number") return String(nested.id);
  }
  return null;
}

export default function InvoicesPage() {
  const queryClient = useQueryClient();
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  const isAdmin = useAuthStore((state) => state.hasRole(["ADMIN"]));
  const { data: properties = [] } = usePropertiesList();

  const [propertyFilter, setPropertyFilter] = useState<string>("ALL");
  const [statusTab, setStatusTab] = useState<StatusTab>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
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

  const voidInvoiceMutation = useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
      await apiClient.post(`/invoices/${id}/void`, { reason });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    },
  });

  // State Modal Create Invoice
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
  const [autoAddRent, setAutoAddRent] = useState(true);
  const [initialRentQty, setInitialRentQty] = useState("1");
  const [initialRentPrice, setInitialRentPrice] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);

  // State Modal Rincian Item
  const [detailInvoice, setDetailInvoice] = useState<InvoiceItem | null>(null);
  const [itemDesc, setItemDesc] = useState("");
  const [itemQtyInput, setItemQtyInput] = useState("1");
  const [itemPriceInput, setItemPriceInput] = useState("");
  const [detailError, setDetailError] = useState<string | null>(null);

  // State Modal Pembayaran
  const [paymentInvoice, setPaymentInvoice] = useState<InvoiceItem | null>(
    null
  );
  const [paymentAmountInput, setPaymentAmountInput] = useState("");
  const [paymentRefInput, setPaymentRefInput] = useState("");
  const [paymentError, setPaymentError] = useState<string | null>(null);

  // State Modal Void / Batalkan Invoice
  const [voidingInvoice, setVoidingInvoice] = useState<InvoiceItem | null>(
    null
  );
  const [voidReason, setVoidReason] = useState("");
  const [voidModalError, setVoidModalError] = useState<string | null>(null);

  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  const activeInvoice = detailInvoice
    ? invoices.find((i) => i.id === detailInvoice.id) ?? detailInvoice
    : null;

  const activePaymentInvoice = paymentInvoice
    ? invoices.find((i) => i.id === paymentInvoice.id) ?? paymentInvoice
    : null;

  // Ambil daftar kontrak untuk properti milik activeInvoice (untuk tombol isi cepat di modal rincian)
  const detailPropertyId =
    activeInvoice?.propertyId || resolvedModalPropertyId;
  const { data: detailContracts = [] } = useContracts(detailPropertyId);

  const matchedDetailContract = useMemo(() => {
    if (!activeInvoice) return null;
    return (
      detailContracts.find(
        (c) =>
          c.id === activeInvoice.contractId ||
          (activeInvoice.contractNumber &&
            c.contractNumber === activeInvoice.contractNumber)
      ) ?? null
    );
  }, [activeInvoice, detailContracts]);

  const matchedDetailRent = useMemo(
    () => extractContractRent(matchedDetailContract),
    [matchedDetailContract]
  );

  // Ringkasan KPI dari daftar invoice (kecualikan DRAFT & VOID dari total tagihan)
  const summaryStats = useMemo(() => {
    let totalBilled = 0;
    let totalPaid = 0;
    let totalOutstanding = 0;
    let draftCount = 0;
    let issuedCount = 0;
    let paidCount = 0;
    let overdueCount = 0;
    let voidCount = 0;

    for (const inv of invoices) {
      const status = String(inv.status).toUpperCase();
      if (status === "DRAFT") {
        draftCount += 1;
      } else if (status === "VOID" || status === "CANCELLED") {
        voidCount += 1;
      } else {
        totalBilled += inv.totalAmount;
        totalPaid += inv.paidAmount ?? 0;
        totalOutstanding += getInvoiceRemaining(inv);
      }
      if (status === "ISSUED") issuedCount += 1;
      if (status === "PAID") paidCount += 1;
      if (status === "OVERDUE") overdueCount += 1;
    }

    return {
      totalBilled,
      totalPaid,
      totalOutstanding,
      draftCount,
      issuedCount,
      paidCount,
      overdueCount,
      voidCount,
    };
  }, [invoices]);

  // Filter status & pencarian lokal
  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return invoices.filter((inv) => {
      const upperStatus = String(inv.status).toUpperCase();
      const matchesStatus =
        statusTab === "ALL" ||
        (statusTab === "VOID"
          ? isVoidedInvoice(upperStatus)
          : upperStatus === statusTab);
      const matchesSearch =
        !q ||
        inv.invoiceNumber.toLowerCase().includes(q) ||
        (inv.contractNumber?.toLowerCase().includes(q) ?? false) ||
        (inv.unitCode?.toLowerCase().includes(q) ?? false) ||
        inv.customerName.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [invoices, statusTab, searchQuery]);

  const selectedModalContract = useMemo(
    () => activeContracts.find((c) => c.id === selectedContractId) ?? null,
    [activeContracts, selectedContractId]
  );

  const handleSelectContract = (contractId: string) => {
    setSelectedContractId(contractId);
    setCreateError(null);
    const found = activeContracts.find((c) => c.id === contractId);
    if (found) {
      const rent = extractContractRent(found);
      setInitialRentPrice(rent > 0 ? String(rent) : "");
      setInitialRentQty("1");
    } else {
      setInitialRentPrice("");
    }
  };

  const handleCreateModalChange = (nextOpen: boolean) => {
    setCreateOpen(nextOpen);
    setCreateError(null);
    if (!nextOpen) {
      setSelectedContractId("");
      setInvoiceDate(new Date().toISOString().slice(0, 10));
      setDueDate("");
      setAutoAddRent(true);
      setInitialRentQty("1");
      setInitialRentPrice("");
    }
  };

  const handleDetailModalChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setDetailInvoice(null);
      setItemDesc("");
      setItemQtyInput("1");
      setItemPriceInput("");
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

  const handleVoidModalChange = (nextOpen: boolean) => {
    if (!nextOpen && voidInvoiceMutation.isPending) return;
    if (!nextOpen) {
      setVoidingInvoice(null);
      setVoidReason("");
      setVoidModalError(null);
    }
  };

  const handleCreateDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createDraftMutation.isPending || addItemMutation.isPending) return;

    const contract = selectedModalContract;
    if (!contract) {
      const msg = "Pilih kontrak sewa aktif terlebih dahulu.";
      setCreateError(msg);
      return;
    }
    if (!invoiceDate || !dueDate) {
      const msg = "Tanggal tagihan dan jatuh tempo wajib diisi.";
      setCreateError(msg);
      return;
    }
    if (dueDate < invoiceDate) {
      const msg =
        "Tanggal jatuh tempo tidak boleh lebih awal dari tanggal tagihan.";
      setCreateError(msg);
      return;
    }

    const parsedInitQty = Number(initialRentQty);
    const parsedInitPrice = Number(initialRentPrice);
    const shouldAddRentItem =
      autoAddRent &&
      initialRentPrice.trim() !== "" &&
      Number.isFinite(parsedInitPrice) &&
      parsedInitPrice > 0;

    if (autoAddRent && initialRentPrice.trim() !== "") {
      if (!Number.isFinite(parsedInitQty) || parsedInitQty <= 0) {
        setCreateError("Kuantitas sewa awal harus lebih besar dari 0.");
        return;
      }
      if (!Number.isFinite(parsedInitPrice) || parsedInitPrice < 0) {
        setCreateError("Tarif sewa satuan tidak boleh negatif.");
        return;
      }
    }

    try {
      setErrorBanner(null);
      setSuccessBanner(null);
      setCreateError(null);
      const members = contract.members ?? [];
      const primary = members.find((m) => m.isPrimary) ?? members[0];

      const createdResult: unknown = await createDraftMutation.mutateAsync({
        propertyId: contract.propertyId || resolvedModalPropertyId,
        contractId: contract.id,
        contractNumber: contract.contractNumber,
        customerName: primary?.customerName ?? "Penghuni",
        unitCode: contract.unitCode,
        invoiceDate,
        dueDate,
      });

      const createdId = extractCreatedInvoiceId(createdResult);
      if (createdId && shouldAddRentItem) {
        await addItemMutation.mutateAsync({
          invoiceId: createdId,
          item: {
            description: `Sewa Unit ${contract.unitCode} (${contract.contractNumber})`,
            quantity: parsedInitQty,
            unitPrice: parsedInitPrice,
          },
        });
        setSuccessBanner(
          "Draft tagihan berhasil dibuat beserta rincian sewa kontrak. Klik Issue Invoice untuk menerbitkannya."
        );
      } else {
        setSuccessBanner(
          "Draft tagihan berhasil dibuat. Klik tombol Rincian untuk menambahkan komponen biaya sebelum menerbitkan invoice."
        );
      }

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
      setDetailError("Deskripsi rincian item wajib diisi.");
      return;
    }
    if (
      !Number.isFinite(parsedQty) ||
      parsedQty <= 0 ||
      !Number.isFinite(parsedPrice) ||
      parsedPrice < 0
    ) {
      setDetailError(
        "Kuantitas harus lebih besar dari 0 dan tarif satuan tidak boleh negatif."
      );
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
      setItemPriceInput("");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Gagal menambah item tagihan.";
      setDetailError(msg);
      setErrorBanner(msg);
    }
  };

  const handleFillRentFromContract = () => {
    if (!activeInvoice) return;
    setDetailError(null);
    setItemDesc(
      `Sewa Unit ${activeInvoice.unitCode || "-"}${activeInvoice.contractNumber ? ` (${activeInvoice.contractNumber})` : ""
      }`
    );
    setItemQtyInput("1");
    if (matchedDetailRent > 0) {
      setItemPriceInput(String(matchedDetailRent));
    }
  };

  const handleIssue = async (invoice: InvoiceItem) => {
    if (issueMutation.isPending) return;
    if ((invoice.items ?? []).length === 0) {
      setErrorBanner(
        `Invoice ${invoice.invoiceNumber} belum memiliki rincian biaya. Tambahkan minimal 1 item di tombol Rincian terlebih dahulu.`
      );
      setDetailInvoice(invoice);
      return;
    }
    try {
      setErrorBanner(null);
      setSuccessBanner(null);
      await issueMutation.mutateAsync(invoice.id);
      setSuccessBanner(
        `Invoice ${invoice.invoiceNumber} berhasil diterbitkan (ISSUED).`
      );
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Gagal menerbitkan invoice."
      );
    }
  };

  const openPaymentModal = (invoice: InvoiceItem) => {
    const remaining = getInvoiceRemaining(invoice);
    setErrorBanner(null);
    setSuccessBanner(null);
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
      setSuccessBanner(null);
      setPaymentError(null);
      await recordPaymentMutation.mutateAsync({
        invoiceId: activePaymentInvoice.id,
        amount: parsedAmount,
        referenceNo: paymentRefInput.trim() || undefined,
      });
      setSuccessBanner(
        `Pembayaran sebesar ${formatRupiah(parsedAmount)} untuk ${activePaymentInvoice.invoiceNumber
        } berhasil dicatat.`
      );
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

  const handleConfirmVoid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidingInvoice || voidInvoiceMutation.isPending) return;

    const cleanReason = voidReason.trim();
    if (cleanReason.length < 3) {
      setVoidModalError("Alasan pembatalan wajib diisi minimal 3 karakter.");
      return;
    }

    try {
      setVoidModalError(null);
      setErrorBanner(null);
      setSuccessBanner(null);
      await voidInvoiceMutation.mutateAsync({
        id: voidingInvoice.id,
        reason: cleanReason,
      });
      setSuccessBanner(
        `Invoice ${voidingInvoice.invoiceNumber} berhasil dibatalkan (VOID).`
      );
      setVoidingInvoice(null);
      setVoidReason("");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Gagal membatalkan tagihan.";
      setVoidModalError(msg);
      setErrorBanner(msg);
    }
  };

  const previewSubtotal = useMemo(() => {
    const qty = Number(itemQtyInput);
    const price = Number(itemPriceInput);
    if (
      !Number.isFinite(qty) ||
      !Number.isFinite(price) ||
      qty <= 0 ||
      price < 0
    )
      return 0;
    return qty * price;
  }, [itemQtyInput, itemPriceInput]);

  const columns: ColumnDef<InvoiceItem>[] = [
    {
      key: "invoiceNumber",
      header: "No. Invoice & Kontrak",
      render: (row) => (
        <div>
          <p
            className={
              isVoidedInvoice(row.status)
                ? "font-semibold text-[#64748B] line-through"
                : "font-semibold text-[#0F172A]"
            }
          >
            {row.invoiceNumber}
          </p>
          <p className="text-xs text-[#64748B]">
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
      render: (row) => (
        <span className="font-medium text-[#334155]">{row.customerName}</span>
      ),
    },
    {
      key: "dates",
      header: "Tanggal / Jatuh Tempo",
      render: (row) => (
        <div className="text-xs">
          <p className="text-[#0F172A]">
            Terbit: {formatDateID(row.invoiceDate)}
          </p>
          <p className="text-[#64748B]">Tempo: {formatDateID(row.dueDate)}</p>
        </div>
      ),
    },
    {
      key: "totalAmount",
      header: "Total Tagihan",
      render: (row) => {
        const paid = row.paidAmount ?? 0;
        const remaining = getInvoiceRemaining(row);
        const itemCount = (row.items ?? []).length;
        const voided = isVoidedInvoice(row.status);

        return (
          <div className="tabular-nums">
            <p
              className={
                voided
                  ? "font-semibold text-[#64748B] line-through"
                  : "font-semibold text-[#0F172A]"
              }
            >
              {formatRupiah(row.totalAmount)}
            </p>
            {voided ? (
              <p className="text-xs text-[#64748B]">Tagihan dibatalkan</p>
            ) : row.status !== "DRAFT" && paid > 0 ? (
              <p className="text-xs text-[#166534]">
                Terbayar: {formatRupiah(paid)}
                {remaining > 0 ? ` • Sisa: ${formatRupiah(remaining)}` : ""}
              </p>
            ) : row.status === "DRAFT" && itemCount === 0 ? (
              <p className="text-xs font-medium text-[#D97706]">
                Belum ada rincian biaya
              </p>
            ) : (
              <p className="text-xs text-[#64748B]">
                {itemCount} baris rincian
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
        const paid = row.paidAmount ?? 0;
        const remaining = getInvoiceRemaining(row);
        const itemCount = (row.items ?? []).length;
        const voided = isVoidedInvoice(row.status);
        const canPay =
          (row.status === "ISSUED" || row.status === "OVERDUE") &&
          remaining > 0;
        const canVoid =
          isAdmin && !voided && row.status !== "PAID" && paid <= 0;

        return (
          <div className="flex flex-wrap justify-end gap-1.5">
            <button
              type="button"
              onClick={() => {
                setErrorBanner(null);
                setDetailError(null);
                setDetailInvoice(row);
              }}
              className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition ${row.status === "DRAFT" && itemCount === 0
                  ? "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309] hover:bg-[#FEF3C7]"
                  : "border-[#E2E8F0] bg-white text-[#334155] hover:bg-[#F8FAFC]"
                }`}
            >
              <ListPlus className="h-3.5 w-3.5" />
              Rincian ({itemCount})
            </button>

            <button
              type="button"
              onClick={() => printInvoicePdf(row)}
              title="Cetak atau simpan invoice sebagai PDF"
              className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#334155] transition hover:bg-[#F8FAFC]"
            >
              <Printer className="h-3.5 w-3.5 text-[#64748B]" />
              PDF
            </button>

            {row.status === "DRAFT" && (
              <button
                type="button"
                onClick={() => handleIssue(row)}
                disabled={issueMutation.isPending}
                title={
                  itemCount === 0
                    ? "Isi minimal 1 baris rincian biaya terlebih dahulu"
                    : "Terbitkan tagihan ini"
                }
                className="inline-flex items-center gap-1 rounded-md bg-[#166534] px-2.5 py-1 text-xs font-medium text-white transition hover:bg-[#15803D] disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                Issue
              </button>
            )}

            {canPay && (
              <button
                type="button"
                onClick={() => openPaymentModal(row)}
                disabled={recordPaymentMutation.isPending}
                className="inline-flex items-center gap-1 rounded-md bg-[#166534] px-2.5 py-1 text-xs font-medium text-white transition hover:bg-[#15803D] disabled:opacity-50"
              >
                <CreditCard className="h-3.5 w-3.5" />
                Bayar
              </button>
            )}

            {canVoid && (
              <button
                type="button"
                onClick={() => {
                  setErrorBanner(null);
                  setSuccessBanner(null);
                  setVoidModalError(null);
                  setVoidReason("");
                  setVoidingInvoice(row);
                }}
                disabled={voidInvoiceMutation.isPending}
                title="Batalkan (Void) tagihan ini"
                className="inline-flex items-center gap-1 rounded-md border border-destructive/40 bg-white px-2.5 py-1 text-xs font-medium text-destructive transition hover:bg-destructive/10 disabled:opacity-50"
              >
                <Ban className="h-3.5 w-3.5" />
                Void
              </button>
            )}
          </div>
        );
      },
    },
  ];

  const statusTabs: Array<{ key: StatusTab; label: string; count: number }> = [
    { key: "ALL", label: "Semua", count: invoices.length },
    { key: "DRAFT", label: "Draft", count: summaryStats.draftCount },
    { key: "ISSUED", label: "Issued", count: summaryStats.issuedCount },
    { key: "PAID", label: "Paid", count: summaryStats.paidCount },
    { key: "OVERDUE", label: "Overdue", count: summaryStats.overdueCount },
    { key: "VOID", label: "Void", count: summaryStats.voidCount },
  ];

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-[26px] leading-tight font-bold tracking-tight text-[#0F172A]">
            Billing &amp; Invoices
          </h1>
          <p className="mt-0.5 text-sm text-[#64748B]">
            Kelola tagihan sewa kontrak, biaya tambahan, penerbitan invoice, dan
            pencatatan pembayaran.
          </p>
        </div>

        <Button
          onClick={() => {
            setErrorBanner(null);
            setSuccessBanner(null);
            const nextProp =
              propertyFilter !== "ALL"
                ? propertyFilter
                : properties[0]?.id ?? activePropertyId;
            setModalPropertyId(nextProp);
            setSelectedContractId("");
            setCreateOpen(true);
          }}
          className="h-10 self-start rounded-lg bg-[#166534] px-4 text-sm font-semibold text-white shadow-xs hover:bg-[#15803D] sm:self-auto"
        >
          <FilePlus2 className="mr-1.5 h-4 w-4" />
          Create Invoice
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

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E2E8F0] bg-gradient-to-r from-[#FFFFFF] via-[#FFFFFF] to-[#F0FDF4]/70 p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-[#475569]">
              Total Tagihan Terbit
            </span>
            <ReceiptText className="h-4 w-4 text-[#166534]" />
          </div>
          <p className="mt-2.5 text-2xl font-bold text-[#0F172A] tabular-nums">
            {formatRupiah(summaryStats.totalBilled)}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            {summaryStats.issuedCount +
              summaryStats.paidCount +
              summaryStats.overdueCount}{" "}
            invoice aktif
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-gradient-to-r from-[#FFFFFF] via-[#FFFFFF] to-[#F0FDF4]/70 p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-[#475569]">
              Sudah Dibayar
            </span>
            <CheckCircle2 className="h-4 w-4 text-[#16A34A]" />
          </div>
          <p className="mt-2.5 text-2xl font-bold text-[#166534] tabular-nums">
            {formatRupiah(summaryStats.totalPaid)}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            {summaryStats.paidCount} invoice lunas
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-[#475569]">
              Sisa Belum Lunas
            </span>
            <Clock className="h-4 w-4 text-[#D97706]" />
          </div>
          <p className="mt-2.5 text-2xl font-bold text-[#0F172A] tabular-nums">
            {formatRupiah(summaryStats.totalOutstanding)}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            {summaryStats.issuedCount} Issued • {summaryStats.overdueCount}{" "}
            Overdue
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-[#475569]">
              Draft Menunggu Terbit
            </span>
            <FileEdit className="h-4 w-4 text-[#64748B]" />
          </div>
          <p className="mt-2.5 text-2xl font-bold text-[#0F172A] tabular-nums">
            {summaryStats.draftCount}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            Lengkapi rincian lalu klik Issue
          </p>
        </div>
      </div>

      {/* Underline Status Tabs */}
      <div className="flex flex-wrap items-center gap-6 border-b border-[#E2E8F0]">
        {statusTabs.map((tab) => {
          const isActive = statusTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusTab(tab.key)}
              className={`-mb-px inline-flex items-center gap-2 border-b-2 px-1 pb-3 text-sm font-semibold transition-colors ${isActive
                  ? "border-[#166534] text-[#0F172A]"
                  : "border-transparent text-[#64748B] hover:text-[#0F172A]"
                }`}
            >
              {tab.label}
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${isActive
                    ? "bg-[#166534] text-white"
                    : "bg-[#F1F5F9] text-[#64748B]"
                  }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search & Property Filter Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
          <input
            type="text"
            placeholder="Cari no. invoice, kontrak, unit, penghuni..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] pr-3 pl-10 text-sm text-[#0F172A] placeholder:text-[#94A3B8] shadow-2xs outline-none focus:border-[#166534]"
          />
        </div>

        <div className="relative w-full sm:w-56">
          <Building2
            size={15}
            className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[#94A3B8]"
          />
          <select
            aria-label="Filter properti tagihan"
            value={propertyFilter}
            onChange={(e) => {
              setPropertyFilter(e.target.value);
              setPage(1);
            }}
            className="h-10 w-full cursor-pointer appearance-none rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] pr-9 pl-9 text-sm text-[#0F172A] shadow-2xs outline-none focus:border-[#166534]"
          >
            <option value="ALL">Semua Properti</option>
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <ChevronDown
            size={15}
            className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[#64748B]"
          />
        </div>
      </div>

      {/* Invoices DataTable */}
      <DataTable
        columns={columns}
        data={filteredInvoices}
        keyExtractor={(row) => row.id}
        isLoading={isLoading}
        rowClassName={(row) =>
          isVoidedInvoice(row.status) ? "bg-slate-50/70 opacity-75" : undefined
        }
        emptyMessage={
          searchQuery || statusTab !== "ALL"
            ? "Tidak ada tagihan yang sesuai dengan filter."
            : "Belum ada data tagihan."
        }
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
            <DialogTitle>Buat Tagihan Baru</DialogTitle>
            <DialogDescription>
              Tagihan disimpan sebagai DRAFT. Kamu bisa langsung menyertakan
              biaya sewa kontrak di bawah atau menambahkannya nanti di menu
              Rincian.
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
                    setInitialRentPrice("");
                  }}
                  className="flex h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus:border-[#166534]"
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

            <div className="space-y-1.5">
              <Label htmlFor="contractSelect">Kontrak Sewa Aktif</Label>
              <select
                id="contractSelect"
                value={selectedContractId}
                onChange={(e) => handleSelectContract(e.target.value)}
                className="flex h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus:border-[#166534]"
              >
                <option value="">-- Pilih Kontrak --</option>
                {activeContracts.map((c) => {
                  const rent = extractContractRent(c);
                  return (
                    <option key={c.id} value={c.id}>
                      {c.contractNumber} — Unit {c.unitCode}
                      {rent > 0 ? ` (${formatRupiah(rent)})` : ""}
                    </option>
                  );
                })}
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
                  min={invoiceDate}
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  required
                />
              </div>
            </div>

            {/* Opsi Langsung Tambah Baris Sewa Kontrak */}
            {selectedModalContract && (
              <div className="space-y-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#0F172A]">
                  <input
                    type="checkbox"
                    checked={autoAddRent}
                    onChange={(e) => setAutoAddRent(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 accent-[#166534]"
                  />
                  Langsung tambahkan item Sewa Kamar dari kontrak ini
                </label>

                {autoAddRent && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <Label htmlFor="initRentQty" className="text-xs">
                        Qty (Hari / Bulan)
                      </Label>
                      <Input
                        id="initRentQty"
                        type="number"
                        min={1}
                        value={initialRentQty}
                        onChange={(e) => setInitialRentQty(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="initRentPrice" className="text-xs">
                        Tarif Sewa (Rp)
                      </Label>
                      <Input
                        id="initRentPrice"
                        type="number"
                        min={0}
                        placeholder="Misal: 5500000"
                        value={initialRentPrice}
                        onChange={(e) => setInitialRentPrice(e.target.value)}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleCreateModalChange(false)}
                disabled={
                  createDraftMutation.isPending || addItemMutation.isPending
                }
              >
                Batal
              </Button>
              <Button
                type="submit"
                disabled={
                  createDraftMutation.isPending || addItemMutation.isPending
                }
                className="bg-[#166534] text-white hover:bg-[#15803D]"
              >
                {createDraftMutation.isPending || addItemMutation.isPending
                  ? "Menyimpan..."
                  : "Simpan Draft"}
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

              <div className="grid grid-cols-3 gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs">
                <div>
                  <p className="text-[#64748B]">Total Tagihan</p>
                  <p className="mt-0.5 font-semibold text-[#0F172A] tabular-nums">
                    {formatRupiah(activePaymentInvoice.totalAmount)}
                  </p>
                </div>
                <div>
                  <p className="text-[#64748B]">Sudah Dibayar</p>
                  <p className="mt-0.5 font-semibold text-[#166534] tabular-nums">
                    {formatRupiah(activePaymentInvoice.paidAmount ?? 0)}
                  </p>
                </div>
                <div>
                  <p className="text-[#64748B]">Sisa Tagihan</p>
                  <p className="mt-0.5 font-semibold text-[#B45309] tabular-nums">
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
                    className="text-xs font-semibold text-[#166534] hover:underline"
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

      {/* Modal Konfirmasi Void Tagihan */}
      <Dialog
        open={Boolean(voidingInvoice)}
        onOpenChange={handleVoidModalChange}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              Batalkan (Void) Invoice {voidingInvoice?.invoiceNumber}?
            </DialogTitle>
            <DialogDescription>
              Tagihan atas nama{" "}
              <strong>
                {voidingInvoice?.customerName} (
                {formatRupiah(voidingInvoice?.totalAmount ?? 0)})
              </strong>{" "}
              akan ditandai sebagai <strong>VOID</strong>, dikunci dari
              pembayaran, dan tetap tersimpan di riwayat demi jejak audit
              keuangan.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmVoid} className="space-y-3.5">
            {voidModalError && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {voidModalError}
              </div>
            )}
            <div className="space-y-1">
              <Label htmlFor="voidInvoiceReason">
                Alasan Pembatalan (Wajib)
              </Label>
              <Textarea
                id="voidInvoiceReason"
                rows={3}
                placeholder="Contoh: Salah nominal, salah periode tagihan, atau terbit ganda..."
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
                disabled={voidInvoiceMutation.isPending}
              >
                Batal
              </Button>
              <Button
                type="submit"
                variant="destructive"
                disabled={voidInvoiceMutation.isPending}
              >
                {voidInvoiceMutation.isPending
                  ? "Memproses..."
                  : "Konfirmasi Void"}
              </Button>
            </DialogFooter>
          </form>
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
              <span className="font-semibold text-[#0F172A]">
                {formatRupiah(activeInvoice?.totalAmount ?? 0)}
              </span>
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <Card className="border-[#E2E8F0] shadow-none">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Daftar Komponen Biaya</CardTitle>
                <CardDescription>
                  Subtotal &amp; total dihitung otomatis dari kuantitas &times;
                  harga satuan.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {(activeInvoice?.items ?? []).length === 0 ? (
                  <p className="rounded-lg bg-[#FFFBEB] px-3 py-2 text-xs text-[#B45309]">
                    Belum ada baris item pada draft ini. Tambahkan biaya sewa
                    kamar atau biaya tambahan di bawah sebelum menerbitkan
                    invoice.
                  </p>
                ) : (
                  (activeInvoice?.items ?? []).map((it) => (
                    <div
                      key={it.id}
                      className="flex items-center justify-between border-b border-[#E2E8F0] pb-2 last:border-none last:pb-0"
                    >
                      <div>
                        <p className="font-medium text-[#0F172A]">
                          {it.description}
                        </p>
                        <p className="text-xs text-[#64748B]">
                          {it.quantity} &times; {formatRupiah(it.unitPrice)}
                        </p>
                      </div>
                      <span className="font-semibold text-[#0F172A] tabular-nums">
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
                className="space-y-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#0F172A]">
                    Tambah Baris Rincian
                  </p>
                  <button
                    type="button"
                    onClick={handleFillRentFromContract}
                    className="inline-flex items-center gap-1 rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-2 py-1 text-[11px] font-semibold text-[#166534] transition hover:bg-[#DCFCE7]"
                  >
                    <Sparkles className="h-3 w-3" />
                    Isi Sewa Kontrak
                    {matchedDetailRent > 0
                      ? ` (${formatRupiah(matchedDetailRent)})`
                      : ""}
                  </button>
                </div>

                {detailError && (
                  <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                    {detailError}
                  </div>
                )}

                <Input
                  placeholder="Deskripsi (misal: Sewa Kamar / Kebersihan / Listrik)"
                  value={itemDesc}
                  onChange={(e) => setItemDesc(e.target.value)}
                  className="bg-white"
                  required
                />

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <Label className="text-xs">Qty</Label>
                    <Input
                      type="number"
                      min={1}
                      value={itemQtyInput}
                      onChange={(e) => setItemQtyInput(e.target.value)}
                      className="bg-white"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Harga Satuan (Rp)</Label>
                    <Input
                      type="number"
                      min={0}
                      placeholder="0"
                      value={itemPriceInput}
                      onChange={(e) => setItemPriceInput(e.target.value)}
                      className="bg-white"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <p className="text-xs text-[#64748B]">
                    Subtotal:{" "}
                    <span className="font-semibold text-[#0F172A] tabular-nums">
                      {formatRupiah(previewSubtotal)}
                    </span>
                  </p>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={addItemMutation.isPending}
                    className="bg-[#166534] text-white hover:bg-[#15803D]"
                  >
                    {addItemMutation.isPending
                      ? "Menambahkan..."
                      : "Tambah Item"}
                  </Button>
                </div>
              </form>
            )}

            {activeInvoice && (
              <DialogFooter className="gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => printInvoicePdf(activeInvoice)}
                >
                  <Printer className="mr-1.5 h-4 w-4" />
                  Cetak / Simpan PDF
                </Button>
                {activeInvoice.status === "DRAFT" &&
                  (activeInvoice.items ?? []).length > 0 && (
                    <Button
                      type="button"
                      onClick={() => void handleIssue(activeInvoice)}
                      disabled={issueMutation.isPending}
                      className="bg-[#166534] text-white hover:bg-[#15803D]"
                    >
                      <Send className="mr-1.5 h-4 w-4" />
                      {issueMutation.isPending
                        ? "Menerbitkan..."
                        : "Issue Invoice"}
                    </Button>
                  )}
              </DialogFooter>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}