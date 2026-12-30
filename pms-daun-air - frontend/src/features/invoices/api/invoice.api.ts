import apiClient, {
  unwrapApiData,
  unwrapApiList,
  unwrapApiResponse,
} from "@/lib/axios";
import type { ApiSuccess } from "@/types/api";
import type { InvoiceItem } from "../types/invoice.types";

export interface PaginatedInvoicesResult {
  items: InvoiceItem[];
  total: number;
  page: number;
  limit: number;
}

let MOCK_INVOICES: InvoiceItem[] = [
  {
    id: "inv-101",
    invoiceNumber: "INV-202612-001",
    propertyId: "1",
    contractId: "ctr-001",
    contractNumber: "CTR-2026-001",
    customerName: "Raka Pratama",
    unitCode: "A-102",
    invoiceDate: "2026-12-01",
    dueDate: "2026-12-15",
    status: "ISSUED",
    items: [
      {
        id: "det-1",
        description: "Sewa Kamar Bulanan (Desember 2026)",
        quantity: 1,
        unitPrice: 3500000,
        subtotal: 3500000,
      },
    ],
    totalAmount: 3500000,
  },
  {
    id: "inv-102",
    invoiceNumber: "INV-202612-002",
    propertyId: "1",
    contractId: "ctr-001",
    contractNumber: "CTR-2026-001",
    customerName: "Raka Pratama",
    unitCode: "A-102",
    invoiceDate: "2026-12-11",
    dueDate: "2026-12-25",
    status: "DRAFT",
    items: [],
    totalAmount: 0,
  },
];

const isMock = () => import.meta.env.VITE_USE_MOCK === "true";

export async function fetchInvoicesByProperty(
  propertyId?: string
): Promise<InvoiceItem[]> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 200));
    if (!propertyId || propertyId === "ALL") return [...MOCK_INVOICES];
    return MOCK_INVOICES.filter((i) => i.propertyId === propertyId);
  }
  const params: Record<string, string | number> = { limit: 100 };
  if (propertyId && propertyId !== "ALL") {
    params.propertyId = propertyId;
  }
  const res = await apiClient.get<ApiSuccess<unknown>>("/invoices", {
    params,
  });
  return unwrapApiList<InvoiceItem>(unwrapApiData(res)).map((inv) => ({
    ...inv,
    items: Array.isArray(inv.items) ? inv.items : [],
  }));
}

export async function fetchInvoicesPaginated(options: {
  propertyId?: string;
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
}): Promise<PaginatedInvoicesResult> {
  const page = options.page ?? 1;
  const limit = options.limit ?? 20;

  if (isMock()) {
    await new Promise((r) => setTimeout(r, 200));
    const filtered = MOCK_INVOICES.filter(
      (i) =>
        (!options.propertyId ||
          options.propertyId === "ALL" ||
          i.propertyId === options.propertyId) &&
        (!options.status || i.status === options.status)
    );
    const start = (page - 1) * limit;
    return {
      items: filtered.slice(start, start + limit),
      total: filtered.length,
      page,
      limit,
    };
  }

  const params: Record<string, string | number> = { page, limit };
  if (options.propertyId && options.propertyId !== "ALL") {
    params.propertyId = options.propertyId;
  }
  if (options.status) params.status = options.status;
  if (options.search?.trim()) params.search = options.search.trim();

  const res = await apiClient.get<ApiSuccess<unknown>>("/invoices", { params });
  const { data, meta } = unwrapApiResponse(res);
  const items = unwrapApiList<InvoiceItem>(data).map((inv) => ({
    ...inv,
    items: Array.isArray(inv.items) ? inv.items : [],
  }));
  return {
    items,
    total: meta?.total ?? items.length,
    page: meta?.page ?? page,
    limit: meta?.limit ?? limit,
  };
}

