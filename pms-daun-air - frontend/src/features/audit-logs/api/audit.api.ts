import apiClient, { unwrapApiData, unwrapApiList } from "@/lib/axios";
import type { ApiSuccess } from "@/types/api";
import type { AuditLogFilters, AuditLogItem } from "../types/audit.types";

export async function fetchAuditLogs(
    filters: AuditLogFilters = {}
): Promise<AuditLogItem[]> {
    if (import.meta.env.VITE_USE_MOCK === "true") {
        return [];
    }

    const params: Record<string, string> = {};
    if (filters.action && filters.action !== "ALL") {
        params.action = filters.action;
    }
    if (filters.entityName && filters.entityName !== "ALL") {
        params.entityName = filters.entityName;
    }
    if (filters.search?.trim()) {
        params.search = filters.search.trim();
    }

    const res = await apiClient.get<ApiSuccess<unknown>>("/audit-logs", {
        params,
    });
    return unwrapApiList<AuditLogItem>(unwrapApiData(res));
}