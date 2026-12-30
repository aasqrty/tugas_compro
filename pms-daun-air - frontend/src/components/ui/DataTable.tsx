import type React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export interface ColumnDef<T> {
  key: string;
  header: string;
  render: (row: T) => React.ReactNode;
  className?: string;
}

export interface DataTablePaginationProps {
  page: number;
  limit: number;
  total: number;
  onPageChange: (page: number) => void;
  onLimitChange?: (limit: number) => void;
}

interface DataTableProps<T> {
  columns: ColumnDef<T>[];
  data: T[];
  keyExtractor: (row: T) => string;
  isLoading?: boolean;
  emptyMessage?: string;
  renderMobileCard?: (row: T) => React.ReactNode;
  rowClassName?: (row: T) => string | undefined;
  pagination?: DataTablePaginationProps;
}

export function DataTable<T>({
  columns,
  data,
  keyExtractor,
  isLoading = false,
  emptyMessage = "Belum ada data untuk ditampilkan.",
  renderMobileCard,
  rowClassName,
  pagination,
}: DataTableProps<T>) {
  if (isLoading) {
    return (
      <div className="space-y-3 rounded-xl border bg-card p-5">
        {Array.from({ length: 5 }).map((_, idx) => (
          <Skeleton key={idx} className="h-10 w-full" />
        ))}
      </div>
    );
  }

  const totalItems = pagination ? Math.max(pagination.total, data.length) : data.length;
  const totalPages = pagination
    ? Math.max(1, Math.ceil(totalItems / Math.max(1, pagination.limit)))
    : 1;
  const currentPage = pagination ? Math.max(1, pagination.page) : 1;
  const startItem =
    totalItems === 0 || data.length === 0
      ? 0
      : (currentPage - 1) * (pagination?.limit ?? data.length) + 1;
  const endItem =
    totalItems === 0 || data.length === 0
      ? 0
      : Math.min(totalItems, startItem + data.length - 1);

  const paginationFooter =
    pagination && (totalItems > 0 || currentPage > 1) ? (
      <div className="flex flex-col items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3 text-xs text-muted-foreground sm:flex-row">
        <div className="flex flex-wrap items-center gap-2">
          <span>
            {totalItems > 0 && data.length > 0
              ? `Menampilkan ${startItem}–${endItem} dari ${totalItems} data`
              : `Total ${totalItems} data`}
          </span>
          {pagination.onLimitChange && (
            <select
              aria-label="Jumlah baris per halaman"
              value={pagination.limit}
              onChange={(e) => {
                pagination.onLimitChange?.(Number(e.target.value));
              }}
              className="h-7 rounded-md border border-input bg-background px-2 text-xs text-foreground outline-none"
            >
              {[10, 20, 50, 100].map((opt) => (
                <option key={opt} value={opt}>
                  {opt} / halaman
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="font-medium text-foreground">
            Hal. {currentPage} / {totalPages}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={currentPage <= 1}
            onClick={() => pagination.onPageChange(currentPage - 1)}
          >
            <ChevronLeft className="mr-1 h-3.5 w-3.5" />
            Sebelumnya
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={currentPage >= totalPages}
            onClick={() => pagination.onPageChange(currentPage + 1)}
          >
            Berikutnya
            <ChevronRight className="ml-1 h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    ) : null;

  if (data.length === 0) {
    return (
      <div className="space-y-3">
        <div className="flex min-h-44 flex-col items-center justify-center rounded-xl border border-dashed bg-card p-8 text-center">
          <p className="text-sm font-medium text-muted-foreground">
            {emptyMessage}
          </p>
        </div>
        {paginationFooter}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Desktop Table */}
      <div className="hidden overflow-hidden rounded-xl border bg-card md:block">
        <Table>
          <TableHeader>
            <TableRow>
              {columns.map((col) => (
                <TableHead
                  key={col.key}
                  className={cn(col.className, "first:pl-6 last:pr-6")}
                >
                  {col.header}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((row) => (
              <TableRow key={keyExtractor(row)} className={rowClassName?.(row)}>
                {columns.map((col) => (
                  <TableCell
                    key={col.key}
                    className={cn(col.className, "first:pl-6 last:pr-6")}
                  >
                    {col.render(row)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Mobile Card List */}
      <div className="space-y-3 md:hidden">
        {data.map((row) =>
          renderMobileCard ? (
            <div key={keyExtractor(row)}>{renderMobileCard(row)}</div>
          ) : (
            <div
              key={keyExtractor(row)}
              className={cn(
                "space-y-2 rounded-xl border bg-card p-4 shadow-xs",
                rowClassName?.(row)
              )}
            >
              {columns.map((col) => (
                <div
                  key={col.key}
                  className="flex flex-wrap items-start justify-between gap-2 text-sm"
                >
                  <span className="shrink-0 text-xs font-medium text-muted-foreground">
                    {col.header}
                  </span>
                  <div className="min-w-0 max-w-full font-medium wrap-break-word">
                    {col.render(row)}
                  </div>
                </div>
              ))}
            </div>
          )
        )}
      </div>

      {paginationFooter}
    </div>
  );
}