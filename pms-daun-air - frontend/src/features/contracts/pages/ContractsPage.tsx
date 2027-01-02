import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Ban, FilePlus2, LogIn, LogOut, Trash2 } from "lucide-react";
import { StatusBadge } from "@/components/shared/StatusBadge";
import apiClient from "@/lib/axios";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DataTable, type ColumnDef } from "@/components/ui/DataTable";
import { formatDateID } from "@/lib/date";
import { formatRupiah } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import {
  usePropertiesList,
  useUnits,
} from "@/features/properties/hooks/useProperties";
import { useCustomers } from "@/features/customers/hooks/useCustomers";
import {
  createStaffRequest,
  type StaffRequestEntityType,
  type StaffRequestItem,
} from "@/features/staff-requests/api/staff-request.api";
import {
  DeleteStaffRequestDialog,
  StaffRequestStatusCell,
} from "@/features/staff-requests/components/StaffRequestStatusCell";
import {
  parseStaffRequestPayload,
  useStaffModuleRequests,
} from "@/features/staff-requests/hooks/useStaffModuleRequests";
import {
  useContractMutations,
  useContractsPaginated,
} from "../hooks/useContracts";
import { CheckInDialog } from "../components/CheckInDialog";
import type {
  PropertyItem,
  UnitItem,
} from "@/features/properties/types/property.types";
import type { CustomerItem } from "@/features/customers/types/customer.types";
import type {
  ContractCustomerMember,
  PaymentFrequency,
  RentalContractItem,
} from "../types/contract.types";

const EMPTY_PROPERTIES: PropertyItem[] = [];
const EMPTY_UNITS: UnitItem[] = [];
const EMPTY_CUSTOMERS: CustomerItem[] = [];

const CONTRACT_ENTITY_TYPES: StaffRequestEntityType[] = ["CONTRACT"];
const STAY_ENTITY_TYPES: StaffRequestEntityType[] = [
  "STAY_CHECKIN",
  "STAY_CHECKOUT",
];

type ContractTableRow = RentalContractItem & {
  _requestMeta?: {
    variant: "CREATE_PENDING" | "CREATE_REJECTED" | "TARGET_PENDING";
    request: StaffRequestItem;
  };
};

function getFrequencySuffix(freq?: string): string {
  switch ((freq ?? "").toUpperCase()) {
    case "DAILY":
      return "/hari";
    case "YEARLY":
      return "/thn";
    default:
      return "/bln";
  }
}

