import { useEffect, useMemo, useState } from "react";
import { Users } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuthStore } from "@/stores/auth-store";
import type {
  PropertyItem,
  UnitItem,
} from "@/features/properties/types/property.types";
import type { CustomerItem } from "@/features/customers/types/customer.types";
import type {
  ContractOccupantInput,
  CreateContractPayload,
  PaymentFrequency,
} from "../types/contract.types";

type OccupantFormSlot = {
  mode: "EXISTING" | "NEW";
  customerId: string;
  fullName: string;
  phoneNumber: string;
  identityNumber: string;
  email: string;
};

interface CheckInDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  properties: PropertyItem[];
  selectedPropertyId: string;
  onPropertyChange: (propertyId: string) => void;
  availableUnits: UnitItem[];
  customers: CustomerItem[];
  onSubmitContract: (
    values: Omit<CreateContractPayload, "propertyId">
  ) => Promise<void>;
  isSubmitting: boolean;
}

function createEmptySlot(): OccupantFormSlot {
  return {
    mode: "EXISTING",
    customerId: "",
    fullName: "",
    phoneNumber: "",
    identityNumber: "",
    email: "",
  };
}

function detectIsVilla(property?: PropertyItem): boolean {
  if (!property) return false;
  const raw = property as PropertyItem & {
    propertyTypeName?: string;
    propertyTypeCode?: string;
    typeName?: string;
    typeCode?: string;
  };
  const text = `${raw.propertyTypeCode ?? ""} ${raw.typeCode ?? ""} ${raw.propertyTypeName ?? ""} ${raw.typeName ?? ""} ${raw.name ?? ""}`.toUpperCase();
  return text.includes("VILLA");
}

function getRentLabel(freq: PaymentFrequency): string {
  switch (freq) {
    case "DAILY":
      return "Tarif Sewa Harian (Rp)";
    case "YEARLY":
      return "Tarif Sewa Tahunan (Rp)";
    default:
      return "Tarif Sewa Bulanan (Rp)";
  }
}

