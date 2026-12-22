
import axios, { type AxiosResponse } from "axios";
import { useAuthStore } from "@/stores/auth-store";
import type {
  ApiError,
  ApiErrorDetail,
  ApiSuccess,
  PaginationMeta,
} from "@/types/api";

const api = axios.create({
  baseURL: (import.meta.env.VITE_API_BASE_URL ?? "").trim(),
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json",
  },
});

export interface UnwrappedApiResponse<T> {
  data: T;
  message: string;
  meta?: PaginationMeta;
}

export function unwrapApiResponse<T>(
  response: AxiosResponse<ApiSuccess<T>>,
  fallbackError = "Respons server tidak valid."
): UnwrappedApiResponse<T> {
  const body = response.data;
  if (!body || !body.success || body.data === undefined) {
    throw new Error(fallbackError);
  }
  return {
    data: body.data,
    message: body.message ?? "",
    meta: body.meta,
  };
}

export function unwrapApiData<T>(
  response: AxiosResponse<ApiSuccess<T>>,
  fallbackError = "Respons server tidak valid."
): T {
  return unwrapApiResponse(response, fallbackError).data;
}

export function unwrapApiList<T>(payload: unknown): T[] {
  if (Array.isArray(payload)) return payload as T[];
  if (
    payload &&
    typeof payload === "object" &&
    Array.isArray((payload as { items?: unknown }).items)
  ) {
    return (payload as { items: T[] }).items;
  }
  return [];
}

function formatErrorBody(body: Partial<ApiError> & { message?: string } | undefined, status?: number): string | null {
  const baseMessage = body?.error?.message ?? body?.message;
  const rawDetails = body?.error?.details;

  if (Array.isArray(rawDetails) && rawDetails.length > 0) {
    const detailText = rawDetails
      .map((item) => {
        if (item && typeof item === "object" && "message" in item) {
          const detail = item as ApiErrorDetail;
          return detail.field ? `${detail.field}: ${detail.message}` : detail.message;
        }
        return typeof item === "string" ? item : null;
      })
      .filter(Boolean)
      .join("; ");

    if (baseMessage && detailText) return `${baseMessage} (${detailText})`;
    if (detailText) return detailText;
  }

  if (baseMessage) return baseMessage;
  if (status === 403) {
    return "Akses ditolak (403): Anda tidak memiliki izin untuk melakukan aksi ini.";
  }
  if (status === 422) {
    return "Validasi gagal (422): Periksa kembali data yang dimasukkan.";
  }
  return null;
}

function extractBackendErrorMessage(error: unknown, status?: number): string | null {
  if (!axios.isAxiosError(error)) return null;
  const data = error.response?.data as
    | (Partial<ApiError> & { message?: string })
    | undefined;
  return formatErrorBody(data, status);
}

// Request interceptor
api.interceptors.request.use(
  (config) => {
    const token = useAuthStore.getState().accessToken;

    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    // Jangan menambahkan TenantId di sini.
    // TenantId berasal dari klaim JWT yang
    // diverifikasi oleh middleware Backend.

    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor
api.interceptors.response.use(
  (response) => {
    const body = response.data as Partial<ApiError> | undefined;
    if (body && typeof body === "object" && body.success === false) {
      const message =
        formatErrorBody(body, response.status) ??
        "Permintaan gagal diproses oleh server.";
      return Promise.reject(new Error(message));
    }
    return response;
  },
  (error) => {
    const status = error.response?.status as number | undefined;
    const requestUrl = String(error.config?.url ?? "");

    if (status === 401 && !requestUrl.includes("/auth/login")) {
      // Token tidak valid, kedaluwarsa,
      // atau sudah dicabut oleh Backend.
      useAuthStore.getState().clearSession();
    }

    const normalizedMessage = extractBackendErrorMessage(error, status);
    if (normalizedMessage && error instanceof Error) {
      error.message = normalizedMessage;
    }

    return Promise.reject(error);
  }
);

export default api;
