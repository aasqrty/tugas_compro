import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/stores/auth-store";
import {
  advanceMaintenanceStatus,
  createMaintenanceRequest,
  fetchMaintenanceByProperty,
} from "../api/maintenance.api";
import type { MaintenanceStatus } from "../types/maintenance.types";

export function useMaintenance() {
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  return useQuery({
    queryKey: ["maintenance", activePropertyId],
    queryFn: () => fetchMaintenanceByProperty(activePropertyId),
  });
}

export function useMaintenanceMutations() {
  const queryClient = useQueryClient();
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  const invalidate = () => {
    queryClient.invalidateQueries({
      queryKey: ["maintenance", activePropertyId],
    });
    queryClient.invalidateQueries({
      queryKey: ["dashboard-summary", activePropertyId],
    });
  };

  const createMutation = useMutation({
    mutationFn: createMaintenanceRequest,
    onSuccess: invalidate,
  });

  const statusMutation = useMutation({
    mutationFn: ({
      id,
      nextStatus,
      note,
    }: {
      id: string;
      nextStatus: MaintenanceStatus;
      note: string;
    }) => advanceMaintenanceStatus(id, nextStatus, note),
    onSuccess: invalidate,
  });

  return { createMutation, statusMutation };
}