import apiClient, {
  unwrapApiData,
  unwrapApiList,
  unwrapApiResponse,
} from "@/lib/axios";
import type { ApiSuccess } from "@/types/api";
import {
  fetchUnitsByProperty,
  updateUnit,
} from "@/features/properties/api/property.api";
import {
  fetchCustomers,
  syncCustomerUnitMock,
} from "@/features/customers/api/customer.api";
import type {
  CreateContractPayload,
  RentalContractItem,
} from "../types/contract.types";

export interface PaginatedContractsResult {
  items: RentalContractItem[];
  total: number;
  page: number;
  limit: number;
}

let MOCK_CONTRACTS: RentalContractItem[] = [
  {
    id: "ctr-001",
    contractNumber: "CTR-2026-001",
    propertyId: "1",
    unitId: "u-102",
    unitCode: "A-102",
    members: [
      {
        customerId: "cust-001",
        customerName: "Raka Pratama",
        isPrimary: true,
      },
    ],
    startDate: "2026-08-01",
    endDate: "2027-07-31",
    monthlyRent: 3500000,
    depositAmount: 3500000,
    contractStatus: "ACTIVE",
    stay: {
      id: "stay-001",
      contractId: "ctr-001",
      customerId: "cust-001",
      customerName: "Raka Pratama",
      checkInDate: "2026-08-01",
      stayStatus: "ACTIVE",
    },
  },
];

const isMock = () => import.meta.env.VITE_USE_MOCK === "true";

export async function fetchContractsByProperty(
  propertyId?: string
): Promise<RentalContractItem[]> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 200));
    if (!propertyId || propertyId === "ALL") return [...MOCK_CONTRACTS];
    return MOCK_CONTRACTS.filter((c) => c.propertyId === propertyId);
  }
  const params: Record<string, string | number> = { limit: 100 };
  if (propertyId && propertyId !== "ALL") {
    params.propertyId = propertyId;
  }
  const res = await apiClient.get<ApiSuccess<unknown>>("/contracts", {
    params,
  });
  return unwrapApiList<RentalContractItem>(unwrapApiData(res)).map((item) => ({
    ...item,
    members: Array.isArray(item.members) ? item.members : [],
  }));
}

export async function fetchContractsPaginated(options: {
  propertyId?: string;
  page?: number;
  limit?: number;
  search?: string;
}): Promise<PaginatedContractsResult> {
  const page = options.page ?? 1;
  const limit = options.limit ?? 20;

  if (isMock()) {
    await new Promise((r) => setTimeout(r, 200));
    const filtered = MOCK_CONTRACTS.filter(
      (c) =>
        !options.propertyId ||
        options.propertyId === "ALL" ||
        c.propertyId === options.propertyId
    );
    const start = (page - 1) * limit;
    return {
      items: filtered.slice(start, start + limit),
      total: filtered.length,
      page,
      limit,
    };
  }

  const params: Record<string, string | number> = { page, limit };
  if (options.propertyId && options.propertyId !== "ALL") {
    params.propertyId = options.propertyId;
  }
  if (options.search?.trim()) params.search = options.search.trim();

  const res = await apiClient.get<ApiSuccess<unknown>>("/contracts", {
    params,
  });
  const { data, meta } = unwrapApiResponse(res);
  const items = unwrapApiList<RentalContractItem>(data).map((item) => ({
    ...item,
    members: Array.isArray(item.members) ? item.members : [],
  }));
  return {
    items,
    total: meta?.total ?? items.length,
    page: meta?.page ?? page,
    limit: meta?.limit ?? limit,
  };
}

