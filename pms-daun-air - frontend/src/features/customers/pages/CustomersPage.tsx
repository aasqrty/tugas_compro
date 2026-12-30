import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Pencil, PhoneCall, Search, Trash2, UserPlus } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/shared/StatusBadge";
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
import {
  useAddCustomerContact,
  useCreateCustomer,
  useCustomersPaginated,
  useDeleteCustomer,
  useUpdateCustomer,
} from "../hooks/useCustomers";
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

  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const { data: customerPage, isLoading } = useCustomersPaginated({
    page,
    limit,
    search,
  });
  const customers = useMemo(() => customerPage?.items ?? [], [customerPage]);

  const createCustomer = useCreateCustomer();
  const updateCustomer = useUpdateCustomer();
  const deleteCustomer = useDeleteCustomer();
  const addContact = useAddCustomerContact();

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

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<CustomerItem | null>(
    null
  );
  const [deletingCustomer, setDeletingCustomer] = useState<CustomerItem | null>(
    null
  );

  const [contactCustomer, setContactCustomer] = useState<CustomerItem | null>(
    null
  );
  const [newContactName, setNewContactName] = useState("");
  const [newContactRelation, setNewContactRelation] = useState("Orang Tua");
  const [newContactPhone, setNewContactPhone] = useState("");
  const [newContactPriority, setNewContactPriority] = useState("1");
  const [contactError, setContactError] = useState<string | null>(null);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [requestNotice, setRequestNotice] = useState<string | null>(null);
  const [isSubmittingRequest, setIsSubmittingRequest] = useState(false);

  const activeContactCustomer = contactCustomer
    ? customers.find((c) => c.id === contactCustomer.id) ?? contactCustomer
    : null;

  const displayCustomers = useMemo<CustomerTableRow[]>(() => {
    if (!isStaff) return customers;
    const q = search.trim().toLowerCase();
    const matchSynthetic = (c: CustomerTableRow) =>
      !q ||
      c.fullName.toLowerCase().includes(q) ||
      c.customerCode.toLowerCase().includes(q) ||
      c.phone.includes(q);

    const pendingRows =
      page === 1
        ? pendingCreateRequests
            .map((req) => buildSyntheticCustomerRow(req, "CREATE_PENDING"))
            .filter(matchSynthetic)
        : [];
    const rejectedRows =
      page === 1
        ? rejectedCreateRequests
            .map((req) => buildSyntheticCustomerRow(req, "CREATE_REJECTED"))
            .filter(matchSynthetic)
        : [];
    return [...pendingRows, ...rejectedRows, ...customers];
  }, [
    isStaff,
    page,
    search,
    pendingCreateRequests,
    rejectedCreateRequests,
    customers,
  ]);

  const handleCloseContactModal = (nextOpen: boolean) => {
    if (!nextOpen && !addContact.isPending) {
      setContactCustomer(null);
      setNewContactName("");
      setNewContactRelation("Orang Tua");
      setNewContactPhone("");
      setNewContactPriority("1");
      setContactError(null);
    }
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeContactCustomer || addContact.isPending) return;
    const cleanName = newContactName.trim();
    const cleanRel = newContactRelation.trim() || "Keluarga";
    const cleanPhone = newContactPhone.trim();
    const parsedPrio = Math.max(1, Number(newContactPriority) || 1);

    if (cleanName.length < 2 || cleanPhone.length < 8) {
      setContactError("Nama kontak dan nomor telepon darurat wajib diisi.");
      return;
    }

    try {
      setErrorMsg(null);
      setContactError(null);
      await addContact.mutateAsync({
        customerId: activeContactCustomer.id,
        payload: {
          contactName: cleanName,
          relationship: cleanRel,
          phone: cleanPhone,
          priority: parsedPrio,
        },
      });
      setNewContactName("");
      setNewContactPhone("");
      setNewContactPriority(
        String((activeContactCustomer.emergencyContacts?.length ?? 1) + 1)
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Gagal menambahkan kontak darurat.";
      setContactError(msg);
      setErrorMsg(msg);
    }
  };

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
        const list = row.emergencyContacts ?? [];
        const ec = list[0];
        return ec ? (
          <div className="text-xs">
            <p className="font-medium">
              {ec.contactName} ({ec.relationship})
            </p>
            <p className="text-muted-foreground">
              {ec.phone}
              {list.length > 1 ? ` (+${list.length - 1} lainnya)` : ""}
            </p>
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
    ...(isAdmin
      ? [
          {
            key: "actions",
            header: "Aksi",
            className: "text-right",
            render: (row: CustomerTableRow) => (
              <div className="flex flex-wrap justify-end gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setErrorMsg(null);
                    setEditingCustomer(row);
                    setDialogOpen(true);
                  }}
                >
                  <Pencil className="mr-1 h-3.5 w-3.5" />
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setErrorMsg(null);
                    setContactError(null);
                    setContactCustomer(row);
                    setNewContactPriority(
                      String((row.emergencyContacts?.length ?? 0) + 1)
                    );
                  }}
                >
                  <PhoneCall className="mr-1 h-3.5 w-3.5" />
                  Kontak Darurat ({(row.emergencyContacts ?? []).length})
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                  disabled={deleteCustomer.isPending}
                  onClick={() => {
                    setErrorMsg(null);
                    setDeletingCustomer(row);
                  }}
                >
                  <Trash2 className="mr-1 h-3.5 w-3.5" />
                  Hapus
                </Button>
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

  const isSaving =
    createCustomer.isPending ||
    updateCustomer.isPending ||
    isSubmittingRequest;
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
            setEditingCustomer(null);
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
              placeholder="Cari nama, kode customer, HP, NIK..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-8"
            />
          </div>
        </CardContent>
      </Card>

      <DataTable
        columns={columns}
        data={displayCustomers}
        keyExtractor={(row) => row.id}
        isLoading={isLoading || isRequestsLoading}
        rowClassName={(row) =>
          row._requestMeta?.variant === "CREATE_PENDING"
            ? "bg-amber-50/40"
            : undefined
        }
        emptyMessage="Belum ada data penghuni terdaftar."
        pagination={{
          page: customerPage?.page ?? page,
          limit: customerPage?.limit ?? limit,
          total: customerPage?.total ?? customers.length,
          onPageChange: setPage,
          onLimitChange: (nextLimit) => {
            setLimit(nextLimit);
            setPage(1);
          },
        }}
      />

      <CustomerFormDialog
        open={dialogOpen}
        onOpenChange={(nextOpen) => {
          setDialogOpen(nextOpen);
          if (!nextOpen) {
            setEditingCustomer(null);
          }
        }}
        editingCustomer={editingCustomer}
        onSubmitForm={async (values) => {
          if (isSaving) return;
          try {
            setErrorMsg(null);
            clearDeleteError();
            setRequestNotice(null);

            if (editingCustomer && isAdmin) {
              await updateCustomer.mutateAsync({
                customerId: editingCustomer.id,
                payload: {
                  fullName: values.fullName,
                  identityType: values.identityType,
                  identityNumber: values.identityNumber,
                  phone: values.phone,
                  email: values.email,
                  address: values.address,
                },
              });
              setEditingCustomer(null);
              return;
            }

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

      {/* Modal Kontak Darurat */}
      <Dialog
        open={Boolean(activeContactCustomer)}
        onOpenChange={handleCloseContactModal}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Kontak Darurat — {activeContactCustomer?.fullName}
            </DialogTitle>
            <DialogDescription>
              Daftar kontak darurat terdaftar beserta form penambahan kontak
              baru.
            </DialogDescription>
          </DialogHeader>

          {activeContactCustomer && (
            <div className="space-y-4">
              <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
                <p className="text-xs font-semibold">
                  Daftar Kontak ({activeContactCustomer.emergencyContacts.length}
                  )
                </p>
                {activeContactCustomer.emergencyContacts.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Belum ada kontak darurat tercatat.
                  </p>
                ) : (
                  activeContactCustomer.emergencyContacts.map((ec) => (
                    <div
                      key={ec.id}
                      className="flex items-center justify-between rounded-md border bg-background px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-semibold">
                          {ec.contactName}{" "}
                          <span className="font-normal text-muted-foreground">
                            ({ec.relationship})
                          </span>
                        </p>
                        <p className="text-muted-foreground">{ec.phone}</p>
                      </div>
                      <Badge variant="outline">Prioritas #{ec.priority}</Badge>
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={handleAddContact}
                className="space-y-3 rounded-lg border p-3"
              >
                <p className="text-xs font-semibold">
                  Tambah Kontak Darurat Baru
                </p>
                {contactError && (
                  <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                    {contactError}
                  </div>
                )}
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="ecName" className="text-xs">
                      Nama Kontak
                    </Label>
                    <Input
                      id="ecName"
                      value={newContactName}
                      onChange={(e) => setNewContactName(e.target.value)}
                      placeholder="Budi Santoso"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="ecRelation" className="text-xs">
                      Relasi
                    </Label>
                    <Input
                      id="ecRelation"
                      value={newContactRelation}
                      onChange={(e) => setNewContactRelation(e.target.value)}
                      placeholder="Orang Tua / Saudara"
                      required
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="ecPhone" className="text-xs">
                      No. Telepon Darurat
                    </Label>
                    <Input
                      id="ecPhone"
                      value={newContactPhone}
                      onChange={(e) => setNewContactPhone(e.target.value)}
                      placeholder="0812xxxxxxxx"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="ecPriority" className="text-xs">
                      Prioritas
                    </Label>
                    <Input
                      id="ecPriority"
                      type="number"
                      min={1}
                      value={newContactPriority}
                      onChange={(e) => setNewContactPriority(e.target.value)}
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleCloseContactModal(false)}
                    disabled={addContact.isPending}
                  >
                    Tutup
                  </Button>
                  <Button type="submit" disabled={addContact.isPending}>
                    {addContact.isPending ? "Menyimpan..." : "Tambah Kontak"}
                  </Button>
                </DialogFooter>
              </form>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Dialog Konfirmasi Hapus Penghuni */}
      <AlertDialog
        open={Boolean(deletingCustomer)}
        onOpenChange={(open) => {
          if (!open && !deleteCustomer.isPending) {
            setDeletingCustomer(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Hapus Penghuni {deletingCustomer?.fullName}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Profil penghuni ({deletingCustomer?.customerCode}) akan
              dinonaktifkan dari daftar aktif. Penghuni yang masih memiliki
              kontrak aktif tidak dapat dihapus.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteCustomer.isPending}>
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleteCustomer.isPending}
              onClick={async () => {
                if (!deletingCustomer || deleteCustomer.isPending) return;
                try {
                  setErrorMsg(null);
                  await deleteCustomer.mutateAsync(deletingCustomer.id);
                  setDeletingCustomer(null);
                } catch (err) {
                  setErrorMsg(
                    err instanceof Error
                      ? err.message
                      : "Gagal menghapus data penghuni."
                  );
                  setDeletingCustomer(null);
                }
              }}
            >
              {deleteCustomer.isPending ? "Menghapus..." : "Ya, Hapus Penghuni"}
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
