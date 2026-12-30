import { Trash2 } from "lucide-react";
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
import type { StaffRequestItem } from "../api/staff-request.api";

export type StaffRequestCellVariant =
  | "APPROVED"
  | "CREATE_PENDING"
  | "CREATE_REJECTED"
  | "TARGET_PENDING";

interface StaffRequestStatusCellProps {
  variant: StaffRequestCellVariant;
  request?: StaffRequestItem | null;
  onDelete?: (request: StaffRequestItem) => void;
  isDeleting?: boolean;
}

export function StaffRequestStatusCell({
  variant,
  request,
  onDelete,
  isDeleting = false,
}: StaffRequestStatusCellProps) {
  if (variant === "CREATE_PENDING" && request) {
    return (
      <div className="inline-flex flex-wrap items-center justify-end gap-2">
        <Badge
          variant="outline"
          className="border-amber-300 bg-amber-50 text-amber-700"
        >
          Pending
        </Badge>
        {onDelete && (
          <Button
            type="button"
            size="sm"
            variant="destructive"
            disabled={isDeleting}
            onClick={() => onDelete(request)}
            className="h-7 px-2.5 text-xs"
          >
            <Trash2 className="mr-1 h-3.5 w-3.5" />
            Hapus
          </Button>
        )}
      </div>
    );
  }

  if (variant === "TARGET_PENDING" && request) {
    return (
      <div className="inline-flex flex-wrap items-center justify-end gap-2">
        <Badge
          variant="outline"
          className="border-amber-300 bg-amber-50 text-amber-700"
        >
          Pending Request
        </Badge>
        {onDelete && (
          <Button
            type="button"
            size="sm"
            variant="destructive"
            disabled={isDeleting}
            onClick={() => onDelete(request)}
            className="h-7 px-2.5 text-xs"
          >
            <Trash2 className="mr-1 h-3.5 w-3.5" />
            Hapus Request
          </Button>
        )}
      </div>
    );
  }

  if (variant === "CREATE_REJECTED") {
    return (
      <div className="inline-flex flex-col items-end gap-1 text-right">
        <Badge
          variant="outline"
          className="border-red-300 bg-red-50 text-red-700"
        >
          Rejected
        </Badge>
        {request?.reviewNote && (
          <p className="max-w-[220px] text-[11px] leading-snug text-red-600">
            Catatan: {request.reviewNote}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="inline-flex items-center justify-end">
      <Badge
        variant="outline"
        className="border-emerald-300 bg-emerald-50 text-emerald-700"
      >
        Approved
      </Badge>
    </div>
  );
}

interface DeleteStaffRequestDialogProps {
  request: StaffRequestItem | null;
  isDeleting: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void | Promise<void>;
}

export function DeleteStaffRequestDialog({
  request,
  isDeleting,
  onOpenChange,
  onConfirm,
}: DeleteStaffRequestDialogProps) {
  return (
    <AlertDialog
      open={Boolean(request)}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !isDeleting) {
          onOpenChange(false);
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Batalkan & Hapus Request Pending?</AlertDialogTitle>
          <AlertDialogDescription>
            Pengajuan &ldquo;{request?.summary}&rdquo; yang masih berstatus{" "}
            <span className="font-semibold text-foreground">PENDING</span> akan
            dibatalkan dan dihapus permanen sebelum ditinjau Admin.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isDeleting}>Batal</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={isDeleting}
            onClick={(e) => {
              e.preventDefault();
              void onConfirm();
            }}
          >
            {isDeleting ? "Menghapus..." : "Ya, Hapus"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
