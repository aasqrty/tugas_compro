
import type { AuthUser, RoleCode } from "@/types/auth";

export interface DemoAccount {
  email: string;
  password: string;
  user: AuthUser;
}

export const demoAccounts: DemoAccount[] = [
  {
    email: "superadmin@daunair.test",
    password: "Admin123!",
    user: {
      userId: "1",
      username: "Super Admin",
      email: "superadmin@daunair.test",
      status: "ACTIVE",
      roles: ["SUPER_ADMIN"],
    },
  },
  {
    email: "propertyadmin@daunair.test",
    password: "Admin123!",
    user: {
      userId: "2",
      username: "Property Admin",
      email: "propertyadmin@daunair.test",
      status: "ACTIVE",
      roles: ["PROPERTY_ADMIN"],
    },
  },
  {
    email: "staff@daunair.test",
    password: "Admin123!",
    user: {
      userId: "3",
      username: "Operational Staff",
      email: "staff@daunair.test",
      status: "ACTIVE",
      roles: ["STAFF_OPERATIONAL"],
    },
  },
];

export function getDemoAccountByRole(
  role: RoleCode
): DemoAccount | undefined {
  return demoAccounts.find((account) =>
    account.user.roles.includes(role)
  );
}
