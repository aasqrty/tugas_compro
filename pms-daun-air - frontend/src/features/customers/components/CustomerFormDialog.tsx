import { useState } from "react";
import { useForm } from "react-hook-form";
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
import {
  customerEditFormSchema,
  customerFormSchema,
  type CustomerFormValues,
} from "../schemas/customer.schema";
import type { CustomerItem } from "../types/customer.types";

interface CustomerFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingCustomer?: CustomerItem | null;
  onSubmitForm: (values: CustomerFormValues) => Promise<void>;
  isSubmitting: boolean;
}

function CustomerFormBody({
  editingCustomer,
  onSubmitForm,
  onCancel,
  isSubmitting,
}: {
  editingCustomer: CustomerItem | null;
  onSubmitForm: (values: CustomerFormValues) => Promise<void>;
  onCancel: () => void;
  isSubmitting: boolean;
}) {
  const isEditing = Boolean(editingCustomer);
  const firstEc = editingCustomer?.emergencyContacts?.[0];

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<CustomerFormValues>({
    resolver: zodResolver(
      isEditing ? customerEditFormSchema : customerFormSchema
    ),
    defaultValues: editingCustomer
      ? {
          customerCode: editingCustomer.customerCode ?? "",
          fullName: editingCustomer.fullName ?? "",
          identityType:
            editingCustomer.identityType === "PASSPORT" ? "PASSPORT" : "KTP",
          identityNumber: editingCustomer.identityNumber ?? "",
          phone: editingCustomer.phone ?? "",
          email: editingCustomer.email ?? "",
          address: editingCustomer.address ?? "",
          emergencyContactName: firstEc?.contactName ?? "",
          emergencyContactRelation: firstEc?.relationship ?? "Orang Tua",
          emergencyContactPhone: firstEc?.phone ?? "",
        }
      : {
          customerCode: "",
          fullName: "",
          identityType: "KTP",
          identityNumber: "",
          phone: "",
          email: "",
          address: "",
          emergencyContactName: "",
          emergencyContactRelation: "Orang Tua",
          emergencyContactPhone: "",
        },
  });

  const [submitError, setSubmitError] = useState<string | null>(null);

  const onSubmit = async (values: CustomerFormValues) => {
    if (isSubmitting) return;
    try {
      setSubmitError(null);
      await onSubmitForm(values);
      onCancel();
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Gagal menyimpan penghuni."
      );
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5">
      {submitError && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {submitError}
        </div>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor="customerCode">Kode Customer</Label>
          <Input
            id="customerCode"
            placeholder="CST-004"
            readOnly={isEditing}
            disabled={isEditing}
            {...register("customerCode")}
          />
          {errors.customerCode && (
            <p className="text-xs text-destructive">
              {errors.customerCode.message}
            </p>
          )}
        </div>

        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor="fullName">Nama Lengkap</Label>
          <Input id="fullName" {...register("fullName")} />
          {errors.fullName && (
            <p className="text-xs text-destructive">
              {errors.fullName.message}
            </p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor="identityType">Jenis Identitas</Label>
          <select
            id="identityType"
            {...register("identityType")}
            className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring"
          >
            <option value="KTP">KTP</option>
            <option value="PASSPORT">PASSPORT</option>
          </select>
        </div>

        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor="identityNumber">Nomor Identitas (NIK)</Label>
          <Input id="identityNumber" {...register("identityNumber")} />
          {errors.identityNumber && (
            <p className="text-xs text-destructive">
              {errors.identityNumber.message}
            </p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="phone">No. Telepon</Label>
          <Input id="phone" {...register("phone")} />
          {errors.phone && (
            <p className="text-xs text-destructive">
              {errors.phone.message}
            </p>
          )}
        </div>

        <div className="space-y-1">
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" {...register("email")} />
          {errors.email && (
            <p className="text-xs text-destructive">{errors.email.message}</p>
          )}
        </div>
      </div>

      <div className="space-y-1">
        <Label htmlFor="address">Alamat Domisili</Label>
        <Input id="address" {...register("address")} />
        {errors.address && (
          <p className="text-xs text-destructive">{errors.address.message}</p>
        )}
      </div>

      {!isEditing ? (
        <div className="space-y-2.5 rounded-lg border bg-muted/30 p-3">
          <p className="text-xs font-semibold">
            Kontak Darurat (Prioritas #1)
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Input
              placeholder="Nama Kontak"
              {...register("emergencyContactName")}
            />
            <Input
              placeholder="Relasi"
              {...register("emergencyContactRelation")}
            />
            <Input
              placeholder="No. HP Darurat"
              {...register("emergencyContactPhone")}
            />
          </div>
          {(errors.emergencyContactName ||
            errors.emergencyContactRelation ||
            errors.emergencyContactPhone) && (
            <p className="text-xs text-destructive">
              Seluruh kolom kontak darurat wajib dilengkapi.
            </p>
          )}
        </div>
      ) : (
        <p className="rounded-lg border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
          Penambahan kontak darurat dapat dilakukan melalui tombol{" "}
          <span className="font-medium text-foreground">Kontak Darurat</span>{" "}
          pada baris penghuni.
        </p>
      )}

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={isSubmitting}
        >
          Batal
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting
            ? "Menyimpan..."
            : isEditing
              ? "Simpan Perubahan"
              : "Simpan Penghuni"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function CustomerFormDialog({
  open,
  onOpenChange,
  editingCustomer = null,
  onSubmitForm,
  isSubmitting,
}: CustomerFormDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !isSubmitting) {
          onOpenChange(false);
        }
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {editingCustomer
              ? `Edit Penghuni — ${editingCustomer.fullName}`
              : "Catat Profil Penghuni Baru"}
          </DialogTitle>
          <DialogDescription>
            {editingCustomer
              ? "Perbarui identitas resmi, kontak telepon/email, dan alamat domisili penghuni."
              : "Lengkapi identitas resmi, alamat domisili, serta kontak darurat berprioritas."}
          </DialogDescription>
        </DialogHeader>

        {open && (
          <CustomerFormBody
            key={editingCustomer?.id ?? "create"}
            editingCustomer={editingCustomer}
            onSubmitForm={onSubmitForm}
            onCancel={() => onOpenChange(false)}
            isSubmitting={isSubmitting}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}