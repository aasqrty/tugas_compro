import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/stores/auth-store";
import { createCustomer, fetchCustomers } from "../api/customer.api";
import type { CreateCustomerPayload } from "../types/customer.types";

export function useCustomers() {
  const isStaff = useAuthStore((state) => state.isStaff());
  const assignedPropertyId = useAuthStore(
    (state) => state.user?.assignedPropertyId ?? state.activePropertyId ?? "1"
  );
  const scopedPropertyId = isStaff ? String(assignedPropertyId) : undefined;

  return useQuery({
    queryKey: ["customers", scopedPropertyId ?? "ALL"],
    queryFn: () => fetchCustomers(scopedPropertyId),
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