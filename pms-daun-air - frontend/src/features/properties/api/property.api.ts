import apiClient, { unwrapApiData, unwrapApiList } from "@/lib/axios";
import type { ApiSuccess } from "@/types/api";
import type {
  BuildingItem,
  CreateBuildingPayload,
  CreatePropertyPayload,
  CreateUnitPayload,
  PropertyItem,
  PropertyTypeMaster,
  UnitItem,
  UnitTypeMaster,
  UpdateBuildingPayload,
  UpdatePropertyPayload,
  UpdateUnitPayload,
} from "../types/property.types";

let MOCK_PROPERTY_TYPES: PropertyTypeMaster[] = [
  {
    id: "pt-coliving",
    typeCode: "COLIVING",
    typeName: "Co-Living & Apartemen",
    description: "Hunian bersama dan apartemen sewa bulanan",
    isActive: true,
  },
  {
    id: "pt-serviced",
    typeCode: "SERVICED",
    typeName: "Serviced Residence",
    description: "Hunian terkelola dengan layanan penuh",
    isActive: true,
  },
];

let MOCK_PROPERTIES: PropertyItem[] = [
  {
    id: "1",
    propertyCode: "DAC-BDG-01",
    propertyTypeName: "Co-Living & Apartemen",
    name: "Daun Air Residence — Bandung",
    address: "Jl. Soekarno-Hatta No. 412, Gedebage",
    city: "Bandung",
    totalFloors: 4,
    totalUnits: 48,
  },
  {
    id: "2",
    propertyCode: "DAC-JKT-02",
    propertyTypeName: "Serviced Residence",
    name: "Daun Air Suites — Jakarta Selatan",
    address: "Jl. TB Simatupang Kav. 18",
    city: "Jakarta Selatan",
    totalFloors: 6,
    totalUnits: 60,
  },
];
let MOCK_DELETED_PROPERTIES: PropertyItem[] = [];

let MOCK_BUILDINGS: BuildingItem[] = [
  {
    id: "bld-1",
    propertyId: "1",
    buildingCode: "BLD-A",
    name: "Tower Alpha",
    totalFloors: 4,
  },
  {
    id: "bld-2",
    propertyId: "1",
    buildingCode: "BLD-B",
    name: "Tower Beta",
    totalFloors: 4,
  },
  {
    id: "bld-3",
    propertyId: "2",
    buildingCode: "BLD-S1",
    name: "Suites Wing 1",
    totalFloors: 6,
  },
];
let MOCK_DELETED_BUILDINGS: BuildingItem[] = [];

let MOCK_UNIT_TYPES: UnitTypeMaster[] = [
  {
    id: "ut-studio",
    typeCode: "STUDIO",
    typeName: "Studio Standard",
    baseRent: 3200000,
    isActive: true,
  },
  {
    id: "ut-deluxe",
    typeCode: "DELUXE",
    typeName: "Deluxe Balcony",
    baseRent: 3500000,
    isActive: true,
  },
  {
    id: "ut-2br",
    typeCode: "2BR",
    typeName: "Two Bedroom Suite",
    baseRent: 5500000,
    isActive: true,
  },
];

