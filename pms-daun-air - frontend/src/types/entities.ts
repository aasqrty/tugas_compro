
/**
 * ID dari SQL Server BIGINT.
 * Disarankan dikirim sebagai string dari Backend
 * agar tidak kehilangan presisi di JavaScript.
 */
export type EntityId = string;

export interface AuditFields {
  createdDate?: string;
  createdBy?: EntityId | null;
  modifiedDate?: string | null;
  modifiedBy?: EntityId | null;
}

/* =========================================
   PROPERTY HIERARCHY
========================================= */

export interface PropertyType {
  propertyTypeId: EntityId;
  propertyTypeCode: string;
  propertyTypeName: string;
  description: string | null;
  isActive: boolean;
}

export interface Property {
  propertyId: EntityId;
  tenantId?: EntityId;
  propertyTypeId: EntityId;
  propertyCode: string;
  propertyName: string;
  addressLine: string;
  city: string;
  latitude: number | null;
  longitude: number | null;
  status: string;
  isDeleted: boolean;
  audit?: AuditFields;
}

export interface Building {
  buildingId: EntityId;
  tenantId?: EntityId;
  propertyId: EntityId;
  buildingCode: string;
  buildingName: string;
  floorCount: number;
  isDeleted: boolean;
  audit?: AuditFields;
}

export interface UnitType {
  unitTypeId: EntityId;
  unitTypeCode: string;
  unitTypeName: string;
  description: string | null;
  isActive: boolean;
}

export interface Unit {
  unitId: EntityId;
  tenantId?: EntityId;
  propertyId: EntityId;
  buildingId: EntityId | null;
  unitTypeId: EntityId;
  unitCode: string;
  floor: number;
  capacity: number;
  baseRent: number;
  status: string;
  isDeleted: boolean;
  audit?: AuditFields;
}

/* =========================================
   FACILITY
========================================= */

export interface FacilityType {
  facilityTypeId: EntityId;
  facilityTypeCode: string;
  facilityTypeName: string;
  isActive: boolean;
}

export interface Facility {
  facilityId: EntityId;
  tenantId?: EntityId;
  propertyId: EntityId;
  unitId: EntityId | null;
  facilityTypeId: EntityId;
  facilityName: string;
  condition: string;
  isActive: boolean;
  isDeleted: boolean;
  audit?: AuditFields;
}

/* =========================================
   CUSTOMER & RESIDENT
========================================= */

export interface Customer {
  customerId: EntityId;
  tenantId?: EntityId;
  fullName: string;
  identityType: string;
  identityNumber?: string;
  email: string | null;
  phone: string;
  customerType: string;
  isDeleted: boolean;
  audit?: AuditFields;
}

export interface EmergencyContact {
  contactId: EntityId;
  tenantId?: EntityId;
  customerId: EntityId;
  contactName: string;
  relationship: string;
  phone: string;
  priority: number;
  isActive: boolean;
}

/* =========================================
   RENTAL CONTRACT & STAY
========================================= */

export interface RentalContract {
  contractId: EntityId;
  tenantId?: EntityId;
  propertyId: EntityId;
  unitId: EntityId;
  contractNumber: string;
  startDate: string;
  endDate: string;
  rentAmount: number;
  depositAmount: number;
  paymentFrequency: string;
  paymentDueDay: number;
  status: string;
  audit?: AuditFields;
}

export interface ContractCustomer {
  contractId: EntityId;
  customerId: EntityId;
  tenantId?: EntityId;
  isPrimary: boolean;
  joinedDate: string;
}

export interface Stay {
  stayId: EntityId;
  tenantId?: EntityId;
  contractId: EntityId;
  customerId: EntityId;
  unitId: EntityId;
  checkInDate: string;
  checkOutDate: string | null;
  status: string;
  audit?: AuditFields;
}

/* =========================================
   INVOICE
========================================= */

export interface Invoice {
  invoiceId: EntityId;
  tenantId?: EntityId;
  contractId: EntityId | null;
  customerId: EntityId;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string;
  subTotal: number;
  taxAmount: number;
  discountAmount: number;
  totalAmount: number;
  paidAmount: number;
  balanceAmount: number;
  status: string;
  audit?: AuditFields;
}

export interface InvoiceDetail {
  detailId: EntityId;
  invoiceId: EntityId;
  tenantId?: EntityId;
  itemDescription: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}

/* =========================================
   COMPLAINT
========================================= */

export interface ComplaintCategory {
  complaintCategoryId: EntityId;
  categoryCode: string;
  categoryName: string;
  isActive: boolean;
}

export interface Complaint {
  complaintId: EntityId;
  tenantId?: EntityId;
  propertyId: EntityId;
  complaintCategoryId: EntityId;
  reporterCustomerId: EntityId;
  complaintNumber: string;
  subject: string;
  description: string;
  severity: string;
  status: string;

  // Hanya tersedia jika dikirim oleh Backend
  // kepada pengguna yang berwenang.
  investigationNotes?: string | null;

  resolutionSummary: string | null;
  resolvedDate: string | null;
  audit?: AuditFields;
}

/* =========================================
   MAINTENANCE
========================================= */

export interface MaintenanceRequest {
  requestId: EntityId;
  tenantId?: EntityId;
  propertyId: EntityId;
  unitId: EntityId | null;
  facilityId: EntityId | null;
  requestNumber: string;
  description: string;
  priority: string;
  status: string;
  estimatedCost: number | null;
  actualCost: number | null;
  completedDate: string | null;
  audit?: AuditFields;
}

export interface MaintenanceStatusHistory {
  historyId: EntityId;
  requestId: EntityId;
  tenantId?: EntityId;
  oldStatus: string | null;
  newStatus: string;
  changedBy: EntityId;
  changedDate: string;
}

/* =========================================
   EXPENSE
========================================= */

export interface ExpenseCategory {
  expenseCategoryId: EntityId;
  categoryCode: string;
  categoryName: string;
  isActive: boolean;
}

export interface Expense {
  expenseId: EntityId;
  tenantId?: EntityId;
  propertyId: EntityId;
  expenseCategoryId: EntityId;
  amount: number;
  expenseDate: string;
  description: string;
  audit?: AuditFields;
}
