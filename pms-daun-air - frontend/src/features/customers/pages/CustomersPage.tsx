import { useMemo, useState } from "react";
import { Search, UserPlus } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DataTable, type ColumnDef } from "@/components/ui/DataTable";
import { useAuthStore } from "@/stores/auth-store";
import { useCreateCustomer, useCustomers } from "../hooks/useCustomers";
import { CustomerFormDialog } from "../components/CustomerFormDialog";
import type { CustomerItem } from "../types/customer.types";

function maskIdentity(
  idNumber: string | null | undefined,
  canViewSensitive: boolean
) {
  if (!idNumber) return "****************";
  if (canViewSensitive) return idNumber;
  if (idNumber.length <= 6) return "******";
  return `${idNumber.slice(0, 4)}********${idNumber.slice(-4)}`;
}

export default function CustomersPage() {
  const { data: customers = [], isLoading } = useCustomers();
  const createCustomer = useCreateCustomer();
  const canViewSensitive = useAuthStore((state) =>
    state.hasRole(["SUPER_ADMIN", "PROPERTY_ADMIN"])
  );

  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        (c.fullName?.toLowerCase().includes(q) ?? false) ||
        (c.customerCode?.toLowerCase().includes(q) ?? false) ||
        (c.phone?.includes(q) ?? false) ||
        (c.activeUnitCode?.toLowerCase().includes(q) ?? false)
    );
  }, [customers, search]);

  const columns: ColumnDef<CustomerItem>[] = [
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
            {row.identityType}:{" "}
            {maskIdentity(row.identityNumber, canViewSensitive)}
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
            {row.address}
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
      render: (row) =>
        row.activeUnitCode ? (
          <StatusBadge
            status="OCCUPIED"
            label={`Unit ${row.activeUnitCode}`}
          />
        ) : (
          <StatusBadge status="TERDAFTAR" label="Terdaftar" />
        ),
    },
  ];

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

        {canViewSensitive && (
          <Button
            onClick={() => {
              setErrorMsg(null);
              setDialogOpen(true);
            }}
          >
            <UserPlus className="mr-1.5 h-4 w-4" />
            Tambah Penghuni
          </Button>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {errorMsg}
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
        isLoading={isLoading}
        emptyMessage="Belum ada data penghuni terdaftar."
      />

      {canViewSensitive && (
        <CustomerFormDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          onSubmitForm={async (values) => {
            if (createCustomer.isPending) return;
            try {
              setErrorMsg(null);
              await createCustomer.mutateAsync(values);
            } catch (err) {
              setErrorMsg(
                err instanceof Error ? err.message : "Gagal menyimpan penghuni."
              );
              throw err;
            }
          }}
          isSubmitting={createCustomer.isPending}
        />
      )}
    </div>
  );
}