let MOCK_UNITS: UnitItem[] = [
  {
    id: "u-101",
    propertyId: "1",
    buildingId: "bld-1",
    buildingName: "Tower Alpha",
    unitTypeId: "ut-studio",
    unitTypeName: "Studio Standard",
    unitCode: "A-101",
    floor: 1,
    capacity: 1,
    baseRent: 3200000,
    status: "AVAILABLE",
    notes: "Siap huni, menghadap taman",
  },
  {
    id: "u-102",
    propertyId: "1",
    buildingId: "bld-1",
    buildingName: "Tower Alpha",
    unitTypeId: "ut-deluxe",
    unitTypeName: "Deluxe Balcony",
    unitCode: "A-102",
    floor: 1,
    capacity: 2,
    baseRent: 3500000,
    status: "OCCUPIED",
    currentTenantName: "Raka Pratama",
  },
  {
    id: "u-104",
    propertyId: "1",
    buildingId: "bld-2",
    buildingName: "Tower Beta",
    unitTypeId: "ut-deluxe",
    unitTypeName: "Deluxe Balcony",
    unitCode: "B-104",
    floor: 1,
    capacity: 2,
    baseRent: 3500000,
    status: "MAINTENANCE",
    notes: "Perbaikan unit AC kamar utama",
  },
  {
    id: "u-205",
    propertyId: "1",
    buildingId: "bld-2",
    buildingName: "Tower Beta",
    unitTypeId: "ut-2br",
    unitTypeName: "Two Bedroom Suite",
    unitCode: "B-205",
    floor: 2,
    capacity: 2,
    baseRent: 4200000,
    status: "OCCUPIED",
    currentTenantName: "Nadia Putri",
  },
  {
    id: "u-s101",
    propertyId: "2",
    buildingId: "bld-3",
    buildingName: "Suites Wing 1",
    unitTypeId: "ut-deluxe",
    unitTypeName: "Deluxe Balcony",
    unitCode: "S1-101",
    floor: 1,
    capacity: 2,
    baseRent: 3500000,
    status: "AVAILABLE",
    notes: "Siap huni area Jakarta Selatan",
  },
];
let MOCK_DELETED_UNITS: UnitItem[] = [];

const isMock = () => import.meta.env.VITE_USE_MOCK === "true";

// Master Property Types — CRUD /master/property-types
export async function fetchPropertyTypes(): Promise<PropertyTypeMaster[]> {
  if (isMock()) return MOCK_PROPERTY_TYPES.filter((t) => t.isActive);
  const res = await apiClient.get<ApiSuccess<unknown>>("/master/property-types");
  return unwrapApiList<PropertyTypeMaster>(unwrapApiData(res));
}

export async function createPropertyType(
  payload: Omit<PropertyTypeMaster, "id">
): Promise<PropertyTypeMaster> {
  if (isMock()) {
    const created: PropertyTypeMaster = {
      ...payload,
      id: `pt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    MOCK_PROPERTY_TYPES = [...MOCK_PROPERTY_TYPES, created];
    return created;
  }
  const res = await apiClient.post<ApiSuccess<PropertyTypeMaster>>(
    "/master/property-types",
    payload
  );
  return unwrapApiData(res, "Respons pembuatan tipe properti tidak valid.");
}

export async function updatePropertyType(
  id: string,
  payload: Partial<Omit<PropertyTypeMaster, "id">>
): Promise<PropertyTypeMaster> {
  if (isMock()) {
    let updated: PropertyTypeMaster | undefined;
    MOCK_PROPERTY_TYPES = MOCK_PROPERTY_TYPES.map((t) => {
      if (t.id !== id) return t;
      updated = { ...t, ...payload };
      return updated;
    });
    if (!updated) throw new Error("Tipe properti tidak ditemukan.");
    return updated;
  }
  const res = await apiClient.put<ApiSuccess<PropertyTypeMaster>>(
    `/master/property-types/${id}`,
    payload
  );
  return unwrapApiData(res, "Respons pembaruan tipe properti tidak valid.");
}

export async function deletePropertyType(id: string): Promise<void> {
  if (isMock()) {
    MOCK_PROPERTY_TYPES = MOCK_PROPERTY_TYPES.filter((t) => t.id !== id);
    return;
  }
  await apiClient.delete(`/master/property-types/${id}`);
}

// Properties — CRUD /properties
export async function fetchProperties(): Promise<PropertyItem[]> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 150));
    return [...MOCK_PROPERTIES];
  }
  const res = await apiClient.get<ApiSuccess<unknown>>("/properties", {
    params: { limit: 100 },
  });
  return unwrapApiList<PropertyItem>(unwrapApiData(res));
}

export async function fetchPropertyById(
  propertyId: string
): Promise<PropertyItem | null> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 150));
    return MOCK_PROPERTIES.find((p) => p.id === propertyId) ?? null;
  }
  const res = await apiClient.get<ApiSuccess<PropertyItem | null>>(
    `/properties/${propertyId}`
  );
  return res.data?.data ?? null;
}

export async function createProperty(
  payload: CreatePropertyPayload
): Promise<PropertyItem> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 200));
    const created: PropertyItem = {
      id: `prop-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      propertyCode: payload.propertyCode,
      propertyTypeName: payload.propertyTypeName ?? "Co-Living & Apartemen",
      name: payload.name,
      address: payload.address,
      city: payload.city,
      totalFloors: payload.totalFloors,
      totalUnits: payload.totalUnits ?? 0,
    };
    MOCK_PROPERTIES = [...MOCK_PROPERTIES, created];
    return created;
  }
  const res = await apiClient.post<ApiSuccess<PropertyItem>>(
    "/properties",
    payload
  );
  return unwrapApiData(res, "Respons pembuatan properti dari server tidak valid.");
}

