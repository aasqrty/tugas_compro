import { z } from "zod";

export const buildingFormSchema = z.object({
  buildingCode: z
    .string()
    .trim()
    .min(2, "Kode gedung minimal 2 karakter (contoh: BLD-A)"),
  name: z.string().trim().min(3, "Nama gedung minimal 3 karakter"),
  totalFloors: z
    .number({ message: "Jumlah lantai harus angka" })
    .finite("Jumlah lantai tidak valid")
    .int("Jumlah lantai harus bilangan bulat")
    .min(1, "Minimal 1 lantai"),
});

export type BuildingFormValues = z.infer<typeof buildingFormSchema>;

export const unitFormSchema = z.object({
  buildingId: z.string().nullable().optional(),
  unitTypeId: z.string().min(1, "Pilih tipe kamar"),
  unitCode: z
    .string()
    .trim()
    .min(2, "Kode unit minimal 2 karakter (contoh: A-101)"),
  floor: z
    .number({ message: "Lantai harus berupa angka" })
    .finite("Lantai tidak valid")
    .int("Lantai harus berupa bilangan bulat")
    .min(1, "Lantai minimal 1"),
  capacity: z
    .number({ message: "Kapasitas harus berupa angka" })
    .finite("Kapasitas tidak valid")
    .int("Kapasitas harus berupa bilangan bulat")
    .min(1, "Kapasitas minimal 1 orang"),
  baseRent: z
    .number({ message: "Tarif dasar harus berupa angka" })
    .finite("Tarif dasar tidak valid")
    .min(100000, "Tarif sewa dasar minimal Rp 100.000"),
  status: z.enum(["AVAILABLE", "OCCUPIED", "MAINTENANCE"]),
  notes: z.string().max(250, "Catatan maksimal 250 karakter").optional(),
});

export type UnitFormValues = z.infer<typeof unitFormSchema>;