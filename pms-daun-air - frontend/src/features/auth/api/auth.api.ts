
import api, { unwrapApiData } from "@/lib/axios";

import type {
  AuthSession,
  AuthUser,
  LoginPayload,
  Role,
  RoleCode,
} from "@/types/auth";

import type { ApiSuccess } from "@/types/api";

function mapRawRoleCode(raw: string): RoleCode | null {
  const code = raw.trim().toUpperCase();
  if (!code) return null;
  if (
    code === "ADMIN" ||
    code === "SUPER_ADMIN" ||
    code === "PROPERTY_ADMIN" ||
    code === "FINANCE"
  ) {
    return "ADMIN";
  }
  if (
    code === "STAFF" ||
    code === "STAFF_OPERATIONAL" ||
    code === "TECHNICIAN"
  ) {
    return "STAFF";
  }
  return null;
}

function normalizeRoles(rawRoles: unknown): RoleCode[] {
  if (!Array.isArray(rawRoles)) return [];
  const mapped = rawRoles
    .map((item) => {
      if (typeof item === "string") return mapRawRoleCode(item);
      if (item && typeof item === "object" && "roleCode" in item) {
        return mapRawRoleCode(String((item as Role).roleCode ?? ""));
      }
      return null;
    })
    .filter((role): role is RoleCode => Boolean(role));

  if (mapped.includes("ADMIN")) return ["ADMIN"];
  if (mapped.includes("STAFF")) return ["STAFF"];
  return [];
}

type RawLoginData = Partial<AuthSession> & {
  token?: string;
  accessToken?: string;
  user?: AuthUser;
};

function normalizeUser(rawUser: AuthUser | undefined | null): AuthUser {
  if (!rawUser) {
    throw new Error("Respons profil pengguna dari server tidak valid.");
  }
  return {
    ...rawUser,
    userId: String(rawUser.userId ?? ""),
    roles: normalizeRoles(rawUser.roles),
  };
}

export const authApi = {
  async login(payload: LoginPayload): Promise<AuthSession> {
    const response = await api.post<ApiSuccess<RawLoginData>>(
      "/auth/login",
      payload
    );

    const session = unwrapApiData(
      response,
      "Respons login dari server tidak valid."
    );
    const token = session.token ?? session.accessToken;
    if (!token) {
      throw new Error("Token autentikasi tidak ditemukan pada respons server.");
    }

    return {
      accessToken: token,
      user: normalizeUser(session.user),
    };
  },

  async getMe(): Promise<AuthUser> {
    const response = await api.get<ApiSuccess<AuthUser>>(
      "/auth/me"
    );

    return normalizeUser(
      unwrapApiData(response, "Respons profil pengguna dari server tidak valid.")
    );
  },

  async logout(): Promise<void> {
    await api.post("/auth/logout");
  },
};
