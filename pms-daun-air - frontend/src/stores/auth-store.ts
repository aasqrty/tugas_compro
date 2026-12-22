import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { queryClient } from "@/lib/query-client";
import type { EntityId } from "@/types/entities";
import type { AuthUser, RoleCode } from "@/types/auth";

interface AuthState {
  accessToken: string | null;
  user: AuthUser | null;
  activePropertyId: EntityId | null;
  setSession: (accessToken: string, user: AuthUser) => void;
  setActivePropertyId: (propertyId: EntityId | null) => void;
  clearSession: () => void;
  hasRole: (allowedRoles: RoleCode[]) => boolean;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      accessToken: null,
      user: null,
      activePropertyId: "1",

      setSession: (accessToken, user) =>
        set({
          accessToken,
          user: {
            ...user,
            roles: Array.isArray(user?.roles) ? user.roles : [],
          },
        }),

      setActivePropertyId: (propertyId) =>
        set({
          activePropertyId: propertyId,
        }),

      clearSession: () => {
        queryClient.clear();
        set({
          accessToken: null,
          user: null,
          activePropertyId: "1",
        });
      },

      hasRole: (allowedRoles) => {
        const roles = get().user?.roles;
        if (!Array.isArray(roles)) return false;
        return roles.some((role) => allowedRoles.includes(role));
      },
    }),
    {
      name: "pms-auth-session",
      storage: createJSONStorage(() => sessionStorage),
    }
  )
);