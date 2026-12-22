import apiClient, { unwrapApiData, unwrapApiList } from "@/lib/axios";
import { fetchFacilitiesByProperty } from "@/features/facilities/api/facility.api";
import type { ApiSuccess } from "@/types/api";
import type {
  MaintenanceRequestItem,
  MaintenanceStatus,
} from "../types/maintenance.types";

let MOCK_MAINTENANCE: MaintenanceRequestItem[] = [
  {
    id: "mnt-1",
    requestNumber: "MNT-2026-014",
    propertyId: "1",
    facilityId: "fac-3",
    facilityName: "AC Split 1 PK",
    unitCode: "B-104",
    title: "Pengisian ulang freon & pembersihan evaporator",
    status: "IN_PROGRESS",
    reportedDate: "2026-12-10",
    history: [
      {
        id: "h-1",
        status: "SUBMITTED",
        changedAt: "2026-12-10 09:15",
        note: "Tiket pemeliharaan dibuat",
      },
      {
        id: "h-2",
        status: "IN_PROGRESS",
        changedAt: "2026-12-10 13:30",
        note: "Teknisi HVAC mulai pengerjaan",
      },
    ],
  },
];

const isMock = () => import.meta.env.VITE_USE_MOCK === "true";

export async function fetchMaintenanceByProperty(
  propertyId: string
): Promise<MaintenanceRequestItem[]> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 150));
    return MOCK_MAINTENANCE.filter((m) => m.propertyId === propertyId);
  }
  const res = await apiClient.get<ApiSuccess<unknown>>(
    "/maintenance-requests",
    { params: { propertyId } }
  );
  return unwrapApiList<MaintenanceRequestItem>(unwrapApiData(res)).map((m) => ({
    ...m,
    history: Array.isArray(m.history) ? m.history : [],
  }));
}

export async function createMaintenanceRequest(payload: {
  propertyId: string;
  facilityId: string;
  title: string;
}): Promise<MaintenanceRequestItem> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 150));
    const facilities = await fetchFacilitiesByProperty(payload.propertyId);
    const fac = facilities.find((f) => f.id === payload.facilityId);
    if (!fac) {
      throw new Error(
        "HTTP 422 Unprocessable Entity: Fasilitas tidak berada pada properti aktif."
      );
    }
    const now = new Date().toISOString().slice(0, 10);
    const suffix = Math.random().toString(36).slice(2, 6);
    const created: MaintenanceRequestItem = {
      id: `mnt-${Date.now()}-${suffix}`,
      requestNumber: `MNT-2026-${String(15 + MOCK_MAINTENANCE.length).padStart(3, "0")}`,
      propertyId: payload.propertyId,
      facilityId: fac.id,
      facilityName: fac.name,
      unitCode: fac.unitCode,
      title: payload.title,
      status: "SUBMITTED",
      reportedDate: now,
      history: [
        {
          id: `h-${Date.now()}-${suffix}`,
          status: "SUBMITTED",
          changedAt: now,
          note: "Tiket dibuat dengan status awal SUBMITTED",
        },
      ],
    };
    MOCK_MAINTENANCE = [created, ...MOCK_MAINTENANCE];
    return created;
  }
  const res = await apiClient.post<ApiSuccess<MaintenanceRequestItem>>(
    "/maintenance-requests",
    payload
  );
  const data = unwrapApiData(
    res,
    "Respons pembuatan tiket pemeliharaan dari server tidak valid."
  );
  return {
    ...data,
    history: Array.isArray(data.history) ? data.history : [],
  };
}

export async function advanceMaintenanceStatus(
  id: string,
  nextStatus: MaintenanceStatus,
  note: string
): Promise<void> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 150));
    const today = new Date().toISOString().slice(0, 10);
    MOCK_MAINTENANCE = MOCK_MAINTENANCE.map((m) => {
      if (m.id !== id) return m;
      if (m.status === nextStatus) return m;
      return {
        ...m,
        status: nextStatus,
        completedDate: nextStatus === "RESOLVED" ? today : m.completedDate,
        history: [
          ...m.history,
          {
            id: `h-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            status: nextStatus,
            changedAt: today,
            note,
          },
        ],
      };
    });
    return;
  }
  await apiClient.patch<ApiSuccess<unknown>>(
    `/maintenance-requests/${id}/status`,
    {
      status: nextStatus,
      note,
    }
  );
}