export async function updateProperty(
  payload: UpdatePropertyPayload
): Promise<PropertyItem> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 200));
    let updated: PropertyItem | undefined;
    MOCK_PROPERTIES = MOCK_PROPERTIES.map((p) => {
      if (p.id !== payload.id) return p;
      updated = { ...p, ...payload };
      return updated;
    });
    if (!updated) throw new Error("Properti tidak ditemukan.");
    return updated;
  }
  const { id, ...body } = payload;
  const res = await apiClient.put<ApiSuccess<PropertyItem>>(
    `/properties/${id}`,
    body
  );
  return unwrapApiData(res, "Respons pembaruan properti dari server tidak valid.");
}

export async function deleteProperty(propertyId: string): Promise<void> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 200));
    const target = MOCK_PROPERTIES.find((p) => p.id === propertyId);
    if (target) {
      MOCK_DELETED_PROPERTIES = [target, ...MOCK_DELETED_PROPERTIES];
    }
    MOCK_PROPERTIES = MOCK_PROPERTIES.filter((p) => p.id !== propertyId);
    return;
  }
  await apiClient.delete(`/properties/${propertyId}`);
}

export async function fetchDeletedProperties(): Promise<PropertyItem[]> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 150));
    return [...MOCK_DELETED_PROPERTIES];
  }
  const res = await apiClient.get<ApiSuccess<unknown>>("/properties", {
    params: { deleted: true, limit: 100 },
  });
  return unwrapApiList<PropertyItem>(unwrapApiData(res));
}

export async function restoreProperty(propertyId: string): Promise<void> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 200));
    const target = MOCK_DELETED_PROPERTIES.find((p) => p.id === propertyId);
    if (target) {
      MOCK_PROPERTIES = [...MOCK_PROPERTIES, target];
    }
    MOCK_DELETED_PROPERTIES = MOCK_DELETED_PROPERTIES.filter(
      (p) => p.id !== propertyId
    );
    return;
  }
  await apiClient.patch(`/properties/${propertyId}/restore`);
}

export async function permanentDeleteProperty(
  propertyId: string
): Promise<void> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 200));
    MOCK_DELETED_PROPERTIES = MOCK_DELETED_PROPERTIES.filter(
      (p) => p.id !== propertyId
    );
    return;
  }
  await apiClient.delete(`/properties/${propertyId}/permanent`);
}

// Buildings — CRUD /properties/:id/buildings
export async function fetchBuildingsByProperty(
  propertyId: string
): Promise<BuildingItem[]> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 150));
    return MOCK_BUILDINGS.filter((b) => b.propertyId === propertyId);
  }
  const res = await apiClient.get<ApiSuccess<unknown>>(
    `/properties/${propertyId}/buildings`,
    { params: { limit: 100 } }
  );
  return unwrapApiList<BuildingItem>(unwrapApiData(res));
}

