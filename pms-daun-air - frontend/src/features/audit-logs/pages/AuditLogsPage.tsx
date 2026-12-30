import { useMemo, useState } from "react";
import { ChevronDown, Eye, RefreshCw, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, type ColumnDef } from "@/components/ui/DataTable";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { useAuditLogs } from "../hooks/useAuditLogs";
import type { AuditLogItem } from "../types/audit.types";

function formatTimestamp(raw: string): string {
    if (!raw) return "-";
    const normalized = raw.includes("T") ? raw : raw.replace(" ", "T");
    const date = new Date(normalized);
    if (Number.isNaN(date.getTime())) return raw;
    return date.toLocaleString("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
    });
}

function prettyJson(raw: string | null): string {
    if (!raw || !raw.trim()) return "-";
    try {
        return JSON.stringify(JSON.parse(raw), null, 2);
    } catch {
        return raw;
    }
}

function getActionBadgeClass(action: string): string {
    const upper = action.toUpperCase();
    if (upper.includes("REJECT") || upper.includes("DELETE")) {
        return "border-red-200 bg-red-50 text-red-700";
    }
    if (
        upper.includes("ACCEPT") ||
        upper.includes("APPROVE") ||
        upper.includes("CREATE")
    ) {
        return "border-emerald-200 bg-emerald-50 text-emerald-700";
    }
    if (upper.includes("UPDATE") || upper.includes("REVIEW")) {
        return "border-amber-200 bg-amber-50 text-amber-800";
    }
    if (upper.includes("LOGIN") || upper.includes("LOGOUT")) {
        return "border-blue-200 bg-blue-50 text-blue-700";
    }
    return "border-slate-200 bg-slate-50 text-slate-700";
}

