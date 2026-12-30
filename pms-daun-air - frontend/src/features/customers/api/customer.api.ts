import apiClient, {
  unwrapApiData,
  unwrapApiList,
  unwrapApiResponse,
} from "@/lib/axios";
import type { ApiSuccess } from "@/types/api";
import type {
  CreateCustomerPayload,
  CustomerItem,
  EmergencyContactItem,
} from "../types/customer.types";

export interface PaginatedCustomersResult {
  items: CustomerItem[];
  total: number;
  page: number;
  limit: number;
}

let MOCK_CUSTOMERS: CustomerItem[] = [
  {
    id: "cust-001",
    customerCode: "CST-001",
    fullName: "Raka Pratama",
    identityType: "KTP",
    identityNumber: "3273011205960001",
    phone: "081234567890",
    email: "raka.pratama@email.test",
    address: "Jl. Merdeka No. 12, Bandung",
    emergencyContacts: [
      {
        id: "ec-1",
        contactName: "Budi Pratama",
        relationship: "Orang Tua",
        phone: "081298765432",
        priority: 1,
      },
    ],
    activeUnitCode: "A-102",
    createdAt: "2026-08-01",
  },
  {
    id: "cust-002",
    customerCode: "CST-002",
    fullName: "Nadia Putri",
    identityType: "KTP",
    identityNumber: "3273024508980003",
    phone: "082112223334",
    email: "nadia.putri@email.test",
    address: "Jl. Dipatiukur No. 88, Bandung",
    emergencyContacts: [
      {
        id: "ec-2",
        contactName: "Siti Aminah",
        relationship: "Ibu",
        phone: "081355667788",
        priority: 1,
      },
    ],
    activeUnitCode: "B-205",
    createdAt: "2026-09-10",
  },
  {
    id: "cust-003",
    customerCode: "CST-003",
    fullName: "Bagas Wijaya",
    identityType: "KTP",
    identityNumber: "3273041911990002",
    phone: "085711223344",
    email: "bagas.wijaya@email.test",
    address: "Jl. Buah Batu No. 45, Bandung",
    emergencyContacts: [
      {
        id: "ec-3",
        contactName: "Hendra Wijaya",
        relationship: "Kakak",
        phone: "085799887766",
        priority: 1,
      },
    ],
    createdAt: "2026-12-01",
  },
];

const isMock = () => import.meta.env.VITE_USE_MOCK === "true";

export async function fetchCustomers(
  propertyId?: string
): Promise<CustomerItem[]> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 150));
    return [...MOCK_CUSTOMERS];
  }
  const params: Record<string, string | number> = { limit: 100 };
  if (propertyId && propertyId !== "ALL") {
    params.propertyId = propertyId;
  }
  const res = await apiClient.get<ApiSuccess<unknown>>("/customers", {
    params,
  });
  return unwrapApiList<CustomerItem>(unwrapApiData(res)).map((item) => ({
    ...item,
    emergencyContacts: Array.isArray(item.emergencyContacts)
      ? item.emergencyContacts
      : [],
  }));
}

export async function fetchCustomersPaginated(options: {
  propertyId?: string;
  page?: number;
  limit?: number;
  search?: string;
}): Promise<PaginatedCustomersResult> {
  const page = options.page ?? 1;
  const limit = options.limit ?? 20;

  if (isMock()) {
    await new Promise((r) => setTimeout(r, 150));
    const q = (options.search ?? "").trim().toLowerCase();
    const filtered = !q
      ? MOCK_CUSTOMERS
      : MOCK_CUSTOMERS.filter(
          (c) =>
            c.fullName.toLowerCase().includes(q) ||
            c.customerCode.toLowerCase().includes(q) ||
            c.phone.includes(q)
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
  if (options.search?.trim()) {
    params.search = options.search.trim();
  }

  const res = await apiClient.get<ApiSuccess<unknown>>("/customers", {
    params,
  });
  const { data, meta } = unwrapApiResponse(res);
  const items = unwrapApiList<CustomerItem>(data).map((item) => ({
    ...item,
    emergencyContacts: Array.isArray(item.emergencyContacts)
      ? item.emergencyContacts
      : [],
  }));
  return {
    items,
    total: meta?.total ?? items.length,
    page: meta?.page ?? page,
    limit: meta?.limit ?? limit,
  };
}

export async function fetchCustomerById(
  customerId: string
): Promise<CustomerItem | null> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 150));
    return MOCK_CUSTOMERS.find((c) => c.id === customerId) ?? null;
  }
  const res = await apiClient.get<ApiSuccess<CustomerItem | null>>(
    `/customers/${customerId}`
  );
  const item = res.data?.data;
  if (!item) return null;
  return {
    ...item,
    emergencyContacts: Array.isArray(item.emergencyContacts)
      ? item.emergencyContacts
      : [],
  };
}

