
import {useCallback, useState } from "react";

import { authService } from "../services/auth.service";
import { useAuthStore } from "@/stores/auth-store";

import type { LoginPayload } from "@/types/auth";

export function useAuth() {
  const setSession = useAuthStore(
    (state) => state.setSession
  );

  const clearSession = useAuthStore(
    (state) => state.clearSession
  );

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function login(payload: LoginPayload) {
    setIsLoading(true);
    setError(null);

    try {
      const session = await authService.login(payload);

      setSession(
        session.accessToken,
        session.user
      );

      return true;
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Login gagal. Silakan coba kembali.";

      setError(message);
      return false;
    } finally {
      setIsLoading(false);
    }
  }

  async function logout() {
    try {
      await authService.logout();
    } finally {
      // Sesi lokal tetap dibersihkan meskipun
      // request logout gagal.
      clearSession();
    }
  }

  const restoreSession = useCallback(async () => {
    const { accessToken } = useAuthStore.getState();

    if (!accessToken) return false;

    try {
      const user = await authService.getMe(accessToken);

      // Perbarui profil dan role dari hasil /auth/me.
      useAuthStore.getState().setSession(accessToken, user);

      return true;
    } catch {
      clearSession();
      return false;
    }
  }, [clearSession]);

  return {
    login,
    logout,
    restoreSession,
    isLoading,
    error,
  };
}