export default function AuditLogsPage() {
    const { data: logs = [], isLoading, isFetching, isError, error, refetch } =
        useAuditLogs();

    const [searchQuery, setSearchQuery] = useState("");
    const [entityFilter, setEntityFilter] = useState("ALL");
    const [actionFilter, setActionFilter] = useState("ALL");
    const [selectedLog, setSelectedLog] = useState<AuditLogItem | null>(null);

    const entityOptions = useMemo(() => {
        const unique = new Set(logs.map((item) => item.entityName).filter(Boolean));
        return Array.from(unique).sort();
    }, [logs]);

    const actionOptions = useMemo(() => {
        const unique = new Set(logs.map((item) => item.action).filter(Boolean));
        return Array.from(unique).sort();
    }, [logs]);

    const filteredLogs = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return logs.filter((item) => {
            const matchEntity =
                entityFilter === "ALL" || item.entityName === entityFilter;
            const matchAction = actionFilter === "ALL" || item.action === actionFilter;
            const matchSearch =
                !q ||
                item.actorName.toLowerCase().includes(q) ||
                item.entityName.toLowerCase().includes(q) ||
                item.action.toLowerCase().includes(q) ||
                (item.entityId?.toLowerCase().includes(q) ?? false) ||
                (item.ipAddress?.toLowerCase().includes(q) ?? false) ||
                (item.newValues?.toLowerCase().includes(q) ?? false) ||
                (item.oldValues?.toLowerCase().includes(q) ?? false);

            return matchEntity && matchAction && matchSearch;
        });
    }, [logs, entityFilter, actionFilter, searchQuery]);

    const columns: ColumnDef<AuditLogItem>[] = [
        {
            key: "createdAt",
            header: "Waktu",
            render: (row) => (
                <span className="whitespace-nowrap text-xs text-muted-foreground">
                    {formatTimestamp(row.createdAt)}
                </span>
            ),
        },
        {
            key: "actor",
            header: "Pengguna",
            render: (row) => (
                <span className="font-medium text-foreground">
                    {row.actorName || "System"}
                </span>
            ),
        },
        {
            key: "action",
            header: "Aksi",
            render: (row) => (
                <Badge
                    variant="outline"
                    className={`text-xs font-semibold ${getActionBadgeClass(row.action)}`}
                >
                    {row.action}
                </Badge>
            ),
        },
        {
            key: "entity",
            header: "Entitas & ID",
            render: (row) => (
                <div>
                    <p className="font-medium">{row.entityName}</p>
                    <p className="text-xs text-muted-foreground">
                        ID: {row.entityId ?? "-"}
                    </p>
                </div>
            ),
        },
        {
            key: "ipAddress",
            header: "IP Address",
            render: (row) => (
                <span className="font-mono text-xs text-muted-foreground">
                    {row.ipAddress || "-"}
                </span>
            ),
        },
        {
            key: "detail",
            header: "Perubahan",
            render: (row) => (
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setSelectedLog(row)}
                    className="h-8 gap-1.5 text-xs"
                >
                    <Eye className="h-3.5 w-3.5" />
                    Detail
                </Button>
            ),
        },
    ];

    return (
        <div className="space-y-6">
            {/* Page Header */}
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight">Audit Logs</h1>
                    <p className="text-sm text-muted-foreground">
                        Rekam jejak aktivitas pengguna yang bersifat read-only dan dilindungi
                        trigger anti-tamper.
                    </p>
                </div>
                <Button
                    type="button"
                    variant="outline"
                    onClick={() => refetch()}
                    disabled={isFetching}
                    className="h-10 gap-2 self-start sm:self-auto"
                >
                    <RefreshCw
                        className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`}
                    />
                    Muat Ulang
                </Button>
            </div>

            {isError && (
                <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                    {error instanceof Error
                        ? error.message
                        : "Gagal memuat data audit log dari server."}
                </div>
            )}

            {/* Search & Filter Toolbar */}
            <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
                <div className="relative w-full lg:w-72">
                    <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
                    <input
                        type="text"
                        placeholder="Cari user, entitas, aksi, IP..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] pr-3 pl-10 text-sm text-[#0F172A] placeholder:text-[#64748B] outline-none focus:border-[#166534]"
                    />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:flex lg:items-center">
                    <div className="relative">
                        <select
                            aria-label="Filter entitas"
                            value={entityFilter}
                            onChange={(e) => setEntityFilter(e.target.value)}
                            className="h-10 w-full cursor-pointer appearance-none rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] pr-9 pl-3.5 text-sm text-[#0F172A] outline-none focus:border-[#166534] lg:w-48"
                        >
                            <option value="ALL">All entities</option>
                            {entityOptions.map((entity) => (
                                <option key={entity} value={entity}>
                                    {entity}
                                </option>
                            ))}
                        </select>
                        <ChevronDown
                            size={15}
                            className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[#64748B]"
                        />
                    </div>

                    <div className="relative">
                        <select
                            aria-label="Filter aksi"
                            value={actionFilter}
                            onChange={(e) => setActionFilter(e.target.value)}
                            className="h-10 w-full cursor-pointer appearance-none rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] pr-9 pl-3.5 text-sm text-[#0F172A] outline-none focus:border-[#166534] lg:w-48"
                        >
                            <option value="ALL">All actions</option>
                            {actionOptions.map((action) => (
                                <option key={action} value={action}>
                                    {action}
                                </option>
                            ))}
                        </select>
                        <ChevronDown
                            size={15}
                            className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[#64748B]"
                        />
                    </div>
                </div>
            </div>

            <DataTable
                columns={columns}
                data={filteredLogs}
                keyExtractor={(row) => row.id}
                isLoading={isLoading}
                emptyMessage="Belum ada catatan audit log yang sesuai dengan filter."
            />

            {/* Detail Modal */}
            <Dialog
                open={Boolean(selectedLog)}
                onOpenChange={(nextOpen) => {
                    if (!nextOpen) setSelectedLog(null);
                }}
            >
                <DialogContent className="sm:max-w-2xl">
                    <DialogHeader>
                        <DialogTitle>
                            Detail Log: {selectedLog?.action} — {selectedLog?.entityName}
                        </DialogTitle>
                        <DialogDescription>
                            {selectedLog
                                ? `${formatTimestamp(selectedLog.createdAt)} · Oleh ${selectedLog.actorName || "System"} · IP ${selectedLog.ipAddress || "-"}`
                                : ""}
                        </DialogDescription>
                    </DialogHeader>

                    {selectedLog && (
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <p className="text-xs font-semibold text-muted-foreground uppercase">
                                    Data Sebelumnya
                                </p>
                                <pre className="max-h-72 overflow-auto rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 font-mono text-xs text-[#0F172A]">
                                    {prettyJson(selectedLog.oldValues)}
                                </pre>
                            </div>
                            <div className="space-y-1.5">
                                <p className="text-xs font-semibold text-muted-foreground uppercase">
                                    Data Sesudahnya
                                </p>
                                <pre className="max-h-72 overflow-auto rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 font-mono text-xs text-[#0F172A]">
                                    {prettyJson(selectedLog.newValues)}
                                </pre>
                            </div>
                        </div>
                    )}
                </DialogContent>
            </Dialog>
        </div>
    );
}