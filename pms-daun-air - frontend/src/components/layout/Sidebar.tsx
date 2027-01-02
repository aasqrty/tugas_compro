import type React from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Building2,
  ClipboardCheck,
  Database,
  DoorOpen,
  FileText,
  History,
  LayoutDashboard,
  Leaf,
  LogIn,
  LogOut,
  MessageSquare,
  ReceiptText,
  Sofa,
  UserCog,
  Users,
  Wallet,
  Wrench,
  X,
} from "lucide-react";
import { useAuth } from "@/features/auth/hooks/useAuth";
import { useNotificationSummary } from "@/features/notifications/hooks/useNotifications";
import { useAuthStore } from "@/stores/auth-store";
import type { RoleCode } from "@/types/auth";

type SidebarProps = {
  open: boolean;
  onClose: () => void;
};

type MenuItem = {
  label: string;
  path: string;
  icon: React.ElementType;
  roles: RoleCode[];
  matchPrefixes?: string[];
  matchPathPrefix?: string;
  matchTab?: string;
  excludeTabs?: string[];
};

type MenuGroup = {
  groupLabel: string;
  items: MenuItem[];
};

const MENU_GROUPS: MenuGroup[] = [
  {
    groupLabel: "OVERVIEW",
    items: [
      {
        label: "Dashboard",
        path: "/dashboard",
        icon: LayoutDashboard,
        roles: ["ADMIN", "STAFF"],
      },
    ],
  },
  {
    groupLabel: "PROPERTY",
    items: [
      {
        label: "Properties",
        path: "/properties",
        icon: Building2,
        roles: ["ADMIN"],
      },
      {
        label: "Buildings",
        path: "/buildings",
        icon: Building2,
        roles: ["ADMIN"],
      },
      {
        label: "Rooms / Units",
        path: "/units",
        icon: DoorOpen,
        roles: ["ADMIN"],
      },
      {
        label: "Facilities",
        path: "/facilities",
        icon: Sofa,
        roles: ["ADMIN"],
      },
    ],
  },
  {
    groupLabel: "RESIDENT",
    items: [
      {
        label: "Residents",
        path: "/customers",
        icon: Users,
        roles: ["ADMIN", "STAFF"],
      },
      {
        label: "Contracts",
        path: "/contracts",
        icon: FileText,
        roles: ["ADMIN", "STAFF"],
        excludeTabs: ["STAYS"],
      },
      {
        label: "Check-in / out",
        path: "/contracts?tab=STAYS",
        icon: LogIn,
        roles: ["ADMIN", "STAFF"],
        matchPathPrefix: "/contracts",
        matchTab: "STAYS",
      },
    ],
  },
  {
    groupLabel: "FINANCE",
    items: [
      {
        label: "Invoices",
        path: "/invoices",
        icon: ReceiptText,
        roles: ["ADMIN"],
      },
      {
        label: "Expenses",
        path: "/expenses",
        icon: Wallet,
        roles: ["ADMIN"],
      },
    ],
  },
  {
    groupLabel: "OPERATIONS",
    items: [
      {
        label: "Complaints",
        path: "/complaints",
        icon: MessageSquare,
        roles: ["ADMIN", "STAFF"],
      },
      {
        label: "Master Complaints",
        path: "/master-complaints",
        icon: MessageSquare,
        roles: ["ADMIN"],
      },
      {
        label: "Maintenance",
        path: "/maintenance",
        icon: Wrench,
        roles: ["ADMIN", "STAFF"],
      },
      {
        label: "Requests & Approval",
        path: "/requests",
        icon: ClipboardCheck,
        roles: ["ADMIN", "STAFF"],
      },
    ],
  },
  {
    groupLabel: "CONFIGURATION",
    items: [
      {
        label: "Master Data",
        path: "/master-data",
        icon: Database,
        roles: ["ADMIN"],
      },
      {
        label: "Staff Accounts",
        path: "/staff",
        icon: UserCog,
        roles: ["ADMIN"],
      },
      {
        label: "Audit Logs",
        path: "/audit-logs",
        icon: History,
        roles: ["ADMIN"],
      },
    ],
  },
];

