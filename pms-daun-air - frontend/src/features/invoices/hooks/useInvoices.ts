import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/stores/auth-store";
import {
  addInvoiceDetailItem,
  createDraftInvoice,
  fetchInvoicesByProperty,
  fetchInvoicesPaginated,
  issueInvoice,
  recordInvoicePayment,
} from "../api/invoice.api";

export function useInvoices(propertyIdOverride?: string) {
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );
  const targetPropertyId = propertyIdOverride ?? activePropertyId;
  return useQuery({
    queryKey: ["invoices", targetPropertyId],
    queryFn: () => fetchInvoicesByProperty(targetPropertyId),
  });
}

export function useInvoicesPaginated(options: {
  propertyId?: string;
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
}) {
  const propertyId = options.propertyId ?? "ALL";
  const page = options.page ?? 1;
  const limit = options.limit ?? 20;
  const search = options.search ?? "";
  const status = options.status ?? "";

  return useQuery({
    queryKey: ["invoices", "paginated", propertyId, page, limit, search, status],
    queryFn: () =>
      fetchInvoicesPaginated({
        propertyId,
        page,
        limit,
        search,
        status,
      }),
  });
}

export function useInvoiceMutations() {
  const queryClient = useQueryClient();

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["invoices"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    queryClient.invalidateQueries({ queryKey: ["notifications"] });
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

  const recordPaymentMutation = useMutation({
    mutationFn: ({
      invoiceId,
      amount,
      referenceNo,
    }: {
      invoiceId: string;
      amount: number;
      referenceNo?: string;
    }) => recordInvoicePayment(invoiceId, { amount, referenceNo }),
    onSuccess: invalidate,
  });

  return {
    createDraftMutation,
    addItemMutation,
    issueMutation,
    recordPaymentMutation,
  };
}