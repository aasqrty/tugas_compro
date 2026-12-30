import type { InvoiceStatus } from "@/features/invoices/types/invoice.types";

export interface DashboardKpiSummary {
  totalUnits: number;
  occupiedUnits: number;
  availableUnits: number;
  maintenanceUnits: number;
  occupancyRate: number;
  activeContracts: number;
  expiringSoonContracts: number;
  issuedInvoicesAmount: number;
  draftInvoicesCount: number;
  issuedInvoicesCount: number;
  openComplaintsCount: number;
  pendingMaintenanceCount: number;
}

export interface RecentInvoiceItem {
  id: string;
  invoiceNumber: string;
  customerName: string;
  unitNumber: string;
  dueDate: string;
  amount: number;
  status: InvoiceStatus;
}

export interface OpenComplaintItem {
  id: string;
  ticketNumber: string;
  unitNumber: string;
  title: string;
  severity: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  status: "OPEN" | "IN_PROGRESS";
  createdAt: string;
}

export interface DashboardSummaryResponse {
  propertyId: string;
  propertyName: string;
  kpi: DashboardKpiSummary;
  recentInvoices: RecentInvoiceItem[];
  openComplaints: OpenComplaintItem[];
}