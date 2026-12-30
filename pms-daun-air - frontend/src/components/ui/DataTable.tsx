import type React from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export interface ColumnDef<T> {
  key: string;
  header: string;
  render: (row: T) => React.ReactNode;
  className?: string;
}

interface DataTableProps<T> {
  columns: ColumnDef<T>[];
  data: T[];
  keyExtractor: (row: T) => string;
  isLoading?: boolean;
  emptyMessage?: string;
  renderMobileCard?: (row: T) => React.ReactNode;
  rowClassName?: (row: T) => string | undefined;
}

export function DataTable<T>({
  columns,
  data,
  keyExtractor,
  isLoading = false,
  emptyMessage = "Belum ada data untuk ditampilkan.",
  renderMobileCard,
  rowClassName,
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

  if (data.length === 0) {
    return (
      <div className="flex min-h-44 flex-col items-center justify-center rounded-xl border border-dashed bg-card p-8 text-center">
        <p className="text-sm font-medium text-muted-foreground">
          {emptyMessage}
        </p>
      </div>
    );
  }

  return (
    <>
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
    </>
  );
}