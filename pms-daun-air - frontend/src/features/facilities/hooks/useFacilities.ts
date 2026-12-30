import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/stores/auth-store";
import {
  createFacility,
  deleteFacility,
  fetchFacilitiesByProperty,
  fetchFacilityTypes,
  permanentDeleteFacility,
  restoreFacility,
  updateFacility,
  updateFacilityCondition,
  type UpdateFacilityPayload,
} from "../api/facility.api";
import type { FacilityCondition } from "../types/facility.types";

export function useFacilities(propertyIdOverride?: string) {
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  const targetPropertyId = propertyIdOverride ?? activePropertyId;
  return useQuery({
    queryKey: ["facilities", targetPropertyId],
    queryFn: () => fetchFacilitiesByProperty(targetPropertyId),
    enabled: Boolean(targetPropertyId),
  });
}

export function useFacilityTypes() {
  return useQuery({
    queryKey: ["facility-types"],
    queryFn: fetchFacilityTypes,
    staleTime: 5 * 60 * 1000,
  });
}

export function useFacilityMutations(propertyIdOverride?: string) {
  const queryClient = useQueryClient();
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  const targetPropertyId = propertyIdOverride ?? activePropertyId;

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["facilities"] });
    queryClient.invalidateQueries({ queryKey: ["facilities", targetPropertyId] });
    queryClient.invalidateQueries({ queryKey: ["unit-detail"] });
  };

  const createMutation = useMutation({
    mutationFn: createFacility,
    onSuccess: invalidate,
  });

  const updateMutation = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: UpdateFacilityPayload;
    }) => updateFacility(id, payload),
    onSuccess: invalidate,
  });

  const updateConditionMutation = useMutation({
    mutationFn: ({
      id,
      condition,
    }: {
      id: string;
      condition: FacilityCondition;
    }) => updateFacilityCondition(id, condition),
    onSuccess: invalidate,
  });

  const deleteMutation = useMutation({
    mutationFn: (facilityId: string) => deleteFacility(facilityId),
    onSuccess: invalidate,
  });

  const restoreMutation = useMutation({
    mutationFn: (facilityId: string) => restoreFacility(facilityId),
    onSuccess: invalidate,
  });

  const permanentDeleteMutation = useMutation({
    mutationFn: (facilityId: string) => permanentDeleteFacility(facilityId),
    onSuccess: invalidate,
  });

  return {
    createMutation,
    updateMutation,
    updateConditionMutation,
    deleteMutation,
    restoreMutation,
    permanentDeleteMutation,
  };
}