export async function createCustomer(
  payload: CreateCustomerPayload
): Promise<CustomerItem> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 200));
    const dup = MOCK_CUSTOMERS.some(
      (c) =>
        c.customerCode.toLowerCase() === payload.customerCode.toLowerCase() ||
        c.identityNumber === payload.identityNumber
    );
    if (dup) {
      throw new Error(
        "Kode atau nomor identitas sudah terdaftar (UQ_Customer_Tenant_Code)."
      );
    }
    const created: CustomerItem = {
      id: `cust-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      customerCode: payload.customerCode,
      fullName: payload.fullName,
      identityType: payload.identityType,
      identityNumber: payload.identityNumber,
      phone: payload.phone,
      email: payload.email,
      address: payload.address,
      emergencyContacts: [
        {
          id: `ec-${Date.now()}`,
          contactName: payload.emergencyContactName,
          relationship: payload.emergencyContactRelation,
          phone: payload.emergencyContactPhone,
          priority: 1,
        },
      ],
      createdAt: new Date().toISOString().slice(0, 10),
    };
    MOCK_CUSTOMERS = [created, ...MOCK_CUSTOMERS];
    return created;
  }
  const res = await apiClient.post<ApiSuccess<CustomerItem>>(
    "/customers",
    payload
  );
  const data = unwrapApiData(
    res,
    "Respons pembuatan penghuni dari server tidak valid."
  );
  return {
    ...data,
    emergencyContacts: Array.isArray(data.emergencyContacts)
      ? data.emergencyContacts
      : [],
  };
}

export async function updateCustomer(
  customerId: string,
  payload: Partial<CreateCustomerPayload>
): Promise<CustomerItem> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 200));
    let updated: CustomerItem | undefined;
    MOCK_CUSTOMERS = MOCK_CUSTOMERS.map((c) => {
      if (c.id !== customerId) return c;
      updated = { ...c, ...payload };
      return updated;
    });
    if (!updated) throw new Error("Data penghuni tidak ditemukan.");
    return updated;
  }
  const res = await apiClient.put<ApiSuccess<CustomerItem>>(
    `/customers/${customerId}`,
    payload
  );
  const data = unwrapApiData(
    res,
    "Respons pembaruan penghuni dari server tidak valid."
  );
  return {
    ...data,
    emergencyContacts: Array.isArray(data.emergencyContacts)
      ? data.emergencyContacts
      : [],
  };
}

export async function deleteCustomer(customerId: string): Promise<void> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 200));
    MOCK_CUSTOMERS = MOCK_CUSTOMERS.filter((c) => c.id !== customerId);
    return;
  }
  await apiClient.delete(`/customers/${customerId}`);
}

export async function addCustomerContact(
  customerId: string,
  payload: Omit<EmergencyContactItem, "id">
): Promise<EmergencyContactItem> {
  if (isMock()) {
    await new Promise((r) => setTimeout(r, 150));
    const created: EmergencyContactItem = {
      id: `ec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ...payload,
    };
    MOCK_CUSTOMERS = MOCK_CUSTOMERS.map((c) =>
      c.id === customerId
        ? { ...c, emergencyContacts: [...c.emergencyContacts, created] }
        : c
    );
    return created;
  }
  const res = await apiClient.post<ApiSuccess<EmergencyContactItem>>(
    `/customers/${customerId}/contacts`,
    payload
  );
  return unwrapApiData(res, "Respons penambahan kontak darurat tidak valid.");
}

export function syncCustomerUnitMock(customerId: string, unitCode?: string) {
  MOCK_CUSTOMERS = MOCK_CUSTOMERS.map((c) =>
    c.id === customerId ? { ...c, activeUnitCode: unitCode } : c
  );
}