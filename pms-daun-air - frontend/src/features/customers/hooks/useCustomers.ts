import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/stores/auth-store";
import { createCustomer, fetchCustomers } from "../api/customer.api";
import type { CreateCustomerPayload } from "../types/customer.types";

export function useCustomers() {
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  return useQuery({
    queryKey: ["customers", activePropertyId],
    queryFn: () => fetchCustomers(activePropertyId),
  });
}

export function useCreateCustomer() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateCustomerPayload) => createCustomer(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["customers"] });
    },
  });
}