import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
    AlertTriangle,
    CheckCircle2,
    ExternalLink,
    GitBranch,
    Loader2,
    RefreshCw,
    Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import {
    deleteDependencyItem,
    fetchDependencies,
    permanentDeleteRootEntity,
    type DependencyChildEntityType,
    type DependencyItem,
    type DependencyRootType,
} from "@/lib/dependency.api";

interface TrashDependenciesDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    entityType: DependencyRootType;
    entityId: string | null;
    entityName?: string;
    onDeleted?: () => void;
}

const ENTITY_LABEL: Record<DependencyRootType, string> = {
    PROPERTY: "Properti",
    BUILDING: "Gedung",
    UNIT: "Unit",
    FACILITY: "Fasilitas",
};

// Urutan hapus dari bawah ke atas agar tidak terbentur FK anak -> induk
const DELETE_ORDER: Record<DependencyChildEntityType, number> = {
    CONTRACT: 1,
    FACILITY: 2,
    UNIT: 3,
    BUILDING: 4,
    EXPENSE: 5,
    STAFF: 6,
    COMPLAINT: 7,
    MAINTENANCE: 8,
    STAFF_REQUEST: 9,
};

const CACHE_KEY_PREFIXES = [
    "propert",
    "building",
    "unit",
    "facilit",
    "contract",
    "maintenance",
    "complaint",
    "master-complaint",
    "staff-request",
    "invoice",
    "expense",
    "dashboard",
    "notification",
];

function getStatusBadgeClass(status: string, isDeleted: boolean): string {
    const upper = status.toUpperCase();
    if (isDeleted || upper === "TRASH") {
        return "bg-[#FEE2E2] text-[#DC2626]";
    }
    if (upper === "OCCUPIED" || upper === "ACTIVE" || upper === "OPEN") {
        return "bg-[#FEF3C7] text-[#92400E]";
    }
    return "bg-[#F1F5F9] text-[#475569]";
}

function getStatusLabel(status: string, isDeleted: boolean): string {
    if (isDeleted) return "Di Sampah";
    switch (status.toUpperCase()) {
        case "ACTIVE":
            return "Aktif";
        case "OCCUPIED":
            return "Sedang Dihuni";
        case "AVAILABLE":
            return "Tersedia";
        case "MAINTENANCE":
            return "Perbaikan";
        case "RECORDED":
            return "Tercatat";
        case "TRASH":
            return "Di Sampah";
        default:
            return status;
    }
}

