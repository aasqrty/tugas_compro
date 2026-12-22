import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQueries } from "@tanstack/react-query";
import { FilePlus2, LogIn, LogOut } from "lucide-react";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DataTable, type ColumnDef } from "@/components/ui/DataTable";
import { formatRupiah } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import {
  usePropertiesList,
  useUnits,
} from "@/features/properties/hooks/useProperties";
import { useCustomers } from "@/features/customers/hooks/useCustomers";
import { fetchContractsByProperty } from "../api/contract.api";
import { useContractMutations } from "../hooks/useContracts";
import { CheckInDialog } from "../components/CheckInDialog";
import type {
  PropertyItem,
  UnitItem,
} from "@/features/properties/types/property.types";
import type { CustomerItem } from "@/features/customers/types/customer.types";
import type { RentalContractItem } from "../types/contract.types";

const EMPTY_PROPERTIES: PropertyItem[] = [];
const EMPTY_UNITS: UnitItem[] = [];
const EMPTY_CUSTOMERS: CustomerItem[] = [];

export default function ContractsPage() {
  const [searchParams] = useSearchParams();
  const isStaysView = searchParams.get("tab")?.toUpperCase() === "STAYS";

  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );

  const { data: properties = EMPTY_PROPERTIES, isLoading: isPropertiesLoading } =
    usePropertiesList();
  const { data: customers = EMPTY_CUSTOMERS } = useCustomers();
  const {
    createContractMutation,
    checkInStayMutation,
    checkOutStayMutation,
  } = useContractMutations();

  // Muat kontrak dari semua properti agar lintas properti tetap terlihat
  const contractQueries = useQueries({
    queries: properties.map((p) => ({
      queryKey: ["contracts", p.id],
      queryFn: () => fetchContractsByProperty(p.id),
      staleTime: 60 * 1000,
    })),
  });

  const isLoading =
    isPropertiesLoading || contractQueries.some((q) => q.isLoading);

  const propertyMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of properties) {
      map[p.id] = p.name;
    }
    return map;
  }, [properties]);

  const allContracts = useMemo(() => {
    const combined: RentalContractItem[] = [];
    for (const q of contractQueries) {
      if (q.data) combined.push(...q.data);
    }
    return combined;
  }, [contractQueries]);

  const [propertyFilter, setPropertyFilter] = useState<string>("ALL");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [modalPropertyId, setModalPropertyId] = useState<string>("");
  const [stayModal, setStayModal] = useState<{
    mode: "CHECK_IN" | "CHECK_OUT";
    contract: RentalContractItem;
  } | null>(null);
  const [stayDate, setStayDate] = useState("");
  const [stayCustomerId, setStayCustomerId] = useState("");
  const [stayError, setStayError] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const resolvedModalPropertyId =
    modalPropertyId || properties[0]?.id || activePropertyId;
  const { data: modalUnits = EMPTY_UNITS } = useUnits(resolvedModalPropertyId);

  const availableUnits = useMemo(
    () => modalUnits.filter((u) => u.status === "AVAILABLE"),
    [modalUnits]
  );

  const filteredContracts = useMemo(() => {
    if (propertyFilter === "ALL") return allContracts;
    return allContracts.filter((c) => c.propertyId === propertyFilter);
  }, [allContracts, propertyFilter]);

  const handleOpenCreateContract = () => {
    setErrorBanner(null);
    const defaultPropId =
      propertyFilter !== "ALL"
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

  const handleStaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stayModal || !stayDate) return;
    if (checkInStayMutation.isPending || checkOutStayMutation.isPending) return;

    try {
      setErrorBanner(null);
      setStayError(null);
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
    }
  };

  const columns: ColumnDef<RentalContractItem>[] = [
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
            {row.startDate} s/d {row.endDate}
          </p>
          <p className="text-xs font-semibold">
            {formatRupiah(row.monthlyRent)}/bln
          </p>
        </div>
      ),
    },
    {
      key: "stay",
      header: "Masa Inap (Stay)",
      render: (row) => {
        if (!row.stay) {
          return <StatusBadge status="NOT_CHECKED_IN" label="Belum Check-In" />;
        }
        return row.stay.stayStatus === "ACTIVE" ? (
          <div>
            <StatusBadge status="STAY_ACTIVE" label="Stay Active" />
            <p className="mt-1 text-[11px] text-muted-foreground">
              Masuk: {row.stay.checkInDate}
            </p>
          </div>
        ) : (
          <div>
            <StatusBadge status="CHECKED_OUT" label="Checked Out" />
            <p className="mt-1 text-[11px] text-muted-foreground">
              Keluar: {row.stay.checkOutDate}
            </p>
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
            render: (row: RentalContractItem) => {
              if (!row.stay) {
                return (
                  <Button
                    size="sm"
                    onClick={() => openStayModal("CHECK_IN", row)}
                    disabled={checkInStayMutation.isPending}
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
                    disabled={checkOutStayMutation.isPending}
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
      : []),
  ];

  const isStayPending =
    checkInStayMutation.isPending || checkOutStayMutation.isPending;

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
          <select
            aria-label="Filter properti"
            value={propertyFilter}
            onChange={(e) => setPropertyFilter(e.target.value)}
            className="h-9 rounded-lg border border-input bg-background px-3 text-sm"
          >
            <option value="ALL">Semua Properti</option>
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          {!isStaysView && (
            <Button onClick={handleOpenCreateContract}>
              <FilePlus2 className="mr-1.5 h-4 w-4" />
              Terbitkan Kontrak
            </Button>
          )}
        </div>
      </div>

      {errorBanner && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {errorBanner}
        </div>
      )}

      <DataTable
        columns={columns}
        data={filteredContracts}
        keyExtractor={(row) => row.id}
        isLoading={isLoading}
        emptyMessage={
          isStaysView
            ? "Belum ada data masa inap (Check-In / Check-Out) tercatat."
            : "Belum ada kontrak sewa terdaftar."
        }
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
          if (createContractMutation.isPending) return;
          try {
            setErrorBanner(null);
            await createContractMutation.mutateAsync({
              propertyId: resolvedModalPropertyId,
              ...values,
            });
          } catch (err) {
            setErrorBanner(
              err instanceof Error ? err.message : "Gagal menerbitkan kontrak."
            );
            throw err;
          }
        }}
        isSubmitting={createContractMutation.isPending}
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
                : `Tanggal masuk: ${stayModal?.contract.stay?.checkInDate}. Tanggal keluar wajib sama atau setelah tanggal masuk.`}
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
                    ? "Konfirmasi Check-In"
                    : "Konfirmasi Check-Out"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}