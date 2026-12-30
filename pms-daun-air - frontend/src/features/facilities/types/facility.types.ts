export type FacilityCondition = "GOOD" | "FAIR" | "DAMAGED" | "UNDER_REPAIR";

export interface FacilityItem {
  id: string;
  propertyId: string;
  buildingId?: string | null;
  buildingName?: string | null;
  unitId: string | null;
  unitCode: string | null;
  facilityTypeCode: string;
  name: string;
  condition: FacilityCondition;
  description?: string;
}