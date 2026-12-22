import apiClient, { unwrapApiData, unwrapApiList } from "@/lib/axios";
import type { ApiSuccess } from "@/types/api";
import type { ExpenseItem } from "../types/expense.types";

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
  propertyId: string
): Promise<ExpenseItem[]> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 150));
    return MOCK_EXPENSES.filter((e) => e.propertyId === propertyId);
  }
  const res = await apiClient.get<ApiSuccess<unknown>>("/expenses", {
    params: { propertyId },
  });
  return unwrapApiList<ExpenseItem>(unwrapApiData(res));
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