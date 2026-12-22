import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQueries, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Building2, ChevronDown, Plus, Search } from "lucide-react";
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
import { Skeleton } from "@/components/ui/skeleton";
import { useAuthStore } from "@/stores/auth-store";
import {
  fetchBuildingsByProperty,
  fetchUnitsByProperty,
  updateBuilding,
} from "../api/property.api";
import {
  usePropertiesList,
  usePropertyMutations,
} from "../hooks/useProperties";
import {
  buildingFormSchema,
  type BuildingFormValues,
} from "../schemas/property.schema";
import type {
  BuildingItem,
  PropertyItem,
  UnitItem,
  UpdateBuildingPayload,
} from "../types/property.types";

const EMPTY_PROPERTIES: PropertyItem[] = [];

function TableSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="divide-y divide-[#E2E8F0]">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="flex items-center justify-between gap-4 px-6 py-4"
        >
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3 w-24" />
          </div>
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-4 w-12" />
          <Skeleton className="h-4 w-12" />
          <Skeleton className="h-4 w-28" />
        </div>
      ))}
    </div>
  );
}

function MobileCardSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="space-y-3 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4"
        >
          <div className="flex items-center justify-between">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="h-4 w-16" />
          </div>
          <Skeleton className="h-4 w-44" />
        </div>
      ))}
    </div>
  );
}

