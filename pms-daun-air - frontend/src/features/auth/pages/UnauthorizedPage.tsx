
import { Link } from "react-router-dom";

export function UnauthorizedPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50 p-6 text-center">
      <h1 className="text-5xl font-bold text-slate-900">
        403
      </h1>

      <h2 className="text-xl font-semibold">
        Akses Ditolak
      </h2>

      <p className="max-w-md text-sm text-slate-500">
        Akun Anda tidak memiliki izin untuk membuka halaman ini.
        Silakan hubungi administrator jika membutuhkan akses.
      </p>

      <Link
        to="/dashboard"
        className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-700"
      >
        Kembali ke Dashboard
      </Link>
    </div>
  );
}
