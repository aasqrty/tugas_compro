import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/stores/auth-store";
import {
  createComplaint,
  fetchComplaintsByProperty,
  resolveComplaint,
} from "../api/complaint.api";

export function useComplaints() {
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  return useQuery({
    queryKey: ["complaints", activePropertyId],
    queryFn: () => fetchComplaintsByProperty(activePropertyId),
  });
}

export function useComplaintMutations() {
  const queryClient = useQueryClient();
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["complaints", activePropertyId] });
    queryClient.invalidateQueries({
      queryKey: ["dashboard-summary", activePropertyId],
    });
  };

  const createMutation = useMutation({
    mutationFn: createComplaint,
    onSuccess: invalidate,
  });

  const resolveMutation = useMutation({
    mutationFn: resolveComplaint,
    onSuccess: invalidate,
  });

  return { createMutation, resolveMutation };
}