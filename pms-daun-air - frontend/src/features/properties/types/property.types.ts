export type UnitStatus = "AVAILABLE" | "OCCUPIED" | "MAINTENANCE";

export interface PropertyTypeMaster {
  id: string;
  typeCode: string;
  typeName: string;
  description: string;
  isActive: boolean;
}

export interface PropertyItem {
  id: string;
  propertyCode: string;
  propertyTypeName: string;
  name: string;
  address: string;
  city: string;
  totalFloors: number;
  totalUnits: number;
}

export interface BuildingItem {
  id: string;
  propertyId: string;
  buildingCode: string;
  name: string;
  totalFloors: number;
}

export interface UnitTypeMaster {
  id: string;
  typeCode: string;
  typeName: string;
  baseRent: number;
  isActive: boolean;
}

export interface UnitItem {
  id: string;
  propertyId: string;
  buildingId: string | null;
  buildingName: string | null;
  unitTypeId: string;
  unitTypeName: string;
  unitCode: string;
  floor: number;
  capacity: number;
  baseRent: number;
  status: UnitStatus;
  currentTenantName?: string;
  notes?: string;
}

export interface CreatePropertyPayload {
  propertyCode: string;
  propertyTypeId?: string;
  propertyTypeName?: string;
  name: string;
  address: string;
  city: string;
  totalFloors: number;
  totalUnits?: number;
}

export interface UpdatePropertyPayload extends Partial<CreatePropertyPayload> {
  id: string;
}

export interface CreateBuildingPayload {
  propertyId: string;
  buildingCode: string;
  name: string;
  totalFloors: number;
}

export interface UpdateBuildingPayload extends Partial<Omit<CreateBuildingPayload, "propertyId">> {
  id: string;
  propertyId: string;
}

export interface CreateUnitPayload {
  propertyId: string;
  buildingId?: string | null;
  unitTypeId: string;
  unitCode: string;
  floor: number;
  capacity: number;
  baseRent: number;
  status?: UnitStatus;
  notes?: string;
}

export interface UpdateUnitPayload extends Partial<CreateUnitPayload> {
  id: string;
  currentTenantName?: string;
}