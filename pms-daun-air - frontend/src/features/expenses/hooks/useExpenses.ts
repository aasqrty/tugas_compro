import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/stores/auth-store";
import { createExpense, fetchExpensesByProperty } from "../api/expense.api";

export function useExpenses() {
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  return useQuery({
    queryKey: ["expenses", activePropertyId],
    queryFn: () => fetchExpensesByProperty(activePropertyId),
  });
}

export function useCreateExpense() {
  const queryClient = useQueryClient();
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );

  return useMutation({
    mutationFn: createExpense,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["expenses", activePropertyId],
      });
      queryClient.invalidateQueries({
        queryKey: ["dashboard-summary", activePropertyId],
      });
    },
  });
}