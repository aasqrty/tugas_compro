import apiClient, { unwrapApiData, unwrapApiList } from "@/lib/axios";
import type { ApiSuccess } from "@/types/api";

export interface StaffAccount {
  id: string;
  username: string;
  email: string;
  status: string;
  assignedPropertyId: string | null;
  assignedPropertyName: string | null;
  lastLoginDate?: string | null;
}

export interface StaffPayload {
  username: string;
  email?: string;
  password?: string;
  status?: string;
  assignedPropertyId: string;
}

export interface PropertyOption {
  id: string;
  name: string;
}

export async function fetchStaffAccounts(): Promise<StaffAccount[]> {
  const res = await apiClient.get<ApiSuccess<unknown>>("/staff");
  return unwrapApiList<StaffAccount>(unwrapApiData(res));
}

export async function createStaffAccount(
  payload: StaffPayload
): Promise<StaffAccount> {
  const res = await apiClient.post<ApiSuccess<StaffAccount>>("/staff", payload);
  return unwrapApiData(res, "Respons pembuatan akun staff tidak valid.");
}

export async function updateStaffAccount(
  id: string,
  payload: Partial<StaffPayload>
): Promise<void> {
  await apiClient.put(`/staff/${id}`, payload);
}

export async function toggleStaffStatus(
  id: string,
  status: "ACTIVE" | "INACTIVE"
): Promise<void> {
  await apiClient.put(`/staff/${id}`, { status });
}

export async function deleteStaffAccount(id: string): Promise<void> {
  await apiClient.delete(`/staff/${id}`);
}

export async function fetchPropertyOptions(): Promise<PropertyOption[]> {
  const res = await apiClient.get<ApiSuccess<unknown>>("/properties", {
    params: { limit: 100 },
  });
  const rawList = unwrapApiList<Record<string, unknown>>(unwrapApiData(res));
  return rawList.map((item) => ({
    id: String(item.id ?? item.propertyId ?? ""),
    name: String(item.propertyName ?? item.name ?? "Tanpa Nama"),
  }));
}