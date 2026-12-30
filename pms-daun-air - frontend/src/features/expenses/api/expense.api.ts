import apiClient, {
  unwrapApiData,
  unwrapApiList,
  unwrapApiResponse,
} from "@/lib/axios";
import type { ApiSuccess } from "@/types/api";
import type { ExpenseItem } from "../types/expense.types";

export interface PaginatedExpensesResult {
  items: ExpenseItem[];
  total: number;
  page: number;
  limit: number;
}

let MOCK_EXPENSES: ExpenseItem[] = [
  {
    id: "exp-1",
    propertyId: "1",
    category: "Utilitas Listrik & Air",
    expenseDate: "2026-12-05",
    description: "Tagihan PLN area umum Tower Alpha & Beta",
    amount: 4850000,
    status: "POSTED",
  },
  {
    id: "exp-2",
    propertyId: "1",
    category: "Pemeliharaan Teknis",
    expenseDate: "2026-12-09",
    description: "Pembelian sparepart kapasitor & freon R32",
    amount: 750000,
    status: "POSTED",
  },
];

const isMock = () => import.meta.env.VITE_USE_MOCK === "true";

export async function fetchExpensesByProperty(
  propertyId?: string
): Promise<ExpenseItem[]> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 150));
    if (!propertyId || propertyId === "ALL") return [...MOCK_EXPENSES];
    return MOCK_EXPENSES.filter((e) => e.propertyId === propertyId);
  }
  const params: Record<string, string | number> = { limit: 100 };
  if (propertyId && propertyId !== "ALL") {
    params.propertyId = propertyId;
  }
  const res = await apiClient.get<ApiSuccess<unknown>>("/expenses", {
    params,
  });
  return unwrapApiList<ExpenseItem>(unwrapApiData(res));
}

export async function fetchExpensesPaginated(options: {
  propertyId?: string;
  page?: number;
  limit?: number;
  search?: string;
}): Promise<PaginatedExpensesResult> {
  const page = options.page ?? 1;
  const limit = options.limit ?? 20;

  if (isMock()) {
    await new Promise((r) => setTimeout(r, 150));
    const filtered = MOCK_EXPENSES.filter(
      (e) =>
        !options.propertyId ||
        options.propertyId === "ALL" ||
        e.propertyId === options.propertyId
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
  if (options.search?.trim()) params.search = options.search.trim();

  const res = await apiClient.get<ApiSuccess<unknown>>("/expenses", { params });
  const { data, meta } = unwrapApiResponse(res);
  const items = unwrapApiList<ExpenseItem>(data);
  return {
    items,
    total: meta?.total ?? items.length,
    page: meta?.page ?? page,
    limit: meta?.limit ?? limit,
  };
}

export async function createExpense(payload: {
  propertyId: string;
  category: string;
  expenseDate: string;
  description: string;
  amount: number;
}): Promise<ExpenseItem> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 150));
    if (!Number.isFinite(payload.amount) || payload.amount <= 0) {
      throw new Error(
        "Nominal pengeluaran harus lebih besar dari 0 (CK_Expense_Amount)."
      );
    }
    const created: ExpenseItem = {
      id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ...payload,
      status: "POSTED",
    };
    MOCK_EXPENSES = [created, ...MOCK_EXPENSES];
    return created;
  }
  const res = await apiClient.post<ApiSuccess<ExpenseItem>>("/expenses", payload);
  return unwrapApiData(
    res,
    "Respons pencatatan pengeluaran dari server tidak valid."
  );
}