import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "@/stores/auth-store";
import { fetchAuditLogs } from "../api/audit.api";
import type { AuditLogFilters } from "../types/audit.types";

export function useAuditLogs(filters: AuditLogFilters = {}) {
    const isAuthenticated = useAuthStore((state) => Boolean(state.accessToken));
    const isAdmin = useAuthStore((state) => state.isAdmin());

    return useQuery({
        queryKey: ["audit-logs", filters],
        queryFn: () => fetchAuditLogs(filters),
        enabled: isAuthenticated && isAdmin,
        staleTime: 30_000,
    });
}