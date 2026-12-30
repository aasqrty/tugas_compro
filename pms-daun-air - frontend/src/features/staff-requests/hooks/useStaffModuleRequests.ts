import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/stores/auth-store";
import {
  deleteStaffRequest,
  fetchStaffRequests,
  type StaffRequestEntityType,
  type StaffRequestItem,
} from "../api/staff-request.api";

export function parseStaffRequestPayload<
  T extends Record<string, unknown> = Record<string, unknown>,
>(payloadJson?: string | null): Partial<T> {
  if (!payloadJson) return {};
  try {
    const parsed: unknown = JSON.parse(payloadJson);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Partial<T>;
    }
    return {};
  } catch {
    return {};
  }
}

export function useStaffModuleRequests(
  entityTypeOrList: StaffRequestEntityType | StaffRequestEntityType[]
) {
  const queryClient = useQueryClient();
  const isStaff = useAuthStore((state) => state.isStaff());

  const entityTypes = useMemo(
    () =>
      Array.isArray(entityTypeOrList) ? entityTypeOrList : [entityTypeOrList],
    [entityTypeOrList]
  );

  const entityKey = entityTypes.join(",");

  const [deletingRequest, setDeletingRequest] =
    useState<StaffRequestItem | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const { data: requests = [], isLoading: isRequestsLoading } = useQuery({
    queryKey: ["staff-requests", "module", entityKey],
    enabled: isStaff && entityTypes.length > 0,
    queryFn: async () => {
      if (entityTypes.length === 1) {
        return fetchStaffRequests({ entityType: entityTypes[0] });
      }
      const lists = await Promise.all(
        entityTypes.map((entityType) => fetchStaffRequests({ entityType }))
      );
      return lists.flat();
    },
  });

  const deleteRequestMutation = useMutation({
    mutationFn: (id: string) => deleteStaffRequest(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["staff-requests"] });
      await queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const pendingCreateRequests = useMemo(
    () =>
      isStaff
        ? requests.filter(
            (r) => r.actionType === "CREATE" && r.status === "PENDING"
          )
        : [],
    [isStaff, requests]
  );

  const rejectedCreateRequests = useMemo(
    () =>
      isStaff
        ? requests.filter(
            (r) => r.actionType === "CREATE" && r.status === "REJECTED"
          )
        : [],
    [isStaff, requests]
  );

  const pendingTargetRequests = useMemo(
    () =>
      isStaff
        ? requests.filter(
            (r) => r.actionType !== "CREATE" && r.status === "PENDING"
          )
        : [],
    [isStaff, requests]
  );

  const confirmDeleteRequest = async () => {
    if (!deletingRequest || deleteRequestMutation.isPending) return;
    try {
      setDeleteError(null);
      await deleteRequestMutation.mutateAsync(deletingRequest.id);
      setDeletingRequest(null);
    } catch (err) {
      setDeleteError(
        err instanceof Error
          ? err.message
          : "Gagal membatalkan dan menghapus request pending."
      );
      setDeletingRequest(null);
    }
  };

  return {
    isStaff,
    requests: isStaff ? requests : [],
    isRequestsLoading: isStaff ? isRequestsLoading : false,
    pendingCreateRequests,
    rejectedCreateRequests,
    pendingTargetRequests,
    deletingRequest,
    setDeletingRequest,
    confirmDeleteRequest,
    isDeletingRequest: deleteRequestMutation.isPending,
    deleteError,
    clearDeleteError: () => setDeleteError(null),
  };
}
