import { useQuery } from "@tanstack/react-query";
import { fetchDashboardSummary } from "../api/dashboard.api";

export function useDashboardSummary(propertyId?: string) {
  const normalizedPropertyId =
    propertyId && propertyId !== "ALL" ? propertyId : undefined;

  return useQuery({
    queryKey: ["dashboard-summary", normalizedPropertyId ?? "ALL"],
    queryFn: () => fetchDashboardSummary(normalizedPropertyId),
    staleTime: 60 * 1000,
  });
}