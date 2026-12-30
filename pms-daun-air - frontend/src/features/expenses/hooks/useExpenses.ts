import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/stores/auth-store";
import {
  createExpense,
  fetchExpensesByProperty,
  fetchExpensesPaginated,
} from "../api/expense.api";

export function useExpenses(propertyIdOverride?: string) {
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  const targetPropertyId = propertyIdOverride ?? activePropertyId;
  return useQuery({
    queryKey: ["expenses", targetPropertyId],
    queryFn: () => fetchExpensesByProperty(targetPropertyId),
  });
}

export function useExpensesPaginated(options: {
  propertyId?: string;
  page?: number;
  limit?: number;
  search?: string;
}) {
  const propertyId = options.propertyId ?? "ALL";
  const page = options.page ?? 1;
  const limit = options.limit ?? 20;
  const search = options.search ?? "";

  return useQuery({
    queryKey: ["expenses", "paginated", propertyId, page, limit, search],
    queryFn: () =>
      fetchExpensesPaginated({
        propertyId,
        page,
        limit,
        search,
      }),
  });
}

export function useCreateExpense() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createExpense,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["expenses"],
      });
      queryClient.invalidateQueries({
        queryKey: ["dashboard-summary"],
      });
    },
  });
}