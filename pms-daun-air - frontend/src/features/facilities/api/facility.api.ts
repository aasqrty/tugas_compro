import apiClient, { unwrapApiData, unwrapApiList } from "@/lib/axios";
import { fetchUnitsByProperty } from "@/features/properties/api/property.api";
import type { ApiSuccess } from "@/types/api";
import type {
  FacilityCondition,
  FacilityItem,
} from "../types/facility.types";

export interface FacilityTypeMaster {
  id: string;
  typeCode: string;
  typeName: string;
  description?: string;
  isActive: boolean;
}

export interface UpdateFacilityPayload {
  buildingId?: string | null;
  unitId?: string | null;
  facilityTypeCode?: string;
  name?: string;
  condition?: FacilityCondition;
  description?: string;
}

let MOCK_FACILITY_TYPES: FacilityTypeMaster[] = [
  {
    id: "ft-common",
    typeCode: "COMMON_AREA",
    typeName: "Common Area",
    isActive: true,
  },
  { id: "ft-hvac", typeCode: "HVAC", typeName: "HVAC / AC", isActive: true },
  {
    id: "ft-furniture",
    typeCode: "FURNITURE",
    typeName: "Furniture",
    isActive: true,
  },
  {
    id: "ft-plumbing",
    typeCode: "PLUMBING",
    typeName: "Plumbing",
    isActive: true,
  },
];

let MOCK_FACILITIES: FacilityItem[] = [
  {
    id: "fac-1",
    propertyId: "1",
    buildingId: null,
    buildingName: null,
    unitId: null,
    unitCode: null,
    facilityTypeCode: "COMMON_AREA",
    name: "Lobby & Co-Working Lounge",
    condition: "GOOD",
    description: "Area bersama lantai dasar",
  },
  {
    id: "fac-2",
    propertyId: "1",
    buildingId: null,
    buildingName: null,
    unitId: "u-102",
    unitCode: "A-102",
    facilityTypeCode: "HVAC",
    name: "AC Split 1 PK Daikin",
    condition: "GOOD",
  },
  {
    id: "fac-3",
    propertyId: "1",
    buildingId: null,
    buildingName: null,
    unitId: "u-104",
    unitCode: "B-104",
    facilityTypeCode: "HVAC",
    name: "AC Split 1 PK",
    condition: "UNDER_REPAIR",
    description: "Sedang pengecekan freon",
  },
];
let MOCK_DELETED_FACILITIES: FacilityItem[] = [];

const isMock = () => import.meta.env.VITE_USE_MOCK === "true";

// Master Facility Types — CRUD /master/facility-types
export async function fetchFacilityTypes(): Promise<FacilityTypeMaster[]> {
  if (isMock()) return MOCK_FACILITY_TYPES.filter((t) => t.isActive);
  const res = await apiClient.get<ApiSuccess<unknown>>("/master/facility-types");
  return unwrapApiList<FacilityTypeMaster>(unwrapApiData(res));
}

export async function createFacilityType(
  payload: Omit<FacilityTypeMaster, "id">
): Promise<FacilityTypeMaster> {
  if (isMock()) {
    const created: FacilityTypeMaster = {
      ...payload,
      id: `ft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    MOCK_FACILITY_TYPES = [...MOCK_FACILITY_TYPES, created];
    return created;
  }
  const res = await apiClient.post<ApiSuccess<FacilityTypeMaster>>(
    "/master/facility-types",
    payload
  );
  return unwrapApiData(res, "Respons pembuatan tipe fasilitas tidak valid.");
}

export async function updateFacilityType(
  id: string,
  payload: Partial<Omit<FacilityTypeMaster, "id">>
): Promise<FacilityTypeMaster> {
  if (isMock()) {
    let updated: FacilityTypeMaster | undefined;
    MOCK_FACILITY_TYPES = MOCK_FACILITY_TYPES.map((t) => {
      if (t.id !== id) return t;
      updated = { ...t, ...payload };
      return updated;
    });
    if (!updated) throw new Error("Tipe fasilitas tidak ditemukan.");
    return updated;
  }
  const res = await apiClient.put<ApiSuccess<FacilityTypeMaster>>(
    `/master/facility-types/${id}`,
    payload
  );
  return unwrapApiData(res, "Respons pembaruan tipe fasilitas tidak valid.");
}

export async function deleteFacilityType(id: string): Promise<void> {
  if (isMock()) {
    MOCK_FACILITY_TYPES = MOCK_FACILITY_TYPES.filter((t) => t.id !== id);
    return;
  }
  await apiClient.delete(`/master/facility-types/${id}`);
}

// Facilities — GET/POST /properties/:id/facilities
export async function fetchFacilitiesByProperty(
  propertyId: string
): Promise<FacilityItem[]> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 150));
    return MOCK_FACILITIES.filter((f) => f.propertyId === propertyId);
  }
  const res = await apiClient.get<ApiSuccess<unknown>>(
    `/properties/${propertyId}/facilities`,
    { params: { limit: 100 } }
  );
  return unwrapApiList<FacilityItem>(unwrapApiData(res));
}

export async function fetchDeletedFacilitiesByProperty(
  propertyId: string
): Promise<FacilityItem[]> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 150));
    return MOCK_DELETED_FACILITIES.filter((f) => f.propertyId === propertyId);
  }
  const res = await apiClient.get<ApiSuccess<unknown>>(
    `/properties/${propertyId}/facilities`,
    { params: { deleted: true } }
  );
  return unwrapApiList<FacilityItem>(unwrapApiData(res));
}

export async function createFacility(payload: {
  propertyId: string;
  buildingId?: string | null;
  unitId: string | null;
  facilityTypeCode: string;
  name: string;
  condition: FacilityCondition;
  description?: string;
}): Promise<FacilityItem> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 200));
    let unitCode: string | null = null;
    if (payload.unitId) {
      const units = await fetchUnitsByProperty(payload.propertyId);
      const found = units.find((u) => u.id === payload.unitId);
      if (!found) {
        throw new Error(
          "HTTP 422 Unprocessable Entity: Unit kamar tidak ditemukan pada properti aktif."
        );
      }
      unitCode = found.unitCode;
    }
    const created: FacilityItem = {
      id: `fac-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      propertyId: payload.propertyId,
      buildingId: payload.buildingId ?? null,
      unitId: payload.unitId,
      unitCode,
      facilityTypeCode: payload.facilityTypeCode,
      name: payload.name,
      condition: payload.condition,
      description: payload.description,
    };
    MOCK_FACILITIES = [created, ...MOCK_FACILITIES];
    return created;
  }
  const { propertyId, ...body } = payload;
  const res = await apiClient.post<ApiSuccess<FacilityItem>>(
    `/properties/${propertyId}/facilities`,
    body
  );
  return unwrapApiData(res, "Respons pencatatan fasilitas dari server tidak valid.");
}

