import apiClient, { unwrapApiData, unwrapApiList } from "@/lib/axios";
import type { ApiSuccess } from "@/types/api";
import type {
  ComplaintItem,
  ComplaintSeverity,
} from "../types/complaint.types";

let MOCK_COMPLAINTS: ComplaintItem[] = [
  {
    id: "cmp-201",
    ticketNumber: "CMP-089",
    propertyId: "1",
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

export async function fetchComplaintsByProperty(
  propertyId: string
): Promise<ComplaintItem[]> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 150));
    return MOCK_COMPLAINTS.filter((c) => c.propertyId === propertyId);
  }
  const res = await apiClient.get<ApiSuccess<unknown>>("/complaints", {
    params: { propertyId },
  });
  return unwrapApiList<ComplaintItem>(unwrapApiData(res));
}

export async function createComplaint(payload: {
  propertyId: string;
  categoryName: string;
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
      ...payload,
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