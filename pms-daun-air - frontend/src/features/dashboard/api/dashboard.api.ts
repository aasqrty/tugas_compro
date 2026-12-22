import apiClient, { unwrapApiData, unwrapApiList } from "@/lib/axios";
import type { ApiSuccess } from "@/types/api";
import {
  fetchProperties,
  fetchUnitsByProperty,
} from "@/features/properties/api/property.api";
import { fetchContractsByProperty } from "@/features/contracts/api/contract.api";
import { fetchInvoicesByProperty } from "@/features/invoices/api/invoice.api";
import { fetchComplaintsByProperty } from "@/features/complaints/api/complaint.api";
import { fetchMaintenanceByProperty } from "@/features/maintenance/api/maintenance.api";
import type {
  DashboardSummaryResponse,
  OpenComplaintItem,
  RecentInvoiceItem,
} from "../types/dashboard.types";

export async function fetchDashboardSummary(
  propertyId?: string
): Promise<DashboardSummaryResponse> {
  const normalizedPropertyId =
    propertyId && propertyId !== "ALL" ? propertyId : undefined;

  if (import.meta.env.VITE_USE_MOCK === "true") {
    const properties = await fetchProperties();
    const targetIds = normalizedPropertyId
      ? [normalizedPropertyId]
      : properties.map((p) => p.id);

    const [
      unitsList,
      contractsList,
      invoicesList,
      complaintsList,
      maintenanceList,
    ] = await Promise.all([
      Promise.all(targetIds.map((id) => fetchUnitsByProperty(id))),
      Promise.all(targetIds.map((id) => fetchContractsByProperty(id))),
      Promise.all(targetIds.map((id) => fetchInvoicesByProperty(id))),
      Promise.all(targetIds.map((id) => fetchComplaintsByProperty(id))),
      Promise.all(targetIds.map((id) => fetchMaintenanceByProperty(id))),
    ]);

    const units = unitsList.flat();
    const contracts = contractsList.flat();
    const invoices = invoicesList.flat();
    const complaints = complaintsList.flat();
    const maintenance = maintenanceList.flat();

    const property = normalizedPropertyId
      ? properties.find((p) => p.id === normalizedPropertyId)
      : undefined;

    const totalUnits = units.length;
    const occupiedUnits = units.filter((u) => u.status === "OCCUPIED").length;
    const availableUnits = units.filter((u) => u.status === "AVAILABLE").length;
    const maintenanceUnits = units.filter(
      (u) => u.status === "MAINTENANCE"
    ).length;
    const occupancyRate =
      totalUnits > 0
        ? Number(((occupiedUnits / totalUnits) * 100).toFixed(1))
        : 0;

    const now = Date.now();
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    const activeContractsList = contracts.filter(
      (c) => c.contractStatus === "ACTIVE"
    );
    const expiringSoonContracts = activeContractsList.filter((c) => {
      const endMs = new Date(c.endDate).getTime();
      return (
        Number.isFinite(endMs) && endMs >= now && endMs - now <= thirtyDaysMs
      );
    }).length;

    const issuedInvoices = invoices.filter((i) => i.status === "ISSUED");
    const draftInvoices = invoices.filter((i) => i.status === "DRAFT");
    const issuedInvoicesAmount = issuedInvoices.reduce(
      (sum, inv) =>
        sum + (Number.isFinite(inv.totalAmount) ? inv.totalAmount : 0),
      0
    );

    const activeComplaints = complaints.filter((c) => c.status !== "RESOLVED");
    const pendingMaintenanceCount = maintenance.filter(
      (m) => m.status !== "RESOLVED"
    ).length;

    const recentInvoices: RecentInvoiceItem[] = invoices
      .slice(0, 5)
      .map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        customerName: inv.customerName,
        unitNumber: inv.unitCode,
        dueDate: inv.dueDate,
        amount: inv.totalAmount,
        status: inv.status,
      }));

    const openComplaints: OpenComplaintItem[] = activeComplaints.map((cmp) => ({
      id: cmp.id,
      ticketNumber: cmp.ticketNumber,
      unitNumber: cmp.unitCode,
      title: cmp.description,
      severity: cmp.severity,
      status: cmp.status === "IN_PROGRESS" ? "IN_PROGRESS" : "OPEN",
      createdAt: cmp.createdAt,
    }));

    return {
      propertyId: normalizedPropertyId ?? "ALL",
      propertyName: normalizedPropertyId
        ? (property?.name ?? "Properti Aktif")
        : "Semua Properti",
      kpi: {
        totalUnits,
        occupiedUnits,
        availableUnits,
        maintenanceUnits,
        occupancyRate,
        activeContracts: activeContractsList.length,
        expiringSoonContracts,
        issuedInvoicesAmount,
        draftInvoicesCount: draftInvoices.length,
        issuedInvoicesCount: issuedInvoices.length,
        openComplaintsCount: activeComplaints.length,
        pendingMaintenanceCount,
      },
      recentInvoices,
      openComplaints,
    };
  }

  const response = await apiClient.get<
    ApiSuccess<Partial<DashboardSummaryResponse>>
  >(
    "/dashboard/summary",
    normalizedPropertyId ? { params: { propertyId: normalizedPropertyId } } : undefined
  );
  const raw = unwrapApiData(
    response,
    "Respons ringkasan dashboard dari server tidak valid."
  );

  return {
    propertyId: raw?.propertyId ?? normalizedPropertyId ?? "ALL",
    propertyName:
      raw?.propertyName ??
      (normalizedPropertyId ? "Properti Aktif" : "Semua Properti"),
    kpi: {
      totalUnits: raw?.kpi?.totalUnits ?? 0,
      occupiedUnits: raw?.kpi?.occupiedUnits ?? 0,
      availableUnits: raw?.kpi?.availableUnits ?? 0,
      maintenanceUnits: raw?.kpi?.maintenanceUnits ?? 0,
      occupancyRate: raw?.kpi?.occupancyRate ?? 0,
      activeContracts: raw?.kpi?.activeContracts ?? 0,
      expiringSoonContracts: raw?.kpi?.expiringSoonContracts ?? 0,
      issuedInvoicesAmount: raw?.kpi?.issuedInvoicesAmount ?? 0,
      draftInvoicesCount: raw?.kpi?.draftInvoicesCount ?? 0,
      issuedInvoicesCount: raw?.kpi?.issuedInvoicesCount ?? 0,
      openComplaintsCount: raw?.kpi?.openComplaintsCount ?? 0,
      pendingMaintenanceCount: raw?.kpi?.pendingMaintenanceCount ?? 0,
    },
    recentInvoices: unwrapApiList<RecentInvoiceItem>(raw?.recentInvoices),
    openComplaints: unwrapApiList<OpenComplaintItem>(raw?.openComplaints),
  };
}