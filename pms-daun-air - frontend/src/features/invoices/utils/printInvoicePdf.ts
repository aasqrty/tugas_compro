import { formatDateID } from "@/lib/date";
import { formatRupiah } from "@/lib/utils";
import type { InvoiceItem } from "../types/invoice.types";

function escapeHtml(value: string): string {
    return value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function getStatusStyle(status: string): {
    label: string;
    bg: string;
    color: string;
    border: string;
} {
    switch (status.toUpperCase()) {
        case "PAID":
            return {
                label: "LUNAS (PAID)",
                bg: "#DCFCE7",
                color: "#166534",
                border: "#86EFAC",
            };
        case "ISSUED":
            return {
                label: "DITERBITKAN (ISSUED)",
                bg: "#DBEAFE",
                color: "#1D4ED8",
                border: "#93C5FD",
            };
        case "PARTIALLY_PAID":
            return {
                label: "DIBAYAR SEBAGIAN",
                bg: "#FEF3C7",
                color: "#92400E",
                border: "#FCD34D",
            };
        case "OVERDUE":
            return {
                label: "JATUH TEMPO (OVERDUE)",
                bg: "#FEE2E2",
                color: "#B91C1C",
                border: "#FCA5A5",
            };
        default:
            return {
                label: status.toUpperCase() || "DRAFT",
                bg: "#F1F5F9",
                color: "#334155",
                border: "#CBD5E1",
            };
    }
}

function buildInvoiceHtml(invoice: InvoiceItem): string {
    const items = Array.isArray(invoice.items) ? invoice.items : [];
    const badge = getStatusStyle(invoice.status);
    const printedAt = new Date().toLocaleString("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });

    const rowsHtml =
        items.length > 0
            ? items
                .map(
                    (item, idx) => `
              <tr>
                <td class="col-no">${idx + 1}</td>
                <td class="col-desc">${escapeHtml(item.description)}</td>
                <td class="col-num">${item.quantity}</td>
                <td class="col-num">${escapeHtml(formatRupiah(item.unitPrice))}</td>
                <td class="col-num strong">${escapeHtml(formatRupiah(item.subtotal))}</td>
              </tr>
            `
                )
                .join("")
            : `
          <tr>
            <td colspan="5" class="empty-row">
              Belum ada rincian komponen biaya pada tagihan ini.
            </td>
          </tr>
        `;

    return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>Invoice-${escapeHtml(invoice.invoiceNumber)}</title>
  <style>
    @page {
      size: A4;
      margin: 16mm;
    }
    * {
      box-sizing: border-box;
    }
    body {
      margin: 0;
      font-family: "Segoe UI", Arial, Helvetica, sans-serif;
      color: #0f172a;
      background: #ffffff;
      font-size: 13px;
      line-height: 1.5;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      padding-bottom: 18px;
      border-bottom: 2px solid #166534;
    }
    .brand-name {
      margin: 0;
      font-size: 22px;
      font-weight: 700;
      color: #166534;
      letter-spacing: -0.3px;
    }
    .brand-sub {
      margin: 2px 0 0;
      font-size: 12px;
      color: #64748b;
    }
    .doc-meta {
      text-align: right;
    }
    .doc-title {
      margin: 0;
      font-size: 24px;
      font-weight: 800;
      letter-spacing: 1px;
      color: #0f172a;
    }
    .doc-number {
      margin: 2px 0 8px;
      font-size: 13px;
      font-weight: 600;
      color: #475569;
    }
    .status-badge {
      display: inline-block;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      background: ${badge.bg};
      color: ${badge.color};
      border: 1px solid ${badge.border};
    }
    .info-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 20px;
      margin: 22px 0;
      padding: 16px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
    }
    .info-label {
      margin: 0 0 6px;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: #64748b;
    }
    .info-primary {
      margin: 0 0 4px;
      font-size: 15px;
      font-weight: 700;
      color: #0f172a;
    }
    .info-row {
      margin: 2px 0;
      font-size: 12.5px;
      color: #334155;
    }
    .info-row strong {
      color: #0f172a;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 8px;
    }
    thead th {
      background: #166534;
      color: #ffffff;
      font-size: 12px;
      font-weight: 600;
      text-align: left;
      padding: 10px 12px;
    }
    thead th.col-num {
      text-align: right;
    }
    thead th.col-no {
      width: 44px;
      text-align: center;
    }
    tbody td {
      padding: 10px 12px;
      border-bottom: 1px solid #e2e8f0;
      vertical-align: top;
    }
    tbody tr:nth-child(even) {
      background: #f8fafc;
    }
    td.col-no {
      text-align: center;
      color: #64748b;
    }
    td.col-num {
      text-align: right;
      white-space: nowrap;
    }
    td.strong {
      font-weight: 600;
    }
    .empty-row {
      text-align: center;
      color: #64748b;
      padding: 20px;
      font-style: italic;
    }
    .summary-wrap {
      display: flex;
      justify-content: flex-end;
      margin-top: 18px;
    }
    .summary-box {
      width: 280px;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      overflow: hidden;
    }
    .summary-row {
      display: flex;
      justify-content: space-between;
      padding: 10px 14px;
      font-size: 13px;
      border-bottom: 1px solid #e2e8f0;
    }
    .summary-total {
      display: flex;
      justify-content: space-between;
      padding: 12px 14px;
      background: #dcfce7;
      color: #166534;
      font-size: 15px;
      font-weight: 700;
    }
    .notes {
      margin-top: 28px;
      padding: 14px 16px;
      border-left: 3px solid #166534;
      background: #f8fafc;
      font-size: 12px;
      color: #475569;
    }
    .notes strong {
      display: block;
      margin-bottom: 4px;
      color: #0f172a;
    }
    .footer {
      margin-top: 40px;
      padding-top: 12px;
      border-top: 1px solid #e2e8f0;
      display: flex;
      justify-content: space-between;
      font-size: 11px;
      color: #94a3b8;
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1 class="brand-name">Daun Air Corp.</h1>
      <p class="brand-sub">Property Management System — Tagihan Resmi Sewa Properti</p>
    </div>
    <div class="doc-meta">
      <p class="doc-title">INVOICE</p>
      <p class="doc-number">${escapeHtml(invoice.invoiceNumber)}</p>
      <span class="status-badge">${escapeHtml(badge.label)}</span>
    </div>
  </div>

  <div class="info-grid">
    <div>
      <p class="info-label">Ditagihkan Kepada</p>
      <p class="info-primary">${escapeHtml(invoice.customerName || "Penghuni")}</p>
      <p class="info-row">Unit / Kamar: <strong>${escapeHtml(invoice.unitCode || "-")}</strong></p>
      <p class="info-row">No. Kontrak: <strong>${escapeHtml(invoice.contractNumber || "-")}</strong></p>
    </div>
    <div>
      <p class="info-label">Informasi Tagihan</p>
      <p class="info-row">Nomor Invoice: <strong>${escapeHtml(invoice.invoiceNumber)}</strong></p>
      <p class="info-row">Tanggal Terbit: <strong>${escapeHtml(formatDateID(invoice.invoiceDate))}</strong></p>
      <p class="info-row">Jatuh Tempo: <strong>${escapeHtml(formatDateID(invoice.dueDate))}</strong></p>
      <p class="info-row">Jumlah Komponen: <strong>${items.length} item</strong></p>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th class="col-no">No</th>
        <th>Deskripsi Komponen Biaya</th>
        <th class="col-num">Qty</th>
        <th class="col-num">Harga Satuan</th>
        <th class="col-num">Subtotal</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>

  <div class="summary-wrap">
    <div class="summary-box">
      <div class="summary-row">
        <span>Subtotal</span>
        <span>${escapeHtml(formatRupiah(invoice.totalAmount))}</span>
      </div>
      <div class="summary-total">
        <span>Total Tagihan</span>
        <span>${escapeHtml(formatRupiah(invoice.totalAmount))}</span>
      </div>
    </div>
  </div>

  <div class="notes">
    <strong>Catatan Pembayaran</strong>
    Mohon lakukan pembayaran sebelum tanggal jatuh tempo (${escapeHtml(formatDateID(invoice.dueDate))}) dengan mencantumkan nomor invoice <strong>${escapeHtml(invoice.invoiceNumber)}</strong> sebagai referensi pembayaran.
  </div>

  <div class="footer">
    <span>Dokumen ini dihasilkan secara otomatis oleh PMS Daun Air Corp.</span>
    <span>Dicetak pada ${escapeHtml(printedAt)}</span>
  </div>
</body>
</html>`;
}

export function printInvoicePdf(invoice: InvoiceItem): void {
    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    iframe.setAttribute("aria-hidden", "true");
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
        document.body.removeChild(iframe);
        return;
    }

    const prevTitle = document.title;
    document.title = `Invoice-${invoice.invoiceNumber}`;

    doc.open();
    doc.write(buildInvoiceHtml(invoice));
    doc.close();

    const cleanup = () => {
        document.title = prevTitle;
        if (iframe.parentNode) {
            iframe.parentNode.removeChild(iframe);
        }
    };

    iframe.contentWindow.onafterprint = cleanup;

    setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        // Fallback cleanup jika browser tidak memicu onafterprint
        setTimeout(cleanup, 60_000);
    }, 150);
}