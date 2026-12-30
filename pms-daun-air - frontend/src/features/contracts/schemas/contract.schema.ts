import { z } from "zod";

export const checkInSchema = z
  .object({
    unitId: z.string().min(1, "Pilih kamar berstatus AVAILABLE"),
    primaryCustomerId: z
      .string()
      .min(1, "Pilih Penghuni Utama (IsPrimary = 1)"),
    additionalCustomerId: z.string().optional(),
    startDate: z.string().min(1, "Tanggal mulai sewa wajib diisi"),
    endDate: z.string().min(1, "Tanggal berakhir sewa wajib diisi"),
    monthlyRent: z
      .number({ message: "Nominal sewa harus berupa angka" })
      .finite("Nominal sewa tidak valid")
      .min(1, "Nominal sewa bulanan harus lebih dari 0"),
    depositAmount: z
      .number({ message: "Nominal deposit harus berupa angka" })
      .finite("Nominal deposit tidak valid")
      .min(0, "Deposit tidak boleh negatif"),
  })
  .refine(
    (data) =>
      !data.startDate ||
      !data.endDate ||
      new Date(data.endDate) >= new Date(data.startDate),
    {
      message:
        "Tanggal selesai tidak boleh mendahului tanggal mulai (CK_Contract_Date)",
      path: ["endDate"],
    }
  )
  .refine(
    (data) =>
      !data.additionalCustomerId ||
      data.additionalCustomerId !== data.primaryCustomerId,
    {
      message: "Penghuni tambahan tidak boleh sama dengan penghuni utama",
      path: ["additionalCustomerId"],
    }
  );

export type CheckInFormValues = z.infer<typeof checkInSchema>;