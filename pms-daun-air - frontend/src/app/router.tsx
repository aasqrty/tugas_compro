
import { lazy, Suspense, type ReactNode } from "react";
import {
  createBrowserRouter,
  Navigate,
} from "react-router-dom";

import { AppLayout } from "@/app/layouts/AppLayout";
import { ProtectedRoute } from "@/features/auth/components/ProtectedRoute";
import { RoleGuard } from "@/features/auth/components/RoleGuard";
import type { RoleCode } from "@/types/auth";

const LoginPage = lazy(() => import("@/features/auth/pages/LoginPage"));
const UnauthorizedPage = lazy(() =>
  import("@/features/auth/pages/UnauthorizedPage").then((m) => ({
    default: m.UnauthorizedPage,
  }))
);
const DashboardPage = lazy(
  () => import("@/features/dashboard/pages/DashboardPage")
);
const PropertiesPage = lazy(
  () => import("@/features/properties/pages/PropertiesPage")
);
const PropertyDetailPage = lazy(
  () => import("@/features/properties/pages/PropertyDetailPage")
);
const BuildingsPage = lazy(
  () => import("@/features/properties/pages/BuildingsPage")
);
const UnitsPage = lazy(
  () => import("@/features/properties/pages/UnitsPage")
);
const UnitDetailPage = lazy(
  () => import("@/features/properties/pages/UnitDetailPage")
);
const CustomersPage = lazy(
  () => import("@/features/customers/pages/CustomersPage")
);
const ContractsPage = lazy(
  () => import("@/features/contracts/pages/ContractsPage")
);
const InvoicesPage = lazy(
  () => import("@/features/invoices/pages/InvoicesPage")
);
const FacilitiesPage = lazy(
  () => import("@/features/facilities/pages/FacilitiesPage")
);
const ComplaintsPage = lazy(
  () => import("@/features/complaints/pages/ComplaintsPage")
);
const MaintenancePage = lazy(
  () => import("@/features/maintenance/pages/MaintenancePage")
);
const ExpensesPage = lazy(
  () => import("@/features/expenses/pages/ExpensesPage")
);

function withSuspense(node: ReactNode) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-40 items-center justify-center p-6 text-sm text-muted-foreground">
          Memuat halaman...
        </div>
      }
    >
      {node}
    </Suspense>
  );
}

const SUPER_ADMIN: RoleCode[] = ["SUPER_ADMIN"];

const PROPERTY_ADMINS: RoleCode[] = [
  "SUPER_ADMIN",
  "PROPERTY_ADMIN",
];

const OPERATIONAL_ROLES: RoleCode[] = [
  "SUPER_ADMIN",
  "PROPERTY_ADMIN",
  "STAFF_OPERATIONAL",
];

const ALL_ROLES: RoleCode[] = [
  "SUPER_ADMIN",
  "PROPERTY_ADMIN",
  "STAFF_OPERATIONAL",
];

const router = createBrowserRouter([
  {
    path: "/",
    element: <Navigate to="/dashboard" replace />,
  },
  {
    path: "/login",
    element: withSuspense(<LoginPage />),
  },
  {
    element: <ProtectedRoute />,
    children: [
      {
        element: <AppLayout />,
        children: [
          {
            path: "dashboard",
            element: <RoleGuard allowedRoles={ALL_ROLES} />,
            children: [
              {
                index: true,
                element: withSuspense(<DashboardPage />),
              },
            ],
          },
          {
            path: "properties",
            element: <RoleGuard allowedRoles={PROPERTY_ADMINS} />,
            children: [
              {
                index: true,
                element: withSuspense(<PropertiesPage />),
              },
              {
                path: ":id",
                element: withSuspense(<PropertyDetailPage />),
              },
            ],
          },
          {
            path: "buildings",
            element: <RoleGuard allowedRoles={PROPERTY_ADMINS} />,
            children: [
              {
                index: true,
                element: withSuspense(<BuildingsPage />),
              },
            ],
          },
          {
            path: "units",
            element: <RoleGuard allowedRoles={PROPERTY_ADMINS} />,
            children: [
              {
                index: true,
                element: withSuspense(<UnitsPage />),
              },
              {
                path: ":id",
                element: withSuspense(<UnitDetailPage />),
              },
            ],
          },
          {
            path: "customers",
            element: <RoleGuard allowedRoles={OPERATIONAL_ROLES} />,
            children: [
              {
                index: true,
                element: withSuspense(<CustomersPage />),
              },
            ],
          },
          {
            path: "contracts",
            element: <RoleGuard allowedRoles={PROPERTY_ADMINS} />,
            children: [
              {
                index: true,
                element: withSuspense(<ContractsPage />),
              },
            ],
          },
          {
            path: "invoices",
            element: <RoleGuard allowedRoles={PROPERTY_ADMINS} />,
            children: [
              {
                index: true,
                element: withSuspense(<InvoicesPage />),
              },
            ],
          },
          {
            path: "facilities",
            element: <RoleGuard allowedRoles={OPERATIONAL_ROLES} />,
            children: [
              {
                index: true,
                element: withSuspense(<FacilitiesPage />),
              },
            ],
          },
          {
            path: "complaints",
            element: <RoleGuard allowedRoles={OPERATIONAL_ROLES} />,
            children: [
              {
                index: true,
                element: withSuspense(<ComplaintsPage />),
              },
            ],
          },
          {
            path: "maintenance",
            element: <RoleGuard allowedRoles={OPERATIONAL_ROLES} />,
            children: [
              {
                index: true,
                element: withSuspense(<MaintenancePage />),
              },
            ],
          },
          {
            path: "expenses",
            element: <RoleGuard allowedRoles={SUPER_ADMIN} />,
            children: [
              {
                index: true,
                element: withSuspense(<ExpensesPage />),
              },
            ],
          },
          {
            path: "unauthorized",
            element: withSuspense(<UnauthorizedPage />),
          },
        ],
      },
    ],
  },
  {
    path: "*",
    element: <Navigate to="/dashboard" replace />,
  },
]);

export default router;