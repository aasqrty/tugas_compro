import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/stores/auth-store";
import {
  addCustomerContact,
  createCustomer,
  deleteCustomer,
  fetchCustomers,
  fetchCustomersPaginated,
  updateCustomer,
} from "../api/customer.api";
import type {
  CreateCustomerPayload,
  EmergencyContactItem,
} from "../types/customer.types";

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

export function useCustomersPaginated(options: {
  page?: number;
  limit?: number;
  search?: string;
}) {
  const isStaff = useAuthStore((state) => state.isStaff());
  const assignedPropertyId = useAuthStore(
    (state) => state.user?.assignedPropertyId ?? state.activePropertyId ?? "1"
  );
  const scopedPropertyId = isStaff ? String(assignedPropertyId) : undefined;
  const page = options.page ?? 1;
  const limit = options.limit ?? 20;
  const search = options.search ?? "";

  return useQuery({
    queryKey: [
      "customers",
      "paginated",
      scopedPropertyId ?? "ALL",
      page,
      limit,
      search,
    ],
    queryFn: () =>
      fetchCustomersPaginated({
        propertyId: scopedPropertyId,
        page,
        limit,
        search,
      }),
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

export function useUpdateCustomer() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      customerId,
      payload,
    }: {
      customerId: string;
      payload: Partial<CreateCustomerPayload>;
    }) => updateCustomer(customerId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["customers"] });
      queryClient.invalidateQueries({ queryKey: ["contracts"] });
    },
  });
}

export function useDeleteCustomer() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (customerId: string) => deleteCustomer(customerId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["customers"] });
    },
  });
}

export function useAddCustomerContact() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      customerId,
      payload,
    }: {
      customerId: string;
      payload: Omit<EmergencyContactItem, "id">;
    }) => addCustomerContact(customerId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["customers"] });
    },
  });
}