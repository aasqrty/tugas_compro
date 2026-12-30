import axios, { type AxiosResponse } from "axios";
import { useAuthStore } from "@/stores/auth-store";
import type {
  ApiError,
  ApiErrorDetail,
  ApiSuccess,
  PaginationMeta,
} from "@/types/api";
import { sanitizeErrorMessage } from "./error-mapper";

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

function extractErrorDetails(
  body: (Partial<ApiError> & { message?: string }) | undefined
): string {
  const rawDetails = body?.error?.details;
  if (!Array.isArray(rawDetails) || rawDetails.length === 0) return "";

  return rawDetails
    .map((item) => {
      if (item && typeof item === "object" && "message" in item) {
        const detail = item as ApiErrorDetail;
        return detail.message?.trim() || null;
      }
      return typeof item === "string" ? item.trim() : null;
    })
    .filter(Boolean)
    .join("; ");
}

function resolveFriendlyErrorMessage(
  body: (Partial<ApiError> & { message?: string }) | undefined,
  status?: number,
  fallbackRawMessage?: string,
  fallbackCode?: string
): string {
  const errorCode = body?.error?.code ?? fallbackCode;
  const rawMessage =
    body?.error?.message ?? body?.message ?? fallbackRawMessage;

  const cleanBase = sanitizeErrorMessage(rawMessage, status, errorCode);
  const detailText = extractErrorDetails(body);

  if (detailText && !cleanBase.includes(detailText)) {
    return `${cleanBase} (${detailText})`;
  }

  return cleanBase;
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
    const body = response.data as
      | (Partial<ApiError> & { message?: string })
      | undefined;
    if (body && typeof body === "object" && body.success === false) {
      const message = resolveFriendlyErrorMessage(
        body,
        response.status,
        "Permintaan gagal diproses oleh server."
      );
      return Promise.reject(new Error(message));
    }
    return response;
  },
  (error) => {
    const isAxios = axios.isAxiosError(error);
    const status = isAxios ? error.response?.status : undefined;
    const requestUrl = isAxios ? String(error.config?.url ?? "") : "";

    if (status === 401 && !requestUrl.includes("/auth/login")) {
      // Token tidak valid, kedaluwarsa,
      // atau sudah dicabut oleh Backend.
      useAuthStore.getState().clearSession();
    }

    const body = isAxios
      ? (error.response?.data as
        | (Partial<ApiError> & { message?: string })
        | undefined)
      : undefined;
    const axiosCode = isAxios ? error.code : undefined;
    const rawMsg = error instanceof Error ? error.message : undefined;

    const friendlyMessage = resolveFriendlyErrorMessage(
      body,
      status,
      rawMsg,
      axiosCode
    );

    if (error instanceof Error) {
      error.message = friendlyMessage;
    }

    return Promise.reject(error);
  }
);

export default api;