import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/stores/auth-store";
import {
  advanceMaintenanceStatus,
  createMaintenanceRequest,
  fetchMaintenanceByProperty,
} from "../api/maintenance.api";
import type { MaintenanceStatus } from "../types/maintenance.types";

export function useMaintenance() {
  const isStaff = useAuthStore((state) => state.isStaff());
  const assignedPropertyId = useAuthStore(
    (state) => state.user?.assignedPropertyId
  );
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  const targetPropertyId =
    isStaff && assignedPropertyId
      ? String(assignedPropertyId)
      : activePropertyId;

  return useQuery({
    queryKey: ["maintenance", targetPropertyId],
    queryFn: () => fetchMaintenanceByProperty(targetPropertyId),
  });
}

export function useMaintenanceMutations() {
  const queryClient = useQueryClient();
  const invalidate = () => {
    queryClient.invalidateQueries({
      queryKey: ["maintenance"],
    });
    queryClient.invalidateQueries({
      queryKey: ["dashboard-summary"],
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