export async function createDraftInvoice(payload: {
  propertyId: string;
  contractId: string;
  contractNumber: string;
  customerName: string;
  unitCode: string;
  invoiceDate: string;
  dueDate: string;
}): Promise<InvoiceItem> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 200));
    if (
      !payload.invoiceDate ||
      !payload.dueDate ||
      new Date(payload.dueDate) < new Date(payload.invoiceDate)
    ) {
      throw new Error(
        "Tanggal jatuh tempo tidak boleh mendahului tanggal tagihan (CK_Invoice_DueDate)."
      );
    }
    const created: InvoiceItem = {
      id: `inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      invoiceNumber: `INV-202612-${String(MOCK_INVOICES.length + 1).padStart(3, "0")}`,
      propertyId: payload.propertyId,
      contractId: payload.contractId,
      contractNumber: payload.contractNumber,
      customerName: payload.customerName,
      unitCode: payload.unitCode,
      invoiceDate: payload.invoiceDate,
      dueDate: payload.dueDate,
      status: "DRAFT",
      items: [],
      totalAmount: 0,
    };
    MOCK_INVOICES = [created, ...MOCK_INVOICES];
    return created;
  }
  const res = await apiClient.post<ApiSuccess<InvoiceItem>>("/invoices", payload);
  const data = unwrapApiData(
    res,
    "Respons pembuatan draft tagihan dari server tidak valid."
  );
  return {
    ...data,
    items: Array.isArray(data.items) ? data.items : [],
  };
}

export async function addInvoiceDetailItem(
  invoiceId: string,
  item: { description: string; quantity: number; unitPrice: number }
): Promise<void> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 200));
    if (
      !Number.isFinite(item.quantity) ||
      item.quantity <= 0 ||
      !Number.isFinite(item.unitPrice) ||
      item.unitPrice < 0
    ) {
      throw new Error(
        "Kuantitas wajib > 0 dan tarif satuan tidak boleh negatif (CK_InvoiceDetail_Quantity)."
      );
    }
    MOCK_INVOICES = MOCK_INVOICES.map((inv) => {
      if (inv.id !== invoiceId) return inv;
      const subtotal = item.quantity * item.unitPrice;
      const updatedItems = [
        ...inv.items,
        {
          id: `det-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          ...item,
          subtotal,
        },
      ];
      const totalAmount = updatedItems.reduce((sum, x) => sum + x.subtotal, 0);
      return { ...inv, items: updatedItems, totalAmount };
    });
    return;
  }
  await apiClient.post<ApiSuccess<unknown>>(
    `/invoices/${invoiceId}/details`,
    item
  );
}

export async function issueInvoice(invoiceId: string): Promise<void> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 200));
    const target = MOCK_INVOICES.find((i) => i.id === invoiceId);
    if (!target || target.items.length === 0) {
      throw new Error(
        "Tagihan wajib memiliki minimal 1 baris rincian item sebelum diterbitkan (Issue Invoice)."
      );
    }
    MOCK_INVOICES = MOCK_INVOICES.map((i) =>
      i.id === invoiceId ? { ...i, status: "ISSUED" } : i
    );
    return;
  }
  await apiClient.patch<ApiSuccess<unknown>>(`/invoices/${invoiceId}/issue`);
}

export async function recordInvoicePayment(
  invoiceId: string,
  payload: { amount: number; referenceNo?: string }
): Promise<void> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 200));
    MOCK_INVOICES = MOCK_INVOICES.map((i) => {
      if (i.id !== invoiceId) return i;
      const nextPaid = (i.paidAmount ?? 0) + payload.amount;
      const nextBalance = Math.max(0, i.totalAmount - nextPaid);
      return {
        ...i,
        paidAmount: nextPaid,
        balanceAmount: nextBalance,
        status: nextBalance <= 0 ? "PAID" : i.status,
      };
    });
    return;
  }
  await apiClient.post<ApiSuccess<unknown>>(`/invoices/${invoiceId}/payments`, {
    amount: payload.amount,
    ...(payload.referenceNo?.trim()
      ? { referenceNo: payload.referenceNo.trim() }
      : {}),
  });
}