export async function createBuilding(
  payload: CreateBuildingPayload
): Promise<BuildingItem> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 200));
    const dup = MOCK_BUILDINGS.some(
      (b) =>
        b.propertyId === payload.propertyId &&
        b.buildingCode.toLowerCase() === payload.buildingCode.toLowerCase()
    );
    if (dup) {
      throw new Error(
        `Kode gedung ${payload.buildingCode} sudah terdaftar pada properti ini (UQ_Building_Property_Code).`
      );
    }
    const created: BuildingItem = {
      ...payload,
      id: `bld-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    MOCK_BUILDINGS = [...MOCK_BUILDINGS, created];
    return created;
  }
  const { propertyId, ...body } = payload;
  const res = await apiClient.post<ApiSuccess<BuildingItem>>(
    `/properties/${propertyId}/buildings`,
    body
  );
  return unwrapApiData(res, "Respons pembuatan gedung dari server tidak valid.");
}

export async function updateBuilding(
  payload: UpdateBuildingPayload
): Promise<BuildingItem> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 200));
    let updated: BuildingItem | undefined;
    MOCK_BUILDINGS = MOCK_BUILDINGS.map((b) => {
      if (b.id !== payload.id) return b;
      updated = { ...b, ...payload };
      return updated;
    });
    if (!updated) throw new Error("Gedung tidak ditemukan.");
    return updated;
  }
  const { id, propertyId, ...body } = payload;
  const res = await apiClient.put<ApiSuccess<BuildingItem>>(
    `/properties/${propertyId}/buildings/${id}`,
    body
  );
  return unwrapApiData(res, "Respons pembaruan gedung dari server tidak valid.");
}

export async function deleteBuilding(
  propertyId: string,
  buildingId: string
): Promise<void> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 200));
    const target = MOCK_BUILDINGS.find((b) => b.id === buildingId);
    if (target) {
      MOCK_DELETED_BUILDINGS = [target, ...MOCK_DELETED_BUILDINGS];
    }
    MOCK_BUILDINGS = MOCK_BUILDINGS.filter((b) => b.id !== buildingId);
    return;
  }
  await apiClient.delete(`/properties/${propertyId}/buildings/${buildingId}`);
}

export async function fetchDeletedBuildingsByProperty(
  propertyId: string
): Promise<BuildingItem[]> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 150));
    return MOCK_DELETED_BUILDINGS.filter((b) => b.propertyId === propertyId);
  }
  const res = await apiClient.get<ApiSuccess<unknown>>(
    `/properties/${propertyId}/buildings`,
    { params: { deleted: true } }
  );
  return unwrapApiList<BuildingItem>(unwrapApiData(res));
}

export async function restoreBuilding(
  propertyId: string,
  buildingId: string
): Promise<void> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 200));
    const target = MOCK_DELETED_BUILDINGS.find((b) => b.id === buildingId);
    if (target) {
      MOCK_BUILDINGS = [...MOCK_BUILDINGS, target];
    }
    MOCK_DELETED_BUILDINGS = MOCK_DELETED_BUILDINGS.filter(
      (b) => b.id !== buildingId
    );
    return;
  }
  await apiClient.patch(
    `/properties/${propertyId}/buildings/${buildingId}/restore`
  );
}

export async function permanentDeleteBuilding(
  propertyId: string,
  buildingId: string
): Promise<void> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 200));
    MOCK_DELETED_BUILDINGS = MOCK_DELETED_BUILDINGS.filter(
      (b) => b.id !== buildingId
    );
    return;
  }
  await apiClient.delete(
    `/properties/${propertyId}/buildings/${buildingId}/permanent`
  );
}

// Master Unit Types — CRUD /master/unit-types
export async function fetchUnitTypes(): Promise<UnitTypeMaster[]> {
  if (isMock()) return MOCK_UNIT_TYPES.filter((t) => t.isActive);
  const res = await apiClient.get<ApiSuccess<unknown>>("/master/unit-types");
  return unwrapApiList<UnitTypeMaster>(unwrapApiData(res));
}

export async function createUnitType(
  payload: Omit<UnitTypeMaster, "id">
): Promise<UnitTypeMaster> {
  if (isMock()) {
    const created: UnitTypeMaster = {
      ...payload,
      id: `ut-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    MOCK_UNIT_TYPES = [...MOCK_UNIT_TYPES, created];
    return created;
  }
  const res = await apiClient.post<ApiSuccess<UnitTypeMaster>>(
    "/master/unit-types",
    payload
  );
  return unwrapApiData(res, "Respons pembuatan tipe unit tidak valid.");
}

