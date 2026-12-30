export type InvoiceStatus =
  | "DRAFT"
  | "ISSUED"
  | "PAID"
  | "VOID"
  | "OVERDUE";

export interface InvoiceDetailItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
}

export interface InvoiceItem {
  id: string;
  invoiceNumber: string;
  propertyId: string;
  contractId: string;
  contractNumber: string;
  customerName: string;
  unitCode: string;
  invoiceDate: string;
  dueDate: string;
  status: InvoiceStatus;
  items: InvoiceDetailItem[];
  totalAmount: number;
  paidAmount?: number;
  balanceAmount?: number;
}