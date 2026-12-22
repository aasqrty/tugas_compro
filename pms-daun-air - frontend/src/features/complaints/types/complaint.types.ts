export type ComplaintSeverity = "LOW" | "MEDIUM" | "HIGH";
export type ComplaintStatus = "OPEN" | "IN_PROGRESS" | "RESOLVED";

export interface ComplaintItem {
  id: string;
  ticketNumber: string;
  propertyId: string;
  categoryName: string;
  reporterName: string;
  unitCode: string;
  severity: ComplaintSeverity;
  description: string;
  status: ComplaintStatus;
  investigationNotes?: string;
  resolutionSummary?: string;
  resolvedDate?: string;
  createdAt: string;
}