export default function BuildingsPage() {
  const queryClient = useQueryClient();
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  const { data: properties = EMPTY_PROPERTIES, isLoading: isPropertiesLoading } =
    usePropertiesList();

  const [selectedPropertyId, setSelectedPropertyId] = useState<string>("ALL");
  const [buildingSearch, setBuildingSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingBuilding, setEditingBuilding] = useState<BuildingItem | null>(
    null
  );
  const [formPropertyId, setFormPropertyId] = useState(activePropertyId);
  const [buildingError, setBuildingError] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const targetProperties = useMemo(() => {
    if (selectedPropertyId === "ALL") return properties;
    return properties.filter((p) => p.id === selectedPropertyId);
  }, [properties, selectedPropertyId]);

  const buildingQueries = useQueries({
    queries: targetProperties.map((p) => ({
      queryKey: ["buildings", p.id],
      queryFn: () => fetchBuildingsByProperty(p.id),
      staleTime: 5 * 60 * 1000,
    })),
  });

  const unitQueries = useQueries({
    queries: targetProperties.map((p) => ({
      queryKey: ["units", p.id],
      queryFn: () => fetchUnitsByProperty(p.id),
      staleTime: 5 * 60 * 1000,
    })),
  });

  const targetMutationPropId =
    editingBuilding?.propertyId ?? formPropertyId ?? activePropertyId;
  const { createBuildingMutation } =
    usePropertyMutations(targetMutationPropId);

  const updateBuildingMutation = useMutation({
    mutationFn: (payload: UpdateBuildingPayload) => updateBuilding(payload),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({
        queryKey: ["buildings", updated.propertyId],
      });
      queryClient.invalidateQueries({
        queryKey: ["units", updated.propertyId],
      });
    },
  });

  const propertyMap = useMemo(() => {
    const map: Record<string, PropertyItem> = {};
    for (const p of properties) {
      map[p.id] = p;
    }
    return map;
  }, [properties]);

  const allBuildings = useMemo(() => {
    const list: BuildingItem[] = [];
    for (const q of buildingQueries) {
      if (q.data) list.push(...q.data);
    }
    return list;
  }, [buildingQueries]);

  const allUnits = useMemo(() => {
    const list: UnitItem[] = [];
    for (const q of unitQueries) {
      if (q.data) list.push(...q.data);
    }
    return list;
  }, [unitQueries]);

  const roomCountByBuilding = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const u of allUnits) {
      if (u.buildingId) {
        counts[u.buildingId] = (counts[u.buildingId] ?? 0) + 1;
      }
    }
    return counts;
  }, [allUnits]);

  const filteredBuildings = useMemo(() => {
    const q = buildingSearch.trim().toLowerCase();
    if (!q) return allBuildings;
    return allBuildings.filter((b) => {
      const prop = propertyMap[b.propertyId];
      return (
        b.name.toLowerCase().includes(q) ||
        b.buildingCode.toLowerCase().includes(q) ||
        (prop?.name.toLowerCase().includes(q) ?? false) ||
        (prop?.propertyCode.toLowerCase().includes(q) ?? false)
      );
    });
  }, [allBuildings, buildingSearch, propertyMap]);

  const isLoading =
    isPropertiesLoading || buildingQueries.some((q) => q.isLoading);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<BuildingFormValues>({
    resolver: zodResolver(buildingFormSchema),
    defaultValues: {
      buildingCode: "",
      name: "",
      totalFloors: 4,
    },
  });

  const handleOpenAddBuilding = () => {
    const defaultPropId =
      selectedPropertyId !== "ALL"
        ? selectedPropertyId
        : properties.find((p) => p.id === activePropertyId)?.id ??
          properties[0]?.id ??
          activePropertyId;
    const defaultProp = propertyMap[defaultPropId];

    setEditingBuilding(null);
    setFormPropertyId(defaultPropId);
    setBuildingError(null);
    setErrorBanner(null);
    reset({
      buildingCode: "",
      name: "",
      totalFloors: defaultProp?.totalFloors ?? 4,
    });
    setDialogOpen(true);
  };

  const handleOpenEditBuilding = (bld: BuildingItem) => {
    setEditingBuilding(bld);
    setFormPropertyId(bld.propertyId);
    setBuildingError(null);
    setErrorBanner(null);
    reset({
      buildingCode: bld.buildingCode,
      name: bld.name,
      totalFloors: bld.totalFloors,
    });
    setDialogOpen(true);
  };

  const handleModalOpenChange = (nextOpen: boolean) => {
    if (createBuildingMutation.isPending || updateBuildingMutation.isPending) {
      return;
    }
    setDialogOpen(nextOpen);
    if (!nextOpen) {
      setEditingBuilding(null);
      setBuildingError(null);
    }
  };

  const onSubmitBuilding = async (values: BuildingFormValues) => {
    if (createBuildingMutation.isPending || updateBuildingMutation.isPending) {
      return;
    }
    try {
      setBuildingError(null);
      setErrorBanner(null);

      if (editingBuilding) {
        await updateBuildingMutation.mutateAsync({
          id: editingBuilding.id,
          propertyId: editingBuilding.propertyId,
          buildingCode: values.buildingCode.trim().toUpperCase(),
          name: values.name.trim(),
          totalFloors: values.totalFloors,
        });
      } else {
        await createBuildingMutation.mutateAsync({
          propertyId: formPropertyId,
          buildingCode: values.buildingCode.trim().toUpperCase(),
          name: values.name.trim(),
          totalFloors: values.totalFloors,
        });
      }
      setDialogOpen(false);
      setEditingBuilding(null);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Gagal menyimpan data gedung.";
      setBuildingError(msg);
      setErrorBanner(msg);
    }
  };

  const isSubmitting =
    createBuildingMutation.isPending || updateBuildingMutation.isPending;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <h2 className="text-[32px] leading-tight font-bold tracking-tight text-[#0F172A]">
            Buildings
          </h2>
          <p className="mt-1 text-base font-normal text-[#64748B]">
            Manage buildings across properties.
          </p>
        </div>

        <Button
          type="button"
          onClick={handleOpenAddBuilding}
          disabled={properties.length === 0}
          className="h-10 self-start rounded-lg bg-[#166534] px-4 text-sm font-semibold text-[#FFFFFF] hover:bg-[#15803D] sm:self-auto"
        >
          <Plus className="mr-1.5 h-4 w-4" />
          Add Building
        </Button>
      </div>

      {errorBanner && (
        <div className="rounded-xl border border-[#FECACA] bg-[#FEE2E2]/60 px-4 py-3 text-sm text-[#DC2626]">
          {errorBanner}
        </div>
      )}

      {/* Search & Property Filter Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative w-full sm:w-96">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
          <input
            type="text"
            placeholder="Search building..."
            value={buildingSearch}
            onChange={(e) => setBuildingSearch(e.target.value)}
            className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] pr-3 pl-10 text-sm text-[#0F172A] placeholder:text-[#64748B] outline-none focus:border-[#166534]"
          />
        </div>

        <div className="relative w-full sm:w-64">
          <select
            aria-label="Filter properti gedung"
            value={selectedPropertyId}
            onChange={(e) => setSelectedPropertyId(e.target.value)}
            className="h-10 w-full cursor-pointer appearance-none rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] pr-9 pl-3.5 text-sm text-[#0F172A] outline-none focus:border-[#166534]"
          >
            <option value="ALL">All properties</option>
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <ChevronDown
            size={15}
            className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[#64748B]"
          />
        </div>
      </div>

      {/* Desktop Buildings Table */}
      <div className="hidden overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] md:block">
        {isLoading ? (
          <TableSkeleton rows={3} />
        ) : filteredBuildings.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-[#64748B]">
            Belum ada gedung yang sesuai dengan filter pencarian.
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-bold text-[#64748B]">
                    <th className="px-6 py-3.5">Building</th>
                    <th className="px-4 py-3.5">Code</th>
                    <th className="px-4 py-3.5">Floors</th>
                    <th className="px-4 py-3.5">Rooms</th>
                    <th className="px-6 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] text-sm">
                  {filteredBuildings.map((bld) => {
                    const prop = propertyMap[bld.propertyId];
                    const roomCount = roomCountByBuilding[bld.id] ?? 0;
                    return (
                      <tr
                        key={bld.id}
                        className="transition-colors hover:bg-[#F8FAFC]"
                      >
                        <td className="px-6 py-4">
                          <p className="font-bold text-[#0F172A]">{bld.name}</p>
                          <p className="text-xs text-[#64748B]">
                            {prop
                              ? `${prop.name} (${prop.propertyCode})`
                              : `Property #${bld.propertyId}`}
                          </p>
                        </td>
                        <td className="px-4 py-4 text-[#0F172A]">
                          {bld.buildingCode}
                        </td>
                        <td className="px-4 py-4 text-[#0F172A] tabular-nums">
                          {bld.totalFloors}
                        </td>
                        <td className="px-4 py-4 text-[#0F172A] tabular-nums">
                          {roomCount}
                        </td>
                        <td className="px-6 py-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2 text-sm">
                            <Link
                              to={`/units?propertyId=${bld.propertyId}&buildingId=${bld.id}`}
                              className="font-medium text-[#166534] hover:underline"
                            >
                              View Rooms
                            </Link>
                            <span className="text-[#CBD5E1]">·</span>
                            <button
                              type="button"
                              onClick={() => handleOpenEditBuilding(bld)}
                              className="font-medium text-[#166534] hover:underline"
                            >
                              Edit
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="border-t border-[#E2E8F0] px-6 py-3.5 text-xs text-[#64748B]">
              Showing {filteredBuildings.length} records
            </div>
          </>
        )}
      </div>

      {/* Mobile Buildings Card List */}
      <div className="md:hidden">
        {isLoading ? (
          <MobileCardSkeleton count={3} />
        ) : filteredBuildings.length === 0 ? (
          <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-4 py-10 text-center text-sm text-[#64748B]">
            Belum ada gedung yang sesuai dengan filter pencarian.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredBuildings.map((bld) => {
              const prop = propertyMap[bld.propertyId];
              const roomCount = roomCountByBuilding[bld.id] ?? 0;
              return (
                <div
                  key={bld.id}
                  className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4"
                >
                  <div className="flex items-start gap-2.5">
                    <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-[#166534]" />
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-[#0F172A]">{bld.name}</p>
                      <p className="text-xs text-[#64748B]">
                        {bld.buildingCode} · {bld.totalFloors} Floors ·{" "}
                        {roomCount} Rooms
                      </p>
                      {prop && (
                        <p className="mt-0.5 truncate text-xs text-[#64748B]">
                          {prop.name}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-end gap-2 text-sm">
                    <Link
                      to={`/units?propertyId=${bld.propertyId}&buildingId=${bld.id}`}
                      className="font-medium text-[#166534] hover:underline"
                    >
                      View Rooms
                    </Link>
                    <span className="text-[#CBD5E1]">·</span>
                    <button
                      type="button"
                      onClick={() => handleOpenEditBuilding(bld)}
                      className="font-medium text-[#166534] hover:underline"
                    >
                      Edit
                    </button>
                  </div>
                </div>
              );
            })}
            <p className="pt-1 text-center text-xs text-[#64748B]">
              Showing {filteredBuildings.length} records
            </p>
          </div>
        )}
      </div>

      {/* Add / Edit Building Dialog */}
      <Dialog open={dialogOpen} onOpenChange={handleModalOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingBuilding
                ? `Edit Gedung ${editingBuilding.buildingCode}`
                : "Tambah Gedung / Blok Baru"}
            </DialogTitle>
            <DialogDescription>
              {editingBuilding
                ? `Perbarui informasi gedung pada ${
                    propertyMap[editingBuilding.propertyId]?.name ?? "properti"
                  }.`
                : "Daftarkan gedung baru di bawah properti terpilih."}
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={handleSubmit(onSubmitBuilding)}
            className="space-y-3.5"
          >
            {buildingError && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {buildingError}
              </div>
            )}

            {!editingBuilding && (
              <div className="space-y-1.5">
                <Label htmlFor="buildingPropertySelect">Properti</Label>
                <select
                  id="buildingPropertySelect"
                  value={formPropertyId}
                  onChange={(e) => setFormPropertyId(e.target.value)}
                  className="flex h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring"
                >
                  {properties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.propertyCode})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="buildingCode">Kode Gedung</Label>
                <Input
                  id="buildingCode"
                  placeholder="BLD-C"
                  {...register("buildingCode")}
                />
                {errors.buildingCode && (
                  <p className="text-xs text-destructive">
                    {errors.buildingCode.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="totalFloors">Jumlah Lantai</Label>
                <Input
                  id="totalFloors"
                  type="number"
                  min={1}
                  {...register("totalFloors", { valueAsNumber: true })}
                />
                {errors.totalFloors && (
                  <p className="text-xs text-destructive">
                    {errors.totalFloors.message}
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="buildingName">Nama Gedung</Label>
              <Input
                id="buildingName"
                placeholder="Tower Gamma"
                {...register("name")}
              />
              {errors.name && (
                <p className="text-xs text-destructive">
                  {errors.name.message}
                </p>
              )}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleModalOpenChange(false)}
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
                  : editingBuilding
                    ? "Simpan Perubahan"
                    : "Simpan Gedung"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
