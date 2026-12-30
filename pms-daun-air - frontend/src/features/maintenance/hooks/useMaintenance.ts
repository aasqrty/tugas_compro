import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/stores/auth-store";
import {
  advanceMaintenanceStatus,
  createMaintenanceRequest,
  fetchMaintenanceByProperty,
  fetchMaintenancePaginated,
} from "../api/maintenance.api";
import type { MaintenanceStatus } from "../types/maintenance.types";

export function useMaintenance(propertyIdOverride?: string) {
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
      : (propertyIdOverride ?? activePropertyId);

  return useQuery({
    queryKey: ["maintenance", targetPropertyId],
    queryFn: () => fetchMaintenanceByProperty(targetPropertyId),
  });
}

export function useMaintenancePaginated(options: {
  propertyId?: string;
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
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
  const status = options.status ?? "";

  return useQuery({
    queryKey: [
      "maintenance",
      "paginated",
      scopedPropertyId,
      page,
      limit,
      search,
      status,
    ],
    queryFn: () =>
      fetchMaintenancePaginated({
        propertyId: scopedPropertyId,
        page,
        limit,
        search,
        status,
      }),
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
    queryClient.invalidateQueries({
      queryKey: ["notifications"],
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