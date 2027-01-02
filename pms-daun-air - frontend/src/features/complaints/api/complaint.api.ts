import apiClient, {
  unwrapApiData,
  unwrapApiList,
  unwrapApiResponse,
} from "@/lib/axios";
import type { ApiSuccess } from "@/types/api";
import type {
  ComplaintItem,
  ComplaintSeverity,
} from "../types/complaint.types";

export interface PaginatedComplaintsResult {
  items: ComplaintItem[];
  total: number;
  page: number;
  limit: number;
}

export interface MasterComplaintGroup {
  key: string;
  label: string;
  total: number;
}

export interface MasterComplaintSummary {
  total: number;
  open: number;
  inProgress: number;
  resolved: number;
  byStatus: MasterComplaintGroup[];
  bySeverity: MasterComplaintGroup[];
  byProperty: MasterComplaintGroup[];
  byCategory: MasterComplaintGroup[];
}

export interface MasterComplaintResponse {
  items: ComplaintItem[];
  summary: MasterComplaintSummary;
}

export interface MasterComplaintFilters {
  propertyId?: string;
  categoryId?: string;
  severity?: string;
  status?: string;
  search?: string;
}

let MOCK_COMPLAINTS: ComplaintItem[] = [
  {
    id: "cmp-201",
    ticketNumber: "CMP-089",
    propertyId: "1",
    propertyName: "Daun Air Residence",
    categoryName: "AC & Pendingin",
    reporterName: "Raka Pratama",
    unitCode: "B-104",
    severity: "HIGH",
    description: "AC kamar utama mengeluarkan udara hangat sejak semalam.",
    status: "IN_PROGRESS",
    investigationNotes: "Teknisi menjadwalkan pengecekan tekanan freon.",
    createdAt: "2026-12-10",
  },
];

const isMock = () => import.meta.env.VITE_USE_MOCK === "true";

export function resolveComplaintImageUrl(
  imageUrl?: string | null
): string | null {
  if (!imageUrl) return null;
  const trimmed = imageUrl.trim();
  if (!trimmed) return null;
  if (
    /^https?:\/\//i.test(trimmed) ||
    trimmed.startsWith("blob:") ||
    trimmed.startsWith("data:")
  ) {
    return trimmed;
  }
  const apiBase = String(
    apiClient.defaults.baseURL || import.meta.env.VITE_API_BASE_URL || ""
  )
    .trim()
    .replace(/\/+$/, "");
  const origin = apiBase.replace(/\/api\/v\d+$/i, "");
  const normalizedPath = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return origin ? `${origin}${normalizedPath}` : normalizedPath;
}

export async function fetchComplaintsByProperty(
  propertyId?: string
): Promise<ComplaintItem[]> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 150));
    if (!propertyId || propertyId === "ALL") return MOCK_COMPLAINTS;
    return MOCK_COMPLAINTS.filter((c) => c.propertyId === propertyId);
  }
  const params: Record<string, string | number> = { limit: 100 };
  if (propertyId && propertyId !== "ALL") {
    params.propertyId = propertyId;
  }
  const res = await apiClient.get<ApiSuccess<unknown>>("/complaints", {
    params,
  });
  return unwrapApiList<ComplaintItem>(unwrapApiData(res));
}

export async function fetchComplaintsPaginated(options: {
  propertyId?: string;
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
}): Promise<PaginatedComplaintsResult> {
  const page = options.page ?? 1;
  const limit = options.limit ?? 20;

  if (isMock()) {
    await new Promise((r) => setTimeout(r, 150));
    const filtered = MOCK_COMPLAINTS.filter(
      (c) =>
        !options.propertyId ||
        options.propertyId === "ALL" ||
        c.propertyId === options.propertyId
    );
    const start = (page - 1) * limit;
    return {
      items: filtered.slice(start, start + limit),
      total: filtered.length,
      page,
      limit,
    };
  }

  const params: Record<string, string | number> = { page, limit };
  if (options.propertyId && options.propertyId !== "ALL") {
    params.propertyId = options.propertyId;
  }
  if (options.status) params.status = options.status;
  if (options.search?.trim()) params.search = options.search.trim();

  const res = await apiClient.get<ApiSuccess<unknown>>("/complaints", {
    params,
  });
  const { data, meta } = unwrapApiResponse(res);
  const items = unwrapApiList<ComplaintItem>(data);
  return {
    items,
    total: meta?.total ?? items.length,
    page: meta?.page ?? page,
    limit: meta?.limit ?? limit,
  };
}

