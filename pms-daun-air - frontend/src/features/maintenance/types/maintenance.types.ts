export type MaintenanceStatus = "SUBMITTED" | "IN_PROGRESS" | "RESOLVED";

export interface MaintenanceStatusLog {
  id: string;
  status: MaintenanceStatus;
  changedAt: string;
  note: string;
}

export interface MaintenanceRequestItem {
  id: string;
  requestNumber: string;
  propertyId: string;
  propertyName?: string;
  facilityId: string;
  facilityName: string;
  unitCode: string | null;
  title: string;
  status: MaintenanceStatus;
  reportedDate: string;
  completedDate?: string;
  history: MaintenanceStatusLog[];
}