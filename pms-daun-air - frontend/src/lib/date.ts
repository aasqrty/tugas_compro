const BULAN_ID = [
  "jan",
  "feb",
  "mar",
  "apr",
  "mei",
  "jun",
  "jul",
  "agu",
  "sep",
  "okt",
  "nov",
  "des",
] as const;

/**
 * Mengubah string tanggal ("2026-12-22", "2026 12 22", ISO string, atau Date)
 * menjadi format tampilan "22 des 2026".
 */
export function formatDateID(
  value?: string | Date | null,
  fallback = "-"
): string {
  if (!value) return fallback;

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return fallback;
    const dd = String(value.getDate()).padStart(2, "0");
    const mmm = BULAN_ID[value.getMonth()];
    const yyyy = value.getFullYear();
    return `${dd} ${mmm} ${yyyy}`;
  }

  const raw = String(value).trim();
  if (!raw) return fallback;

  // Tangani format "YYYY-MM-DD", "YYYY MM DD", atau "YYYY-MM-DDTHH:mm:ss..."
  const match = raw.match(/^(\d{4})[-\s/](\d{1,2})[-\s/](\d{1,2})/);
  if (match) {
    const yyyy = Number(match[1]);
    const mm = Number(match[2]);
    const dd = Number(match[3]);
    if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
      return `${String(dd).padStart(2, "0")} ${BULAN_ID[mm - 1]} ${yyyy}`;
    }
  }

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return `${String(parsed.getDate()).padStart(2, "0")} ${BULAN_ID[parsed.getMonth()]} ${parsed.getFullYear()}`;
}

/**
 * Opsional: format tanggal + jam ("22 des 2026, 14:30") untuk riwayat / log.
 */
export function formatDateTimeID(
  value?: string | Date | null,
  fallback = "-"
): string {
  if (!value) return fallback;
  const datePart = formatDateID(value, "");
  if (!datePart) return fallback;

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return fallback;
    const hh = String(value.getHours()).padStart(2, "0");
    const min = String(value.getMinutes()).padStart(2, "0");
    return `${datePart}, ${hh}:${min}`;
  }

  const raw = String(value).trim();
  // Jika string hanya berisi tanggal murni tanpa komponen jam, kembalikan tanggal saja
  if (/^\d{4}[-\s/]\d{1,2}[-\s/]\d{1,2}$/.test(raw)) {
    return datePart;
  }

  // Jika string memiliki jam lokal tanpa offset timezone (contoh SQL Server: "2026-12-28 14:30:00")
  const localTimeMatch = raw.match(
    /^\d{4}[-\s/]\d{1,2}[-\s/]\d{1,2}[T\s](\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/
  );
  if (localTimeMatch) {
    const hh = localTimeMatch[1].padStart(2, "0");
    const min = localTimeMatch[2].padStart(2, "0");
    return `${datePart}, ${hh}:${min}`;
  }

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return datePart;

  const hh = String(parsed.getHours()).padStart(2, "0");
  const min = String(parsed.getMinutes()).padStart(2, "0");
  return `${datePart}, ${hh}:${min}`;
}