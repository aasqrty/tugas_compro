import apiClient, { unwrapApiData } from "@/lib/axios";
import type { ApiSuccess } from "@/types/api";
import type { NotificationSummary } from "../types/notification.types";

export async function fetchNotificationSummary(): Promise<NotificationSummary> {
  if (import.meta.env.VITE_USE_MOCK === "true") {
    return { pendingRequestCount: 0, totalCount: 0, items: [] };
  }
  const res = await apiClient.get<ApiSuccess<NotificationSummary>>(
    "/notifications/summary"
  );
  const data = unwrapApiData(res);
  return {
    pendingRequestCount: data?.pendingRequestCount ?? 0,
    totalCount: data?.totalCount ?? 0,
    items: Array.isArray(data?.items) ? data.items : [],
  };
}