export async function updateUnitType(
  id: string,
  payload: Partial<Omit<UnitTypeMaster, "id">>
): Promise<UnitTypeMaster> {
  if (isMock()) {
    let updated: UnitTypeMaster | undefined;
    MOCK_UNIT_TYPES = MOCK_UNIT_TYPES.map((t) => {
      if (t.id !== id) return t;
      updated = { ...t, ...payload };
      return updated;
    });
    if (!updated) throw new Error("Tipe unit tidak ditemukan.");
    return updated;
  }
  const res = await apiClient.put<ApiSuccess<UnitTypeMaster>>(
    `/master/unit-types/${id}`,
    payload
  );
  return unwrapApiData(res, "Respons pembaruan tipe unit tidak valid.");
}

export async function deleteUnitType(id: string): Promise<void> {
  if (isMock()) {
    MOCK_UNIT_TYPES = MOCK_UNIT_TYPES.filter((t) => t.id !== id);
    return;
  }
  await apiClient.delete(`/master/unit-types/${id}`);
}

// Units — GET/POST /properties/:id/units, GET/PUT/DELETE /units/:id
export async function fetchUnitsByProperty(
  propertyId: string
): Promise<UnitItem[]> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 200));
    return MOCK_UNITS.filter((u) => u.propertyId === propertyId);
  }
  const res = await apiClient.get<ApiSuccess<unknown>>(
    `/properties/${propertyId}/units`,
    { params: { limit: 100 } }
  );
  return unwrapApiList<UnitItem>(unwrapApiData(res));
}

export async function fetchUnitById(
  unitId: string,
  propertyId?: string
): Promise<UnitItem | null> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 150));
    return (
      MOCK_UNITS.find(
        (u) => u.id === unitId && (!propertyId || u.propertyId === propertyId)
      ) ?? null
    );
  }
  const res = await apiClient.get<ApiSuccess<UnitItem | null>>(
    `/units/${unitId}`,
    {
      params: propertyId ? { propertyId } : undefined,
    }
  );
  return res.data?.data ?? null;
}

export async function createUnit(
  payload: CreateUnitPayload
): Promise<UnitItem> {
  const normalizedBuildingId = payload.buildingId?.trim() || null;

  if (isMock()) {
    await new Promise((r) => setTimeout(r, 250));
    let building: BuildingItem | undefined;
    if (normalizedBuildingId) {
      building = MOCK_BUILDINGS.find((b) => b.id === normalizedBuildingId);
      if (!building || building.propertyId !== payload.propertyId) {
        throw new Error(
          "HIERARCHY_MISMATCH: Gedung tidak termasuk dalam properti aktif."
        );
      }
    }
    const duplicate = MOCK_UNITS.some(
      (u) =>
        u.propertyId === payload.propertyId &&
        u.unitCode.toLowerCase() === payload.unitCode.toLowerCase()
    );
    if (duplicate) {
      throw new Error(
        `Nomor/Kode kamar ${payload.unitCode} sudah ada dalam properti ini (UQ_Unit_Property_Code).`
      );
    }
    const unitType = MOCK_UNIT_TYPES.find((t) => t.id === payload.unitTypeId);
    const created: UnitItem = {
      id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      propertyId: payload.propertyId,
      buildingId: building?.id ?? null,
      buildingName: building?.name ?? null,
      unitTypeId: payload.unitTypeId,
      unitTypeName: unitType?.typeName ?? "Standard",
      unitCode: payload.unitCode,
      floor: payload.floor,
      capacity: payload.capacity,
      baseRent: payload.baseRent,
      status: payload.status ?? "AVAILABLE",
      notes: payload.notes,
    };
    MOCK_UNITS = [created, ...MOCK_UNITS];
    return created;
  }
  const { propertyId, ...body } = payload;
  const res = await apiClient.post<ApiSuccess<UnitItem>>(
    `/properties/${propertyId}/units`,
    {
      ...body,
      buildingId: normalizedBuildingId,
    }
  );
  return unwrapApiData(res, "Respons pembuatan unit dari server tidak valid.");
}

