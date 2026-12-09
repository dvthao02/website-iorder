import { z } from "zod";

const optionalUrl = z.string().url().max(1_000).nullable();

export const maxOtherLinks = 10;

// Liên kết ngoài tự thêm (TikTok, Instagram, Zalo OA…): tên hiển thị + địa chỉ.
export const otherLinkSchema = z.object({
  label: z.string().trim().min(1).max(60),
  url: z.string().trim().url().max(1_000),
}).strict();
export type OtherLink = z.infer<typeof otherLinkSchema>;

export const externalLinksSchema = z.object({
  appLogin: optionalUrl,
  trial: optionalUrl,
  facebook: optionalUrl,
  zalo: optionalUrl,
  youtube: optionalUrl,
  appStore: optionalUrl,
  googlePlay: optionalUrl,
  // Cấu hình lưu từ trước chưa có trường này nên mặc định rỗng.
  others: z.array(otherLinkSchema).max(maxOtherLinks).default([]),
}).strict();

export type ExternalLinks = z.infer<typeof externalLinksSchema>;
/** Các liên kết có tên cố định (không gồm danh sách liên kết khác). */
export type FixedExternalLinks = Omit<ExternalLinks, "others">;
