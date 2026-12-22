import { useMemo, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { Plus } from "lucide-react";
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
import { Badge } from "@/components/ui/badge";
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
import { useAuthStore } from "@/stores/auth-store";
import {
  usePropertiesList,
  useUnits,
} from "@/features/properties/hooks/useProperties";
import { fetchFacilitiesByProperty } from "../api/facility.api";
import { useFacilityMutations, useFacilityTypes } from "../hooks/useFacilities";
import type {
  FacilityCondition,
  FacilityItem,
} from "../types/facility.types";

export default function FacilitiesPage() {
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  const canDeleteFacility = useAuthStore((state) =>
    state.hasRole(["SUPER_ADMIN", "PROPERTY_ADMIN"])
  );

  const { data: properties = [], isLoading: isPropertiesLoading } =
    usePropertiesList();
  const { data: facilityTypes = [] } = useFacilityTypes();
  const { createMutation, updateConditionMutation, deleteMutation } =
    useFacilityMutations();

  // Muat fasilitas dari semua properti agar fasilitas kamar & umum lintas properti tetap terlihat
  const facilityQueries = useQueries({
    queries: properties.map((p) => ({
      queryKey: ["facilities", p.id],
      queryFn: () => fetchFacilitiesByProperty(p.id),
      staleTime: 60 * 1000,
    })),
  });

  const isLoading =
    isPropertiesLoading || facilityQueries.some((q) => q.isLoading);

  const propertyMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of properties) {
      map[p.id] = p.name;
    }
    return map;
  }, [properties]);

  const allFacilities = useMemo(() => {
    const combined: FacilityItem[] = [];
    for (const q of facilityQueries) {
      if (q.data) combined.push(...q.data);
    }
    return combined;
  }, [facilityQueries]);

  const [propertyFilter, setPropertyFilter] = useState<string>("ALL");
  const [open, setOpen] = useState(false);
  const [modalPropertyId, setModalPropertyId] = useState<string>("");
  const [unitId, setUnitId] = useState<string>("");
  const [typeCode, setTypeCode] = useState("FURNITURE");
  const [name, setName] = useState("");
  const [condition, setCondition] = useState<FacilityCondition>("GOOD");
  const [description, setDescription] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [deletingFacility, setDeletingFacility] =
    useState<FacilityItem | null>(null);

  // Daftar unit di dalam modal selalu mengikuti properti yang dipilih pada modal
  const resolvedModalPropertyId =
    modalPropertyId || properties[0]?.id || activePropertyId;
  const { data: modalUnits = [] } = useUnits(resolvedModalPropertyId);

  const filteredFacilities = useMemo(() => {
    if (propertyFilter === "ALL") return allFacilities;
    return allFacilities.filter((f) => f.propertyId === propertyFilter);
  }, [allFacilities, propertyFilter]);

  const resetModalState = () => {
    setModalPropertyId("");
    setUnitId("");
    setTypeCode(facilityTypes[0]?.typeCode ?? "FURNITURE");
    setName("");
    setCondition("GOOD");
    setDescription("");
    setFormError(null);
  };

  const handleOpenModal = () => {
    setErrorBanner(null);
    setFormError(null);
    const defaultPropId =
      propertyFilter !== "ALL"
        ? propertyFilter
        : properties.some((p) => p.id === activePropertyId)
          ? activePropertyId
          : (properties[0]?.id ?? "");
    setModalPropertyId(defaultPropId);
    setUnitId("");
    setTypeCode(facilityTypes[0]?.typeCode ?? "FURNITURE");
    setOpen(true);
  };

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) {
      resetModalState();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createMutation.isPending) return;
    if (!resolvedModalPropertyId) {
      setFormError("Pilih properti terlebih dahulu.");
      return;
    }
    if (!name.trim()) {
      setFormError("Nama fasilitas wajib diisi.");
      return;
    }

    try {
      setFormError(null);
      setErrorBanner(null);
      await createMutation.mutateAsync({
        propertyId: resolvedModalPropertyId,
        unitId: unitId || null,
        facilityTypeCode: typeCode,
        name: name.trim(),
        condition,
        description: description.trim() || undefined,
      });
      handleOpenChange(false);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Gagal menyimpan fasilitas.";
      setFormError(msg);
      setErrorBanner(msg);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingFacility || deleteMutation.isPending) return;
    try {
      setErrorBanner(null);
      await deleteMutation.mutateAsync(deletingFacility.id);
      setDeletingFacility(null);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Gagal menghapus fasilitas."
      );
      setDeletingFacility(null);
    }
  };

  const columns: ColumnDef<FacilityItem>[] = [
    {
      key: "name",
      header: "Nama & Tipe Fasilitas",
      render: (row) => (
        <div>
          <p className="font-semibold">{row.name}</p>
          <p className="text-xs text-muted-foreground">
            {row.facilityTypeCode}
          </p>
        </div>
      ),
    },
    {
      key: "scope",
      header: "Cakupan Lokasi",
      render: (row) => (
        <div className="space-y-1">
          {row.unitCode ? (
            <Badge variant="outline">Unit {row.unitCode}</Badge>
          ) : (
            <Badge variant="secondary">Fasilitas Umum</Badge>
          )}
          <p className="text-xs text-muted-foreground">
            {propertyMap[row.propertyId] ?? `Property #${row.propertyId}`}
          </p>
        </div>
      ),
    },
    {
      key: "condition",
      header: "Kondisi",
      render: (row) => (
        <select
          value={row.condition}
          disabled={updateConditionMutation.isPending}
          onChange={(e) => {
            setErrorBanner(null);
            updateConditionMutation.mutate(
              {
                id: row.id,
                condition: e.target.value as FacilityCondition,
              },
              {
                onError: (err) => {
                  setErrorBanner(
                    err instanceof Error
                      ? err.message
                      : "Gagal memperbarui kondisi fasilitas."
                  );
                },
              }
            );
          }}
          className="h-7 rounded-md border border-input bg-background px-2 text-xs disabled:opacity-50"
        >
          <option value="GOOD">GOOD</option>
          <option value="FAIR">FAIR</option>
          <option value="UNDER_REPAIR">UNDER_REPAIR</option>
          <option value="DAMAGED">DAMAGED</option>
        </select>
      ),
    },
    {
      key: "desc",
      header: "Keterangan",
      render: (row) => (
        <span className="text-xs text-muted-foreground">
          {row.description || "-"}
        </span>
      ),
    },
    ...(canDeleteFacility
      ? [
          {
            key: "actions",
            header: "Aksi",
            render: (row: FacilityItem) => (
              <button
                type="button"
                onClick={() => {
                  setErrorBanner(null);
                  setDeletingFacility(row);
                }}
                disabled={deleteMutation.isPending}
                className="text-sm font-medium text-[#DC2626] hover:underline disabled:opacity-50"
              >
                Delete
              </button>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Facilities Management
          </h1>
          <p className="text-sm text-muted-foreground">
            Inventaris fasilitas umum bersama maupun fasilitas khusus unit
            kamar.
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
          <Button onClick={handleOpenModal}>
            <Plus className="mr-1.5 h-4 w-4" />
            Catat Fasilitas
          </Button>
        </div>
      </div>

      {errorBanner && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {errorBanner}
        </div>
      )}

      <DataTable
        columns={columns}
        data={filteredFacilities}
        keyExtractor={(row) => row.id}
        isLoading={isLoading}
        emptyMessage="Belum ada data fasilitas tercatat."
      />

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Catat Fasilitas Baru</DialogTitle>
            <DialogDescription>
              Kosongkan pilihan unit kamar untuk mencatat Fasilitas Umum
              bersama.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-3.5">
            {formError && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {formError}
              </div>
            )}

            <div className="space-y-1">
              <Label>Properti</Label>
              <select
                value={resolvedModalPropertyId}
                onChange={(e) => {
                  setModalPropertyId(e.target.value);
                  setUnitId("");
                }}
                className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm"
                required
              >
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.propertyCode})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <Label>Lokasi Unit Kamar (Opsional)</Label>
              <select
                value={unitId}
                onChange={(e) => setUnitId(e.target.value)}
                className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm"
              >
                <option value="">-- Fasilitas Umum (Tanpa Unit) --</option>
                {modalUnits.map((u) => (
                  <option key={u.id} value={u.id}>
                    Unit {u.unitCode} ({u.buildingName ?? "Tanpa Gedung"})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Tipe Fasilitas</Label>
                <select
                  value={typeCode}
                  onChange={(e) => setTypeCode(e.target.value)}
                  className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm"
                >
                  {facilityTypes.length > 0 ? (
                    facilityTypes.map((ft) => (
                      <option key={ft.id} value={ft.typeCode}>
                        {ft.typeName} ({ft.typeCode})
                      </option>
                    ))
                  ) : (
                    <>
                      <option value="FURNITURE">Furnitur (FURNITURE)</option>
                      <option value="COOLING">
                        Pendingin Ruangan (COOLING)
                      </option>
                      <option value="INTERNET">
                        Internet & Wi-Fi (INTERNET)
                      </option>
                      <option value="SANITATION">Sanitasi (SANITATION)</option>
                      <option value="SECURITY">Keamanan (SECURITY)</option>
                    </>
                  )}
                </select>
              </div>
              <div className="space-y-1">
                <Label>Kondisi Awal</Label>
                <select
                  value={condition}
                  onChange={(e) =>
                    setCondition(e.target.value as FacilityCondition)
                  }
                  className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm"
                >
                  <option value="GOOD">GOOD</option>
                  <option value="FAIR">FAIR</option>
                  <option value="UNDER_REPAIR">UNDER_REPAIR</option>
                  <option value="DAMAGED">DAMAGED</option>
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <Label>Nama Fasilitas</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Water Heater / Wi-Fi Router"
                required
              />
            </div>

            <div className="space-y-1">
              <Label>Deskripsi</Label>
              <Input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleOpenChange(false)}
                disabled={createMutation.isPending}
              >
                Batal
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending
                  ? "Menyimpan..."
                  : "Simpan Fasilitas"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Facility Confirmation Dialog */}
      <AlertDialog
        open={Boolean(deletingFacility)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !deleteMutation.isPending) {
            setDeletingFacility(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Hapus Fasilitas {deletingFacility?.name}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Fasilitas ini akan dinonaktifkan (soft-delete) dari daftar
              inventaris aktif.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMutation.isPending}>
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={handleConfirmDelete}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? "Menghapus..." : "Ya, Hapus"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}