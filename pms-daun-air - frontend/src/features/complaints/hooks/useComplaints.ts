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
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["complaints"] });
    queryClient.invalidateQueries({ queryKey: ["master-complaints"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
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