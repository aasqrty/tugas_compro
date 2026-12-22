import { authApi } from "../api/auth.api";
import { demoAccounts } from "@/mocks/data/demo-users";
import type {
  AuthSession,
  AuthUser,
  LoginPayload,
} from "@/types/auth";

const USE_MOCK = import.meta.env.VITE_USE_MOCK === "true";

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createDemoToken(userId: string): string {
  return `demo-token-${userId}`;
}

export const authService = {
  async login(payload: LoginPayload): Promise<AuthSession> {
    if (USE_MOCK) {
      await delay(500);

      const cleanEmail = payload.email?.trim().toLowerCase() ?? "";
      const cleanPassword = payload.password?.trim() ?? "";

      const account = demoAccounts.find(
        (item) =>
          item.email.toLowerCase() === cleanEmail &&
          item.password === cleanPassword
      );

      if (!account) {
        throw new Error("Email atau password salah.");
      }

      return {
        accessToken: createDemoToken(account.user.userId),
        user: account.user,
      };
    }

    return authApi.login(payload);
  },

  async getMe(accessToken: string): Promise<AuthUser> {
    if (USE_MOCK) {
      await delay(250);

      const account = demoAccounts.find(
        (item) => createDemoToken(item.user.userId) === accessToken
      );

      if (!account) {
        throw new Error("Sesi demo tidak valid.");
      }

      return account.user;
    }

    return authApi.getMe();
  },

  async logout(): Promise<void> {
    if (USE_MOCK) {
      await delay(150);
      return;
    }

    await authApi.logout();
  },
};