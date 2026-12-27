import apiClient, { unwrapApiData, unwrapApiList } from "@/lib/axios";
import type { ApiSuccess } from "@/types/api";

export type MasterKind =
  | "property-types"
  | "unit-types"
  | "facility-types"
  | "complaint-categories";

export interface MasterDataItem {
  id: string;
  code: string;
  typeCode: string;
  name: string;
  typeName: string;
  description?: string;
  isActive: boolean;
}

export interface MasterDataPayload {
  typeCode: string;
  typeName: string;
  description?: string;
  isActive?: boolean;
}

export async function fetchMasterItems(
  kind: MasterKind
): Promise<MasterDataItem[]> {
  const res = await apiClient.get<ApiSuccess<unknown>>(
    `/master/${kind}?includeInactive=true`
  );
  return unwrapApiList<MasterDataItem>(unwrapApiData(res));
}

export async function createMasterItem(
  kind: MasterKind,
  payload: MasterDataPayload
): Promise<MasterDataItem> {
  const res = await apiClient.post<ApiSuccess<MasterDataItem>>(
    `/master/${kind}`,
    payload
  );
  return unwrapApiData(res, "Respons pembuatan master data tidak valid.");
}

export async function updateMasterItem(
  kind: MasterKind,
  id: string,
  payload: Partial<MasterDataPayload>
): Promise<MasterDataItem> {
  const res = await apiClient.put<ApiSuccess<MasterDataItem>>(
    `/master/${kind}/${id}`,
    payload
  );
  return unwrapApiData(res, "Respons pembaruan master data tidak valid.");
}

export async function deactivateMasterItem(
  kind: MasterKind,
  id: string
): Promise<void> {
  await apiClient.delete(`/master/${kind}/${id}`);
}