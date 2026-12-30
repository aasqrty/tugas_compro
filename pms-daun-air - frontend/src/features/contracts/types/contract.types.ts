export type ContractStatus = "ACTIVE" | "COMPLETED" | "TERMINATED";
export type StayStatus = "NOT_CHECKED_IN" | "ACTIVE" | "CHECKED_OUT";
export type PaymentFrequency = "DAILY" | "MONTHLY" | "YEARLY";

export interface ContractCustomerMember {
  customerId: string;
  customerName: string;
  isPrimary: boolean;
}

export interface ContractOccupantInput {
  customerId?: string;
  fullName: string;
  phoneNumber?: string;
  email?: string;
  identityNumber?: string;
  isPrimary?: boolean;
}

export interface StayRecordItem {
  id: string;
  contractId: string;
  customerId: string;
  customerName: string;
  checkInDate: string;
  checkOutDate?: string;
  stayStatus: "ACTIVE" | "CHECKED_OUT";
}

export interface RentalContractItem {
  id: string;
  contractNumber: string;
  propertyId: string;
  unitId: string;
  unitCode: string;
  members: ContractCustomerMember[];
  startDate: string;
  endDate: string;
  monthlyRent: number;
  depositAmount: number;
  paymentFrequency?: PaymentFrequency;
  contractStatus: ContractStatus;
  stay?: StayRecordItem;
}

export interface CreateContractPayload {
  propertyId: string;
  unitId: string;
  primaryCustomerId?: string;
  additionalCustomerId?: string;
  occupants?: ContractOccupantInput[];
  startDate: string;
  endDate: string;
  monthlyRent: number;
  depositAmount: number;
  paymentFrequency?: PaymentFrequency;
}