import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/stores/auth-store";
import {
  createBuilding,
  createProperty,
  createUnit,
  deleteBuilding,
  deleteProperty,
  deleteUnit,
  fetchBuildingsByProperty,
  fetchDeletedProperties,
  fetchProperties,
  fetchPropertyTypes,
  fetchUnitById,
  fetchUnitsByProperty,
  fetchUnitTypes,
  permanentDeleteBuilding,
  permanentDeleteProperty,
  permanentDeleteUnit,
  restoreBuilding,
  restoreProperty,
  restoreUnit,
  updateProperty,
  updateUnit,
} from "../api/property.api";
import type {
  CreateBuildingPayload,
  CreatePropertyPayload,
  CreateUnitPayload,
  UpdatePropertyPayload,
  UpdateUnitPayload,
} from "../types/property.types";

export function usePropertiesList() {
  return useQuery({
    queryKey: ["properties"],
    queryFn: fetchProperties,
    staleTime: 5 * 60 * 1000,
  });
}

export function useDeletedPropertiesList(enabled = true) {
  return useQuery({
    queryKey: ["properties", "trash"],
    queryFn: fetchDeletedProperties,
    enabled,
    staleTime: 60 * 1000,
  });
}

export function usePropertyTypes() {
  return useQuery({
    queryKey: ["property-types"],
    queryFn: fetchPropertyTypes,
    staleTime: 5 * 60 * 1000,
  });
}

export function useBuildings(propertyIdOverride?: string) {
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  const targetPropertyId = propertyIdOverride ?? activePropertyId;
  return useQuery({
    queryKey: ["buildings", targetPropertyId],
    queryFn: () => fetchBuildingsByProperty(targetPropertyId),
    enabled: Boolean(targetPropertyId),
  });
}

export function useUnitTypes() {
  return useQuery({
    queryKey: ["unit-types"],
    queryFn: fetchUnitTypes,
    staleTime: 5 * 60 * 1000,
  });
}

export function useUnits(propertyIdOverride?: string) {
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  const targetPropertyId = propertyIdOverride ?? activePropertyId;
  return useQuery({
    queryKey: ["units", targetPropertyId],
    queryFn: () => fetchUnitsByProperty(targetPropertyId),
    enabled: Boolean(targetPropertyId),
  });
}

export function useUnitDetail(unitId: string) {
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  return useQuery({
    queryKey: ["unit-detail", activePropertyId, unitId],
    queryFn: () => fetchUnitById(unitId, activePropertyId),
    enabled: Boolean(unitId),
  });
}

export function usePropertyMutations(propertyIdOverride?: string) {
  const queryClient = useQueryClient();
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  const targetPropertyId = propertyIdOverride ?? activePropertyId;

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["properties"] });
    queryClient.invalidateQueries({ queryKey: ["buildings"] });
    queryClient.invalidateQueries({ queryKey: ["units"] });
    queryClient.invalidateQueries({ queryKey: ["unit-detail"] });
    queryClient.invalidateQueries({ queryKey: ["facilities", targetPropertyId] });
    queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
  };

  const invalidateProperties = () => {
    queryClient.invalidateQueries({ queryKey: ["properties"] });
    queryClient.invalidateQueries({ queryKey: ["property-options"] });
    queryClient.invalidateQueries({ queryKey: ["buildings"] });
    queryClient.invalidateQueries({ queryKey: ["units"] });
    queryClient.invalidateQueries({ queryKey: ["facilities"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    queryClient.invalidateQueries({ queryKey: ["staff-accounts"] });
  };

  const createPropertyMutation = useMutation({
    mutationFn: (payload: CreatePropertyPayload) => createProperty(payload),
    onSuccess: invalidateProperties,
  });

  const updatePropertyMutation = useMutation({
    mutationFn: (payload: UpdatePropertyPayload) => updateProperty(payload),
    onSuccess: invalidateProperties,
  });

  const deletePropertyMutation = useMutation({
    mutationFn: (propertyId: string) => deleteProperty(propertyId),
    onSuccess: invalidateProperties,
  });

  const restorePropertyMutation = useMutation({
    mutationFn: (propertyId: string) => restoreProperty(propertyId),
    onSuccess: invalidateProperties,
  });

  const permanentDeletePropertyMutation = useMutation({
    mutationFn: (propertyId: string) => permanentDeleteProperty(propertyId),
    onSuccess: invalidateProperties,
  });

  const createBuildingMutation = useMutation({
    mutationFn: (payload: CreateBuildingPayload) => createBuilding(payload),
    onSuccess: invalidate,
  });

  const deleteBuildingMutation = useMutation({
    mutationFn: ({
      propertyId,
      buildingId,
    }: {
      propertyId: string;
      buildingId: string;
    }) => deleteBuilding(propertyId, buildingId),
    onSuccess: invalidate,
  });

  const restoreBuildingMutation = useMutation({
    mutationFn: ({
      propertyId,
      buildingId,
    }: {
      propertyId: string;
      buildingId: string;
    }) => restoreBuilding(propertyId, buildingId),
    onSuccess: invalidate,
  });

  const permanentDeleteBuildingMutation = useMutation({
    mutationFn: ({
      propertyId,
      buildingId,
    }: {
      propertyId: string;
      buildingId: string;
    }) => permanentDeleteBuilding(propertyId, buildingId),
    onSuccess: invalidate,
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateUnitPayload) => createUnit(payload),
    onSuccess: invalidate,
  });

  const updateMutation = useMutation({
    mutationFn: (payload: UpdateUnitPayload) => updateUnit(payload),
    onSuccess: invalidate,
  });

  const deleteMutation = useMutation({
    mutationFn: (unitId: string) => deleteUnit(unitId),
    onSuccess: invalidate,
  });

  const restoreUnitMutation = useMutation({
    mutationFn: (unitId: string) => restoreUnit(unitId),
    onSuccess: invalidate,
  });

  const permanentDeleteUnitMutation = useMutation({
    mutationFn: (unitId: string) => permanentDeleteUnit(unitId),
    onSuccess: invalidate,
  });

  return {
    createPropertyMutation,
    updatePropertyMutation,
    deletePropertyMutation,
    restorePropertyMutation,
    permanentDeletePropertyMutation,
    createBuildingMutation,
    deleteBuildingMutation,
    restoreBuildingMutation,
    permanentDeleteBuildingMutation,
    createMutation,
    updateMutation,
    deleteMutation,
    restoreUnitMutation,
    permanentDeleteUnitMutation,
  };
}