import apiClient, { unwrapApiData, unwrapApiList } from "@/lib/axios";
import type { ApiSuccess } from "@/types/api";

export type StaffRequestEntityType =
  | "CUSTOMER"
  | "CONTRACT"
  | "STAY_CHECKIN"
  | "STAY_CHECKOUT"
  | "COMPLAINT"
  | "MAINTENANCE";

export type StaffRequestActionType = "CREATE" | "UPDATE" | "RESOLVE";
export type StaffRequestStatus = "PENDING" | "ACCEPTED" | "REJECTED";

export interface StaffRequestItem {
  id: string;
  tenantId: string;
  propertyId: string;
  propertyName: string;
  requestedBy: string;
  requesterName: string;
  entityType: StaffRequestEntityType;
  actionType: StaffRequestActionType;
  targetEntityId?: string | null;
  summary: string;
  payloadJson: string;
  status: StaffRequestStatus;
  reviewedBy?: string | null;
  reviewerName?: string | null;
  reviewedDate?: string | null;
  reviewNote?: string | null;
  createdDate: string;
}

export interface CreateStaffRequestInput {
  propertyId: string;
  entityType: StaffRequestEntityType;
  actionType?: StaffRequestActionType;
  targetEntityId?: string;
  summary: string;
  payload: Record<string, unknown>;
}

export async function fetchStaffRequests(filters?: {
  status?: string;
  entityType?: string;
  propertyId?: string;
}): Promise<StaffRequestItem[]> {
  const params: Record<string, string> = {};
  if (filters?.status) params.status = filters.status;
  if (filters?.entityType) params.entityType = filters.entityType;
  if (filters?.propertyId) params.propertyId = filters.propertyId;

  const res = await apiClient.get<ApiSuccess<unknown>>("/staff-requests", {
    params,
  });
  return unwrapApiList<StaffRequestItem>(unwrapApiData(res));
}

export async function createStaffRequest(
  input: CreateStaffRequestInput
): Promise<{ id: string; status: StaffRequestStatus }> {
  const res = await apiClient.post<
    ApiSuccess<{ id: string; status: StaffRequestStatus }>
  >("/staff-requests", {
    propertyId: input.propertyId,
    entityType: input.entityType,
    actionType: input.actionType ?? "CREATE",
    targetEntityId: input.targetEntityId,
    summary: input.summary,
    payload: input.payload,
  });
  return unwrapApiData(res, "Gagal mengajukan request ke Admin.");
}

export async function deleteStaffRequest(id: string): Promise<void> {
  await apiClient.delete(`/staff-requests/${id}`);
}

export async function reviewStaffRequest(
  id: string,
  decision: "ACCEPTED" | "REJECTED",
  reviewNote?: string
): Promise<void> {
  await apiClient.patch(`/staff-requests/${id}/review`, {
    decision,
    reviewNote: reviewNote?.trim() || "",
  });
}