import { useMemo } from "react";
import { useQueries } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  Building2,
  DoorOpen,
  ReceiptText,
  RefreshCw,
  Users,
  Wrench,
} from "lucide-react";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchMaintenanceByProperty } from "@/features/maintenance/api/maintenance.api";
import type { MaintenanceRequestItem } from "@/features/maintenance/types/maintenance.types";
import { fetchUnitsByProperty } from "@/features/properties/api/property.api";
import { usePropertiesList } from "@/features/properties/hooks/useProperties";
import type {
  PropertyItem,
  UnitItem,
} from "@/features/properties/types/property.types";
import { formatDateID } from "@/lib/date";
import { formatRupiah } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import { useDashboardSummary } from "../hooks/useDashboardSummary";

const EMPTY_PROPERTIES: PropertyItem[] = [];

function RoomOccupancyDonut({
  available,
  occupied,
  maintenance,
  occupancyRate,
}: {
  available: number;
  occupied: number;
  maintenance: number;
  occupancyRate: number;
}) {
  const total = available + occupied + maintenance;
  const radius = 48;
  const circumference = 2 * Math.PI * radius;

  const segments = [
    { label: "Available", value: available, color: "#16A34A" },
    { label: "Occupied", value: occupied, color: "#2563EB" },
    { label: "Maintenance", value: maintenance, color: "#D97706" },
  ];

  let cumulativeOffset = 0;

  return (
    <div className="flex flex-col items-center gap-8 sm:flex-row sm:items-center sm:gap-12">
      <div className="relative flex h-32 w-32 shrink-0 items-center justify-center sm:ml-4">
        <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
          <circle
            cx="60"
            cy="60"
            r={radius}
            fill="none"
            stroke="#E2E8F0"
            strokeWidth="16"
          />
          {total > 0 &&
            segments.map((seg) => {
              const length = (seg.value / total) * circumference;
              const offset = cumulativeOffset;
              cumulativeOffset += length;
              if (seg.value <= 0) return null;
              return (
                <circle
                  key={seg.label}
                  cx="60"
                  cy="60"
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="16"
                  strokeDasharray={`${length} ${circumference}`}
                  strokeDashoffset={-offset}
                  strokeLinecap="butt"
                />
              );
            })}
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[26px] leading-none font-bold tracking-tight text-[#0F172A]">
            {occupancyRate}%
          </span>
          <span className="mt-1 text-[11px] font-normal text-[#64748B]">
            Occupied
          </span>
        </div>
      </div>

      <div className="w-full flex-1 space-y-3.5">
        {segments.map((seg) => (
          <div
            key={seg.label}
            className="flex items-center justify-between text-sm"
          >
            <div className="flex items-center gap-2.5">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: seg.color }}
              />
              <span className="font-normal text-[#0F172A]">{seg.label}</span>
            </div>
            <span className="font-bold text-[#0F172A] tabular-nums">
              {seg.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function TableSkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="divide-y divide-[#E2E8F0]">
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className="flex items-center justify-between gap-4 py-3.5"
        >
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-20" />
          </div>
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-6 w-20 rounded-full" />
        </div>
      ))}
    </div>
  );
}

