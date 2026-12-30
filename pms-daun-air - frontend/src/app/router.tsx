import { lazy, Suspense, type ReactNode } from "react";
import { createBrowserRouter, Navigate } from "react-router-dom";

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
const MasterComplaintsPage = lazy(
  () => import("@/features/complaints/pages/MasterComplaintsPage")
);
const MaintenancePage = lazy(
  () => import("@/features/maintenance/pages/MaintenancePage")
);
const ExpensesPage = lazy(
  () => import("@/features/expenses/pages/ExpensesPage")
);
const MasterDataPage = lazy(
  () => import("@/features/master-data/pages/MasterDataPage")
);
const StaffPage = lazy(() => import("@/features/staff/pages/StaffPage")
);
const StaffRequestsPage = lazy(
  () => import("@/features/staff-requests/pages/StaffRequestsPage")
);
const AuditLogsPage = lazy(
  () => import("@/features/audit-logs/pages/AuditLogsPage")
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

const ADMIN_ONLY: RoleCode[] = ["ADMIN"];
const ALL_ROLES: RoleCode[] = ["ADMIN", "STAFF"];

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
            element: <RoleGuard allowedRoles={ADMIN_ONLY} />,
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
            element: <RoleGuard allowedRoles={ADMIN_ONLY} />,
            children: [
              {
                index: true,
                element: withSuspense(<BuildingsPage />),
              },
            ],
          },
          {
            path: "units",
            element: <RoleGuard allowedRoles={ADMIN_ONLY} />,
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
            path: "facilities",
            element: <RoleGuard allowedRoles={ADMIN_ONLY} />,
            children: [
              {
                index: true,
                element: withSuspense(<FacilitiesPage />),
              },
            ],
          },
          {
            path: "customers",
            element: <RoleGuard allowedRoles={ALL_ROLES} />,
            children: [
              {
                index: true,
                element: withSuspense(<CustomersPage />),
              },
            ],
          },
          {
            path: "contracts",
            element: <RoleGuard allowedRoles={ALL_ROLES} />,
            children: [
              {
                index: true,
                element: withSuspense(<ContractsPage />),
              },
            ],
          },
          {
            path: "invoices",
            element: <RoleGuard allowedRoles={ADMIN_ONLY} />,
            children: [
              {
                index: true,
                element: withSuspense(<InvoicesPage />),
              },
            ],
          },
          {
            path: "master-complaints",
            element: <RoleGuard allowedRoles={ADMIN_ONLY} />,
            children: [
              {
                index: true,
                element: withSuspense(<MasterComplaintsPage />),
              },
            ],
          },
          {
            path: "complaints",
            element: <RoleGuard allowedRoles={ALL_ROLES} />,
            children: [
              {
                index: true,
                element: withSuspense(<ComplaintsPage />),
              },
            ],
          },
          {
            path: "maintenance",
            element: <RoleGuard allowedRoles={ALL_ROLES} />,
            children: [
              {
                index: true,
                element: withSuspense(<MaintenancePage />),
              },
            ],
          },
          {
            path: "expenses",
            element: <RoleGuard allowedRoles={ADMIN_ONLY} />,
            children: [
              {
                index: true,
                element: withSuspense(<ExpensesPage />),
              },
            ],
          },
          {
            path: "master-data",
            element: <RoleGuard allowedRoles={ADMIN_ONLY} />,
            children: [
              {
                index: true,
                element: withSuspense(<MasterDataPage />),
              },
            ],
          },
          {
            path: "staff",
            element: <RoleGuard allowedRoles={ADMIN_ONLY} />,
            children: [
              {
                index: true,
                element: withSuspense(<StaffPage />),
              },
            ],
          },
          {
            path: "audit-logs",
            element: <RoleGuard allowedRoles={ADMIN_ONLY} />,
            children: [
              {
                index: true,
                element: withSuspense(<AuditLogsPage />),
              },
            ],
          },
          {
            path: "requests",
            element: <RoleGuard allowedRoles={ALL_ROLES} />,
            children: [
              {
                index: true,
                element: withSuspense(<StaffRequestsPage />),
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