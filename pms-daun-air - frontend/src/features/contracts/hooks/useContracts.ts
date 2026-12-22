import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/stores/auth-store";
import {
  createRentalContract,
  fetchContractsByProperty,
  recordStayCheckIn,
  recordStayCheckOut,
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

export function useContractMutations() {
  const queryClient = useQueryClient();

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ["contracts"] });
    queryClient.invalidateQueries({ queryKey: ["units"] });
    queryClient.invalidateQueries({ queryKey: ["unit-detail"] });
    queryClient.invalidateQueries({ queryKey: ["customers"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
  };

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

  return {
    createContractMutation,
    checkInStayMutation,
    checkOutStayMutation,
  };
}