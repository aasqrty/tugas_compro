import { Leaf, ShieldCheck } from "lucide-react";
import { Navigate, useNavigate } from "react-router-dom";

import LoginForm from "../components/LoginForm";
import { useAuth } from "../hooks/useAuth";
import { useAuthStore } from "@/stores/auth-store";

import type { LoginFormValues } from "../schemas/login.schema";

export default function LoginPage() {
  const navigate = useNavigate();
  const accessToken = useAuthStore((state) => state.accessToken);
  const user = useAuthStore((state) => state.user);

  const { login, isLoading, error } = useAuth();

  if (accessToken && user) {
    return <Navigate to="/dashboard" replace />;
  }

  async function handleLogin(values: LoginFormValues) {
    const success = await login(values);

    if (success) {
      navigate("/dashboard", { replace: true });
    }
  }

  return (
    <main className="grid min-h-screen bg-white lg:h-screen lg:grid-cols-2 lg:overflow-hidden">
      {/* Panel Kiri: Satu blok utuh rapat & terpusat vertikal sesuai Figma */}
      <section className="flex flex-col justify-center bg-white px-6 py-10 sm:px-12 lg:h-screen lg:overflow-y-auto lg:px-16">
        <div className="mx-auto w-full max-w-[440px]">
          {/* Brand Header */}
          <div className="flex items-center gap-3">
            <Leaf className="h-8 w-8 shrink-0 text-[#166534]" strokeWidth={2} />
            <div>
              <p className="text-[22px] font-bold leading-tight tracking-tight text-[#166534]">
                Daun Air Corp.
              </p>
              <p className="mt-0.5 text-[13px] text-[#64748B]">
                Property Management System
              </p>
            </div>
          </div>

          {/* Heading */}
          <div className="mt-12 mb-8 space-y-2">
            <h1 className="text-[28px] font-bold leading-tight tracking-tight text-[#0F172A]">
              Welcome back!
            </h1>
            <p className="text-[15px] text-[#64748B]">
              Sign in to manage your property operations.
            </p>
          </div>

          {/* Form */}
          <LoginForm
            onSubmit={handleLogin}
            isLoading={isLoading}
            error={error}
          />

          {/* Authorized Notice */}
          <div className="mt-5 flex items-center gap-2 text-[13px] text-[#64748B]">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#64748B]" />
            <span>Authorized personnel only</span>
          </div>

          {import.meta.env.VITE_USE_MOCK === "true" && (
            <div className="mt-6 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-xs text-[#64748B]">
              <p className="mb-2 font-semibold text-[#0F172A]">
                Akun Demo (Mock Mode)
              </p>
              <div className="space-y-1">
                <p>
                  <span className="font-medium text-[#0F172A]">Super Admin:</span>{" "}
                  superadmin@daunair.test
                </p>
                <p>
                  <span className="font-medium text-[#0F172A]">Property Admin:</span>{" "}
                  propertyadmin@daunair.test
                </p>
                <p>
                  <span className="font-medium text-[#0F172A]">Operational Staff:</span>{" "}
                  staff@daunair.test
                </p>
              </div>
              <p className="mt-2.5 border-t border-[#E2E8F0] pt-2">
                Password semua akun:{" "}
                <code className="rounded bg-[#DCFCE7] px-1.5 py-0.5 font-mono font-semibold text-[#166534]">
                  Admin123!
                </code>
              </p>
            </div>
          )}

          {/* Footer */}
          <p className="mt-12 text-[13px] text-[#64748B]">
            &copy; {new Date().getFullYear()} Daun Air Corp.
          </p>
        </div>
      </section>

      {/* Panel Kanan: Foto Properti + Banner Hijau Solid di Bawah */}
      <section className="hidden flex-col overflow-hidden lg:flex lg:h-screen">
        <div className="relative min-h-0 flex-1 overflow-hidden bg-[#F1F5F9]">
          <img
            src="/figma-assets/login-property.png"
            alt="Properti Daun Air Corp"
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
        </div>

        <div className="shrink-0 bg-[#166534] px-10 py-7 text-white">
          <h2 className="text-2xl font-bold leading-snug tracking-tight">
            Simplify your property management.
          </h2>
          <p className="mt-2 max-w-lg text-sm leading-relaxed text-white/85">
            Manage properties, rooms, residents, and daily operations in one place.
          </p>
        </div>
      </section>
    </main>
  );
}