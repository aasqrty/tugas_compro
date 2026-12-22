import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, BedDouble, Building2, Plus, UserCheck } from "lucide-react";
import { StatusBadge } from "@/components/shared/StatusBadge";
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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { formatRupiah } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import {
  useFacilities,
  useFacilityMutations,
  useFacilityTypes,
} from "@/features/facilities/hooks/useFacilities";
import type { FacilityItem } from "@/features/facilities/types/facility.types";
import { useUnitDetail } from "../hooks/useProperties";

export default function UnitDetailPage() {
  const { id = "" } = useParams<{ id: string }>();
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  const canDeleteFacility = useAuthStore((state) =>
    state.hasRole(["SUPER_ADMIN", "PROPERTY_ADMIN"])
  );

  const { data: unit, isLoading } = useUnitDetail(id);
  const { data: facilities = [] } = useFacilities(unit?.propertyId);
  const { data: facilityTypes = [] } = useFacilityTypes();
  const { createMutation, deleteMutation } = useFacilityMutations(
    unit?.propertyId
  );

  const [facilityName, setFacilityName] = useState("");
  const [facilityType, setFacilityType] = useState("FURNITURE");
  const [deletingFacility, setDeletingFacility] =
    useState<FacilityItem | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-14 w-72 rounded-xl" />
        <div className="grid gap-4 md:grid-cols-3">
          <Skeleton className="h-32 rounded-xl" />
          <Skeleton className="h-32 rounded-xl" />
          <Skeleton className="h-32 rounded-xl" />
        </div>
        <Skeleton className="h-52 w-full rounded-xl" />
      </div>
    );
  }

  if (!unit) {
    return (
      <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-6 py-12 text-center">
        <p className="text-sm text-[#64748B]">
          Data unit kamar tidak ditemukan pada properti aktif.
        </p>
        <Link to="/units" className="mt-4 inline-block">
          <Button
            variant="outline"
            size="sm"
            className="border-[#E2E8F0] bg-[#FFFFFF] text-[#0F172A] hover:bg-[#F8FAFC]"
          >
            Kembali ke Rooms / Units
          </Button>
        </Link>
      </div>
    );
  }

  const unitFacilities = facilities.filter((f) => f.unitId === unit.id);

  const handleAddUnitFacility = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createMutation.isPending || !facilityName.trim()) return;
    try {
      setErrorBanner(null);
      await createMutation.mutateAsync({
        propertyId: unit.propertyId || activePropertyId,
        unitId: unit.id,
        facilityTypeCode: facilityType,
        name: facilityName.trim(),
        condition: "GOOD",
      });
      setFacilityName("");
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Gagal menambah fasilitas kamar."
      );
    }
  };

  const handleConfirmDeleteFacility = async () => {
    if (!deletingFacility || deleteMutation.isPending) return;
    try {
      setErrorBanner(null);
      await deleteMutation.mutateAsync(deletingFacility.id);
      setDeletingFacility(null);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Gagal menghapus fasilitas kamar."
      );
      setDeletingFacility(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Breadcrumb & Header */}
      <div className="flex items-start gap-3">
        <Link to="/units">
          <Button
            variant="outline"
            size="icon-sm"
            className="border-[#E2E8F0] bg-[#FFFFFF] text-[#0F172A] hover:bg-[#F8FAFC]"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div>
          <p className="text-sm text-[#64748B]">
            <Link
              to="/units"
              className="transition-colors hover:text-[#166534] hover:underline"
            >
              Rooms / Units
            </Link>{" "}
            / {unit.unitCode}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h2 className="text-[32px] leading-tight font-bold tracking-tight text-[#0F172A]">
              Unit {unit.unitCode}
            </h2>
            <StatusBadge status={unit.status} />
          </div>
          <p className="mt-1 text-sm text-[#64748B]">
            {unit.buildingName ?? "Tanpa Gedung"} · Lantai {unit.floor} ·{" "}
            {unit.unitTypeName}
          </p>
        </div>
      </div>

      {/* 3 Info Cards */}
      <div className="grid gap-4 md:grid-cols-3 md:gap-6">
        <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-6 py-5">
          <div className="flex items-center justify-between text-sm text-[#64748B]">
            <span>Spesifikasi Kamar</span>
            <BedDouble className="h-4 w-4 text-[#166534]" />
          </div>
          <p className="mt-2 text-lg font-bold text-[#0F172A]">
            {unit.unitTypeName}
          </p>
          <div className="mt-2 space-y-1 text-sm text-[#64748B]">
            <p>Kapasitas: {unit.capacity} Penghuni</p>
            <p className="font-semibold text-[#0F172A]">
              {formatRupiah(unit.baseRent)} / bulan
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-6 py-5">
          <div className="flex items-center justify-between text-sm text-[#64748B]">
            <span>Lokasi Gedung</span>
            <Building2 className="h-4 w-4 text-[#166534]" />
          </div>
          <p className="mt-2 text-lg font-bold text-[#0F172A]">
            {unit.buildingName ?? "Tanpa Gedung"}
          </p>
          <div className="mt-2 space-y-1 text-sm text-[#64748B]">
            <p>Lantai: {unit.floor}</p>
            <p>{unit.notes || "Tidak ada catatan"}</p>
          </div>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-6 py-5">
          <div className="flex items-center justify-between text-sm text-[#64748B]">
            <span>Penyewa Aktif</span>
            <UserCheck className="h-4 w-4 text-[#2563EB]" />
          </div>
          <p className="mt-2 text-lg font-bold text-[#0F172A]">
            {unit.currentTenantName ?? "Kosong"}
          </p>
          <p className="mt-2 text-sm text-[#64748B]">
            {unit.status === "OCCUPIED"
              ? "Terikat kontrak aktif."
              : "Siap untuk penempatan kontrak baru."}
          </p>
        </div>
      </div>

      {/* Inventaris Fasilitas Kamar */}
      <section className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-6 py-5">
        <div className="mb-4">
          <h3 className="text-[18px] font-bold text-[#0F172A]">
            Inventaris Fasilitas Kamar ({unitFacilities.length})
          </h3>
          <p className="mt-0.5 text-sm text-[#64748B]">
            Fasilitas yang terikat langsung ke Unit {unit.unitCode}.
          </p>
        </div>

        <div className="space-y-4">
          {errorBanner && (
            <div className="rounded-lg border border-[#FECACA] bg-[#FEE2E2]/60 px-3 py-2 text-xs text-[#DC2626]">
              {errorBanner}
            </div>
          )}

          <form
            onSubmit={handleAddUnitFacility}
            className="flex flex-col gap-2.5 sm:flex-row"
          >
            <select
              value={facilityType}
              onChange={(e) => setFacilityType(e.target.value)}
              className="h-10 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] px-3 text-sm text-[#0F172A] outline-none focus:border-[#166534]"
            >
              {facilityTypes.length > 0 ? (
                facilityTypes.map((ft) => (
                  <option key={ft.id} value={ft.typeCode}>
                    {ft.typeName} ({ft.typeCode})
                  </option>
                ))
              ) : (
                <>

              <option value="FURNITURE">FURNITURE</option>
              <option value="COOLING">Pendingin Ruangan (COOLING)</option>
              <option value="INTERNET">Internet & Wi-Fi (INTERNET)</option>
              <option value="SANITATION">Sanitasi (SANITATION)</option>
              <option value="SECURITY">Keamanan (SECURITY)</option>
              </>
            )}
            </select>
            <Input
              placeholder="Nama fasilitas kamar (misal: Lemari 2 Pintu)..."
              value={facilityName}
              onChange={(e) => setFacilityName(e.target.value)}
              className="h-10 border-[#E2E8F0] bg-[#FFFFFF]"
              required
            />
            <Button
              type="submit"
              disabled={createMutation.isPending}
              className="h-10 shrink-0 rounded-lg bg-[#166534] px-4 text-sm font-semibold text-[#FFFFFF] hover:bg-[#15803D]"
            >
              <Plus className="mr-1.5 h-4 w-4" />
              Tambah ke Kamar
            </Button>
          </form>

          {unitFacilities.length === 0 ? (
            <p className="py-6 text-center text-sm text-[#64748B]">
              Belum ada fasilitas khusus yang tercatat pada unit ini.
            </p>
          ) : (
            <div className="divide-y divide-[#E2E8F0] rounded-xl border border-[#E2E8F0]">
              {unitFacilities.map((fac) => (
                <div
                  key={fac.id}
                  className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
                >
                  <div>
                    <p className="font-semibold text-[#0F172A]">{fac.name}</p>
                    <p className="text-xs text-[#64748B]">
                      {fac.facilityTypeCode}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusBadge status={fac.condition} />
                    {canDeleteFacility && (
                      <button
                        type="button"
                        onClick={() => {
                          setErrorBanner(null);
                          setDeletingFacility(fac);
                        }}
                        disabled={deleteMutation.isPending}
                        className="text-sm font-medium text-[#DC2626] hover:underline disabled:opacity-50"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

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
              Fasilitas ini akan dinonaktifkan (soft-delete) dari inventaris
              Unit {unit.unitCode}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMutation.isPending}>
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={handleConfirmDeleteFacility}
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