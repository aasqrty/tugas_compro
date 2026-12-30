import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "@/stores/auth-store";
import { fetchNotificationSummary } from "../api/notification.api";

export const NOTIFICATION_SUMMARY_KEY = ["notifications", "summary"] as const;

export function useNotificationSummary() {
  const isAuthenticated = useAuthStore((state) => Boolean(state.accessToken));

  return useQuery({
    queryKey: NOTIFICATION_SUMMARY_KEY,
    queryFn: fetchNotificationSummary,
    enabled: isAuthenticated,
    refetchInterval: 30_000,
    staleTime: 15_000,
  });
}