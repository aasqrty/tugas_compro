import type React from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Building2,
  Database,
  DoorOpen,
  FileText,
  LayoutDashboard,
  Leaf,
  LogIn,
  LogOut,
  MessageSquare,
  ReceiptText,
  Sofa,
  Users,
  Wallet,
  Wrench,
  X,
} from "lucide-react";
import { useAuth } from "@/features/auth/hooks/useAuth";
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
        roles: ["SUPER_ADMIN", "PROPERTY_ADMIN", "STAFF_OPERATIONAL"],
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
        roles: ["SUPER_ADMIN", "PROPERTY_ADMIN"],
      },
      {
        label: "Buildings",
        path: "/buildings",
        icon: Building2,
        roles: ["SUPER_ADMIN", "PROPERTY_ADMIN"],
      },
      {
        label: "Rooms / Units",
        path: "/units",
        icon: DoorOpen,
        roles: ["SUPER_ADMIN", "PROPERTY_ADMIN"],
      },
      {
        label: "Facilities",
        path: "/facilities",
        icon: Sofa,
        roles: ["SUPER_ADMIN", "PROPERTY_ADMIN", "STAFF_OPERATIONAL"],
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
        roles: ["SUPER_ADMIN", "PROPERTY_ADMIN", "STAFF_OPERATIONAL"],
      },
      {
        label: "Contracts",
        path: "/contracts",
        icon: FileText,
        roles: ["SUPER_ADMIN", "PROPERTY_ADMIN"],
        excludeTabs: ["STAYS"],
      },
      {
        label: "Check-in / out",
        path: "/contracts?tab=STAYS",
        icon: LogIn,
        roles: ["SUPER_ADMIN", "PROPERTY_ADMIN"],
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
        roles: ["SUPER_ADMIN", "PROPERTY_ADMIN"],
      },
      {
        label: "Expenses",
        path: "/expenses",
        icon: Wallet,
        roles: ["SUPER_ADMIN"],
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
        roles: ["SUPER_ADMIN", "PROPERTY_ADMIN", "STAFF_OPERATIONAL"],
      },
      {
        label: "Maintenance",
        path: "/maintenance",
        icon: Wrench,
        roles: ["SUPER_ADMIN", "PROPERTY_ADMIN", "STAFF_OPERATIONAL"],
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
        roles: ["SUPER_ADMIN", "PROPERTY_ADMIN"],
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
        className={`fixed inset-y-0 left-0 z-50 flex w-60 flex-col border-r border-[#E2E8F0] bg-[#FFFFFF] transition-transform duration-200 lg:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Brand Header */}
        <div className="flex h-[84px] items-center justify-between px-4">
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

        {/* 5 Menu Groups */}
        <nav className="flex-1 space-y-4 overflow-y-auto px-4 py-3.5">
          {visibleGroups.map((group) => (
            <div key={group.groupLabel} className="space-y-1">
              <p className="px-2 pb-1 text-xs font-normal tracking-wide text-[#64748B] uppercase">
                {group.groupLabel}
              </p>

              {group.items.map((item) => {
                const Icon = item.icon;
                const active = isMenuItemActive(
                  item,
                  location.pathname,
                  location.search
                );

                return (
                  <Link
                    key={item.label}
                    to={item.path}
                    onClick={onClose}
                    aria-current={active ? "page" : undefined}
                    className={`group flex h-10 items-center gap-3 rounded-lg px-3.5 text-sm transition-colors ${
                      active
                        ? "bg-[#DCFCE7] font-bold text-[#166534]"
                        : "font-normal text-[#0F172A] hover:bg-[#F8FAFC]"
                    }`}
                  >
                    <Icon
                      size={17}
                      className={
                        active
                          ? "shrink-0 text-[#166534]"
                          : "shrink-0 text-[#64748B] group-hover:text-[#0F172A]"
                      }
                    />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Bottom Logout Section */}
        <div className="mx-4 border-t border-[#E2E8F0]" />
        <div className="p-4">
          <button
            type="button"
            onClick={handleLogout}
            className="flex h-10 w-full items-center gap-3 rounded-lg px-3.5 text-sm font-normal text-[#DC2626] transition-colors hover:bg-[#FEE2E2]/60"
          >
            <LogOut size={17} className="shrink-0 text-[#DC2626]" />
            <span>Logout</span>
          </button>
        </div>
      </aside>
    </>
  );
}
