import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type {
  CreatePropertyPayload,
  PropertyItem,
  PropertyTypeMaster,
  UpdatePropertyPayload,
} from "../types/property.types";

interface PropertyFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  propertyTypes: PropertyTypeMaster[];
  editingProperty: PropertyItem | null;
  onSubmitForm: (
    payload: CreatePropertyPayload | UpdatePropertyPayload
  ) => Promise<void>;
  isSubmitting: boolean;
}

const FALLBACK_PROPERTY_TYPES: PropertyTypeMaster[] = [
  {
    id: "pt-coliving",
    typeCode: "COLIVING",
    typeName: "Co-Living & Apartemen",
    description: "",
    isActive: true,
  },
  {
    id: "pt-serviced",
    typeCode: "SERVICED",
    typeName: "Serviced Residence",
    description: "",
    isActive: true,
  },
];

function PropertyFormBody({
  propertyTypes,
  editingProperty,
  onSubmitForm,
  onCancel,
  isSubmitting,
}: {
  propertyTypes: PropertyTypeMaster[];
  editingProperty: PropertyItem | null;
  onSubmitForm: (
    payload: CreatePropertyPayload | UpdatePropertyPayload
  ) => Promise<void>;
  onCancel: () => void;
  isSubmitting: boolean;
}) {
  const typeOptions = useMemo(
    () =>
      propertyTypes.length > 0 ? propertyTypes : FALLBACK_PROPERTY_TYPES,
    [propertyTypes]
  );

  const initialTypeId = useMemo(() => {
    if (editingProperty) {
      const matched = typeOptions.find(
        (t) => t.typeName === editingProperty.propertyTypeName
      );
      if (matched) return matched.id;
    }
    return typeOptions[0]?.id ?? "";
  }, [editingProperty, typeOptions]);

  const [propertyCode, setPropertyCode] = useState(
    editingProperty?.propertyCode ?? ""
  );
  const [name, setName] = useState(editingProperty?.name ?? "");
  const [selectedTypeId, setSelectedTypeId] = useState(initialTypeId);
  const [city, setCity] = useState(editingProperty?.city ?? "");
  const [totalFloors, setTotalFloors] = useState(
    editingProperty?.totalFloors ?? 1
  );
  const [address, setAddress] = useState(editingProperty?.address ?? "");
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const cleanCode = propertyCode.trim().toUpperCase();
    const cleanName = name.trim();
    const cleanCity = city.trim();
    const cleanAddress = address.trim();
    const parsedFloors = Number(totalFloors);

    if (!cleanCode || !cleanName || !cleanCity || !cleanAddress) {
      setFormError("Kode properti, nama, kota, dan alamat wajib diisi.");
      return;
    }
    if (!Number.isFinite(parsedFloors) || parsedFloors < 1) {
      setFormError("Jumlah lantai minimal 1.");
      return;
    }

    const chosenType = typeOptions.find((t) => t.id === selectedTypeId);
    const numericTypeId =
      chosenType?.id && /^\d+$/.test(chosenType.id) ? chosenType.id : undefined;

    try {
      setFormError(null);
      if (editingProperty) {
        const updatePayload: UpdatePropertyPayload = {
          id: editingProperty.id,
          propertyCode: cleanCode,
          name: cleanName,
          propertyTypeId: numericTypeId,
          propertyTypeName:
            chosenType?.typeName ?? editingProperty.propertyTypeName,
          city: cleanCity,
          totalFloors: Math.floor(parsedFloors),
          address: cleanAddress,
        };
        await onSubmitForm(updatePayload);
      } else {
        const createPayload: CreatePropertyPayload = {
          propertyCode: cleanCode,
          name: cleanName,
          propertyTypeId: numericTypeId,
          propertyTypeName: chosenType?.typeName,
          city: cleanCity,
          totalFloors: Math.floor(parsedFloors),
          address: cleanAddress,
        };
        await onSubmitForm(createPayload);
      }
      onCancel();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Gagal menyimpan data properti."
      );
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3.5">
      {formError && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {formError}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="propFormCode">Property Code</Label>
          <Input
            id="propFormCode"
            placeholder="DAC-BDG-03"
            value={propertyCode}
            onChange={(e) => setPropertyCode(e.target.value)}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="propFormType">Property Type</Label>
          <select
            id="propFormType"
            value={selectedTypeId}
            onChange={(e) => setSelectedTypeId(e.target.value)}
            className="flex h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring"
          >
            {typeOptions.map((t) => (
              <option key={t.id} value={t.id}>
                {t.typeName}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="propFormName">Property Name</Label>
        <Input
          id="propFormName"
          placeholder="Daun Air Residence — Bandung"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="propFormCity">City</Label>
          <Input
            id="propFormCity"
            placeholder="Bandung"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="propFormFloors">Total Floors</Label>
          <Input
            id="propFormFloors"
            type="number"
            min={1}
            value={totalFloors}
            onChange={(e) => setTotalFloors(Number(e.target.value))}
            required
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="propFormAddress">Address</Label>
        <Input
          id="propFormAddress"
          placeholder="Jl. Soekarno-Hatta No. 412"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          required
        />
      </div>

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={isSubmitting}
        >
          Batal
        </Button>
        <Button
          type="submit"
          disabled={isSubmitting}
          className="bg-[#166534] text-white hover:bg-[#15803D]"
        >
          {isSubmitting
            ? "Menyimpan..."
            : editingProperty
              ? "Simpan Perubahan"
              : "Simpan Properti"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function PropertyFormDialog({
  open,
  onOpenChange,
  propertyTypes,
  editingProperty,
  onSubmitForm,
  isSubmitting,
}: PropertyFormDialogProps) {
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
            {editingProperty ? "Edit Property" : "Add New Property"}
          </DialogTitle>
          <DialogDescription>
            {editingProperty
              ? `Perbarui informasi properti ${editingProperty.name}.`
              : "Tambahkan properti baru ke dalam sistem Daun Air Corp."}
          </DialogDescription>
        </DialogHeader>

        {open && (
          <PropertyFormBody
            key={editingProperty?.id ?? "create"}
            propertyTypes={propertyTypes}
            editingProperty={editingProperty}
            onSubmitForm={onSubmitForm}
            onCancel={() => onOpenChange(false)}
            isSubmitting={isSubmitting}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