export async function updateUnit(
  payload: UpdateUnitPayload
): Promise<UnitItem> {
  const hasBuildingId = "buildingId" in payload;
  const normalizedBuildingId = hasBuildingId
    ? payload.buildingId?.trim() || null
    : undefined;

  if (isMock()) {
    await new Promise((r) => setTimeout(r, 200));
    if (payload.unitCode) {
      const target = MOCK_UNITS.find((u) => u.id === payload.id);
      const duplicate = MOCK_UNITS.some(
        (u) =>
          u.id !== payload.id &&
          u.propertyId === (payload.propertyId ?? target?.propertyId) &&
          u.unitCode.toLowerCase() === payload.unitCode!.toLowerCase()
      );
      if (duplicate) {
        throw new Error(
          `Nomor/Kode kamar ${payload.unitCode} sudah ada dalam properti ini (UQ_Unit_Property_Code).`
        );
      }
    }
    let updated: UnitItem | undefined;
    MOCK_UNITS = MOCK_UNITS.map((u) => {
      if (u.id === payload.id) {
        const nextBuildingId = hasBuildingId
          ? normalizedBuildingId ?? null
          : u.buildingId;
        const building = nextBuildingId
          ? MOCK_BUILDINGS.find((b) => b.id === nextBuildingId)
          : undefined;
        if (
          hasBuildingId &&
          nextBuildingId &&
          (!building || building.propertyId !== u.propertyId)
        ) {
          throw new Error(
            "HIERARCHY_MISMATCH: Gedung tidak termasuk dalam properti aktif."
          );
        }
        const unitType = payload.unitTypeId
          ? MOCK_UNIT_TYPES.find((t) => t.id === payload.unitTypeId)
          : undefined;
        const nextStatus = payload.status ?? u.status;
        updated = {
          ...u,
          ...payload,
          buildingId: nextBuildingId,
          buildingName: nextBuildingId ? building?.name ?? u.buildingName : null,
          unitTypeName: unitType ? unitType.typeName : u.unitTypeName,
          currentTenantName:
            nextStatus !== "OCCUPIED"
              ? undefined
              : payload.currentTenantName ?? u.currentTenantName,
        };
        return updated;
      }
      return u;
    });
    if (!updated) {
      throw new Error("Unit kamar tidak ditemukan.");
    }
    return updated;
  }
  const { id, ...body } = payload;
  const res = await apiClient.put<ApiSuccess<UnitItem>>(`/units/${id}`, {
    ...body,
    ...(hasBuildingId ? { buildingId: normalizedBuildingId ?? null } : {}),
  });
  return unwrapApiData(res, "Respons pembaruan unit dari server tidak valid.");
}

export async function deleteUnit(unitId: string): Promise<void> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 200));
    const target = MOCK_UNITS.find((u) => u.id === unitId);
    if (target?.status === "OCCUPIED") {
      throw new Error(
        `Unit ${target.unitCode} berstatus OCCUPIED dan tidak dapat dihapus.`
      );
    }
    if (target) {
      MOCK_DELETED_UNITS = [target, ...MOCK_DELETED_UNITS];
    }
    MOCK_UNITS = MOCK_UNITS.filter((u) => u.id !== unitId);
    return;
  }
  await apiClient.delete(`/units/${unitId}`);
}

export async function fetchDeletedUnitsByProperty(
  propertyId: string
): Promise<UnitItem[]> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 150));
    return MOCK_DELETED_UNITS.filter((u) => u.propertyId === propertyId);
  }
  const res = await apiClient.get<ApiSuccess<unknown>>(
    `/properties/${propertyId}/units`,
    { params: { deleted: true } }
  );
  return unwrapApiList<UnitItem>(unwrapApiData(res));
}

export async function restoreUnit(unitId: string): Promise<void> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 200));
    const target = MOCK_DELETED_UNITS.find((u) => u.id === unitId);
    if (target) {
      MOCK_UNITS = [{ ...target, status: "AVAILABLE" }, ...MOCK_UNITS];
    }
    MOCK_DELETED_UNITS = MOCK_DELETED_UNITS.filter((u) => u.id !== unitId);
    return;
  }
  await apiClient.patch(`/units/${unitId}/restore`);
}

export async function permanentDeleteUnit(unitId: string): Promise<void> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 200));
    MOCK_DELETED_UNITS = MOCK_DELETED_UNITS.filter((u) => u.id !== unitId);
    return;
  }
  await apiClient.delete(`/units/${unitId}/permanent`);
}