export async function fetchMasterComplaints(
  filters: MasterComplaintFilters = {}
): Promise<MasterComplaintResponse> {
  const params: Record<string, string> = {};
  if (filters.propertyId) params.propertyId = filters.propertyId;
  if (filters.categoryId) params.categoryId = filters.categoryId;
  if (filters.severity) params.severity = filters.severity;
  if (filters.status) params.status = filters.status;
  if (filters.search?.trim()) params.search = filters.search.trim();

  const res = await apiClient.get<ApiSuccess<MasterComplaintResponse>>(
    "/master-complaints",
    { params }
  );
  const data = unwrapApiData(res, "Gagal memuat Master Complaint.");
  return {
    items: Array.isArray(data?.items) ? data.items : [],
    summary: {
      total: data?.summary?.total ?? 0,
      open: data?.summary?.open ?? 0,
      inProgress: data?.summary?.inProgress ?? 0,
      resolved: data?.summary?.resolved ?? 0,
      byStatus: data?.summary?.byStatus ?? [],
      bySeverity: data?.summary?.bySeverity ?? [],
      byProperty: data?.summary?.byProperty ?? [],
      byCategory: data?.summary?.byCategory ?? [],
    },
  };
}

export async function createComplaint(payload: {
  propertyId: string;
  complaintCategoryId?: string;
  categoryName: string;
  reporterCustomerId?: string;
  reporterName: string;
  unitCode: string;
  severity: ComplaintSeverity;
  description: string;
}): Promise<ComplaintItem> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 150));
    const created: ComplaintItem = {
      id: `cmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ticketNumber: `CMP-${String(90 + MOCK_COMPLAINTS.length).padStart(3, "0")}`,
      propertyId: payload.propertyId,
      categoryName: payload.categoryName,
      reporterName: payload.reporterName,
      unitCode: payload.unitCode,
      severity: payload.severity,
      description: payload.description,
      status: "OPEN",
      createdAt: new Date().toISOString().slice(0, 10),
    };
    MOCK_COMPLAINTS = [created, ...MOCK_COMPLAINTS];
    return created;
  }
  const res = await apiClient.post<ApiSuccess<ComplaintItem>>(
    "/complaints",
    payload
  );
  return unwrapApiData(res, "Respons pelaporan keluhan dari server tidak valid.");
}

export async function uploadComplaintImage(
  complaintId: string,
  file: File
): Promise<{ id: string; imageUrl: string }> {
  if (isMock()) {
    const localUrl = URL.createObjectURL(file);
    MOCK_COMPLAINTS = MOCK_COMPLAINTS.map((c) =>
      c.id === complaintId ? { ...c, imageUrl: localUrl } : c
    );
    return { id: complaintId, imageUrl: localUrl };
  }
  const formData = new FormData();
  formData.append("image", file);
  const res = await apiClient.post<
    ApiSuccess<{ id: string; imageUrl: string }>
  >(`/complaints/${complaintId}/image`, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return unwrapApiData(res, "Gagal mengunggah gambar bukti keluhan.");
}

export async function uploadComplaintDraftImage(
  file: File
): Promise<{ imageUrl: string }> {
  if (isMock()) {
    return { imageUrl: URL.createObjectURL(file) };
  }
  const formData = new FormData();
  formData.append("image", file);
  const res = await apiClient.post<ApiSuccess<{ imageUrl: string }>>(
    "/complaints/upload-image",
    formData,
    {
      headers: { "Content-Type": "multipart/form-data" },
    }
  );
  return unwrapApiData(res, "Gagal mengunggah gambar bukti keluhan.");
}

export async function resolveComplaint(payload: {
  id: string;
  investigationNotes?: string;
  resolutionSummary: string;
}): Promise<void> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 150));
    MOCK_COMPLAINTS = MOCK_COMPLAINTS.map((c) =>
      c.id === payload.id
        ? {
            ...c,
            status: "RESOLVED",
            investigationNotes:
              payload.investigationNotes !== undefined
                ? payload.investigationNotes
                : c.investigationNotes,
            resolutionSummary: payload.resolutionSummary,
            resolvedDate: new Date().toISOString().slice(0, 10),
          }
        : c
    );
    return;
  }
  const { id, ...body } = payload;
  await apiClient.patch<ApiSuccess<unknown>>(`/complaints/${id}/resolve`, body);
}