function buildSyntheticContractRow(
  req: StaffRequestItem,
  variant: "CREATE_PENDING" | "CREATE_REJECTED",
  units: UnitItem[],
  customers: CustomerItem[]
): ContractTableRow {
  const p = parseStaffRequestPayload<Record<string, unknown>>(req.payloadJson);
  const unitId = String(p.unitId ?? "");
  const matchedUnit = units.find((u) => u.id === unitId);
  const summaryUnitMatch = req.summary.match(/Unit\s+([^\s(]+)/i);
  const unitCode =
    matchedUnit?.unitCode ?? summaryUnitMatch?.[1] ?? (unitId || "-");

  const rawOccupants = Array.isArray(p.occupants) ? p.occupants : [];
  let members: ContractCustomerMember[] = [];
  if (rawOccupants.length > 0) {
    members = rawOccupants.map((item, idx) => {
      const occ =
        item && typeof item === "object"
          ? (item as Record<string, unknown>)
          : {};
      const cid = String(occ.customerId ?? "");
      const matchedCust = cid ? customers.find((c) => c.id === cid) : undefined;
      return {
        customerId: cid || `new-${req.id}-${idx}`,
        customerName:
          String(occ.fullName ?? "").trim() ||
          matchedCust?.fullName ||
          `Penghuni ${idx + 1}`,
        isPrimary: Boolean(occ.isPrimary ?? idx === 0),
      };
    });
  } else if (p.primaryCustomerId) {
    const primaryId = String(p.primaryCustomerId);
    const found = customers.find((c) => c.id === primaryId);
    members = [
      {
        customerId: primaryId,
        customerName: found?.fullName ?? "Penghuni Utama",
        isPrimary: true,
      },
    ];
  }

  const rawFreq = String(p.paymentFrequency ?? "MONTHLY").toUpperCase();
  const paymentFrequency: PaymentFrequency =
    rawFreq === "DAILY" || rawFreq === "YEARLY" ? rawFreq : "MONTHLY";

  return {
    id: `sr-${req.id}`,
    contractNumber:
      variant === "CREATE_PENDING" ? "PENGAJUAN KONTRAK" : "PENGAJUAN DITOLAK",
    propertyId: req.propertyId,
    unitId,
    unitCode,
    members,
    startDate: String(p.startDate ?? ""),
    endDate: String(p.endDate ?? ""),
    monthlyRent: Number(p.monthlyRent ?? p.rentAmount ?? 0),
    depositAmount: Number(p.depositAmount ?? 0),
    paymentFrequency,
    contractStatus: "ACTIVE",
    _requestMeta: { variant, request: req },
  };
}

export default function ContractsPage() {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const isStaysView = searchParams.get("tab")?.toUpperCase() === "STAYS";

  const user = useAuthStore((state) => state.user);
  const isStaff = useAuthStore((state) => state.isStaff());
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  const assignedPropertyId = user?.assignedPropertyId
    ? String(user.assignedPropertyId)
    : activePropertyId;

  const {
    requests: staffRequests,
    isRequestsLoading,
    pendingCreateRequests,
    rejectedCreateRequests,
    deletingRequest,
    setDeletingRequest,
    confirmDeleteRequest,
    isDeletingRequest,
    deleteError,
    clearDeleteError,
  } = useStaffModuleRequests(
    isStaysView ? STAY_ENTITY_TYPES : CONTRACT_ENTITY_TYPES
  );

  const {
    data: rawProperties = EMPTY_PROPERTIES,
    isLoading: isPropertiesLoading,
  } = usePropertiesList();

  const assignedPropertyName = user?.assignedPropertyName ?? null;
  const properties = useMemo(() => {
    if (!isStaff) return rawProperties;
    const matched = rawProperties.filter((p) => p.id === assignedPropertyId);
    if (matched.length > 0) return matched;
    return [
      {
        id: assignedPropertyId,
        name: assignedPropertyName || `Property #${assignedPropertyId}`,
      } as PropertyItem,
    ];
  }, [isStaff, rawProperties, assignedPropertyId, assignedPropertyName]);

  const { data: customers = EMPTY_CUSTOMERS } = useCustomers();
  const {
    createContractMutation,
    checkInStayMutation,
    checkOutStayMutation,
    terminateContractMutation,
  } = useContractMutations();

  const [propertyFilter, setPropertyFilter] = useState<string>("ALL");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const { data: contractPage, isLoading: isContractsLoading } =
    useContractsPaginated({
      propertyId: isStaff ? assignedPropertyId : propertyFilter,
      page,
      limit,
    });
  const filteredContracts = useMemo(
    () => contractPage?.items ?? [],
    [contractPage]
  );

  const isLoading = (!isStaff && isPropertiesLoading) || isContractsLoading;

  const propertyMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of properties) {
      map[p.id] = p.name;
    }
    if (isStaff && assignedPropertyName) {
      map[assignedPropertyId] = assignedPropertyName;
    }
    return map;
  }, [properties, isStaff, assignedPropertyId, assignedPropertyName]);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [modalPropertyId, setModalPropertyId] = useState<string>("");
  const [terminatingContract, setTerminatingContract] =
    useState<RentalContractItem | null>(null);
  const [deletingContract, setDeletingContract] =
    useState<RentalContractItem | null>(null);

  const deleteContractMutation = useMutation({
    mutationFn: async (contractId: string) => {
      await apiClient.delete(`/contracts/${contractId}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["contracts"] });
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["units"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["trash-dependencies"] });
    },
  });

  const [stayModal, setStayModal] = useState<{
    mode: "CHECK_IN" | "CHECK_OUT";
    contract: RentalContractItem;
  } | null>(null);
  const [stayDate, setStayDate] = useState("");
  const [stayCustomerId, setStayCustomerId] = useState("");
  const [stayError, setStayError] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [requestNotice, setRequestNotice] = useState<string | null>(null);
  const [isSubmittingRequest, setIsSubmittingRequest] = useState(false);

  const resolvedModalPropertyId = isStaff
    ? assignedPropertyId
    : modalPropertyId || properties[0]?.id || activePropertyId;
  const { data: modalUnits = EMPTY_UNITS } = useUnits(resolvedModalPropertyId);

  const availableUnits = useMemo(
    () => modalUnits.filter((u) => u.status === "AVAILABLE"),
    [modalUnits]
  );

  const displayRows = useMemo<ContractTableRow[]>(() => {
    if (!isStaff) return filteredContracts;

    if (!isStaysView) {
      const pendingRows =
        page === 1
          ? pendingCreateRequests.map((req) =>
            buildSyntheticContractRow(
              req,
              "CREATE_PENDING",
              modalUnits,
              customers
            )
          )
          : [];
      const rejectedRows =
        page === 1
          ? rejectedCreateRequests.map((req) =>
            buildSyntheticContractRow(
              req,
              "CREATE_REJECTED",
              modalUnits,
              customers
            )
          )
          : [];
      return [...pendingRows, ...rejectedRows, ...filteredContracts];
    }

    const pendingStayReqs = staffRequests.filter(
      (r) =>
        r.status === "PENDING" &&
        (r.entityType === "STAY_CHECKIN" || r.entityType === "STAY_CHECKOUT")
    );

    return filteredContracts.map((contract) => {
      const matched = pendingStayReqs.find((r) => {
        const p = parseStaffRequestPayload<Record<string, unknown>>(
          r.payloadJson
        );
        if (r.entityType === "STAY_CHECKIN") {
          return (
            String(r.targetEntityId ?? "") === contract.id ||
            String(p.contractId ?? "") === contract.id
          );
        }
        if (r.entityType === "STAY_CHECKOUT") {
          const stayId = contract.stay?.id ? String(contract.stay.id) : "";
          return (
            (stayId !== "" &&
              (String(r.targetEntityId ?? "") === stayId ||
                String(p.stayId ?? "") === stayId)) ||
            String(r.targetEntityId ?? "") === contract.id
          );
        }
        return false;
      });

      if (!matched) return contract;
      return {
        ...contract,
        _requestMeta: {
          variant: "TARGET_PENDING",
          request: matched,
        },
      };
    });
  }, [
    isStaff,
    isStaysView,
    page,
    filteredContracts,
    pendingCreateRequests,
    rejectedCreateRequests,
    staffRequests,
    modalUnits,
    customers,
  ]);

  const handleOpenCreateContract = () => {
    setErrorBanner(null);
    clearDeleteError();
    setRequestNotice(null);
    const defaultPropId = isStaff
      ? assignedPropertyId
      : propertyFilter !== "ALL"
        ? propertyFilter
        : properties.some((p) => p.id === activePropertyId)
          ? activePropertyId
          : (properties[0]?.id ?? "");
    setModalPropertyId(defaultPropId);
    setDialogOpen(true);
  };

  const openStayModal = (
    mode: "CHECK_IN" | "CHECK_OUT",
    contract: RentalContractItem
  ) => {
    const today = new Date().toISOString().slice(0, 10);
    const primaryMember =
      contract.members.find((m) => m.isPrimary) ?? contract.members[0];
    setErrorBanner(null);
    clearDeleteError();
    setRequestNotice(null);
    setStayError(null);
    setStayCustomerId(
      mode === "CHECK_IN" ? (primaryMember?.customerId ?? "") : ""
    );
    setStayDate(
      mode === "CHECK_IN"
        ? contract.startDate || today
        : contract.stay?.checkInDate && contract.stay.checkInDate > today
          ? contract.stay.checkInDate
          : today
    );
    setStayModal({ mode, contract });
  };

  const closeStayModal = () => {
    setStayModal(null);
    setStayDate("");
    setStayCustomerId("");
    setStayError(null);
  };

  const isStayPending =
    checkInStayMutation.isPending ||
    checkOutStayMutation.isPending ||
    isSubmittingRequest;

  const handleStaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stayModal || !stayDate || isStayPending) return;

    try {
      setErrorBanner(null);
      clearDeleteError();
      setRequestNotice(null);
      setStayError(null);

      if (isStaff) {
        setIsSubmittingRequest(true);
        if (stayModal.mode === "CHECK_IN") {
          if (!stayCustomerId) {
            throw new Error("Pilih penghuni yang melakukan Check-In.");
          }
          await createStaffRequest({
            propertyId: stayModal.contract.propertyId,
            entityType: "STAY_CHECKIN",
            actionType: "CREATE",
            targetEntityId: stayModal.contract.id,
            summary: `Pengajuan Check-In ${stayModal.contract.contractNumber} (${formatDateID(stayDate)})`,
            payload: {
              contractId: stayModal.contract.id,
              customerId: stayCustomerId,
              checkInDate: stayDate,
            },
          });
        } else {
          const stayId = stayModal.contract.stay?.id;
          if (!stayId) {
            throw new Error("Data masa inap (Stay ID) tidak ditemukan.");
          }
          await createStaffRequest({
            propertyId: stayModal.contract.propertyId,
            entityType: "STAY_CHECKOUT",
            actionType: "UPDATE",
            targetEntityId: stayId,
            summary: `Pengajuan Check-Out ${stayModal.contract.contractNumber} (${formatDateID(stayDate)})`,
            payload: {
              stayId,
              checkOutDate: stayDate,
            },
          });
        }
        await queryClient.invalidateQueries({ queryKey: ["staff-requests"] });
        setRequestNotice(
          "Pengajuan Check-In/Check-Out berhasil dikirim ke Admin (PENDING)."
        );
        closeStayModal();
        return;
      }

      if (stayModal.mode === "CHECK_IN") {
        if (!stayCustomerId) {
          throw new Error("Pilih penghuni yang melakukan Check-In.");
        }
        await checkInStayMutation.mutateAsync({
          contractId: stayModal.contract.id,
          customerId: stayCustomerId,
          checkInDate: stayDate,
        });
      } else {
        const stayId = stayModal.contract.stay?.id;
        if (!stayId) {
          throw new Error("Data masa inap (Stay ID) tidak ditemukan.");
        }
        await checkOutStayMutation.mutateAsync({
          stayId,
          checkOutDate: stayDate,
        });
      }
      closeStayModal();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Gagal memproses perubahan masa inap.";
      setStayError(msg);
      setErrorBanner(msg);
    } finally {
      setIsSubmittingRequest(false);
    }
  };

  const columns: ColumnDef<ContractTableRow>[] = [
    {
      key: "contractNumber",
      header: "Kontrak & Kamar",
      render: (row) => (
        <div>
          <p className="font-semibold">{row.contractNumber}</p>
          <p className="text-xs text-muted-foreground">
            Unit {row.unitCode} ·{" "}
            {propertyMap[row.propertyId] ?? `Property #${row.propertyId}`}
          </p>
        </div>
      ),
    },
    {
      key: "members",
      header: "Penghuni Terikat",
      render: (row) => (
        <div className="space-y-0.5">
          {(row.members ?? []).map((m) => (
            <p
              key={`${m.customerId}-${m.isPrimary ? "p" : "s"}`}
              className="text-xs"
            >
              <span className="font-medium">{m.customerName}</span>{" "}
              <span className="text-muted-foreground">
                ({m.isPrimary ? "Primary" : "Tambahan"})
              </span>
            </p>
          ))}
        </div>
      ),
    },
    {
      key: "period",
      header: "Periode Kontrak",
      render: (row) => (
        <div>
          <p className="text-xs">
            {formatDateID(row.startDate)} s/d {formatDateID(row.endDate)}
          </p>
          <p className="text-xs font-semibold">
            {formatRupiah(row.monthlyRent)}
            {getFrequencySuffix(row.paymentFrequency)}
          </p>
        </div>
      ),
    },
    {
      key: "stay",
      header: "Masa Inap (Stay)",
      render: (row) => {
        if (row._requestMeta?.variant === "CREATE_PENDING") {
          return (
            <span className="text-xs text-amber-700">
              Menunggu persetujuan kontrak
            </span>
          );
        }
        if (row._requestMeta?.variant === "CREATE_REJECTED") {
          return (
            <span className="text-xs text-red-600">
              Pengajuan kontrak ditolak
            </span>
          );
        }

        const pendingStayNote =
          row._requestMeta?.variant === "TARGET_PENDING" ? (
            <p className="mt-1 text-[11px] font-medium text-amber-700">
              Pengajuan{" "}
              {row._requestMeta.request.entityType === "STAY_CHECKIN"
                ? "Check-In"
                : "Check-Out"}{" "}
              menunggu Admin
            </p>
          ) : null;

        if (!row.stay) {
          return (
            <div>
              <StatusBadge status="NOT_CHECKED_IN" label="Belum Check-In" />
              {pendingStayNote}
            </div>
          );
        }
        return row.stay.stayStatus === "ACTIVE" ? (
          <div>
            <StatusBadge status="STAY_ACTIVE" label="Stay Active" />
            <p className="mt-1 text-[11px] text-muted-foreground">
              Masuk: {formatDateID(row.stay.checkInDate)}
            </p>
            {pendingStayNote}
          </div>
        ) : (
          <div>
            <StatusBadge status="CHECKED_OUT" label="Checked Out" />
            <p className="mt-1 text-[11px] text-muted-foreground">
              Keluar: {formatDateID(row.stay.checkOutDate)}
            </p>
            {pendingStayNote}
          </div>
        );
      },
    },
    ...(isStaysView
      ? [
        {
          key: "actions",
          header: "Aksi Stay",
          className: "text-right",
          render: (row: ContractTableRow) => {
            if (row._requestMeta?.variant === "TARGET_PENDING") {
              return (
                <Button size="sm" variant="outline" disabled>
                  Menunggu Review
                </Button>
              );
            }
            if (row.contractStatus === "TERMINATED") {
              return (
                <StatusBadge status="TERMINATED" label="Terminated" />
              );
            }
            if (!row.stay) {
              return (
                <Button
                  size="sm"
                  onClick={() => openStayModal("CHECK_IN", row)}
                  disabled={isStayPending}
                >
                  <LogIn className="mr-1.5 h-3.5 w-3.5" />
                  Check-In
                </Button>
              );
            }
            if (row.stay.stayStatus === "ACTIVE") {
              return (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openStayModal("CHECK_OUT", row)}
                  disabled={isStayPending}
                >
                  <LogOut className="mr-1.5 h-3.5 w-3.5" />
                  Check-Out
                </Button>
              );
            }
            return (
              <span className="text-xs text-muted-foreground">
                Kontrak Tersimpan
              </span>
            );
          },
        },
      ]
      : !isStaff
        ? [
          {
            key: "contractActions",
            header: "Status & Aksi",
            className: "text-right",
            render: (row: ContractTableRow) => (
              <div className="flex flex-wrap items-center justify-end gap-2">
                <StatusBadge status={row.contractStatus} />
                {row.contractStatus === "ACTIVE" && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    disabled={terminateContractMutation.isPending}
                    onClick={() => {
                      setErrorBanner(null);
                      setRequestNotice(null);
                      setTerminatingContract(row);
                    }}
                  >
                    <Ban className="mr-1.5 h-3.5 w-3.5" />
                    Terminate
                  </Button>
                )}
                {row.contractStatus !== "ACTIVE" &&
                  row.stay?.stayStatus !== "ACTIVE" && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                      disabled={deleteContractMutation.isPending}
                      onClick={() => {
                        setErrorBanner(null);
                        setRequestNotice(null);
                        setDeletingContract(row);
                      }}
                    >
                      <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                      Hapus
                    </Button>
                  )}
              </div>
            ),
          },
        ]
        : []),
    ...(isStaff
      ? [
        {
          key: "requestStatus",
          header: "Status Request",
          className: "text-right",
          render: (row: ContractTableRow) =>
            row._requestMeta ? (
              <StaffRequestStatusCell
                variant={row._requestMeta.variant}
                request={row._requestMeta.request}
                onDelete={(req) => {
                  clearDeleteError();
                  setDeletingRequest(req);
                }}
                isDeleting={isDeletingRequest}
              />
            ) : (
              <StaffRequestStatusCell variant="APPROVED" />
            ),
        },
      ]
      : []),
  ];

  const activeError = errorBanner || deleteError;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {isStaysView ? "Check-in / Check-out" : "Rental Contracts"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {isStaysView
              ? "Pencatatan tanggal masuk (Check-In) dan keluar (Check-Out) penghuni."
              : "Penerbitan kontrak sewa dan pengelolaan penghuni terikat."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!isStaff && (
            <select
              aria-label="Filter properti"
              value={propertyFilter}
              onChange={(e) => {
                setPropertyFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-lg border border-input bg-background px-3 text-sm"
            >
              <option value="ALL">Semua Properti</option>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}

          {!isStaysView && (
            <Button onClick={handleOpenCreateContract}>
              <FilePlus2 className="mr-1.5 h-4 w-4" />
              {isStaff ? "Ajukan Kontrak" : "Terbitkan Kontrak"}
            </Button>
          )}
        </div>
      </div>

      {activeError && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {activeError}
        </div>
      )}

      {requestNotice && (
        <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {requestNotice}
        </div>
      )}

      <DataTable
        columns={columns}
        data={displayRows}
        keyExtractor={(row) => row.id}
        isLoading={isLoading || isRequestsLoading}
        rowClassName={(row) =>
          row._requestMeta?.variant === "CREATE_PENDING" ||
            row._requestMeta?.variant === "TARGET_PENDING"
            ? "bg-amber-50/40"
            : undefined
        }
        emptyMessage={
          isStaysView
            ? "Belum ada data masa inap (Check-In / Check-Out) tercatat."
            : "Belum ada kontrak sewa terdaftar."
        }
        pagination={{
          page: contractPage?.page ?? page,
          limit: contractPage?.limit ?? limit,
          total: contractPage?.total ?? filteredContracts.length,
          onPageChange: setPage,
          onLimitChange: (nextLimit) => {
            setLimit(nextLimit);
            setPage(1);
          },
        }}
      />

      <CheckInDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        properties={properties}
        selectedPropertyId={resolvedModalPropertyId}
        onPropertyChange={setModalPropertyId}
        availableUnits={availableUnits}
        customers={customers}
        onSubmitContract={async (values) => {
          if (createContractMutation.isPending || isSubmittingRequest) return;
          try {
            setErrorBanner(null);
            clearDeleteError();
            setRequestNotice(null);

            if (isStaff) {
              setIsSubmittingRequest(true);
              const unitCode =
                availableUnits.find((u) => u.id === values.unitId)?.unitCode ??
                values.unitId;
              await createStaffRequest({
                propertyId: resolvedModalPropertyId,
                entityType: "CONTRACT",
                actionType: "CREATE",
                summary: `Pengajuan kontrak baru Unit ${unitCode} (${formatDateID(values.startDate)} s/d ${formatDateID(values.endDate)})`,
                payload: {
                  propertyId: resolvedModalPropertyId,
                  ...values,
                },
              });
              await queryClient.invalidateQueries({
                queryKey: ["staff-requests"],
              });
              setRequestNotice(
                "Pengajuan kontrak berhasil dikirim ke Admin (PENDING)."
              );
              return;
            }

            await createContractMutation.mutateAsync({
              propertyId: resolvedModalPropertyId,
              ...values,
            });
          } catch (err) {
            setErrorBanner(
              err instanceof Error ? err.message : "Gagal menerbitkan kontrak."
            );
            throw err;
          } finally {
            setIsSubmittingRequest(false);
          }
        }}
        isSubmitting={createContractMutation.isPending || isSubmittingRequest}
      />

      <Dialog
        open={Boolean(stayModal)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !isStayPending) closeStayModal();
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {stayModal?.mode === "CHECK_IN"
                ? `Check-In — ${stayModal.contract.contractNumber}`
                : `Check-Out — ${stayModal?.contract.contractNumber}`}
            </DialogTitle>
            <DialogDescription>
              {stayModal?.mode === "CHECK_IN"
                ? `Catat tanggal masuk penghuni untuk Unit ${stayModal.contract.unitCode}.`
                : `Tanggal masuk: ${formatDateID(stayModal?.contract.stay?.checkInDate)}. Tanggal keluar wajib sama atau setelah tanggal masuk.`}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleStaySubmit} className="space-y-4">
            {stayError && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {stayError}
              </div>
            )}

            {stayModal?.mode === "CHECK_IN" && (
              <div className="space-y-1.5">
                <Label htmlFor="stayCustomerSelect">Penghuni Check-In</Label>
                <select
                  id="stayCustomerSelect"
                  value={stayCustomerId}
                  onChange={(e) => setStayCustomerId(e.target.value)}
                  className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring"
                  required
                >
                  <option value="">-- Pilih Penghuni Kontrak --</option>
                  {(stayModal.contract.members ?? []).map((member) => (
                    <option key={member.customerId} value={member.customerId}>
                      {member.customerName} (
                      {member.isPrimary ? "Primary" : "Tambahan"})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="stayDateInput">
                {stayModal?.mode === "CHECK_IN"
                  ? "Tanggal Masuk (Check-In)"
                  : "Tanggal Keluar (Check-Out)"}
              </Label>
              <Input
                id="stayDateInput"
                type="date"
                value={stayDate}
                onChange={(e) => setStayDate(e.target.value)}
                required
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={closeStayModal}
                disabled={isStayPending}
              >
                Batal
              </Button>
              <Button type="submit" disabled={isStayPending}>
                {isStayPending
                  ? "Memproses..."
                  : stayModal?.mode === "CHECK_IN"
                    ? isStaff
                      ? "Ajukan Check-In"
                      : "Konfirmasi Check-In"
                    : isStaff
                      ? "Ajukan Check-Out"
                      : "Konfirmasi Check-Out"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(terminatingContract)}
        onOpenChange={(open) => {
          if (!open && !terminateContractMutation.isPending) {
            setTerminatingContract(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Akhiri Kontrak {terminatingContract?.contractNumber}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Kontrak untuk Unit {terminatingContract?.unitCode} akan ditandai{" "}
              <strong>TERMINATED</strong>, masa inap aktif akan otomatis
              di-check-out, dan status kamar kembali <strong>AVAILABLE</strong>.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={terminateContractMutation.isPending}>
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={terminateContractMutation.isPending}
              onClick={async () => {
                if (!terminatingContract || terminateContractMutation.isPending)
                  return;
                try {
                  setErrorBanner(null);
                  await terminateContractMutation.mutateAsync(
                    terminatingContract.id
                  );
                  setTerminatingContract(null);
                } catch (err) {
                  setErrorBanner(
                    err instanceof Error
                      ? err.message
                      : "Gagal mengakhiri kontrak."
                  );
                  setTerminatingContract(null);
                }
              }}
            >
              {terminateContractMutation.isPending
                ? "Memproses..."
                : "Ya, Terminate Kontrak"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={Boolean(deletingContract)}
        onOpenChange={(open) => {
          if (!open && !deleteContractMutation.isPending) {
            setDeletingContract(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Hapus Permanen Kontrak {deletingContract?.contractNumber}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Tindakan ini tidak dapat dibatalkan. Riwayat kontrak{" "}
              <strong>{deletingContract?.contractNumber}</strong> beserta data
              masa inap (Stay) dan tagihan terkait akan dihapus permanen dari
              database.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteContractMutation.isPending}>
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleteContractMutation.isPending}
              onClick={async () => {
                if (!deletingContract || deleteContractMutation.isPending)
                  return;
                const target = deletingContract;
                try {
                  setErrorBanner(null);
                  await deleteContractMutation.mutateAsync(target.id);
                  setRequestNotice(
                    `Kontrak ${target.contractNumber} berhasil dihapus secara permanen.`
                  );
                  setDeletingContract(null);
                } catch (err) {
                  setErrorBanner(
                    err instanceof Error
                      ? err.message
                      : "Gagal menghapus kontrak."
                  );
                  setDeletingContract(null);
                }
              }}
            >
              {deleteContractMutation.isPending
                ? "Menghapus..."
                : "Ya, Hapus Permanen"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <DeleteStaffRequestDialog
        request={deletingRequest}
        isDeleting={isDeletingRequest}
        onOpenChange={(open) => {
          if (!open) setDeletingRequest(null);
        }}
        onConfirm={confirmDeleteRequest}
      />
    </div>
  );
}