export async function updateFacility(
  facilityId: string,
  payload: UpdateFacilityPayload
): Promise<void> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 150));
    const existing = MOCK_FACILITIES.find((f) => f.id === facilityId);
    if (!existing) throw new Error("Fasilitas tidak ditemukan.");

    let unitCode: string | null = existing.unitCode;
    if (payload.unitId !== undefined) {
      if (payload.unitId === null) {
        unitCode = null;
      } else {
        const units = await fetchUnitsByProperty(existing.propertyId);
        const found = units.find((u) => u.id === payload.unitId);
        if (!found) {
          throw new Error(
            "HTTP 422 Unprocessable Entity: Unit kamar tidak ditemukan pada properti aktif."
          );
        }
        unitCode = found.unitCode;
      }
    }

    MOCK_FACILITIES = MOCK_FACILITIES.map((f) =>
      f.id === facilityId
        ? {
          ...f,
          ...payload,
          buildingId:
            payload.buildingId !== undefined
              ? payload.buildingId
              : f.buildingId,
          unitId: payload.unitId !== undefined ? payload.unitId : f.unitId,
          unitCode,
        }
        : f
    );
    return;
  }

  await apiClient.put<ApiSuccess<unknown>>(
    `/facilities/${facilityId}`,
    payload
  );
}

export async function updateFacilityCondition(
  facilityId: string,
  condition: FacilityCondition
): Promise<void> {
  if (isMock()) {
    MOCK_FACILITIES = MOCK_FACILITIES.map((f) =>
      f.id === facilityId ? { ...f, condition } : f
    );
    return;
  }
  await apiClient.patch<ApiSuccess<unknown>>(`/facilities/${facilityId}`, {
    condition,
  });
}

export async function deleteFacility(facilityId: string): Promise<void> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 150));
    const target = MOCK_FACILITIES.find((f) => f.id === facilityId);
    if (target) {
      MOCK_DELETED_FACILITIES = [target, ...MOCK_DELETED_FACILITIES];
    }
    MOCK_FACILITIES = MOCK_FACILITIES.filter((f) => f.id !== facilityId);
    return;
  }
  await apiClient.delete(`/facilities/${facilityId}`);
}

export async function restoreFacility(facilityId: string): Promise<void> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 150));
    const target = MOCK_DELETED_FACILITIES.find((f) => f.id === facilityId);
    if (target) {
      MOCK_FACILITIES = [target, ...MOCK_FACILITIES];
    }
    MOCK_DELETED_FACILITIES = MOCK_DELETED_FACILITIES.filter(
      (f) => f.id !== facilityId
    );
    return;
  }
  await apiClient.patch(`/facilities/${facilityId}/restore`);
}

export async function permanentDeleteFacility(
  facilityId: string
): Promise<void> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 150));
    MOCK_DELETED_FACILITIES = MOCK_DELETED_FACILITIES.filter(
      (f) => f.id !== facilityId
    );
    return;
  }
  await apiClient.delete(`/facilities/${facilityId}/permanent`);
}