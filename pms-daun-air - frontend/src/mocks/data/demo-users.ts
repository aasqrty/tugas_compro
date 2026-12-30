
import type { AuthUser, RoleCode } from "@/types/auth";

export interface DemoAccount {
  email: string;
  password: string;
  user: AuthUser;
}

export const demoAccounts: DemoAccount[] = [
  {
    email: "admin@daunair.corp",
    password: "Admin123!",
    user: {
      userId: "1",
      username: "Admin Daun Air",
      email: "admin@daunair.corp",
      status: "ACTIVE",
      roles: ["ADMIN"],
    },
  },
  {
    email: "superadmin@daunair.test",
    password: "Admin123!",
    user: {
      userId: "2",
      username: "Admin Operasional",
      email: "superadmin@daunair.test",
      status: "ACTIVE",
      roles: ["ADMIN"],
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
      roles: ["STAFF"],
      assignedPropertyId: "1",
      assignedPropertyName: "Daun Air Residence — Bandung",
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
