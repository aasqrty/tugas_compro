import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, Eye, EyeOff, Loader2, Lock, Mail } from "lucide-react";

import {
  loginSchema,
  type LoginFormValues,
} from "../schemas/login.schema";

interface LoginFormProps {
  onSubmit: (values: LoginFormValues) => Promise<void>;
  isLoading: boolean;
  error: string | null;
}

export default function LoginForm({
  onSubmit,
  isLoading,
  error,
}: LoginFormProps) {
  const [showPassword, setShowPassword] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  const inputBaseClass =
    "h-[52px] w-full rounded-xl border bg-white text-[15px] text-[#0F172A] placeholder:text-[#94A3B8] outline-none transition focus:border-[#166534] focus:ring-2 focus:ring-[#166534]/20 disabled:cursor-not-allowed disabled:bg-[#F8FAFC] [&:-webkit-autofill]:shadow-[inset_0_0_0px_1000px_#ffffff] [&:-webkit-autofill]:[-webkit-text-fill-color:#0F172A]";

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
      {/* Email Address */}
      <div className="space-y-2">
        <label
          htmlFor="email"
          className="block text-sm font-semibold text-[#0F172A]"
        >
          Email Address
        </label>

        <div className="relative">
          <Mail className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[#64748B]" />
          <input
            id="email"
            type="email"
            autoComplete="username"
            placeholder="Enter your email"
            disabled={isLoading}
            {...register("email")}
            className={`${inputBaseClass} pl-11 pr-4 ${errors.email
                ? "border-[#DC2626] focus:border-[#DC2626] focus:ring-[#DC2626]/20"
                : "border-[#E2E8F0]"
              }`}
          />
        </div>

        {errors.email && (
          <p className="text-xs font-medium text-[#DC2626]">
            {errors.email.message}
          </p>
        )}
      </div>

      {/* Password */}
      <div className="space-y-2">
        <label
          htmlFor="password"
          className="block text-sm font-semibold text-[#0F172A]"
        >
          Password
        </label>

        <div className="relative">
          <Lock className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[#64748B]" />
          <input
            id="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            placeholder="Enter password"
            disabled={isLoading}
            {...register("password")}
            className={`${inputBaseClass} pl-11 pr-12 ${errors.password
                ? "border-[#DC2626] focus:border-[#DC2626] focus:ring-[#DC2626]/20"
                : "border-[#E2E8F0]"
              }`}
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            disabled={isLoading}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute right-3.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#64748B] transition hover:text-[#0F172A] focus:outline-none"
          >
            {showPassword ? (
              <Eye className="h-[18px] w-[18px]" />
            ) : (
              <EyeOff className="h-[18px] w-[18px]" />
            )}
          </button>
        </div>

        {errors.password && (
          <p className="text-xs font-medium text-[#DC2626]">
            {errors.password.message}
          </p>
        )}
      </div>

      {/* API Error Alert */}
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#DC2626]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Submit Button */}
      <button
        type="submit"
        disabled={isLoading}
        className="mt-2 flex h-[54px] w-full items-center justify-center gap-2 rounded-xl bg-[#166534] px-4 text-base font-semibold text-white transition hover:bg-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#166534]/40 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isLoading ? (
          <>
            <Loader2 className="h-5 w-5 animate-spin" />
            <span>Signing in...</span>
          </>
        ) : (
          "Sign In"
        )}
      </button>
    </form>
  );
}