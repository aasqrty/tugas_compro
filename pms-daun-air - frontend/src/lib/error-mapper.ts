const ERROR_CODE_MESSAGES: Record<string, string> = {
    INVALID_PAYLOAD:
        "Data yang dikirim belum sesuai format. Periksa kembali isian formulir Anda.",
    VALIDATION_ERROR:
        "Beberapa data wajib belum diisi dengan benar. Silakan periksa kembali formulir Anda.",
    INVALID_ID: "Data yang dipilih tidak valid atau sudah tidak tersedia.",
    INVALID_CREDENTIALS: "Email atau kata sandi salah. Silakan coba lagi.",
    UNAUTHORIZED: "Sesi Anda telah berakhir. Silakan login kembali.",
    INVALID_TOKEN: "Sesi login Anda tidak valid atau sudah kedaluwarsa. Silakan login kembali.",
    TOKEN_REVOKED: "Sesi Anda telah berakhir. Silakan login kembali.",
    FORBIDDEN: "Anda tidak memiliki izin untuk melakukan tindakan ini.",
    FORBIDDEN_PROPERTY: "Anda hanya dapat mengakses data pada properti yang ditugaskan.",
    TOO_MANY_REQUESTS:
        "Terlalu banyak percobaan. Silakan tunggu 1 menit lalu coba lagi.",
    DB_ERROR:
        "Terjadi kendala pada server saat memproses data. Silakan coba beberapa saat lagi.",
    DB_UNAVAILABLE:
        "Layanan database sedang tidak dapat diakses. Silakan coba beberapa saat lagi.",
    INTERNAL_SERVER_ERROR:
        "Terjadi gangguan pada server. Silakan coba beberapa saat lagi.",
    UNIT_OCCUPIED:
        "Kamar sedang dihuni dan tidak dapat dihapus. Selesaikan kontrak penghuni terlebih dahulu.",
    BUILDING_HAS_OCCUPIED_UNIT:
        "Gedung tidak dapat dihapus karena masih memiliki kamar yang sedang dihuni.",
    HIERARCHY_MISMATCH:
        "Data lokasi yang dipilih tidak sesuai dengan properti atau gedung induknya. Silakan pilih ulang.",
    FK_CONSTRAINT:
        "Data tidak dapat dihapus permanen karena masih terhubung dengan data transaksi lain.",
};

function fallbackByStatus(status?: number): string {
    switch (status) {
        case 400:
            return "Permintaan tidak dapat diproses. Periksa kembali data yang Anda masukkan.";
        case 401:
            return "Sesi Anda telah berakhir. Silakan login kembali.";
        case 403:
            return "Anda tidak memiliki izin untuk melakukan tindakan ini.";
        case 404:
            return "Data yang Anda cari tidak ditemukan atau sudah dihapus.";
        case 405:
            return "Aksi ini tidak didukung oleh server. Silakan muat ulang halaman.";
        case 409:
            return "Data bentrok dengan data yang sudah ada atau masih digunakan di bagian lain.";
        case 422:
            return "Data yang dimasukkan belum valid. Silakan periksa kembali isian Anda.";
        case 429:
            return "Terlalu banyak permintaan dalam waktu singkat. Silakan tunggu sebentar lalu coba lagi.";
        case 500:
        case 502:
        case 503:
        case 504:
            return "Layanan server sedang mengalami gangguan. Silakan coba beberapa saat lagi.";
        default:
            return "Terjadi kesalahan yang tidak terduga. Silakan coba lagi.";
    }
}

function isRawTechnicalMessage(msg: string): boolean {
    const lower = msg.toLowerCase();
    return (
        lower.includes("network error") ||
        lower.includes("err_network") ||
        lower.includes("failed to fetch") ||
        lower.includes("econnrefused") ||
        lower.includes("request failed with status code") ||
        lower.includes("method not allowed") ||
        lower.includes("cannot get ") ||
        lower.includes("cannot post ") ||
        lower.includes("cannot put ") ||
        lower.includes("cannot delete ") ||
        lower.includes("unexpected token") ||
        lower.includes("syntaxerror") ||
        lower.includes("sqlserver") ||
        lower.includes("mssql") ||
        lower.includes("panic:") ||
        lower.includes("internal server error")
    );
}

function cleanTechnicalTokens(msg: string): string {
    return msg
        // Hapus awalan kode teknis seperti "HTTP 422 Unprocessable Entity: " atau "HIERARCHY_MISMATCH: "
        .replace(/^HTTP\s+\d{3}[^:]*:\s*/i, "")
        .replace(/^[A-Z][A-Z0-9_]{2,}:\s*/, "")
        // Hapus nama constraint SQL di dalam tanda kurung seperti (UQ_Unit_Property_Code), (CK_...), (FK_...)
        .replace(/\s*\((?:UQ|CK|FK|PK|IX)_[A-Za-z0-9_]+\)/g, "")
        // Ganti status bahasa Inggris yang terlalu teknis di kalimat
        .replace(/\bOCCUPIED\b/g, "sedang dihuni")
        .replace(/\s{2,}/g, " ")
        .trim();
}

export function sanitizeErrorMessage(
    rawMessage?: string | null,
    statusCode?: number,
    errorCode?: string | null
): string {
    const normalizedCode = errorCode?.trim().toUpperCase() ?? "";
    const raw = rawMessage?.trim() ?? "";
    const lower = raw.toLowerCase();

    // 1. Error koneksi / timeout jaringan
    if (
        lower.includes("timeout") ||
        lower.includes("econnaborted") ||
        normalizedCode === "ECONNABORTED"
    ) {
        return "Koneksi ke server melebihi batas waktu. Periksa jaringan internet Anda lalu coba lagi.";
    }

    if (
        lower.includes("network error") ||
        lower.includes("err_network") ||
        lower.includes("failed to fetch") ||
        lower.includes("econnrefused") ||
        normalizedCode === "ERR_NETWORK"
    ) {
        return "Tidak dapat terhubung ke server. Periksa koneksi internet Anda atau coba beberapa saat lagi.";
    }

    // 2. Jika backend mengirim pesan spesifik yang sudah berbahasa Indonesia & bukan pesan teknis mentah,
    // bersihkan token teknisnya saja agar detail konteks tetap terjaga (misal pesan login staff, Trash, dll.)
    if (raw && !isRawTechnicalMessage(raw)) {
        const cleaned = cleanTechnicalTokens(raw);
        if (cleaned.length > 0) {
            // Untuk kode teknis tertentu (misal DB_ERROR / INVALID_PAYLOAD), pakai pesan halus terstandar
            if (
                normalizedCode === "DB_ERROR" ||
                normalizedCode === "INTERNAL_SERVER_ERROR" ||
                normalizedCode === "INVALID_PAYLOAD"
            ) {
                return ERROR_CODE_MESSAGES[normalizedCode];
            }
            return cleaned;
        }
    }

    // 3. Pemetaan berdasarkan kode error terstruktur dari backend
    if (normalizedCode && ERROR_CODE_MESSAGES[normalizedCode]) {
        return ERROR_CODE_MESSAGES[normalizedCode];
    }

    // 4. Fallback berdasarkan status HTTP
    return fallbackByStatus(statusCode);
}