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
  isAdmin: () => boolean;
  isStaff: () => boolean;
}

function normalizeRoles(rawRoles?: unknown): RoleCode[] {
  if (!Array.isArray(rawRoles) || rawRoles.length === 0) return [];
  const hasAdmin = rawRoles.some((r) => {
    const code = String(r).toUpperCase();
    return (
      code === "ADMIN" ||
      code === "SUPER_ADMIN" ||
      code === "PROPERTY_ADMIN" ||
      code === "FINANCE"
    );
  });
  return hasAdmin ? ["ADMIN"] : ["STAFF"];
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      accessToken: null,
      user: null,
      activePropertyId: "1",

      setSession: (accessToken, user) => {
        const roles = normalizeRoles(user?.roles);
        const isStaffOnly = roles.includes("STAFF") && !roles.includes("ADMIN");
        const assignedPropId = user?.assignedPropertyId
          ? String(user.assignedPropertyId)
          : null;

        set((state) => ({
          accessToken,
          user: {
            ...user,
            roles,
            assignedPropertyId: assignedPropId,
          },
          activePropertyId:
            isStaffOnly && assignedPropId
              ? assignedPropId
              : state.activePropertyId ?? "1",
        }));
      },

      setActivePropertyId: (propertyId) => {
        const state = get();
        const roles = state.user?.roles ?? [];
        const isStaffOnly = roles.includes("STAFF") && !roles.includes("ADMIN");

        if (isStaffOnly && state.user?.assignedPropertyId) {
          set({ activePropertyId: String(state.user.assignedPropertyId) });
          return;
        }

        set({ activePropertyId: propertyId });
      },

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

      isAdmin: () => {
        const roles = get().user?.roles ?? [];
        return roles.includes("ADMIN");
      },

      isStaff: () => {
        const roles = get().user?.roles ?? [];
        return roles.includes("STAFF") && !roles.includes("ADMIN");
      },
    }),
    {
      name: "pms-auth-session",
      storage: createJSONStorage(() => sessionStorage),
    }
  )
);