export function CheckInDialog({
  open,
  onOpenChange,
  properties,
  selectedPropertyId,
  onPropertyChange,
  availableUnits,
  customers,
  onSubmitContract,
  isSubmitting,
}: CheckInDialogProps) {
  const isStaff = useAuthStore((state) => state.isStaff());

  const [unitId, setUnitId] = useState("");
  const [paymentFrequency, setPaymentFrequency] =
    useState<PaymentFrequency>("MONTHLY");
  const [startDate, setStartDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [endDate, setEndDate] = useState("");
  const [monthlyRent, setMonthlyRent] = useState<number>(0);
  const [depositAmount, setDepositAmount] = useState<number>(0);
  const [occupantCount, setOccupantCount] = useState<number>(1);
  const [occupants, setOccupants] = useState<OccupantFormSlot[]>([
    createEmptySlot(),
  ]);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const selectedProperty = useMemo(
    () => properties.find((p) => p.id === selectedPropertyId),
    [properties, selectedPropertyId]
  );

  const isVilla = useMemo(
    () => detectIsVilla(selectedProperty),
    [selectedProperty]
  );

  // Kunci periode kontrak otomatis sesuai tipe properti
  useEffect(() => {
    if (isVilla) {
      setPaymentFrequency("DAILY");
    } else if (paymentFrequency === "DAILY") {
      setPaymentFrequency("MONTHLY");
    }
  }, [isVilla, paymentFrequency]);

  // Sesuaikan jumlah form penghuni secara otomatis ketika occupantCount berubah
  useEffect(() => {
    setOccupants((prev) => {
      if (occupantCount === prev.length) return prev;
      if (occupantCount > prev.length) {
        const extra = Array.from(
          { length: occupantCount - prev.length },
          () => createEmptySlot()
        );
        return [...prev, ...extra];
      }
      return prev.slice(0, occupantCount);
    });
  }, [occupantCount]);

  // Isi otomatis tarif dari unit yang dipilih
  useEffect(() => {
    if (!unitId) return;
    const unit = availableUnits.find((u) => u.id === unitId);
    if (unit) {
      setMonthlyRent(unit.baseRent);
      setDepositAmount(unit.baseRent);
    }
  }, [unitId, availableUnits]);

  // Reset saat modal dibuka
  useEffect(() => {
    if (!open) return;
    setUnitId("");
    setStartDate(new Date().toISOString().slice(0, 10));
    setEndDate("");
    setMonthlyRent(0);
    setDepositAmount(0);
    setOccupantCount(1);
    setOccupants([createEmptySlot()]);
    setSubmitError(null);
    setPaymentFrequency(isVilla ? "DAILY" : "MONTHLY");
  }, [open, isVilla]);

  const handlePropertySelect = (nextPropertyId: string) => {
    onPropertyChange(nextPropertyId);
    setUnitId("");
    setMonthlyRent(0);
    setDepositAmount(0);
  };

  const updateSlot = (index: number, patch: Partial<OccupantFormSlot>) => {
    setOccupants((prev) =>
      prev.map((slot, i) => (i === index ? { ...slot, ...patch } : slot))
    );
  };

  const handleDialogOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setSubmitError(null);
    }
    onOpenChange(nextOpen);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (!selectedPropertyId) {
      setSubmitError("Pilih properti terlebih dahulu.");
      return;
    }
    if (!unitId) {
      setSubmitError("Pilih kamar yang tersedia terlebih dahulu.");
      return;
    }
    if (!startDate || !endDate) {
      setSubmitError("Tanggal mulai dan tanggal selesai wajib diisi.");
      return;
    }
    if (endDate < startDate) {
      setSubmitError("Tanggal selesai tidak boleh mendahului tanggal mulai.");
      return;
    }
    if (!Number.isFinite(monthlyRent) || monthlyRent <= 0) {
      setSubmitError("Nominal sewa harus lebih dari 0.");
      return;
    }

    const formattedOccupants: ContractOccupantInput[] = [];
    const usedCustomerIds = new Set<string>();

    for (let i = 0; i < occupants.length; i++) {
      const slot = occupants[i];
      if (slot.mode === "EXISTING") {
        if (!slot.customerId) {
          setSubmitError(`Penghuni ${i + 1}: Pilih data penghuni terdaftar.`);
          return;
        }
        if (usedCustomerIds.has(slot.customerId)) {
          setSubmitError(
            `Penghuni ${i + 1}: Penghuni yang sama tidak boleh dipilih dua kali.`
          );
          return;
        }
        usedCustomerIds.add(slot.customerId);
        const found = customers.find((c) => c.id === slot.customerId);
        formattedOccupants.push({
          customerId: slot.customerId,
          fullName: found?.fullName ?? "",
          isPrimary: i === 0,
        });
      } else {
        if (
          !slot.fullName.trim() ||
          !slot.phoneNumber.trim() ||
          !slot.identityNumber.trim()
        ) {
          setSubmitError(
            `Penghuni ${i + 1}: Nama lengkap, nomor telepon, dan nomor identitas wajib diisi.`
          );
          return;
        }
        formattedOccupants.push({
          fullName: slot.fullName.trim(),
          phoneNumber: slot.phoneNumber.trim(),
          identityNumber: slot.identityNumber.trim(),
          email: slot.email.trim() || undefined,
          isPrimary: i === 0,
        });
      }
    }

    try {
      setSubmitError(null);
      await onSubmitContract({
        unitId,
        primaryCustomerId: formattedOccupants[0]?.customerId,
        additionalCustomerId: formattedOccupants[1]?.customerId,
        occupants: formattedOccupants,
        startDate,
        endDate,
        monthlyRent,
        depositAmount: Number.isFinite(depositAmount) ? depositAmount : 0,
        paymentFrequency: isVilla ? "DAILY" : paymentFrequency,
      });
      handleDialogOpenChange(false);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Gagal menerbitkan kontrak."
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Terbitkan Kontrak Sewa Baru</DialogTitle>
          <DialogDescription>
            Tentukan jumlah penghuni dan durasi kontrak sesuai tipe properti.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {submitError && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {submitError}
            </div>
          )}

          {/* Properti & Periode */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="contractPropertyId">Properti</Label>
              <select
                id="contractPropertyId"
                value={selectedPropertyId}
                disabled={isStaff}
                onChange={(e) => handlePropertySelect(e.target.value)}
                className="flex h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none disabled:opacity-60"
                required
              >
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.propertyCode ? ` (${p.propertyCode})` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="paymentFrequency">Periode Kontrak</Label>
              {isVilla ? (
                <div className="flex h-9 items-center rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-sm font-medium text-emerald-800">
                  Harian (Khusus Tipe Villa)
                </div>
              ) : (
                <select
                  id="paymentFrequency"
                  value={paymentFrequency}
                  onChange={(e) =>
                    setPaymentFrequency(e.target.value as PaymentFrequency)
                  }
                  className="flex h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none"
                >
                  <option value="MONTHLY">Bulanan (Guest House / Kos)</option>
                  <option value="YEARLY">Tahunan (Guest House / Kos)</option>
                </select>
              )}
            </div>
          </div>

          {/* Kamar & Jumlah Penghuni */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="unitId">Kamar Tersedia</Label>
              <select
                id="unitId"
                value={unitId}
                onChange={(e) => setUnitId(e.target.value)}
                className="flex h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none"
                required
              >
                <option value="">
                  {availableUnits.length === 0
                    ? "-- Tidak ada kamar AVAILABLE --"
                    : "-- Pilih Unit --"}
                </option>
                {availableUnits.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.unitCode} ({u.unitTypeName})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="occupantCount">Jumlah Penghuni</Label>
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-muted-foreground" />
                <Input
                  id="occupantCount"
                  type="number"
                  min={1}
                  max={10}
                  value={occupantCount}
                  onChange={(e) => {
                    const n = Math.max(
                      1,
                      Math.min(10, Number(e.target.value) || 1)
                    );
                    setOccupantCount(n);
                  }}
                />
              </div>
            </div>
          </div>

          {/* Form Dinamis N Penghuni */}
          <div className="space-y-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
            <p className="text-xs font-semibold tracking-wide text-[#475569] uppercase">
              Data Penghuni ({occupants.length} Orang)
            </p>

            {occupants.map((slot, idx) => (
              <div
                key={idx}
                className="space-y-2.5 rounded-lg border border-[#E2E8F0] bg-white p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#0F172A]">
                    Penghuni {idx + 1}{" "}
                    {idx === 0 ? "(Utama)" : "(Tambahan)"}
                  </span>

                  <div className="inline-flex rounded-md border border-[#E2E8F0] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => updateSlot(idx, { mode: "EXISTING" })}
                      className={`rounded px-2 py-0.5 font-medium ${
                        slot.mode === "EXISTING"
                          ? "bg-[#166534] text-white"
                          : "text-[#64748B]"
                      }`}
                    >
                      Pilih Terdaftar
                    </button>
                    <button
                      type="button"
                      onClick={() => updateSlot(idx, { mode: "NEW" })}
                      className={`rounded px-2 py-0.5 font-medium ${
                        slot.mode === "NEW"
                          ? "bg-[#166534] text-white"
                          : "text-[#64748B]"
                      }`}
                    >
                      Input Baru
                    </button>
                  </div>
                </div>

                {slot.mode === "EXISTING" ? (
                  <select
                    value={slot.customerId}
                    onChange={(e) =>
                      updateSlot(idx, { customerId: e.target.value })
                    }
                    className="flex h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none"
                  >
                    <option value="">-- Pilih Penghuni --</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.fullName} ({c.customerCode})
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <Input
                      placeholder="Nama Lengkap *"
                      value={slot.fullName}
                      onChange={(e) =>
                        updateSlot(idx, { fullName: e.target.value })
                      }
                    />
                    <Input
                      placeholder="No. Telepon *"
                      value={slot.phoneNumber}
                      onChange={(e) =>
                        updateSlot(idx, { phoneNumber: e.target.value })
                      }
                    />
                    <Input
                      placeholder="No. KTP / Identitas *"
                      value={slot.identityNumber}
                      onChange={(e) =>
                        updateSlot(idx, { identityNumber: e.target.value })
                      }
                    />
                    <Input
                      type="email"
                      placeholder="Email (Opsional)"
                      value={slot.email}
                      onChange={(e) =>
                        updateSlot(idx, { email: e.target.value })
                      }
                    />
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Tanggal Kontrak */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="startDate">Tanggal Mulai Kontrak</Label>
              <Input
                id="startDate"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="endDate">Tanggal Selesai Kontrak</Label>
              <Input
                id="endDate"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                required
              />
            </div>
          </div>

          {/* Nominal Sewa & Deposit */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="monthlyRent">
                {getRentLabel(isVilla ? "DAILY" : paymentFrequency)}
              </Label>
              <Input
                id="monthlyRent"
                type="number"
                min={0}
                value={monthlyRent}
                onChange={(e) => setMonthlyRent(Number(e.target.value) || 0)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="depositAmount">Deposit (Rp)</Label>
              <Input
                id="depositAmount"
                type="number"
                min={0}
                value={depositAmount}
                onChange={(e) => setDepositAmount(Number(e.target.value) || 0)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleDialogOpenChange(false)}
              disabled={isSubmitting}
            >
              Batal
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Menyimpan..." : "Terbitkan Kontrak"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}