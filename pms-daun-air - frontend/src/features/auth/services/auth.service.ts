import { authApi } from "../api/auth.api";
import type {
  AuthSession,
  AuthUser,
  LoginPayload,
} from "@/types/auth";

export const authService = {
  async login(payload: LoginPayload): Promise<AuthSession> {
    return authApi.login(payload);
  },

  async getMe(_accessToken?: string): Promise<AuthUser> {
    void _accessToken;
    return authApi.getMe();
  },

  async logout(): Promise<void> {
    await authApi.logout();
  },
};