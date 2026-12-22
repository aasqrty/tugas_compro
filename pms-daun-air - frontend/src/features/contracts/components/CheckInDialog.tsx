import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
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
import { checkInSchema, type CheckInFormValues } from "../schemas/contract.schema";
import type {
  PropertyItem,
  UnitItem,
} from "@/features/properties/types/property.types";
import type { CustomerItem } from "@/features/customers/types/customer.types";

interface CheckInDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  properties: PropertyItem[];
  selectedPropertyId: string;
  onPropertyChange: (propertyId: string) => void;
  availableUnits: UnitItem[];
  customers: CustomerItem[];
  onSubmitContract: (values: CheckInFormValues) => Promise<void>;
  isSubmitting: boolean;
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
  const {
    register,
    handleSubmit,
    control,
    setValue,
    reset,
    formState: { errors },
  } = useForm<CheckInFormValues>({
    resolver: zodResolver(checkInSchema),
    defaultValues: {
      unitId: "",
      primaryCustomerId: "",
      additionalCustomerId: "",
      startDate: new Date().toISOString().slice(0, 10),
      endDate: "",
      monthlyRent: 0,
      depositAmount: 0,
    },
  });

  const [submitError, setSubmitError] = useState<string | null>(null);
  const selectedUnitId = useWatch({ control, name: "unitId" });
  const selectedPrimaryId = useWatch({ control, name: "primaryCustomerId" });
  const selectedAdditionalId = useWatch({
    control,
    name: "additionalCustomerId",
  });

  useEffect(() => {
    if (!selectedUnitId) return;
    const unit = availableUnits.find((u) => u.id === selectedUnitId);
    if (unit) {
      setValue("monthlyRent", unit.baseRent);
      setValue("depositAmount", unit.baseRent);
    }
  }, [selectedUnitId, availableUnits, setValue]);

  useEffect(() => {
    if (selectedPrimaryId && selectedAdditionalId === selectedPrimaryId) {
      setValue("additionalCustomerId", "");
    }
  }, [selectedPrimaryId, selectedAdditionalId, setValue]);

  useEffect(() => {
    if (!open) return;
    reset({
      unitId: "",
      primaryCustomerId: "",
      additionalCustomerId: "",
      startDate: new Date().toISOString().slice(0, 10),
      endDate: "",
      monthlyRent: 0,
      depositAmount: 0,
    });
  }, [open, reset]);

  const handlePropertySelect = (nextPropertyId: string) => {
    onPropertyChange(nextPropertyId);
    setValue("unitId", "");
    setValue("monthlyRent", 0);
    setValue("depositAmount", 0);
  };

  const handleDialogOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setSubmitError(null);
    }
    onOpenChange(nextOpen);
  };

  const onSubmit = async (values: CheckInFormValues) => {
    if (isSubmitting) return;
    if (!selectedPropertyId) {
      setSubmitError("Pilih properti terlebih dahulu.");
      return;
    }
    try {
      setSubmitError(null);
      await onSubmitContract(values);
      handleDialogOpenChange(false);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Gagal menerbitkan kontrak."
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Terbitkan Kontrak Sewa Baru</DialogTitle>
          <DialogDescription>
            Pilih properti dan kamar berstatus AVAILABLE, tentukan penghuni
            utama (IsPrimary = 1), dan opsional penghuni tambahan (IsPrimary =
            0).
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {submitError && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {submitError}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="contractPropertyId">Properti</Label>
            <select
              id="contractPropertyId"
              value={selectedPropertyId}
              onChange={(e) => handlePropertySelect(e.target.value)}
              className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring"
              required
            >
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.propertyCode})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="unitId">Kamar Tersedia</Label>
              <select
                id="unitId"
                {...register("unitId")}
                className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring"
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
              {errors.unitId && (
                <p className="text-xs text-destructive">
                  {errors.unitId.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="primaryCustomerId">
                Penghuni Utama (IsPrimary = 1)
              </Label>
              <select
                id="primaryCustomerId"
                {...register("primaryCustomerId")}
                className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring"
              >
                <option value="">-- Pilih Penghuni --</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName} ({c.customerCode})
                  </option>
                ))}
              </select>
              {errors.primaryCustomerId && (
                <p className="text-xs text-destructive">
                  {errors.primaryCustomerId.message}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="additionalCustomerId">
              Penghuni Tambahan (IsPrimary = 0 — Opsional)
            </Label>
            <select
              id="additionalCustomerId"
              {...register("additionalCustomerId")}
              className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring"
            >
              <option value="">-- Tanpa Penghuni Kedua --</option>
              {customers
                .filter((c) => c.id !== selectedPrimaryId)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName} ({c.customerCode})
                  </option>
                ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="startDate">Tanggal Mulai Kontrak</Label>
              <Input id="startDate" type="date" {...register("startDate")} />
              {errors.startDate && (
                <p className="text-xs text-destructive">
                  {errors.startDate.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="endDate">Tanggal Selesai Kontrak</Label>
              <Input id="endDate" type="date" {...register("endDate")} />
              {errors.endDate && (
                <p className="text-xs text-destructive">
                  {errors.endDate.message}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="monthlyRent">Sewa Bulanan (Rp)</Label>
              <Input
                id="monthlyRent"
                type="number"
                {...register("monthlyRent", { valueAsNumber: true })}
              />
              {errors.monthlyRent && (
                <p className="text-xs text-destructive">
                  {errors.monthlyRent.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="depositAmount">Deposit (Rp)</Label>
              <Input
                id="depositAmount"
                type="number"
                {...register("depositAmount", { valueAsNumber: true })}
              />
              {errors.depositAmount && (
                <p className="text-xs text-destructive">
                  {errors.depositAmount.message}
                </p>
              )}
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