import { z } from "zod";

// Tài khoản ngân hàng của công ty, hiện ở khối "Tài khoản ngân hàng" và chân trang website. Số tài khoản giữ dạng chuỗi (số 0 đầu không được mất).
// Logo ngân hàng và ảnh mã QR nhận tiền (tải từ ứng dụng ngân hàng) là ảnh trong Thư viện media, không bắt buộc; tài khoản lưu trước đó chưa có thì là null.
export const bankAccountSchema = z.object({
  bankName: z.string().trim().min(1).max(160),
  accountNumber: z.string().trim().min(1).max(40),
  accountName: z.string().trim().min(1).max(220),
  branch: z.string().trim().max(220).nullable(),
  logoMediaId: z.string().uuid().nullable().default(null),
  qrMediaId: z.string().uuid().nullable().default(null),
}).strict();

export type BankAccount = z.infer<typeof bankAccountSchema>;

export const maxBankAccounts = 6;

export const profileInputSchema = z.object({
  companyName: z.string().trim().min(1).max(220),
  legalName: z.string().trim().max(220).nullable(),
  taxCode: z.string().trim().regex(/^\d{10}(-\d{3})?$/, "Mã số thuế gồm 10 chữ số (chi nhánh thêm -3 số, ví dụ 0312345678-001).").nullable().default(null),
  hotline: z.string().trim().max(60).nullable(),
  supportEmail: z.string().email().max(320).nullable(),
  salesEmail: z.string().email().max(320).nullable(),
  address: z.string().trim().max(5000).nullable(),
  workingHours: z.string().trim().max(255).nullable(),
  bankAccounts: z.array(bankAccountSchema).max(maxBankAccounts).default([]),
  logoMediaId: z.string().uuid().nullable(),
}).strict();

export type ProfileInput = z.infer<typeof profileInputSchema>;