function isMenuItemActive(
  item: MenuItem,
  pathname: string,
  search: string
): boolean {
  const currentTab =
    new URLSearchParams(search).get("tab")?.toUpperCase() ?? null;
  const prefixMatch =
    item.matchPrefixes?.some((prefix) => pathname.startsWith(prefix)) ?? false;

  if (item.matchTab) {
    const baseMatch = item.matchPathPrefix
      ? pathname.startsWith(item.matchPathPrefix)
      : pathname === item.path.split("?")[0];
    return (baseMatch && currentTab === item.matchTab) || prefixMatch;
  }

  const itemPathname = item.path.split("?")[0];
  const pathMatch =
    pathname === itemPathname || pathname.startsWith(`${itemPathname}/`);
  if (pathMatch && currentTab && item.excludeTabs?.includes(currentTab)) {
    return false;
  }
  return pathMatch || prefixMatch;
}

const EMPTY_ROLES: RoleCode[] = [];

export function Sidebar({ open, onClose }: SidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { logout } = useAuth();
  const userRoles = useAuthStore((state) => state.user?.roles ?? EMPTY_ROLES);
  const isAdmin = userRoles.includes("ADMIN");
  const { data: notificationSummary } = useNotificationSummary();
  const pendingRequestCount = notificationSummary?.pendingRequestCount ?? 0;

  const visibleGroups = MENU_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) =>
      item.roles.some((role) => userRoles.includes(role))
    ),
  })).filter((group) => group.items.length > 0);

  const handleLogout = async () => {
    try {
      await logout();
    } finally {
      onClose();
      navigate("/login", { replace: true });
    }
  };

  return (
    <>
      {open && (
        <div
          onClick={onClose}
          className="fixed inset-0 z-40 bg-[#0F172A]/40 lg:hidden"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-60 flex-col border-r border-[#E2E8F0] bg-[#FFFFFF] transition-transform duration-200 lg:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"
          }`}
      >
        {/* Brand Header */}
        <div className="flex h-21 items-center justify-between px-4">
          <div className="flex items-center gap-3 px-1">
            <Leaf
              size={22}
              strokeWidth={2.25}
              className="shrink-0 text-[#166534]"
            />
            <div>
              <span className="block text-[17px] leading-tight font-bold tracking-tight text-[#166534]">
                Daun Air Corp.
              </span>
              <p className="mt-0.5 text-xs text-[#64748B]">PMS Platform</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A] lg:hidden"
            aria-label="Tutup menu"
          >
            <X size={20} />
          </button>
        </div>

        <div className="mx-4 border-t border-[#E2E8F0]" />

        {/* Menu Groups */}
        <nav className="flex-1 space-y-4 overflow-y-auto px-3.5 py-3.5">
          {visibleGroups.map((group) => (
            <div key={group.groupLabel} className="space-y-1">
              <p className="px-2.5 pb-1 text-[11px] font-semibold tracking-wider text-[#94A3B8] uppercase">
                {group.groupLabel}
              </p>

              {group.items.map((item) => {
                const Icon = item.icon;
                const active = isMenuItemActive(
                  item,
                  location.pathname,
                  location.search
                );
                const showPendingBadge =
                  isAdmin && item.path === "/requests" && pendingRequestCount > 0;

                return (
                  <Link
                    key={item.label}
                    to={item.path}
                    onClick={onClose}
                    aria-current={active ? "page" : undefined}
                    className={`group flex h-10 items-center gap-3 rounded-lg px-3 text-sm transition-all ${active
                        ? "bg-[#166534] font-semibold text-white shadow-sm"
                        : "font-medium text-[#334155] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
                      }`}
                  >
                    <Icon
                      size={17}
                      className={
                        active
                          ? "shrink-0 text-white"
                          : "shrink-0 text-[#64748B] group-hover:text-[#0F172A]"
                      }
                    />
                    <span className="flex-1 truncate">{item.label}</span>
                    {showPendingBadge && (
                      <span
                        className={`inline-flex min-w-5 items-center justify-center rounded-full bg-red-600 px-1.5 py-0.5 text-[11px] font-semibold leading-none text-white ${active ? "ring-1 ring-white/30" : ""
                          }`}
                      >
                        {pendingRequestCount > 99 ? "99+" : pendingRequestCount}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Bottom Logout Section */}
        <div className="mx-4 border-t border-[#E2E8F0]" />
        <div className="p-3.5">
          <button
            type="button"
            onClick={handleLogout}
            className="flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-[#DC2626] transition-colors hover:bg-[#FEE2E2]/60"
          >
            <LogOut size={17} className="shrink-0 text-[#DC2626]" />
            <span>Logout</span>
          </button>
        </div>
      </aside>
    </>
  );
}