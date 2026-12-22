
import { Navigate, Outlet } from "react-router-dom";
import { useAuthStore } from "@/stores/auth-store";
import type { RoleCode } from "@/types/auth";

type RoleGuardProps = {
  allowedRoles: RoleCode[];
};

export function RoleGuard({ allowedRoles }: RoleGuardProps) {
  const isAllowed = useAuthStore((state) => state.hasRole(allowedRoles));

  if (!isAllowed) {
    return <Navigate to="/unauthorized" replace />;
  }

  return <Outlet />;
}
