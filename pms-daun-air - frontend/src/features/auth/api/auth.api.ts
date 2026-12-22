
import api, { unwrapApiData } from "@/lib/axios";

import type {
  AuthSession,
  AuthUser,
  LoginPayload,
  Role,
  RoleCode,
} from "@/types/auth";

import type { ApiSuccess } from "@/types/api";

function normalizeRoles(rawRoles: unknown): RoleCode[] {
  if (!Array.isArray(rawRoles)) return [];
  return rawRoles
    .map((item) => {
      if (typeof item === "string") return item as RoleCode;
      if (item && typeof item === "object" && "roleCode" in item) {
        return (item as Role).roleCode;
      }
      return null;
    })
    .filter((role): role is RoleCode => Boolean(role));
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
