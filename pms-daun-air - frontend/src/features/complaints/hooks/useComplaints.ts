import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/stores/auth-store";
import {
  createComplaint,
  fetchComplaintsByProperty,
  fetchComplaintsPaginated,
  resolveComplaint,
} from "../api/complaint.api";

export function useComplaints(propertyIdOverride?: string) {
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
    queryKey: ["complaints", targetPropertyId],
    queryFn: () => fetchComplaintsByProperty(targetPropertyId),
  });
}

export function useComplaintsPaginated(options: {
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
      "complaints",
      "paginated",
      scopedPropertyId,
      page,
      limit,
      search,
      status,
    ],
    queryFn: () =>
      fetchComplaintsPaginated({
        propertyId: scopedPropertyId,
        page,
        limit,
        search,
        status,
      }),
  });
}

export function useComplaintMutations() {
  const queryClient = useQueryClient();
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["complaints"] });
    queryClient.invalidateQueries({ queryKey: ["master-complaints"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    queryClient.invalidateQueries({ queryKey: ["notifications"] });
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