import { z } from "zod";

export const customerFormSchema = z.object({
  customerCode: z
    .string()
    .trim()
    .min(3, "Kode penghuni minimal 3 karakter (contoh: CST-005)"),
  fullName: z.string().trim().min(3, "Nama lengkap minimal 3 karakter"),
  identityType: z.enum(["KTP", "PASSPORT"]),
  identityNumber: z
    .string()
    .trim()
    .min(6, "Nomor identitas minimal 6 karakter"),
  phone: z.string().trim().min(10, "Nomor telepon minimal 10 digit"),
  email: z.string().trim().email("Format email tidak valid"),
  address: z.string().trim().min(5, "Alamat domisili wajib diisi"),
  emergencyContactName: z.string().trim().min(2, "Nama kontak darurat wajib diisi"),
  emergencyContactRelation: z.string().trim().min(2, "Relasi kontak darurat wajib diisi"),
  emergencyContactPhone: z.string().trim().min(10, "No. HP darurat minimal 10 digit"),
});

export const customerEditFormSchema = z.object({
  customerCode: z.string().trim().min(1, "Kode penghuni wajib diisi"),
  fullName: z.string().trim().min(3, "Nama lengkap minimal 3 karakter"),
  identityType: z.enum(["KTP", "PASSPORT"]),
  identityNumber: z
    .string()
    .trim()
    .min(6, "Nomor identitas minimal 6 karakter"),
  phone: z.string().trim().min(10, "Nomor telepon minimal 10 digit"),
  email: z.union([
    z.literal(""),
    z.string().trim().email("Format email tidak valid"),
  ]),
  address: z.string().trim(),
  emergencyContactName: z.string().trim(),
  emergencyContactRelation: z.string().trim(),
  emergencyContactPhone: z.string().trim(),
});

export type CustomerFormValues = z.infer<typeof customerFormSchema>;