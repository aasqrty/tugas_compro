import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/stores/auth-store";
import {
  createRentalContract,
  fetchContractsByProperty,
  fetchContractsPaginated,
  recordStayCheckIn,
  recordStayCheckOut,
  terminateRentalContract,
} from "../api/contract.api";
import type { CreateContractPayload } from "../types/contract.types";

export function useContracts(propertyIdOverride?: string) {
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  const targetPropertyId = propertyIdOverride ?? activePropertyId;

  return useQuery({
    queryKey: ["contracts", targetPropertyId],
    queryFn: () => fetchContractsByProperty(targetPropertyId),
    enabled: Boolean(targetPropertyId),
  });
}

export function useContractsPaginated(options: {
  propertyId?: string;
  page?: number;
  limit?: number;
  search?: string;
}) {
  const isStaff = useAuthStore((state) => state.isStaff());
  const assignedPropertyId = useAuthStore(
    (state) => state.user?.assignedPropertyId
  );
  const scopedPropertyId =
    isStaff && assignedPropertyId
      ? String(assignedPropertyId)
      : (options.propertyId ?? "ALL");
  const page = options.page ?? 1;
  const limit = options.limit ?? 20;
  const search = options.search ?? "";

  return useQuery({
    queryKey: ["contracts", "paginated", scopedPropertyId, page, limit, search],
    queryFn: () =>
      fetchContractsPaginated({
        propertyId: scopedPropertyId,
        page,
        limit,
        search,
      }),
  });
}

export function useContractMutations() {
  const queryClient = useQueryClient();

  const invalidateAll = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["contracts"] }),
      queryClient.invalidateQueries({ queryKey: ["units"] }),
      queryClient.invalidateQueries({ queryKey: ["unit-detail"] }),
      queryClient.invalidateQueries({ queryKey: ["customers"] }),
      queryClient.invalidateQueries({ queryKey: ["invoices"] }),
      queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] }),
      queryClient.invalidateQueries({ queryKey: ["trash-dependencies"] }),
    ]);
    
  const createContractMutation = useMutation({
    mutationFn: (payload: CreateContractPayload) =>
      createRentalContract(payload),
    onSuccess: invalidateAll,
  });

  const checkInStayMutation = useMutation({
    mutationFn: (payload: {
      contractId: string;
      customerId: string;
      checkInDate: string;
    }) => recordStayCheckIn(payload),
    onSuccess: invalidateAll,
  });

  const checkOutStayMutation = useMutation({
    mutationFn: ({
      stayId,
      checkOutDate,
    }: {
      stayId: string;
      checkOutDate: string;
    }) => recordStayCheckOut(stayId, checkOutDate),
    onSuccess: invalidateAll,
  });

  const terminateContractMutation = useMutation({
    mutationFn: (contractId: string) => terminateRentalContract(contractId),
    onSuccess: invalidateAll,
  });

  return {
    createContractMutation,
    checkInStayMutation,
    checkOutStayMutation,
    terminateContractMutation,
  };
}