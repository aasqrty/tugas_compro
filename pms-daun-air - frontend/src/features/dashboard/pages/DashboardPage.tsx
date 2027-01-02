import { useMemo } from "react";
import { useQueries } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  Building2,
  DoorOpen,
  Eye,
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

function calcPercent(part: number, total: number) {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

function MiniSparkline() {
  return (
    <svg
      viewBox="0 0 80 28"
      className="h-7 w-20 shrink-0 overflow-visible"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M2 24 L18 14 L34 18 L52 10 L78 4"
        stroke="#16A34A"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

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
  const radius = 46;
  const circumference = 2 * Math.PI * radius;

  const segments = [
    { label: "Available", value: available, color: "#16A34A" },
    { label: "Occupied", value: occupied, color: "#2563EB" },
    { label: "Maintenance", value: maintenance, color: "#D97706" },
  ];

  let cumulativeOffset = 0;

  return (
    <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center sm:gap-8">
      <div className="relative flex h-32 w-32 shrink-0 items-center justify-center">
        <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
          <circle
            cx="60"
            cy="60"
            r={radius}
            fill="none"
            stroke="#E2E8F0"
            strokeWidth="15"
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
                  strokeWidth="15"
                  strokeDasharray={`${length} ${circumference}`}
                  strokeDashoffset={-offset}
                  strokeLinecap="butt"
                />
              );
            })}
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[22px] leading-none font-bold tracking-tight text-[#0F172A] tabular-nums">
            {occupancyRate}%
          </span>
          <span className="mt-1 text-[11px] font-normal text-[#64748B]">
            Occupied
          </span>
        </div>
      </div>

      <div className="w-full flex-1 space-y-2.5">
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
              <span className="font-normal text-[#475569]">{seg.label}</span>
            </div>
            <span className="font-semibold text-[#0F172A] tabular-nums">
              {seg.value}
            </span>
          </div>
        ))}

        <div className="border-t border-[#E2E8F0] pt-2.5">
          <p className="text-xs font-semibold text-[#334155]">
            Occupancy Status
          </p>
          <p className="mt-0.5 text-xs text-[#64748B]">
            {available} Available · {occupied} Occupied · {maintenance}{" "}
            Maintenance
          </p>
        </div>
      </div>
    </div>
  );
}

function TableSkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="divide-y divide-[#E2E8F0] px-6">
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

  const {
    data: rawProperties = EMPTY_PROPERTIES,
    isLoading: isPropertiesLoading,
    isFetching: isPropertiesFetching,
    refetch: refetchProperties,
  } = usePropertiesList();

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

  // Hitung okupansi per properti secara dinamis untuk panel "Activity & Property Quick View"
  const propertyQuickView = useMemo(() => {
    return properties.slice(0, 5).map((prop, idx) => {
      const units = unitQueries[idx]?.data ?? [];
      const total = units.length;
      const occupied = units.filter(
        (u) => String(u.status).toUpperCase() === "OCCUPIED"
      ).length;
      return {
        id: prop.id,
        name: prop.name,
        code: prop.propertyCode,
        occupancyRate: calcPercent(occupied, total),
      };
    });
  }, [properties, unitQueries]);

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

  const isAnyFetching =
    isFetching ||
    isPropertiesFetching ||
    isUnitsFetching ||
    isMaintenanceFetching;

  const handleRefresh = () => {
    void refetch();
    void refetchProperties();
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

  const availablePct = calcPercent(availableUnits, totalRooms);
  const occupiedPct =
    kpi?.occupancyRate ?? calcPercent(occupiedUnits, totalRooms);
  const activeTicketsTotal =
    (kpi?.openComplaintsCount ?? 0) + (kpi?.pendingMaintenanceCount ?? 0);

  return (
    <div className="space-y-5">
      {/* Page Title & Refresh */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-[26px] leading-tight font-bold tracking-tight text-[#0F172A]">
            Dashboard Overview
          </h2>
          <p className="mt-0.5 text-sm font-normal text-[#64748B]">
            Monitor your daily property operations.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={handleRefresh}
          disabled={isAnyFetching}
          className="h-9 self-start border-[#E2E8F0] bg-[#FFFFFF] text-[#0F172A] shadow-2xs hover:bg-[#F8FAFC] sm:self-auto"
        >
          <RefreshCw
            className={`mr-2 h-3.5 w-3.5 text-[#64748B] ${isAnyFetching ? "animate-spin" : ""
              }`}
          />
          Muat Ulang
        </Button>
      </div>

      {/* 6 KPI Cards — Grid 3 Kolom x 2 Baris */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {/* 1. Total Rooms */}
        <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-[#475569]">
              Total Rooms
            </span>
            <Building2 className="h-4 w-4 text-[#166534]" />
          </div>
          <div className="mt-3 flex items-end justify-between gap-2">
            <div>
              {isLoading ? (
                <Skeleton className="my-1 h-8 w-14" />
              ) : (
                <p className="text-[28px] leading-none font-bold text-[#0F172A] tabular-nums">
                  {totalRooms}
                </p>
              )}
              <p className="mt-1.5 text-xs text-[#64748B]">
                {totalRooms} room units across all properties
              </p>
            </div>
            <MiniSparkline />
          </div>
        </div>

        {/* 2. Available */}
        <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-[#475569]">
              Available
            </span>
            <DoorOpen className="h-4 w-4 text-[#16A34A]" />
          </div>
          <div className="mt-3 flex items-center gap-2.5">
            {isLoading ? (
              <Skeleton className="my-1 h-8 w-14" />
            ) : (
              <>
                <p className="text-[28px] leading-none font-bold text-[#0F172A] tabular-nums">
                  {availableUnits}
                </p>
                <span className="rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-xs font-medium text-[#166534]">
                  {availablePct}% available
                </span>
              </>
            )}
          </div>
          <p className="mt-1.5 text-xs text-[#64748B]">
            Ready to occupy units
          </p>
        </div>

        {/* 3. Occupied */}
        <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-[#475569]">Occupied</span>
            <Users className="h-4 w-4 text-[#2563EB]" />
          </div>
          <div className="mt-3 flex items-center gap-2.5">
            {isLoading ? (
              <Skeleton className="my-1 h-8 w-14" />
            ) : (
              <>
                <p className="text-[28px] leading-none font-bold text-[#0F172A] tabular-nums">
                  {occupiedUnits}
                </p>
                <span className="rounded-full bg-[#DBEAFE] px-2.5 py-0.5 text-xs font-medium text-[#1D4ED8]">
                  {occupiedPct}% occupied
                </span>
              </>
            )}
          </div>
          <p className="mt-1.5 text-xs text-[#64748B]">
            Active resident units
          </p>
        </div>

        {/* 4. Maintenance */}
        <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-[#475569]">
              Maintenance
            </span>
            <Wrench className="h-4 w-4 text-[#64748B]" />
          </div>
          <div className="mt-3">
            {isLoading ? (
              <Skeleton className="my-1 h-8 w-14" />
            ) : (
              <p className="text-[28px] leading-none font-bold text-[#0F172A] tabular-nums">
                {maintenanceUnits}
              </p>
            )}
            <p className="mt-1.5 text-xs text-[#64748B]">
              {maintenanceUnits === 0
                ? "No active maintenance units"
                : `${maintenanceUnits} units under maintenance`}
            </p>
          </div>
        </div>

        {/* 5. Issued Invoices (Admin only) */}
        {hasFinancialAccess && (
          <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-5 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-[#475569]">
                Issued Invoices
              </span>
              <ReceiptText className="h-4 w-4 text-[#64748B]" />
            </div>
            <div className="mt-3">
              {isLoading ? (
                <Skeleton className="my-1 h-8 w-36" />
              ) : (
                <p className="text-[26px] leading-none font-bold text-[#0F172A] tabular-nums">
                  {formatRupiah(kpi?.issuedInvoicesAmount ?? 0)}
                </p>
              )}
              <p className="mt-1.5 text-xs text-[#64748B]">
                {kpi?.issuedInvoicesCount ?? 0} Issued ·{" "}
                {kpi?.draftInvoicesCount ?? 0} Draft
              </p>
            </div>
          </div>
        )}

        {/* 6. Active Tickets */}
        <div
          className={`rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-5 shadow-2xs ${!hasFinancialAccess ? "md:col-span-2 lg:col-span-2" : ""
            }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-[#475569]">
              Active Tickets
            </span>
            <Wrench className="h-4 w-4 text-[#D97706]" />
          </div>
          <div className="mt-3 flex items-center gap-2">
            {isLoading ? (
              <Skeleton className="my-1 h-8 w-14" />
            ) : (
              <>
                <p
                  className={`text-[28px] leading-none font-bold tabular-nums ${activeTicketsTotal > 0 ? "text-[#DC2626]" : "text-[#0F172A]"
                    }`}
                >
                  {activeTicketsTotal}
                </p>
                {activeTicketsTotal > 0 && (
                  <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#FEE2E2] px-1.5 text-xs font-semibold text-[#DC2626]">
                    {activeTicketsTotal}
                  </span>
                )}
              </>
            )}
          </div>
          <p className="mt-1.5 text-xs text-[#64748B]">
            {kpi?.openComplaintsCount ?? 0} Complaints ·{" "}
            {kpi?.pendingMaintenanceCount ?? 0} Maintenance
          </p>
        </div>
      </div>

      {/* Middle Row: Room Occupancy + Activity & Property Quick View */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Kiri: Room Occupancy */}
        <section className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-5 shadow-2xs">
          <h3 className="mb-4 text-base font-bold text-[#0F172A]">
            Room Occupancy
          </h3>

          {isLoading ? (
            <div className="flex flex-col items-center gap-6 sm:flex-row sm:gap-8">
              <Skeleton className="h-32 w-32 shrink-0 rounded-full" />
              <div className="w-full flex-1 space-y-3">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-full" />
              </div>
            </div>
          ) : (
            <RoomOccupancyDonut
              available={availableUnits}
              occupied={occupiedUnits}
              maintenance={maintenanceUnits}
              occupancyRate={occupiedPct}
            />
          )}
        </section>

        {/* Kanan: Activity & Property Quick View */}
        <section className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-5 shadow-2xs">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-base font-bold text-[#0F172A]">
              Activity &amp; Property Quick View
            </h3>
            {!isStaff && (
              <Link
                to="/properties"
                className="text-xs font-medium text-[#166534] hover:underline"
              >
                View all
              </Link>
            )}
          </div>

          {isUnitsLoading ? (
            <div className="space-y-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="space-y-1.5">
                  <Skeleton className="h-3.5 w-40" />
                  <Skeleton className="h-2 w-full rounded-full" />
                </div>
              ))}
            </div>
          ) : propertyQuickView.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#64748B]">
              Belum ada properti terdaftar.
            </p>
          ) : (
            <div className="space-y-4">
              {propertyQuickView.map((prop) => (
                <div key={prop.id}>
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="truncate font-semibold text-[#0F172A]">
                      {prop.name}{" "}
                      <span className="font-normal text-[#64748B]">
                        ({prop.code})
                      </span>
                    </span>
                    <span className="ml-2 font-semibold text-[#334155] tabular-nums">
                      {prop.occupancyRate}%
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
                    <div
                      className="h-full rounded-full bg-[#16A34A] transition-all duration-500"
                      style={{
                        width: `${Math.min(100, Math.max(0, prop.occupancyRate))}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Room Overview */}
      <section className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] shadow-2xs">
        <div className="flex items-center justify-between px-6 py-4">
          <h3 className="text-base font-bold text-[#0F172A]">Room Overview</h3>
          {!isStaff && (
            <Link
              to="/units"
              className="text-sm font-medium text-[#166534] hover:underline"
            >
              View all
            </Link>
          )}
        </div>

        {isUnitsLoading ? (
          <TableSkeletonRows rows={4} />
        ) : roomOverviewItems.length === 0 ? (
          <p className="px-6 py-8 text-center text-sm text-[#64748B]">
            Belum ada data kamar terdaftar.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-y border-[#E2E8F0] bg-[#F8FAFC] text-xs font-medium text-[#64748B]">
                  <th className="px-6 py-3 font-medium">Room</th>
                  <th className="px-4 py-3 font-medium">Type</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Price</th>
                  {!isStaff && (
                    <th className="px-6 py-3 text-right font-medium">Action</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-sm">
                {roomOverviewItems.map(({ unit, propertyCode }) => {
                  const rawUnit = unit as unknown as Record<string, unknown>;
                  const baseRent =
                    typeof rawUnit.baseRent === "number"
                      ? rawUnit.baseRent
                      : null;
                  const buildingName =
                    typeof rawUnit.buildingName === "string"
                      ? rawUnit.buildingName
                      : null;
                  const floor =
                    typeof rawUnit.floor === "number" ? rawUnit.floor : null;

                  return (
                    <tr
                      key={unit.id}
                      className="transition-colors hover:bg-[#F8FAFC]"
                    >
                      <td className="px-6 py-3.5">
                        <p className="font-semibold text-[#0F172A]">
                          {unit.unitCode}
                        </p>
                        <p className="text-xs text-[#64748B]">{propertyCode}</p>
                      </td>
                      <td className="px-4 py-3.5 text-[#334155]">
                        {unit.unitTypeName}
                        {buildingName ? ` · ${buildingName}` : ""}
                        {floor !== null ? ` · Floor ${floor}` : ""}
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge status={unit.status} />
                      </td>
                      <td className="px-4 py-3.5 font-medium text-[#0F172A] tabular-nums">
                        {baseRent !== null ? formatRupiah(baseRent) : "—"}
                      </td>
                      {!isStaff && (
                        <td className="px-6 py-3.5 text-right">
                          <Link
                            to="/units"
                            className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#334155] transition hover:bg-[#F8FAFC]"
                          >
                            <Eye className="h-3.5 w-3.5 text-[#64748B]" />
                            View
                          </Link>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Recent Invoices & Active Maintenance */}
      <div className="space-y-5">
        {hasFinancialAccess && (
          <section className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] shadow-2xs">
            <div className="flex items-center justify-between px-6 py-4">
              <h3 className="text-base font-bold text-[#0F172A]">
                Recent Invoices
              </h3>
              <Link
                to="/invoices"
                className="text-sm font-medium text-[#166534] hover:underline"
              >
                View all
              </Link>
            </div>

            {isLoading ? (
              <TableSkeletonRows rows={3} />
            ) : recentInvoices.length === 0 ? (
              <p className="px-6 py-8 text-center text-sm text-[#64748B]">
                Tidak ada tagihan terbaru.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-y border-[#E2E8F0] bg-[#F8FAFC] text-xs font-medium text-[#64748B]">
                      <th className="px-6 py-3 font-medium">Invoice</th>
                      <th className="px-4 py-3 font-medium">
                        Unit / Resident
                      </th>
                      <th className="px-4 py-3 font-medium">Due Date</th>
                      <th className="px-4 py-3 font-medium">Amount</th>
                      <th className="px-6 py-3 text-right font-medium">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] text-sm">
                    {recentInvoices.map((inv) => (
                      <tr
                        key={inv.id}
                        className="transition-colors hover:bg-[#F8FAFC]"
                      >
                        <td className="px-6 py-3.5 font-semibold text-[#0F172A]">
                          {inv.invoiceNumber}
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-medium text-[#0F172A]">
                            Unit {inv.unitNumber}
                          </p>
                          <p className="text-xs text-[#64748B]">
                            {inv.customerName}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 text-[#64748B]">
                          {formatDateID(inv.dueDate)}
                        </td>
                        <td className="px-4 py-3.5 font-semibold text-[#0F172A] tabular-nums">
                          {formatRupiah(inv.amount)}
                        </td>
                        <td className="px-6 py-3.5 text-right">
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

        <section className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] shadow-2xs">
          <div className="flex items-center justify-between px-6 py-4">
            <h3 className="text-base font-bold text-[#0F172A]">
              Active Maintenance
            </h3>
            <Link
              to="/maintenance"
              className="text-sm font-medium text-[#166534] hover:underline"
            >
              View all
            </Link>
          </div>

          {isMaintenanceLoading ? (
            <TableSkeletonRows rows={3} />
          ) : activeMaintenanceItems.length === 0 ? (
            <p className="px-6 py-8 text-center text-sm text-[#64748B]">
              Tidak ada tiket pemeliharaan aktif.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-y border-[#E2E8F0] bg-[#F8FAFC] text-xs font-medium text-[#64748B]">
                    <th className="px-6 py-3 font-medium">Ticket</th>
                    <th className="px-4 py-3 font-medium">
                      Facility &amp; Issue
                    </th>
                    <th className="px-6 py-3 text-right font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] text-sm">
                  {activeMaintenanceItems.map((item) => (
                    <tr
                      key={item.id}
                      className="transition-colors hover:bg-[#F8FAFC]"
                    >
                      <td className="px-6 py-3.5">
                        <p className="font-semibold text-[#0F172A]">
                          {item.requestNumber}
                        </p>
                        <p className="text-xs text-[#64748B]">
                          {formatDateID(item.reportedDate)}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-medium text-[#0F172A]">
                          {item.facilityName}
                          {item.unitCode ? ` · Unit ${item.unitCode}` : " · Umum"}
                        </p>
                        <p className="max-w-md truncate text-xs text-[#64748B]">
                          {item.title}
                        </p>
                      </td>
                      <td className="px-6 py-3.5 text-right">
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