import { cn } from "@/lib/utils";

export type StatusBadgeTone =
  | "success"
  | "info"
  | "warning"
  | "danger"
  | "neutral";

export interface StatusBadgeProps {
  status: string;
  label?: string;
  tone?: StatusBadgeTone;
  className?: string;
}

const TONE_CLASSES: Record<StatusBadgeTone, string> = {
  // Available / Active / Paid / Resolved / Posted / Good
  success: "bg-[#DCFCE7] text-[#166534] border-[#BBF7D0]",
  // Occupied / Issued / In Progress / Checked Out
  info: "bg-[#DBEAFE] text-[#1D4ED8] border-[#BFDBFE]",
  // Maintenance / Draft / Open / Submitted / Under Repair / Medium
  warning: "bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]",
  // High / Terminated / Rejected / Damaged / Overdue
  danger: "bg-[#FEE2E2] text-[#DC2626] border-[#FECACA]",
  // Low / Fallback
  neutral: "bg-[#F1F5F9] text-[#64748B] border-[#E2E8F0]",
};

const STATUS_TO_TONE: Record<string, StatusBadgeTone> = {
  // Success group
  AVAILABLE: "success",
  ACTIVE: "success",
  STAY_ACTIVE: "success",
  PAID: "success",
  POSTED: "success",
  RESOLVED: "success",
  COMPLETED: "success",
  GOOD: "success",

  // Info group
  OCCUPIED: "info",
  ISSUED: "info",
  IN_PROGRESS: "info",
  CHECKED_OUT: "info",
  FAIR: "info",

  // Warning group
  MAINTENANCE: "warning",
  DRAFT: "warning",
  OPEN: "warning",
  SUBMITTED: "warning",
  UNDER_REPAIR: "warning",
  MEDIUM: "warning",
  NOT_CHECKED_IN: "warning",
  BELUM_CHECK_IN: "warning",

  // Danger group
  CRITICAL: "danger",
  HIGH: "danger",
  TERMINATED: "danger",
  REJECTED: "danger",
  DAMAGED: "danger",
  OVERDUE: "danger",
  CANCELLED: "danger",

  // Neutral group
  LOW: "neutral",
  TERDAFTAR: "neutral",
};

const STATUS_LABELS: Record<string, string> = {
  AVAILABLE: "Available",
  OCCUPIED: "Occupied",
  MAINTENANCE: "Maintenance",
  ACTIVE: "Active",
  STAY_ACTIVE: "Stay Active",
  COMPLETED: "Completed",
  TERMINATED: "Terminated",
  NOT_CHECKED_IN: "Belum Check-In",
  BELUM_CHECK_IN: "Belum Check-In",
  CHECKED_OUT: "Checked Out",
  ISSUED: "Issued",
  DRAFT: "Draft",
  PAID: "Paid",
  POSTED: "Posted",
  OPEN: "Open",
  SUBMITTED: "Submitted",
  IN_PROGRESS: "In Progress",
  RESOLVED: "Resolved",
  REJECTED: "Rejected",
  GOOD: "Good",
  FAIR: "Fair",
  UNDER_REPAIR: "Under Repair",
  DAMAGED: "Damaged",
  CRITICAL: "Critical",
  HIGH: "High",
  MEDIUM: "Medium",
  LOW: "Low",
};

function normalizeKey(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
}

export function StatusBadge({
  status,
  label,
  tone,
  className,
}: StatusBadgeProps) {
  const key = normalizeKey(status || "");
  const resolvedTone = tone ?? STATUS_TO_TONE[key] ?? "neutral";
  const displayLabel = label ?? STATUS_LABELS[key] ?? status;

  return (
    <span
      data-slot="status-badge"
      data-tone={resolvedTone}
      className={cn(
        "inline-flex h-[26px] w-fit shrink-0 items-center justify-center rounded-full border px-3 py-0.5 text-xs font-medium whitespace-nowrap transition-colors",
        TONE_CLASSES[resolvedTone],
        className
      )}
    >
      {displayLabel}
    </span>
  );
}
