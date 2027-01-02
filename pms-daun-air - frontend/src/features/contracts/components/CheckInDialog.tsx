import { useMemo, useState } from "react";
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

const PHONE_DIGITS_REGEX = /^[0-9]{10,15}$/;
const KTP_DIGITS_REGEX = /^[0-9]{16}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizePhoneDigits(raw: string): string {
  return raw.trim().replace(/[\s-]/g, "").replace(/^\+/, "");
}

function validateNewOccupantSlot(
  slot: OccupantFormSlot,
  index: number
): string | null {
  const prefix = `Penghuni ${index + 1}`;
  const fullName = slot.fullName.trim();
  const phoneDigits = normalizePhoneDigits(slot.phoneNumber);
  const identityNumber = slot.identityNumber.trim();
  const email = slot.email.trim();

  if (fullName.length < 2) {
    return `${prefix}: Nama lengkap wajib diisi minimal 2 karakter.`;
  }
  if (!PHONE_DIGITS_REGEX.test(phoneDigits)) {
    return `${prefix}: Nomor telepon harus berupa 10–15 digit angka yang valid (contoh: 081234567890).`;
  }
  if (!KTP_DIGITS_REGEX.test(identityNumber)) {
    return `${prefix}: Nomor KTP (NIK) harus tepat 16 digit angka.`;
  }
  if (email && !EMAIL_REGEX.test(email)) {
    return `${prefix}: Format email tidak valid.`;
  }
  return null;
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
  const text =
    `${raw.propertyTypeCode ?? ""} ${raw.typeCode ?? ""} ${raw.propertyTypeName ?? ""} ${raw.typeName ?? ""} ${raw.name ?? ""}`.toUpperCase();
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

function CheckInDialogBody({
  properties,
  selectedPropertyId,
  onPropertyChange,
  availableUnits,
  customers,
  onSubmitContract,
  onClose,
  isSubmitting,
}: Omit<CheckInDialogProps, "open" | "onOpenChange"> & {
  onClose: () => void;
}) {
  const isStaff = useAuthStore((state) => state.isStaff());

  const selectedProperty = useMemo(
    () => properties.find((p) => p.id === selectedPropertyId),
    [properties, selectedPropertyId]
  );

  const isVilla = useMemo(
    () => detectIsVilla(selectedProperty),
    [selectedProperty]
  );

  const [unitId, setUnitId] = useState("");
  const [paymentFrequency, setPaymentFrequency] = useState<PaymentFrequency>(
    () => (isVilla ? "DAILY" : "MONTHLY")
  );
  const [startDate, setStartDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [endDate, setEndDate] = useState("");
  const [monthlyRent, setMonthlyRent] = useState<number>(0);
  const [depositAmount, setDepositAmount] = useState<number>(0);
  const [occupantCount, setOccupantCount] = useState<number>(1);
  const [occupants, setOccupants] = useState<OccupantFormSlot[]>(() => [
    createEmptySlot(),
  ]);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const effectiveFrequency: PaymentFrequency = isVilla
    ? "DAILY"
    : paymentFrequency === "DAILY"
      ? "MONTHLY"
      : paymentFrequency;

  const handlePropertySelect = (nextPropertyId: string) => {
    onPropertyChange(nextPropertyId);
    const nextProp = properties.find((p) => p.id === nextPropertyId);
    setPaymentFrequency(detectIsVilla(nextProp) ? "DAILY" : "MONTHLY");
    setUnitId("");
    setMonthlyRent(0);
    setDepositAmount(0);
    setSubmitError(null);
  };

  const handleUnitSelect = (nextUnitId: string) => {
    setUnitId(nextUnitId);
    setSubmitError(null);
    const unit = availableUnits.find((u) => u.id === nextUnitId);
    if (unit) {
      setMonthlyRent(unit.baseRent);
      setDepositAmount(unit.baseRent);
    }
  };

  const handleOccupantCountChange = (rawCount: number) => {
    const n = Math.max(1, Math.min(10, rawCount || 1));
    setOccupantCount(n);
    setOccupants((prev) => {
      if (n === prev.length) return prev;
      if (n > prev.length) {
        const extra = Array.from({ length: n - prev.length }, () =>
          createEmptySlot()
        );
        return [...prev, ...extra];
      }
      return prev.slice(0, n);
    });
  };

  const updateSlot = (index: number, patch: Partial<OccupantFormSlot>) => {
    setSubmitError(null);
    setOccupants((prev) =>
      prev.map((slot, i) => (i === index ? { ...slot, ...patch } : slot))
    );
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
    const usedIdentityNumbers = new Set<string>();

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
        const validationErr = validateNewOccupantSlot(slot, i);
        if (validationErr) {
          setSubmitError(validationErr);
          return;
        }

        const cleanIdentity = slot.identityNumber.trim();
        if (usedIdentityNumbers.has(cleanIdentity)) {
          setSubmitError(
            `Penghuni ${i + 1}: Nomor KTP (NIK) tidak boleh sama dengan penghuni lain pada kontrak ini.`
          );
          return;
        }
        usedIdentityNumbers.add(cleanIdentity);

        formattedOccupants.push({
          fullName: slot.fullName.trim(),
          phoneNumber: slot.phoneNumber.trim(),
          identityNumber: cleanIdentity,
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
        paymentFrequency: effectiveFrequency,
      });
      onClose();
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Gagal menerbitkan kontrak."
      );
    }
  };

  return (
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
              value={effectiveFrequency}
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
            onChange={(e) => handleUnitSelect(e.target.value)}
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
              onChange={(e) =>
                handleOccupantCountChange(Number(e.target.value) || 1)
              }
            />
          </div>
        </div>
      </div>

      {/* Form Dinamis N Penghuni */}
      <div className="space-y-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
        <p className="text-xs font-semibold tracking-wide text-[#475569] uppercase">
          Data Penghuni ({occupants.length} Orang)
        </p>

        {occupants.map((slot, idx) => {
          const phoneDigits = normalizePhoneDigits(slot.phoneNumber);
          const phoneInvalid =
            slot.phoneNumber.trim() !== "" &&
            !PHONE_DIGITS_REGEX.test(phoneDigits);
          const ktpInvalid =
            slot.identityNumber.trim() !== "" &&
            !KTP_DIGITS_REGEX.test(slot.identityNumber.trim());

          return (
            <div
              key={idx}
              className="space-y-2.5 rounded-lg border border-[#E2E8F0] bg-white p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#0F172A]">
                  Penghuni {idx + 1} {idx === 0 ? "(Utama)" : "(Tambahan)"}
                </span>

                <div className="inline-flex rounded-md border border-[#E2E8F0] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => updateSlot(idx, { mode: "EXISTING" })}
                    className={`rounded px-2 py-0.5 font-medium ${slot.mode === "EXISTING"
                        ? "bg-[#166534] text-white"
                        : "text-[#64748B]"
                      }`}
                  >
                    Pilih Terdaftar
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSlot(idx, { mode: "NEW" })}
                    className={`rounded px-2 py-0.5 font-medium ${slot.mode === "NEW"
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
                  <div>
                    <Input
                      placeholder="Nama Lengkap *"
                      value={slot.fullName}
                      onChange={(e) =>
                        updateSlot(idx, { fullName: e.target.value })
                      }
                    />
                  </div>

                  <div>
                    <Input
                      type="tel"
                      inputMode="tel"
                      maxLength={16}
                      placeholder="No. Telepon * (10–15 digit)"
                      value={slot.phoneNumber}
                      onChange={(e) => {
                        const sanitized = e.target.value.replace(
                          /[^0-9+\s-]/g,
                          ""
                        );
                        updateSlot(idx, { phoneNumber: sanitized });
                      }}
                    />
                    {phoneInvalid && (
                      <p className="mt-1 text-[11px] text-destructive">
                        Harus 10–15 digit angka ({phoneDigits.length} digit).
                      </p>
                    )}
                  </div>

                  <div>
                    <Input
                      type="text"
                      inputMode="numeric"
                      maxLength={16}
                      placeholder="No. KTP / NIK * (16 digit)"
                      value={slot.identityNumber}
                      onChange={(e) => {
                        const digitsOnly = e.target.value.replace(/\D/g, "");
                        updateSlot(idx, { identityNumber: digitsOnly });
                      }}
                    />
                    {ktpInvalid && (
                      <p className="mt-1 text-[11px] text-destructive">
                        NIK KTP harus tepat 16 digit (
                        {slot.identityNumber.length}/16).
                      </p>
                    )}
                  </div>

                  <div>
                    <Input
                      type="email"
                      placeholder="Email (Opsional)"
                      value={slot.email}
                      onChange={(e) =>
                        updateSlot(idx, { email: e.target.value })
                      }
                    />
                  </div>
                </div>
              )}
            </div>
          );
        })}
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
            min={startDate}
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            required
          />
        </div>
      </div>

      {/* Nominal Sewa & Deposit */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="monthlyRent">
            {getRentLabel(effectiveFrequency)}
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
          onClick={onClose}
          disabled={isSubmitting}
        >
          Batal
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Menyimpan..." : "Terbitkan Kontrak"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function CheckInDialog({
  open,
  onOpenChange,
  ...rest
}: CheckInDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && rest.isSubmitting) return;
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Terbitkan Kontrak Sewa Baru</DialogTitle>
          <DialogDescription>
            Tentukan jumlah penghuni dan durasi kontrak sesuai tipe properti.
          </DialogDescription>
        </DialogHeader>

        {open && (
          <CheckInDialogBody {...rest} onClose={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}