function TrashDependenciesBody({
    entityType,
    entityId,
    entityName,
    onClose,
    onDeleted,
    onBusyChange,
}: {
    entityType: DependencyRootType;
    entityId: string;
    entityName?: string;
    onClose: () => void;
    onDeleted?: () => void;
    onBusyChange: (busy: boolean) => void;
}) {
    const queryClient = useQueryClient();
    const [confirmItemKey, setConfirmItemKey] = useState<string | null>(null);
    const [deletingItemKey, setDeletingItemKey] = useState<string | null>(null);
    const [confirmBatchDelete, setConfirmBatchDelete] = useState(false);
    const [batchProgress, setBatchProgress] = useState<{
        current: number;
        total: number;
    } | null>(null);
    const [confirmRootDelete, setConfirmRootDelete] = useState(false);
    const [isDeletingRoot, setIsDeletingRoot] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);
    const [actionSuccess, setActionSuccess] = useState<string | null>(null);

    const { data, isLoading, isFetching, error, refetch } = useQuery({
        queryKey: ["trash-dependencies", entityType, entityId],
        queryFn: () => fetchDependencies(entityType, entityId),
        staleTime: 0,
    });

    // Tangkap semua variasi queryKey (aktif maupun Trash) secara otomatis
    const invalidateRelatedCaches = async () => {
        await queryClient.invalidateQueries({
            predicate: (query) =>
                query.queryKey.some(
                    (part) =>
                        typeof part === "string" &&
                        CACHE_KEY_PREFIXES.some((prefix) =>
                            part.toLowerCase().includes(prefix)
                        )
                ),
        });
    };

    const actionableItems = useMemo(() => {
        if (!data) return [];
        return data.groups
            .flatMap((g) => g.items)
            .filter((item) => item.canAction && item.actionType !== "NONE")
            .sort(
                (a, b) =>
                    (DELETE_ORDER[a.entityType] ?? 99) -
                    (DELETE_ORDER[b.entityType] ?? 99)
            );
    }, [data]);

    const isBusy =
        Boolean(deletingItemKey) || Boolean(batchProgress) || isDeletingRoot;

    const handleDeleteItem = async (item: DependencyItem, rowKey: string) => {
        if (isBusy) return;
        setActionError(null);
        setActionSuccess(null);
        setDeletingItemKey(rowKey);
        onBusyChange(true);
        try {
            await deleteDependencyItem(item);
            setConfirmItemKey(null);
            setActionSuccess(`"${item.name}" berhasil dihapus.`);
        } catch (err) {
            setConfirmItemKey(null);
            setActionError(
                err instanceof Error ? err.message : `Gagal menghapus "${item.name}".`
            );
        } finally {
            setDeletingItemKey(null);
            await invalidateRelatedCaches();
            await refetch();
            onBusyChange(false);
        }
    };

    const handleBatchDeleteSafeItems = async () => {
        if (isBusy || actionableItems.length === 0) return;
        setActionError(null);
        setActionSuccess(null);
        setConfirmBatchDelete(false);
        setConfirmItemKey(null);
        setConfirmRootDelete(false);
        onBusyChange(true);

        const targets = [...actionableItems];
        let deletedCount = 0;
        const failedNames: string[] = [];

        try {
            for (let i = 0; i < targets.length; i++) {
                const item = targets[i];
                setBatchProgress({ current: i + 1, total: targets.length });
                try {
                    await deleteDependencyItem(item);
                    deletedCount++;
                } catch {
                    failedNames.push(item.name);
                }
            }

            if (deletedCount > 0) {
                setActionSuccess(
                    `${deletedCount} dari ${targets.length} item aman berhasil dihapus.`
                );
            }
            if (failedNames.length > 0) {
                setActionError(
                    `Sebagian item gagal dihapus (${failedNames.slice(0, 3).join(", ")}${failedNames.length > 3 ? ", ..." : ""
                    }). Silakan muat ulang dan periksa relasinya.`
                );
            }
        } finally {
            setBatchProgress(null);
            await invalidateRelatedCaches();
            await refetch();
            onBusyChange(false);
        }
    };

    const handlePermanentDeleteRoot = async () => {
        if (isBusy) return;
        setActionError(null);
        setActionSuccess(null);
        setIsDeletingRoot(true);
        onBusyChange(true);
        try {
            await permanentDeleteRootEntity(entityType, entityId);
            await invalidateRelatedCaches();
            setConfirmRootDelete(false);
            onBusyChange(false);
            onDeleted?.();
            onClose();
        } catch (err) {
            setConfirmRootDelete(false);
            setActionError(
                err instanceof Error
                    ? err.message
                    : `Gagal menghapus permanen ${ENTITY_LABEL[entityType].toLowerCase()}.`
            );
            await refetch();
            onBusyChange(false);
        } finally {
            setIsDeletingRoot(false);
        }
    };

    const displayName = data?.entityName || entityName || `#${entityId}`;
    const rootLabel = ENTITY_LABEL[entityType];

    return (
        <div className="flex max-h-[90dvh] flex-col">
            {/* Header Sticky */}
            <div className="shrink-0 border-b border-[#E2E8F0] px-6 pt-6 pb-4">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 pr-6 text-[#0F172A]">
                        <GitBranch className="h-5 w-5 shrink-0 text-[#166534]" />
                        <span className="truncate">Item Terkait — {displayName}</span>
                    </DialogTitle>
                    <DialogDescription>
                        Daftar data yang terhubung dengan {rootLabel.toLowerCase()} ini.
                        Item yang aman dapat langsung dihapus dari sini tanpa berpindah
                        halaman.
                    </DialogDescription>
                </DialogHeader>
            </div>

            {/* Body Scrollable (Single Scrollbar) */}
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
                {actionError && (
                    <div className="rounded-lg border border-[#FECACA] bg-[#FEE2E2]/60 px-3.5 py-2.5 text-sm text-[#DC2626]">
                        {actionError}
                    </div>
                )}

                {actionSuccess && (
                    <div className="rounded-lg border border-[#BBF7D0] bg-[#DCFCE7]/60 px-3.5 py-2.5 text-sm text-[#166534]">
                        {actionSuccess}
                    </div>
                )}

                {isLoading ? (
                    <div className="flex items-center justify-center gap-2 py-12 text-sm text-[#64748B]">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Memeriksa data terkait...
                    </div>
                ) : error ? (
                    <div className="space-y-3 rounded-lg border border-[#FECACA] bg-[#FEE2E2]/60 px-4 py-4 text-sm text-[#DC2626]">
                        <p>
                            {error instanceof Error
                                ? error.message
                                : "Gagal memuat daftar item terkait."}
                        </p>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => void refetch()}
                        >
                            <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                            Coba Lagi
                        </Button>
                    </div>
                ) : data ? (
                    <>
                        {/* Banner Ringkasan Status */}
                        {data.canPermanentDelete ? (
                            <div className="flex items-start gap-2.5 rounded-lg border border-[#BBF7D0] bg-[#DCFCE7]/60 px-3.5 py-3 text-sm text-[#166534]">
                                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                                <div className="min-w-0 flex-1">
                                    <p className="font-semibold">Siap dihapus permanen</p>
                                    <p className="mt-0.5 text-xs text-[#166534]/90">
                                        Tidak ada penghalang aktif yang tersisa.{" "}
                                        {entityType === "PROPERTY" && data.groups.length > 0
                                            ? "Gedung, unit, atau fasilitas kosong yang masih tampil di bawah akan ikut terhapus otomatis (dan penugasan staff dilepas)."
                                            : `Anda dapat langsung menghapus permanen ${rootLabel.toLowerCase()} ini.`}
                                    </p>
                                </div>
                            </div>
                        ) : (
                            <div className="flex flex-col gap-2.5 rounded-lg border border-[#FECACA] bg-[#FEE2E2]/60 px-3.5 py-3 text-sm text-[#DC2626] sm:flex-row sm:items-center sm:justify-between">
                                <div className="flex items-start gap-2.5">
                                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                                    <div className="min-w-0 flex-1">
                                        <p className="font-semibold">
                                            Masih ada {data.totalBlockingCount} penghalang penghapusan
                                        </p>
                                        <p className="mt-0.5 text-xs text-[#DC2626]/90">
                                            Bersihkan item yang dapat dihapus langsung di bawah, atau
                                            buka halaman terkait untuk item yang bersifat riwayat.
                                        </p>
                                    </div>
                                </div>

                                {actionableItems.length > 1 && (
                                    <div className="flex shrink-0 items-center gap-2 pl-6 sm:pl-0">
                                        {batchProgress ? (
                                            <span className="inline-flex items-center gap-1.5 rounded-md bg-[#DC2626] px-2.5 py-1.5 text-xs font-semibold text-[#FFFFFF]">
                                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                Menghapus {batchProgress.current}/{batchProgress.total}
                                                ...
                                            </span>
                                        ) : confirmBatchDelete ? (
                                            <>
                                                <button
                                                    type="button"
                                                    disabled={isBusy}
                                                    onClick={() => setConfirmBatchDelete(false)}
                                                    className="rounded-md border border-[#FECACA] bg-[#FFFFFF] px-2.5 py-1.5 text-xs font-medium text-[#475569] hover:bg-[#F8FAFC]"
                                                >
                                                    Batal
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={isBusy}
                                                    onClick={() => void handleBatchDeleteSafeItems()}
                                                    className="rounded-md bg-[#DC2626] px-2.5 py-1.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#B91C1C]"
                                                >
                                                    Ya, Hapus ({actionableItems.length})
                                                </button>
                                            </>
                                        ) : (
                                            <button
                                                type="button"
                                                disabled={isBusy}
                                                onClick={() => {
                                                    setActionError(null);
                                                    setActionSuccess(null);
                                                    setConfirmItemKey(null);
                                                    setConfirmRootDelete(false);
                                                    setConfirmBatchDelete(true);
                                                }}
                                                className="inline-flex items-center gap-1 rounded-md bg-[#DC2626] px-2.5 py-1.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#B91C1C] disabled:opacity-50"
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                                Bersihkan Item Aman ({actionableItems.length})
                                            </button>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Daftar Grup Relasi */}
                        {data.groups.length === 0 ? (
                            <div className="rounded-lg border border-dashed border-[#E2E8F0] px-4 py-8 text-center text-sm text-[#64748B]">
                                Tidak ada data lain yang terhubung dengan{" "}
                                {rootLabel.toLowerCase()} ini.
                            </div>
                        ) : (
                            <div className="space-y-4">
                                {data.groups.map((group) => (
                                    <div key={group.key} className="space-y-2">
                                        <div className="flex items-center justify-between">
                                            <h4 className="text-xs font-bold tracking-wide text-[#475569] uppercase">
                                                {group.label}
                                            </h4>
                                            <span className="rounded-full bg-[#F1F5F9] px-2 py-0.5 text-xs font-semibold text-[#475569] tabular-nums">
                                                {group.items.length}
                                            </span>
                                        </div>

                                        <div className="divide-y divide-[#E2E8F0] rounded-lg border border-[#E2E8F0] bg-[#FFFFFF]">
                                            {group.items.map((item) => {
                                                const rowKey = `${group.key}-${item.entityType}-${item.id}`;
                                                const isRowDeleting = deletingItemKey === rowKey;
                                                const isConfirming = confirmItemKey === rowKey;
                                                const canDelete =
                                                    item.canAction && item.actionType !== "NONE";

                                                return (
                                                    <div
                                                        key={rowKey}
                                                        className="flex flex-col gap-2.5 p-3 sm:flex-row sm:items-center sm:justify-between"
                                                    >
                                                        <div className="min-w-0 flex-1 space-y-1">
                                                            <div className="flex flex-wrap items-center gap-2">
                                                                <span className="font-semibold text-[#0F172A] break-words">
                                                                    {item.name}
                                                                </span>
                                                                <span className="text-xs text-[#64748B]">
                                                                    {item.code}
                                                                </span>
                                                                <span
                                                                    className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${getStatusBadgeClass(item.status, item.isDeleted)}`}
                                                                >
                                                                    {getStatusLabel(item.status, item.isDeleted)}
                                                                </span>
                                                            </div>

                                                            {item.blockReason && (
                                                                <p className="text-xs text-[#64748B]">
                                                                    {item.blockReason}
                                                                </p>
                                                            )}
                                                        </div>

                                                        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
                                                            {canDelete ? (
                                                                isConfirming ? (
                                                                    <>
                                                                        <button
                                                                            type="button"
                                                                            disabled={isBusy}
                                                                            onClick={() => setConfirmItemKey(null)}
                                                                            className="rounded-md border border-[#E2E8F0] px-2.5 py-1 text-xs font-medium text-[#475569] hover:bg-[#F8FAFC] disabled:opacity-50"
                                                                        >
                                                                            Batal
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            disabled={isBusy}
                                                                            onClick={() =>
                                                                                void handleDeleteItem(item, rowKey)
                                                                            }
                                                                            className="inline-flex items-center gap-1 rounded-md bg-[#DC2626] px-2.5 py-1 text-xs font-semibold text-[#FFFFFF] hover:bg-[#B91C1C] disabled:opacity-50"
                                                                        >
                                                                            {isRowDeleting ? (
                                                                                <>
                                                                                    <Loader2 className="h-3 w-3 animate-spin" />
                                                                                    Menghapus...
                                                                                </>
                                                                            ) : (
                                                                                "Ya, Hapus"
                                                                            )}
                                                                        </button>
                                                                    </>
                                                                ) : (
                                                                    <button
                                                                        type="button"
                                                                        disabled={isBusy}
                                                                        onClick={() => {
                                                                            setActionError(null);
                                                                            setActionSuccess(null);
                                                                            setConfirmBatchDelete(false);
                                                                            setConfirmRootDelete(false);
                                                                            setConfirmItemKey(rowKey);
                                                                        }}
                                                                        className="inline-flex items-center gap-1 rounded-md border border-[#FECACA] bg-[#FEE2E2]/50 px-2.5 py-1 text-xs font-semibold text-[#DC2626] hover:bg-[#FEE2E2] disabled:opacity-50"
                                                                    >
                                                                        <Trash2 className="h-3 w-3" />
                                                                        {item.actionType === "DELETE_DIRECT"
                                                                            ? "Hapus"
                                                                            : "Hapus Permanen"}
                                                                    </button>
                                                                )
                                                            ) : (
                                                                item.navigatePath && (
                                                                    <Link
                                                                        to={item.navigatePath}
                                                                        onClick={onClose}
                                                                        className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-xs font-medium text-[#166534] hover:bg-[#F1F5F9]"
                                                                    >
                                                                        Buka Halaman
                                                                        <ExternalLink className="h-3 w-3" />
                                                                    </Link>
                                                                )
                                                            )}
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </>
                ) : null}
            </div>

            {/* Footer Sticky */}
            <DialogFooter className="shrink-0 flex-col-reverse gap-2 border-t border-[#E2E8F0] px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2">
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void refetch()}
                        disabled={isFetching || isBusy}
                    >
                        <RefreshCw
                            className={`mr-1.5 h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`}
                        />
                        Muat Ulang
                    </Button>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={onClose}
                        disabled={isBusy}
                    >
                        Tutup
                    </Button>
                </div>

                {data?.canPermanentDelete &&
                    (confirmRootDelete ? (
                        <div className="flex items-center gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setConfirmRootDelete(false)}
                                disabled={isDeletingRoot}
                            >
                                Batal
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                onClick={() => void handlePermanentDeleteRoot()}
                                disabled={isDeletingRoot}
                                className="bg-[#DC2626] text-[#FFFFFF] hover:bg-[#B91C1C]"
                            >
                                {isDeletingRoot ? (
                                    <>
                                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                                        Menghapus...
                                    </>
                                ) : (
                                    "Ya, Hapus Permanen"
                                )}
                            </Button>
                        </div>
                    ) : (
                        <Button
                            type="button"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => {
                                setActionError(null);
                                setActionSuccess(null);
                                setConfirmItemKey(null);
                                setConfirmBatchDelete(false);
                                setConfirmRootDelete(true);
                            }}
                            className="bg-[#DC2626] text-[#FFFFFF] hover:bg-[#B91C1C]"
                        >
                            <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                            Hapus Permanen Sekarang
                        </Button>
                    ))}
            </DialogFooter>
        </div>
    );
}

export function TrashDependenciesDialog({
    open,
    onOpenChange,
    entityType,
    entityId,
    entityName,
    onDeleted,
}: TrashDependenciesDialogProps) {
    const [isBusy, setIsBusy] = useState(false);

    return (
        <Dialog
            open={open}
            onOpenChange={(nextOpen) => {
                if (!nextOpen && isBusy) return;
                onOpenChange(nextOpen);
            }}
        >
            <DialogContent className="w-[calc(100vw-1.5rem)] overflow-hidden p-0 sm:max-w-2xl">
                {open && entityId ? (
                    <TrashDependenciesBody
                        key={`${entityType}-${entityId}`}
                        entityType={entityType}
                        entityId={entityId}
                        entityName={entityName}
                        onClose={() => onOpenChange(false)}
                        onDeleted={onDeleted}
                        onBusyChange={setIsBusy}
                    />
                ) : null}
            </DialogContent>
        </Dialog>
    );
}