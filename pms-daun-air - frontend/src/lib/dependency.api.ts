import apiClient, { unwrapApiData } from "@/lib/axios";
import type { ApiSuccess } from "@/types/api";

export type DependencyRootType = "PROPERTY" | "BUILDING" | "UNIT" | "FACILITY";

export type DependencyChildEntityType =
    | "BUILDING"
    | "UNIT"
    | "FACILITY"
    | "EXPENSE"
    | "STAFF"
    | "CONTRACT"
    | "COMPLAINT"
    | "MAINTENANCE"
    | "STAFF_REQUEST";

export type DependencyActionType =
    | "DELETE_PERMANENT"
    | "SOFT_THEN_DELETE"
    | "DELETE_DIRECT"
    | "NONE";

export interface DependencyItem {
    id: string;
    code: string;
    name: string;
    status: string;
    isDeleted: boolean;
    entityType: DependencyChildEntityType;
    actionType: DependencyActionType;
    canAction: boolean;
    blockReason?: string;
    navigatePath?: string;
}

export interface DependencyGroup {
    key: string;
    label: string;
    items: DependencyItem[];
}

export interface DependencyResponse {
    entityType: DependencyRootType;
    entityId: string;
    entityName: string;
    canPermanentDelete: boolean;
    totalBlockingCount: number;
    groups: DependencyGroup[];
}

const isMock = () => import.meta.env.VITE_USE_MOCK === "true";

function getRootBasePath(entityType: DependencyRootType): string {
    switch (entityType) {
        case "PROPERTY":
            return "/properties";
        case "BUILDING":
            return "/buildings";
        case "UNIT":
            return "/units";
        case "FACILITY":
            return "/facilities";
    }
}

export async function fetchDependencies(
    entityType: DependencyRootType,
    entityId: string
): Promise<DependencyResponse> {
    if (isMock()) {
        return {
            entityType,
            entityId,
            entityName: "",
            canPermanentDelete: true,
            totalBlockingCount: 0,
            groups: [],
        };
    }
    const basePath = getRootBasePath(entityType);
    const res = await apiClient.get<ApiSuccess<DependencyResponse>>(
        `${basePath}/${entityId}/dependencies`
    );
    return unwrapApiData(res, "Gagal memuat daftar item terkait.");
}

export async function deleteDependencyItem(
    item: DependencyItem
): Promise<void> {
    if (isMock()) return;

    if (item.actionType === "DELETE_DIRECT") {
        if (item.entityType === "EXPENSE") {
            await apiClient.delete(`/expenses/${item.id}`);
            return;
        }
        if (item.entityType === "CONTRACT") {
            await apiClient.delete(`/contracts/${item.id}`);
            return;
        }
        if (item.entityType === "MAINTENANCE") {
            await apiClient.delete(`/maintenance/${item.id}`);
            return;
        }
        if (item.entityType === "COMPLAINT") {
            await apiClient.delete(`/complaints/${item.id}`);
            return;
        }
        if (item.entityType === "STAFF_REQUEST") {
            await apiClient.delete(`/staff-requests/${item.id}`);
            return;
        }
    }

    let basePath: string;
    switch (item.entityType) {
        case "BUILDING":
            basePath = "/buildings";
            break;
        case "UNIT":
            basePath = "/units";
            break;
        case "FACILITY":
            basePath = "/facilities";
            break;
        default:
            throw new Error("Item ini tidak dapat dihapus langsung dari jendela ini.");
    }

    if (item.actionType === "SOFT_THEN_DELETE") {
        await apiClient.delete(`${basePath}/${item.id}`);
        await apiClient.delete(`${basePath}/${item.id}/permanent`);
        return;
    }

    if (item.actionType === "DELETE_PERMANENT") {
        await apiClient.delete(`${basePath}/${item.id}/permanent`);
        return;
    }

    throw new Error("Aksi penghapusan tidak didukung untuk item ini.");
}

export async function permanentDeleteRootEntity(
    entityType: DependencyRootType,
    entityId: string
): Promise<void> {
    if (isMock()) return;
    const basePath = getRootBasePath(entityType);
    await apiClient.delete(`${basePath}/${entityId}/permanent`);
}