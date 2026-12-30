import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, RefreshCw } from "lucide-react";
import { useNotificationSummary } from "../hooks/useNotifications";
import type { NotificationSeverity } from "../types/notification.types";

const SEVERITY_DOT: Record<NotificationSeverity, string> = {
  info: "bg-blue-500",
  warning: "bg-amber-500",
  danger: "bg-red-600",
  success: "bg-emerald-600",
};

function formatRelativeTime(iso: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return "Baru saja";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} jam lalu`;
  const diffDay = Math.floor(diffHour / 24);
  return `${diffDay} hari lalu`;
}

export function NotificationBell() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { data, isFetching, refetch } = useNotificationSummary();

  const totalCount = data?.totalCount ?? 0;
  const items = data?.items ?? [];

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label="Notifikasi"
        onClick={() => setOpen((prev) => !prev)}
        className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] text-[#475569] transition-colors hover:bg-[#F8FAFC] hover:text-[#0F172A]"
      >
        <Bell className="h-4 w-4" />
        {totalCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 flex min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-[18px] text-white">
            {totalCount > 99 ? "99+" : totalCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed top-16 right-3 left-3 z-50 overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] shadow-lg sm:absolute sm:top-auto sm:right-0 sm:left-auto sm:mt-2 sm:w-96">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-2.5">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-[#0F172A]">
                Notifikasi
              </span>
              {totalCount > 0 && (
                <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700">
                  {totalCount}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => refetch()}
              disabled={isFetching}
              title="Muat ulang notifikasi"
              className="rounded-md p-1 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A] disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`}
              />
            </button>
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-[#F1F5F9]">
            {items.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-[#64748B]">
                Semua aman, belum ada notifikasi baru.
              </div>
            ) : (
              items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    if (item.link) navigate(item.link);
                  }}
                  className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-[#F8FAFC]"
                >
                  <span
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                      SEVERITY_DOT[item.severity] ?? "bg-slate-400"
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-semibold text-[#0F172A]">
                        {item.title}
                      </p>
                      <span className="shrink-0 text-[10px] text-[#94A3B8]">
                        {formatRelativeTime(item.createdAt)}
                      </span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-xs text-[#64748B]">
                      {item.message}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}