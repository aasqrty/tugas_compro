
import type { EntityId } from "./entities";

export type RoleCode =
  | "SUPER_ADMIN"
  | "PROPERTY_ADMIN"
  | "STAFF_OPERATIONAL";

export interface Role {
  roleId: EntityId;
  roleCode: RoleCode;
  roleName: string;
  description?: string | null;
}

export interface AuthUser {
  userId: EntityId;
  username: string;
  email: string;
  status: string;
  roles: RoleCode[];
}

export interface AuthSession {
  accessToken: string;
  user: AuthUser;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface LoginResponseData {
  accessToken: string;
  user: AuthUser;
}
