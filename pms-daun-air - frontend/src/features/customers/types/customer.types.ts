export interface EmergencyContactItem {
  id: string;
  contactName: string;
  relationship: string;
  phone: string;
  priority: number;
}

export interface CustomerItem {
  id: string;
  customerCode: string;
  fullName: string;
  identityType: "KTP" | "PASSPORT";
  identityNumber: string;
  phone: string;
  email: string | null;
  address: string | null;
  emergencyContacts: EmergencyContactItem[];
  activeUnitCode?: string;
  createdAt: string;
}

export interface CreateCustomerPayload {
  customerCode: string;
  fullName: string;
  identityType: "KTP" | "PASSPORT";
  identityNumber: string;
  phone: string;
  email: string;
  address: string;
  emergencyContactName: string;
  emergencyContactRelation: string;
  emergencyContactPhone: string;
}