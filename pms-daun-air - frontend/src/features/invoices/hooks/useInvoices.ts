import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/stores/auth-store";
import {
  addInvoiceDetailItem,
  createDraftInvoice,
  fetchInvoicesByProperty,
  issueInvoice,
} from "../api/invoice.api";

export function useInvoices() {
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  return useQuery({
    queryKey: ["invoices", activePropertyId],
    queryFn: () => fetchInvoicesByProperty(activePropertyId),
  });
}

export function useInvoiceMutations() {
  const queryClient = useQueryClient();
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["invoices", activePropertyId] });
    queryClient.invalidateQueries({
      queryKey: ["dashboard-summary", activePropertyId],
    });
  };

  const createDraftMutation = useMutation({
    mutationFn: createDraftInvoice,
    onSuccess: invalidate,
  });

  const addItemMutation = useMutation({
    mutationFn: ({
      invoiceId,
      item,
    }: {
      invoiceId: string;
      item: { description: string; quantity: number; unitPrice: number };
    }) => addInvoiceDetailItem(invoiceId, item),
    onSuccess: invalidate,
  });

  const issueMutation = useMutation({
    mutationFn: (invoiceId: string) => issueInvoice(invoiceId),
    onSuccess: invalidate,
  });

  return { createDraftMutation, addItemMutation, issueMutation };
}