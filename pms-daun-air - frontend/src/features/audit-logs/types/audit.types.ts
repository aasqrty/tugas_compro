export interface AuditLogItem {
    id: string;
    entityName: string;
    entityId: string | null;
    action: string;
    actorName: string;
    oldValues: string | null;
    newValues: string | null;
    ipAddress: string | null;
    createdAt: string;
}

export interface AuditLogFilters {
    action?: string;
    entityName?: string;
    search?: string;
}