export async function createRentalContract(
  payload: CreateContractPayload
): Promise<RentalContractItem> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 250));
    if (
      !payload.startDate ||
      !payload.endDate ||
      new Date(payload.endDate) < new Date(payload.startDate)
    ) {
      throw new Error(
        "Tanggal selesai tidak boleh mendahului tanggal mulai (CK_Contract_Date)."
      );
    }
    if (!Number.isFinite(payload.monthlyRent) || payload.monthlyRent <= 0) {
      throw new Error("Nominal sewa bulanan harus lebih dari 0.");
    }
    if (!Number.isFinite(payload.depositAmount) || payload.depositAmount < 0) {
      throw new Error("Nominal deposit tidak boleh negatif.");
    }
    const overlap = MOCK_CONTRACTS.some(
      (c) =>
        c.unitId === payload.unitId &&
        c.contractStatus === "ACTIVE" &&
        payload.startDate <= c.endDate &&
        payload.endDate >= c.startDate
    );
    if (overlap) {
      throw new Error(
        "Kamar telah terisi pada rentang tanggal tersebut (trg_RentalContract_PreventOverlap)."
      );
    }

    const units = await fetchUnitsByProperty(payload.propertyId);
    const customers = await fetchCustomers(payload.propertyId);

    const selectedUnit = units.find((u) => u.id === payload.unitId);
    const primaryCust = customers.find(
      (c) => c.id === payload.primaryCustomerId
    );
    const secondaryCust =
      payload.additionalCustomerId &&
      payload.additionalCustomerId !== payload.primaryCustomerId
        ? customers.find((c) => c.id === payload.additionalCustomerId)
        : undefined;

    const members =
      payload.occupants && payload.occupants.length > 0
        ? payload.occupants.map((occ, idx) => ({
            customerId: occ.customerId || `cust-new-${Date.now()}-${idx}`,
            customerName: occ.fullName || `Penghuni ${idx + 1}`,
            isPrimary: occ.isPrimary ?? idx === 0,
          }))
        : [
            {
              customerId: payload.primaryCustomerId ?? `cust-${Date.now()}`,
              customerName: primaryCust?.fullName ?? "Penghuni Utama",
              isPrimary: true,
            },
            ...(secondaryCust
              ? [
                  {
                    customerId: secondaryCust.id,
                    customerName: secondaryCust.fullName,
                    isPrimary: false,
                  },
                ]
              : []),
          ];

    const created: RentalContractItem = {
      id: `ctr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      contractNumber: `CTR-2026-${String(MOCK_CONTRACTS.length + 1).padStart(3, "0")}`,
      propertyId: payload.propertyId,
      unitId: payload.unitId,
      unitCode: selectedUnit?.unitCode ?? "-",
      members,
      startDate: payload.startDate,
      endDate: payload.endDate,
      monthlyRent: payload.monthlyRent,
      depositAmount: payload.depositAmount,
      contractStatus: "ACTIVE",
    };

    MOCK_CONTRACTS = [created, ...MOCK_CONTRACTS];

    if (selectedUnit && primaryCust) {
      await updateUnit({
        id: selectedUnit.id,
        status: "OCCUPIED",
        currentTenantName: primaryCust.fullName,
        notes: `Kontrak aktif: ${primaryCust.fullName}`,
      });
      syncCustomerUnitMock(primaryCust.id, selectedUnit.unitCode);
    }

    return created;
  }

  const res = await apiClient.post<ApiSuccess<RentalContractItem>>(
    "/contracts",
    payload
  );
  const data = unwrapApiData(
    res,
    "Respons penerbitan kontrak dari server tidak valid."
  );
  return {
    ...data,
    members: Array.isArray(data.members) ? data.members : [],
  };
}

export async function recordStayCheckIn(payload: {
  contractId: string;
  customerId: string;
  checkInDate: string;
}): Promise<void> {
  const { contractId, customerId, checkInDate } = payload;

  if (isMock()) {
    await new Promise((r) => setTimeout(r, 200));
    if (!customerId) {
      throw new Error("Penghuni (customerId) untuk Check-In wajib dipilih.");
    }
    if (!checkInDate) {
      throw new Error("Tanggal Check-In wajib diisi.");
    }
    const target = MOCK_CONTRACTS.find((c) => c.id === contractId);
    const member = target?.members.find((m) => m.customerId === customerId);
    if (!target || !member) {
      throw new Error(
        "Penghuni yang dipilih tidak terdaftar pada kontrak ini."
      );
    }
    MOCK_CONTRACTS = MOCK_CONTRACTS.map((c) => {
      if (c.id !== contractId) return c;
      return {
        ...c,
        stay: {
          id: `stay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          contractId: c.id,
          customerId: member.customerId,
          customerName: member.customerName,
          checkInDate,
          stayStatus: "ACTIVE",
        },
      };
    });
    return;
  }
  await apiClient.post<ApiSuccess<unknown>>("/stays/check-in", {
    contractId,
    customerId,
    checkInDate,
  });
}

export async function recordStayCheckOut(
  stayId: string,
  checkOutDate: string
): Promise<void> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 200));
    if (!checkOutDate) {
      throw new Error("Tanggal Check-Out wajib diisi.");
    }
    const target = MOCK_CONTRACTS.find(
      (c) => c.stay?.id === stayId || c.id === stayId
    );
    if (
      target?.stay &&
      new Date(checkOutDate) < new Date(target.stay.checkInDate)
    ) {
      throw new Error(
        "Tanggal keluar tidak boleh mendahului tanggal masuk (CK_Stay_Date)."
      );
    }

    MOCK_CONTRACTS = MOCK_CONTRACTS.map((c) => {
      if ((c.stay?.id !== stayId && c.id !== stayId) || !c.stay) return c;
      return {
        ...c,
        contractStatus: "COMPLETED",
        stay: {
          ...c.stay,
          checkOutDate,
          stayStatus: "CHECKED_OUT",
        },
      };
    });

    if (target) {
      await updateUnit({
        id: target.unitId,
        status: "AVAILABLE",
        notes: "Unit tersedia pasca Check-Out penghuni",
      });
      for (const member of target.members) {
        syncCustomerUnitMock(member.customerId, undefined);
      }
    }
    return;
  }

  await apiClient.patch<ApiSuccess<unknown>>(`/stays/${stayId}/check-out`, {
    checkOutDate,
  });
}

export async function terminateRentalContract(
  contractId: string
): Promise<void> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 200));
    const target = MOCK_CONTRACTS.find((c) => c.id === contractId);
    const today = new Date().toISOString().slice(0, 10);
    MOCK_CONTRACTS = MOCK_CONTRACTS.map((c) => {
      if (c.id !== contractId) return c;
      return {
        ...c,
        contractStatus: "TERMINATED",
        stay: c.stay
          ? {
              ...c.stay,
              checkOutDate: c.stay.checkOutDate ?? today,
              stayStatus: "CHECKED_OUT",
            }
          : undefined,
      };
    });
    if (target) {
      await updateUnit({
        id: target.unitId,
        status: "AVAILABLE",
        notes: "Unit tersedia pasca terminasi kontrak",
      });
      for (const member of target.members) {
        syncCustomerUnitMock(member.customerId, undefined);
      }
    }
    return;
  }
  await apiClient.post<ApiSuccess<unknown>>(
    `/contracts/${contractId}/terminate`
  );
}