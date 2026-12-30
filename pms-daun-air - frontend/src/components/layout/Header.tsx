import { Menu } from "lucide-react";
import { useLocation } from "react-router-dom";
import { NotificationBell } from "@/features/notifications/components/NotificationBell";
import { useAuthStore } from "@/stores/auth-store";
import type { RoleCode } from "@/types/auth";

type HeaderProps = {
  onMenuClick: () => void;
};

const ROLE_LABELS: Record<RoleCode, string> = {
  ADMIN: "Admin",
  STAFF: "Staff",
};

function getPageTitle(pathname: string, search: string): string {
  const tab = new URLSearchParams(search).get("tab")?.toUpperCase();
  if (pathname.startsWith("/dashboard")) return "Dashboard";
  if (pathname.startsWith("/properties")) return "Properties";
  if (pathname.startsWith("/buildings")) return "Buildings";
  if (pathname.startsWith("/units")) return "Rooms / Units";
  if (pathname.startsWith("/facilities")) return "Facilities";
  if (pathname.startsWith("/customers")) return "Residents";
  if (pathname.startsWith("/requests")) return "Requests & Approval";
  if (pathname.startsWith("/contracts")) {
    if (tab === "STAYS") return "Check-in / out";
    return "Contracts";
  }
  if (pathname.startsWith("/invoices")) return "Invoices";
  if (pathname.startsWith("/expenses")) return "Expenses";
  if (pathname.startsWith("/master-complaints")) return "Master Complaints";
  if (pathname.startsWith("/complaints")) return "Complaints";
  if (pathname.startsWith("/maintenance")) return "Maintenance";
  if (pathname.startsWith("/master-data")) return "Master Data";
  if (pathname.startsWith("/staff")) return "Staff Accounts";
  if (pathname.startsWith("/audit-logs")) return "Audit Logs";
  if (pathname.startsWith("/unauthorized")) return "Unauthorized";
  return "Dashboard";
}

function getInitials(nameOrEmail?: string): string {
  const clean = (nameOrEmail ?? "").trim();
  if (!clean) return "AD";
  const base = clean.includes("@") ? clean.split("@")[0] : clean;
  const parts = base.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return base.slice(0, 2).toUpperCase();
}

function getDisplayName(username?: string, email?: string): string {
  if (username && username.trim()) return username.trim();
  if (email && email.includes("@")) return email.split("@")[0];
  return email || "Admin";
}

function getDisplayRole(roles?: RoleCode[]): string {
  if (!roles || roles.length === 0) return "User";
  return roles.map((role) => ROLE_LABELS[role] ?? role).join(", ");
}

export function Header({ onMenuClick }: HeaderProps) {
  const location = useLocation();
  const user = useAuthStore((state) => state.user);

  const pageTitle = getPageTitle(location.pathname, location.search);
  const displayName = getDisplayName(user?.username, user?.email);
  const displayRole = getDisplayRole(user?.roles);
  const initials = getInitials(user?.username || user?.email);

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-[#E2E8F0] bg-[#FFFFFF] px-4 sm:px-8">
      {/* Left: Mobile Menu + Page Title */}
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onMenuClick}
          className="shrink-0 rounded-lg p-2 text-[#0F172A] hover:bg-[#F8FAFC] lg:hidden"
          aria-label="Buka menu"
        >
          <Menu size={20} />
        </button>

        <h1 className="truncate text-xl font-bold tracking-tight text-[#0F172A]">
          {pageTitle}
        </h1>
      </div>

      {/* Right: Notification Bell + User Profile */}
      <div className="flex items-center gap-3">
        <NotificationBell />

        <div
          aria-hidden="true"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#DCFCE7] text-sm font-bold text-[#166534]"
        >
          {initials}
        </div>

        <div className="hidden text-left sm:block">
          <p className="text-sm leading-tight font-bold text-[#0F172A]">
            {displayName}
          </p>
          <p className="mt-0.5 text-xs leading-tight text-[#64748B]">
            {displayRole}
            {user?.assignedPropertyName ? ` · ${user.assignedPropertyName}` : ""}
          </p>
        </div>
      </div>
    </header>
  );
}