export default function DashboardPage() {
  const user = useAuthStore((state) => state.user);
  const isStaff = useAuthStore((state) => state.isStaff());
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  const assignedPropertyId = user?.assignedPropertyId
    ? String(user.assignedPropertyId)
    : activePropertyId;

  const { data: rawProperties = EMPTY_PROPERTIES, isLoading: isPropertiesLoading } =
    usePropertiesList();

  const properties = useMemo(() => {
    if (!isStaff) return rawProperties;
    const matched = rawProperties.filter((p) => p.id === assignedPropertyId);
    if (matched.length > 0) return matched;
    return [
      {
        id: assignedPropertyId,
        propertyCode: user?.assignedPropertyName ?? `PROP-${assignedPropertyId}`,
        name: user?.assignedPropertyName ?? `Property #${assignedPropertyId}`,
      } as PropertyItem,
    ];
  }, [isStaff, rawProperties, assignedPropertyId, user?.assignedPropertyName]);

  const { data, isLoading, isError, refetch, isFetching } =
    useDashboardSummary(isStaff ? assignedPropertyId : undefined);

  const unitQueries = useQueries({
    queries: properties.map((p) => ({
      queryKey: ["units", p.id],
      queryFn: () => fetchUnitsByProperty(p.id),
      staleTime: 60 * 1000,
    })),
  });

  const maintenanceQueries = useQueries({
    queries: properties.map((p) => ({
      queryKey: ["maintenance", p.id],
      queryFn: () => fetchMaintenanceByProperty(p.id),
      staleTime: 60 * 1000,
    })),
  });

  const hasFinancialAccess = useAuthStore((state) =>
    state.hasRole(["ADMIN"])
  );

  const isUnitsLoading =
    isPropertiesLoading || unitQueries.some((q) => q.isLoading);
  const isUnitsFetching = unitQueries.some((q) => q.isFetching);

  const isMaintenanceLoading =
    isPropertiesLoading || maintenanceQueries.some((q) => q.isLoading);
  const isMaintenanceFetching = maintenanceQueries.some((q) => q.isFetching);

  const roomOverviewItems = useMemo(() => {
    const combined: Array<{ unit: UnitItem; propertyCode: string }> = [];
    unitQueries.forEach((q, idx) => {
      const propCode = properties[idx]?.propertyCode ?? "—";
      if (q.data) {
        for (const unit of q.data) {
          combined.push({ unit, propertyCode: propCode });
        }
      }
    });
    return combined.slice(0, 5);
  }, [unitQueries, properties]);

  const activeMaintenanceItems = useMemo(() => {
    const combined: MaintenanceRequestItem[] = [];
    for (const q of maintenanceQueries) {
      if (q.data) {
        combined.push(...q.data.filter((m) => m.status !== "RESOLVED"));
      }
    }
    return combined.slice(0, 5);
  }, [maintenanceQueries]);

  const isAnyFetching = isFetching || isUnitsFetching || isMaintenanceFetching;

  const handleRefresh = () => {
    void refetch();
    unitQueries.forEach((q) => void q.refetch());
    maintenanceQueries.forEach((q) => void q.refetch());
  };

  if (isError) {
    return (
      <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-6 py-12 text-center">
        <p className="text-sm font-medium text-[#DC2626]">
          Gagal memuat ringkasan dashboard.
        </p>
        <Button
          variant="outline"
          size="sm"
          onClick={handleRefresh}
          className="mt-3 border-[#E2E8F0] bg-white text-[#0F172A] hover:bg-[#F8FAFC]"
        >
          Coba Lagi
        </Button>
      </div>
    );
  }

  const kpi = data?.kpi;
  const availableUnits = kpi?.availableUnits ?? 0;
  const occupiedUnits = kpi?.occupiedUnits ?? 0;
  const maintenanceUnits = kpi?.maintenanceUnits ?? 0;
  const totalRooms =
    kpi?.totalUnits ?? availableUnits + occupiedUnits + maintenanceUnits;
  const recentInvoices = data?.recentInvoices ?? [];

  return (
    <div className="space-y-6">
      {/* Page Title & Refresh */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div>
          <h2 className="text-[32px] leading-tight font-bold tracking-tight text-[#0F172A]">
            Dashboard Overview
          </h2>
          <p className="mt-1 text-base font-normal text-[#64748B]">
            Monitor your daily property operations.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={handleRefresh}
          disabled={isAnyFetching}
          className="h-9 self-start border-[#E2E8F0] bg-[#FFFFFF] text-[#0F172A] hover:bg-[#F8FAFC]"
        >
          <RefreshCw
            className={`mr-2 h-3.5 w-3.5 text-[#64748B] ${
              isAnyFetching ? "animate-spin" : ""
            }`}
          />
          Muat Ulang
        </Button>
      </div>

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:gap-6">
        <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-5 py-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-normal text-[#64748B]">
              Total Rooms
            </span>
            <Building2 className="h-4 w-4 text-[#166534]" />
          </div>
          <div className="mt-1.5">
            {isLoading ? (
              <Skeleton className="my-1 h-9 w-16" />
            ) : (
              <p className="text-[32px] leading-tight font-bold text-[#0F172A] tabular-nums">
                {totalRooms}
              </p>
            )}
            <p className="mt-1 text-xs font-normal text-[#64748B]">
              Room units
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-5 py-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-normal text-[#64748B]">
              Available
            </span>
            <DoorOpen className="h-4 w-4 text-[#16A34A]" />
          </div>
          <div className="mt-1.5">
            {isLoading ? (
              <Skeleton className="my-1 h-9 w-16" />
            ) : (
              <p className="text-[32px] leading-tight font-bold text-[#0F172A] tabular-nums">
                {availableUnits}
              </p>
            )}
            <p className="mt-1 text-xs font-normal text-[#64748B]">
              Room units
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-5 py-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-normal text-[#64748B]">Occupied</span>
            <Users className="h-4 w-4 text-[#2563EB]" />
          </div>
          <div className="mt-1.5">
            {isLoading ? (
              <Skeleton className="my-1 h-9 w-16" />
            ) : (
              <p className="text-[32px] leading-tight font-bold text-[#0F172A] tabular-nums">
                {occupiedUnits}
              </p>
            )}
            <p className="mt-1 text-xs font-normal text-[#64748B]">
              Room units
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-5 py-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-normal text-[#64748B]">
              Maintenance
            </span>
            <Wrench className="h-4 w-4 text-[#D97706]" />
          </div>
          <div className="mt-1.5">
            {isLoading ? (
              <Skeleton className="my-1 h-9 w-16" />
            ) : (
              <p className="text-[32px] leading-tight font-bold text-[#0F172A] tabular-nums">
                {maintenanceUnits}
              </p>
            )}
            <p className="mt-1 text-xs font-normal text-[#64748B]">
              Room units
            </p>
          </div>
        </div>

        {hasFinancialAccess && (
          <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-5 py-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-normal text-[#64748B]">
                Issued Invoices
              </span>
              <ReceiptText className="h-4 w-4 text-[#2563EB]" />
            </div>
            <div className="mt-1.5">
              {isLoading ? (
                <Skeleton className="my-1 h-9 w-36" />
              ) : (
                <p className="text-[32px] leading-tight font-bold text-[#0F172A] tabular-nums">
                  {formatRupiah(kpi?.issuedInvoicesAmount ?? 0)}
                </p>
              )}
              <p className="mt-1 text-xs font-normal text-[#64748B]">
                {kpi?.issuedInvoicesCount ?? 0} Issued ·{" "}
                {kpi?.draftInvoicesCount ?? 0} Draft
              </p>
            </div>
          </div>
        )}

        <div
          className={`rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-5 py-4 ${
            !hasFinancialAccess ? "sm:col-span-2" : ""
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-normal text-[#64748B]">
              Active Tickets
            </span>
            <Wrench className="h-4 w-4 text-[#D97706]" />
          </div>
          <div className="mt-1.5">
            {isLoading ? (
              <Skeleton className="my-1 h-9 w-16" />
            ) : (
              <p className="text-[32px] leading-tight font-bold text-[#0F172A] tabular-nums">
                {(kpi?.openComplaintsCount ?? 0) +
                  (kpi?.pendingMaintenanceCount ?? 0)}
              </p>
            )}
            <p className="mt-1 text-xs font-normal text-[#64748B]">
              {kpi?.openComplaintsCount ?? 0} Complaints ·{" "}
              {kpi?.pendingMaintenanceCount ?? 0} Maintenance
            </p>
          </div>
        </div>
      </div>

      {/* Room Occupancy Donut Chart */}
      <section className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-6 py-5">
        <h3 className="mb-5 text-[18px] font-bold text-[#0F172A]">
          Room Occupancy
        </h3>

        {isLoading ? (
          <div className="flex flex-col items-center gap-8 sm:flex-row sm:gap-12">
            <Skeleton className="h-32 w-32 shrink-0 rounded-full sm:ml-4" />
            <div className="w-full flex-1 space-y-3.5">
              <Skeleton className="h-5 w-full" />
              <Skeleton className="h-5 w-full" />
              <Skeleton className="h-5 w-full" />
            </div>
          </div>
        ) : (
          <RoomOccupancyDonut
            available={availableUnits}
            occupied={occupiedUnits}
            maintenance={maintenanceUnits}
            occupancyRate={kpi?.occupancyRate ?? 0}
          />
        )}
      </section>

      {/* Room Overview */}
      <section className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-6 py-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-[18px] font-bold text-[#0F172A]">
            Room Overview
          </h3>
          {!isStaff && (
            <Link
              to="/properties"
              className="text-sm font-normal text-[#166534] hover:underline"
            >
              View all
            </Link>
          )}
        </div>

        {isUnitsLoading ? (
          <TableSkeletonRows rows={4} />
        ) : roomOverviewItems.length === 0 ? (
          <p className="py-8 text-center text-sm text-[#64748B]">
            Belum ada data kamar terdaftar.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-xs font-normal text-[#64748B]">
                  <th className="py-2.5 pr-4 font-normal">Room</th>
                  <th className="px-4 py-2.5 font-normal">Type</th>
                  <th className="py-2.5 pl-4 font-normal">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-sm">
                {roomOverviewItems.map(({ unit, propertyCode }) => (
                  <tr
                    key={unit.id}
                    className="transition-colors hover:bg-[#F8FAFC]"
                  >
                    <td className="py-3 pr-4">
                      <p className="font-bold text-[#0F172A]">
                        {unit.unitCode}
                      </p>
                      <p className="text-xs text-[#64748B]">{propertyCode}</p>
                    </td>
                    <td className="px-4 py-3 text-[#0F172A]">
                      {unit.unitTypeName}
                    </td>
                    <td className="py-3 pl-4">
                      <StatusBadge status={unit.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Recent Invoices & Active Maintenance */}
      <div className="space-y-6">
        {hasFinancialAccess && (
          <section className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-6 py-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-[18px] font-bold text-[#0F172A]">
                Recent Invoices
              </h3>
              <Link
                to="/invoices"
                className="text-sm font-normal text-[#166534] hover:underline"
              >
                View all
              </Link>
            </div>

            {isLoading ? (
              <TableSkeletonRows rows={3} />
            ) : recentInvoices.length === 0 ? (
              <p className="py-8 text-center text-sm text-[#64748B]">
                Tidak ada tagihan terbaru.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] text-xs font-normal text-[#64748B]">
                      <th className="py-2.5 pr-4 font-normal">Invoice</th>
                      <th className="px-4 py-2.5 font-normal">
                        Unit / Resident
                      </th>
                      <th className="px-4 py-2.5 font-normal">Due Date</th>
                      <th className="px-4 py-2.5 font-normal">Amount</th>
                      <th className="py-2.5 pl-4 font-normal">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] text-sm">
                    {recentInvoices.map((inv) => (
                      <tr
                        key={inv.id}
                        className="transition-colors hover:bg-[#F8FAFC]"
                      >
                        <td className="py-3 pr-4 font-bold text-[#0F172A]">
                          {inv.invoiceNumber}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-[#0F172A]">
                            Unit {inv.unitNumber}
                          </p>
                          <p className="text-xs text-[#64748B]">
                            {inv.customerName}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-[#64748B]">
                          {formatDateID(inv.dueDate)}
                        </td>
                        <td className="px-4 py-3 font-semibold text-[#0F172A] tabular-nums">
                          {formatRupiah(inv.amount)}
                        </td>
                        <td className="py-3 pl-4">
                          <StatusBadge status={inv.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        <section className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-6 py-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-[18px] font-bold text-[#0F172A]">
              Active Maintenance
            </h3>
            <Link
              to="/maintenance"
              className="text-sm font-normal text-[#166534] hover:underline"
            >
              View all
            </Link>
          </div>

          {isMaintenanceLoading ? (
            <TableSkeletonRows rows={3} />
          ) : activeMaintenanceItems.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#64748B]">
              Tidak ada tiket pemeliharaan aktif.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#E2E8F0] text-xs font-normal text-[#64748B]">
                    <th className="py-2.5 pr-4 font-normal">Ticket</th>
                    <th className="px-4 py-2.5 font-normal">
                      Facility &amp; Issue
                    </th>
                    <th className="py-2.5 pl-4 font-normal">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] text-sm">
                  {activeMaintenanceItems.map((item) => (
                    <tr
                      key={item.id}
                      className="transition-colors hover:bg-[#F8FAFC]"
                    >
                      <td className="py-3 pr-4">
                        <p className="font-bold text-[#0F172A]">
                          {item.requestNumber}
                        </p>
                        <p className="text-xs text-[#64748B]">
                          {formatDateID(item.reportedDate)}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#0F172A]">
                          {item.facilityName}
                          {item.unitCode ? ` · Unit ${item.unitCode}` : " · Umum"}
                        </p>
                        <p className="max-w-md truncate text-xs text-[#64748B]">
                          {item.title}
                        </p>
                      </td>
                      <td className="py-3 pl-4">
                        <StatusBadge status={item.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}