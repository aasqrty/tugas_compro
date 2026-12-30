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
import { Textarea } from "@/components/ui/textarea";
import {
  unitFormSchema,
  type UnitFormValues,
} from "../schemas/property.schema";
import type {
  BuildingItem,
  PropertyItem,
  UnitItem,
  UnitTypeMaster,
} from "../types/property.types";

interface UnitFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  properties?: PropertyItem[];
  selectedPropertyId?: string;
  onPropertyChange?: (propertyId: string) => void;
  buildings: BuildingItem[];
  isBuildingsLoading?: boolean;
  unitTypes: UnitTypeMaster[];
  editingUnit: UnitItem | null;
  onSubmitForm: (values: UnitFormValues) => Promise<void>;
  isSubmitting: boolean;
}

export function UnitFormDialog({
  open,
  onOpenChange,
  properties,
  selectedPropertyId,
  onPropertyChange,
  buildings,
  isBuildingsLoading = false,
  unitTypes,
  editingUnit,
  onSubmitForm,
  isSubmitting,
}: UnitFormDialogProps) {
  const {
    register,
    handleSubmit,
    control,
    setValue,
    reset,
    formState: { errors },
  } = useForm<UnitFormValues>({
    resolver: zodResolver(unitFormSchema),
    defaultValues: {
      buildingId: "",
      unitTypeId: "",
      unitCode: "",
      floor: 1,
      capacity: 1,
      baseRent: 3200000,
      status: "AVAILABLE",
      notes: "",
    },
  });

  const [submitError, setSubmitError] = useState<string | null>(null);
  const selectedUnitTypeId = useWatch({ control, name: "unitTypeId" });
  const showPropertySelect = Boolean(properties && properties.length > 0);

  useEffect(() => {
    if (!editingUnit && selectedUnitTypeId) {
      const found = unitTypes.find((t) => t.id === selectedUnitTypeId);
      if (found) setValue("baseRent", found.baseRent);
    }
  }, [selectedUnitTypeId, unitTypes, editingUnit, setValue]);

  useEffect(() => {
    if (!open) return;
    if (editingUnit) {
      reset({
        buildingId: editingUnit.buildingId ?? "",
        unitTypeId: editingUnit.unitTypeId,
        unitCode: editingUnit.unitCode,
        floor: editingUnit.floor,
        capacity: editingUnit.capacity,
        baseRent: editingUnit.baseRent,
        status: editingUnit.status,
        notes: editingUnit.notes ?? "",
      });
    } else {
      reset({
        buildingId: "",
        unitTypeId: unitTypes[0]?.id ?? "",
        unitCode: "",
        floor: 1,
        capacity: 1,
        baseRent: unitTypes[0]?.baseRent ?? 3200000,
        status: "AVAILABLE",
        notes: "",
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingUnit, reset]);

  const handleDialogOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setSubmitError(null);
    }
    onOpenChange(nextOpen);
  };

  const handleFormSubmit = async (values: UnitFormValues) => {
    if (isSubmitting) return;
    try {
      setSubmitError(null);
      await onSubmitForm({
        ...values,
        buildingId: values.buildingId?.trim() || null,
      });
      handleDialogOpenChange(false);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Gagal menyimpan unit."
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {editingUnit
              ? `Edit Unit ${editingUnit.unitCode}`
              : "Tambah Unit Kamar Baru"}
          </DialogTitle>
          <DialogDescription>
            {showPropertySelect
              ? "Pilih Properti terlebih dahulu, lalu tentukan Gedung, Tipe Kamar, dan spesifikasi kamar."
              : "Pilih Gedung, Tipe Kamar, dan spesifikasi kamar di bawah properti aktif."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(handleFormSubmit)} className="space-y-4">
          {submitError && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {submitError}
            </div>
          )}

          {showPropertySelect && (
            <div className="space-y-1.5">
              <Label htmlFor="propertyId">Properti</Label>
              <select
                id="propertyId"
                value={selectedPropertyId ?? ""}
                disabled={Boolean(editingUnit) || isSubmitting}
                onChange={(e) => {
                  onPropertyChange?.(e.target.value);
                  setValue("buildingId", "");
                }}
                className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring disabled:cursor-not-allowed disabled:opacity-60"
              >
                {properties?.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.propertyCode} — {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="buildingId">Gedung / Blok (Opsional)</Label>
              <select
                id="buildingId"
                disabled={isBuildingsLoading || isSubmitting}
                {...register("buildingId")}
                className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring disabled:cursor-not-allowed disabled:opacity-60"
              >
                <option value="">
                  {isBuildingsLoading
                    ? "Memuat gedung..."
                    : "-- Tanpa Gedung (Langsung Properti) --"}
                </option>
                {buildings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.buildingCode} — {b.name}
                  </option>
                ))}
              </select>
              {errors.buildingId && (
                <p className="text-xs text-destructive">
                  {errors.buildingId.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="unitTypeId">Tipe Kamar</Label>
              <select
                id="unitTypeId"
                {...register("unitTypeId")}
                className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring"
              >
                <option value="">-- Pilih Tipe --</option>
                {unitTypes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.typeName}
                  </option>
                ))}
              </select>
              {errors.unitTypeId && (
                <p className="text-xs text-destructive">
                  {errors.unitTypeId.message}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="unitCode">Kode Unit</Label>
              <Input
                id="unitCode"
                placeholder="A-105"
                {...register("unitCode")}
              />
              {errors.unitCode && (
                <p className="text-xs text-destructive">
                  {errors.unitCode.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="floor">Lantai</Label>
              <Input
                id="floor"
                type="number"
                {...register("floor", { valueAsNumber: true })}
              />
              {errors.floor && (
                <p className="text-xs text-destructive">
                  {errors.floor.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="capacity">Kapasitas</Label>
              <Input
                id="capacity"
                type="number"
                {...register("capacity", { valueAsNumber: true })}
              />
              {errors.capacity && (
                <p className="text-xs text-destructive">
                  {errors.capacity.message}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="baseRent">Base Rent / Bulan (Rp)</Label>
              <Input
                id="baseRent"
                type="number"
                step={50000}
                {...register("baseRent", { valueAsNumber: true })}
              />
              {errors.baseRent && (
                <p className="text-xs text-destructive">
                  {errors.baseRent.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="status">Status Kamar</Label>
              <select
                id="status"
                {...register("status")}
                className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring"
              >
                <option value="AVAILABLE">AVAILABLE</option>
                <option value="OCCUPIED">OCCUPIED</option>
                <option value="MAINTENANCE">MAINTENANCE</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="notes">Catatan Unit</Label>
            <Textarea id="notes" rows={2} {...register("notes")} />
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
              {isSubmitting ? "Menyimpan..." : "Simpan Unit"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}