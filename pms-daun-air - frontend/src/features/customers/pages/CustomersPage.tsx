import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Search, UserPlus } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DataTable, type ColumnDef } from "@/components/ui/DataTable";
import { formatDateID } from "@/lib/date";
import { useAuthStore } from "@/stores/auth-store";
import {
  createStaffRequest,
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
import { useCreateCustomer, useCustomers } from "../hooks/useCustomers";
import { CustomerFormDialog } from "../components/CustomerFormDialog";
import type { CustomerItem } from "../types/customer.types";

type CustomerTableRow = CustomerItem & {
  _requestMeta?: {
    variant: "CREATE_PENDING" | "CREATE_REJECTED";
    request: StaffRequestItem;
  };
};

function maskIdentity(
  idNumber: string | null | undefined,
  canViewSensitive: boolean
) {
  if (!idNumber) return "****************";
  if (canViewSensitive) return idNumber;
  if (idNumber.length <= 6) return "******";
  return `${idNumber.slice(0, 4)}********${idNumber.slice(-4)}`;
}

function buildSyntheticCustomerRow(
  req: StaffRequestItem,
  variant: "CREATE_PENDING" | "CREATE_REJECTED"
): CustomerTableRow {
  const p = parseStaffRequestPayload<Record<string, unknown>>(req.payloadJson);
  const ecName = String(p.emergencyContactName ?? "").trim();
  const ecRel = String(p.emergencyContactRelation ?? "Keluarga").trim();
  const ecPhone = String(p.emergencyContactPhone ?? "").trim();

  return {
    id: `sr-${req.id}`,
    customerCode: String(p.customerCode ?? p.code ?? "PENGAJUAN"),
    fullName: String(p.fullName ?? p.name ?? req.summary),
    identityType:
      String(p.identityType ?? "KTP").toUpperCase() === "PASSPORT"
        ? "PASSPORT"
        : "KTP",
    identityNumber: String(p.identityNumber ?? p.idNumber ?? ""),
    phone: String(p.phone ?? p.phoneNumber ?? "-"),
    email: String(p.email ?? ""),
    address: String(p.address ?? "-"),
    emergencyContacts:
      ecName || ecPhone
        ? [
            {
              id: `ec-sr-${req.id}`,
              contactName: ecName || "-",
              relationship: ecRel || "Keluarga",
              phone: ecPhone || "-",
              priority: 1,
            },
          ]
        : [],
    createdAt: req.createdDate,
    _requestMeta: { variant, request: req },
  };
}

export default function CustomersPage() {
  const queryClient = useQueryClient();
  const { data: customers = [], isLoading } = useCustomers();
  const createCustomer = useCreateCustomer();

  const isAdmin = useAuthStore((state) => state.hasRole(["ADMIN"]));
  const user = useAuthStore((state) => state.user);
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  const targetPropertyId =
    !isAdmin && user?.assignedPropertyId
      ? String(user.assignedPropertyId)
      : activePropertyId;

  const {
    isStaff,
    isRequestsLoading,
    pendingCreateRequests,
    rejectedCreateRequests,
    deletingRequest,
    setDeletingRequest,
    confirmDeleteRequest,
    isDeletingRequest,
    deleteError,
    clearDeleteError,
  } = useStaffModuleRequests("CUSTOMER");

  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [requestNotice, setRequestNotice] = useState<string | null>(null);
  const [isSubmittingRequest, setIsSubmittingRequest] = useState(false);

  const mergedCustomers = useMemo<CustomerTableRow[]>(() => {
    if (!isStaff) return customers;
    const pendingRows = pendingCreateRequests.map((req) =>
      buildSyntheticCustomerRow(req, "CREATE_PENDING")
    );
    const rejectedRows = rejectedCreateRequests.map((req) =>
      buildSyntheticCustomerRow(req, "CREATE_REJECTED")
    );
    return [...pendingRows, ...rejectedRows, ...customers];
  }, [isStaff, pendingCreateRequests, rejectedCreateRequests, customers]);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return mergedCustomers;
    return mergedCustomers.filter(
      (c) =>
        (c.fullName?.toLowerCase().includes(q) ?? false) ||
        (c.customerCode?.toLowerCase().includes(q) ?? false) ||
        (c.phone?.includes(q) ?? false) ||
        (c.activeUnitCode?.toLowerCase().includes(q) ?? false)
    );
  }, [mergedCustomers, search]);

  const columns: ColumnDef<CustomerTableRow>[] = [
    {
      key: "name",
      header: "Penghuni & Identitas",
      render: (row) => (
        <div>
          <div className="flex items-center gap-1.5">
            <p className="font-semibold">{row.fullName}</p>
            <Badge variant="outline">{row.customerCode}</Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            {row.identityType}: {maskIdentity(row.identityNumber, isAdmin)}
          </p>
        </div>
      ),
    },
    {
      key: "contact",
      header: "Kontak & Domisili",
      render: (row) => (
        <div>
          <p>{row.phone}</p>
          <p className="max-w-44 truncate text-xs text-muted-foreground">
            {row.address || "-"}
          </p>
        </div>
      ),
    },
    {
      key: "emergency",
      header: "Kontak Darurat",
      render: (row) => {
        const ec = row.emergencyContacts?.[0];
        return ec ? (
          <div className="text-xs">
            <p className="font-medium">
              {ec.contactName} ({ec.relationship})
            </p>
            <p className="text-muted-foreground">{ec.phone}</p>
          </div>
        ) : (
          "-"
        );
      },
    },
    {
      key: "unit",
      header: "Status Hunian",
      render: (row) => {
        if (row._requestMeta) {
          return (
            <div>
              <StatusBadge
                status={
                  row._requestMeta.variant === "CREATE_PENDING"
                    ? "DRAFT"
                    : "REJECTED"
                }
                label={
                  row._requestMeta.variant === "CREATE_PENDING"
                    ? "Pengajuan Baru"
                    : "Pengajuan Ditolak"
                }
              />
              {row.createdAt && (
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Diajukan: {formatDateID(row.createdAt)}
                </p>
              )}
            </div>
          );
        }

        return (
          <div>
            {row.activeUnitCode ? (
              <StatusBadge
                status="OCCUPIED"
                label={`Unit ${row.activeUnitCode}`}
              />
            ) : (
              <StatusBadge status="TERDAFTAR" label="Terdaftar" />
            )}
            {row.createdAt && (
              <p className="mt-1 text-[11px] text-muted-foreground">
                Terdaftar: {formatDateID(row.createdAt)}
              </p>
            )}
          </div>
        );
      },
    },
    ...(isStaff
      ? [
          {
            key: "requestStatus",
            header: "Status Request",
            className: "text-right",
            render: (row: CustomerTableRow) =>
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

  const isSaving = createCustomer.isPending || isSubmittingRequest;
  const activeError = errorMsg || deleteError;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Customers & Emergency Contacts
          </h1>
          <p className="text-sm text-muted-foreground">
            Profil penghuni, validasi identitas, dan daftar kontak darurat
            berprioritas.
          </p>
        </div>

        <Button
          onClick={() => {
            setErrorMsg(null);
            clearDeleteError();
            setRequestNotice(null);
            setDialogOpen(true);
          }}
        >
          <UserPlus className="mr-1.5 h-4 w-4" />
          {isAdmin ? "Tambah Penghuni" : "Ajukan Penghuni"}
        </Button>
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

      <Card>
        <CardContent>
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute top-2 left-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Cari nama, kode customer, HP, unit..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8"
            />
          </div>
        </CardContent>
      </Card>

      <DataTable
        columns={columns}
        data={filteredCustomers}
        keyExtractor={(row) => row.id}
        isLoading={isLoading || isRequestsLoading}
        rowClassName={(row) =>
          row._requestMeta?.variant === "CREATE_PENDING"
            ? "bg-amber-50/40"
            : undefined
        }
        emptyMessage="Belum ada data penghuni terdaftar."
      />

      <CustomerFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onSubmitForm={async (values) => {
          if (isSaving) return;
          try {
            setErrorMsg(null);
            clearDeleteError();
            setRequestNotice(null);

            if (!isAdmin) {
              setIsSubmittingRequest(true);
              await createStaffRequest({
                propertyId: targetPropertyId,
                entityType: "CUSTOMER",
                actionType: "CREATE",
                summary: `Pengajuan penghuni baru ${values.fullName} (${values.customerCode})`,
                payload: {
                  ...values,
                },
              });
              await queryClient.invalidateQueries({
                queryKey: ["staff-requests"],
              });
              setRequestNotice(
                "Pengajuan penghuni baru berhasil dikirim ke Admin (PENDING)."
              );
              return;
            }

            await createCustomer.mutateAsync(values);
          } catch (err) {
            setErrorMsg(
              err instanceof Error ? err.message : "Gagal menyimpan penghuni."
            );
            throw err;
          } finally {
            setIsSubmittingRequest(false);
          }
        }}
        isSubmitting={isSaving}
      />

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
