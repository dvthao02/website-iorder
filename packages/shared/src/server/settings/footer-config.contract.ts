import { z } from "zod";

/** Ba nhóm ở dải thông tin dưới hàng menu của chân trang (Văn phòng, Thanh toán, Ứng dụng), xếp từ trái sang phải (mobile: trên xuống) theo `subOrder`. */
export const footerSubGroups = ["offices", "payment", "apps"] as const;
export type FooterSubGroup = (typeof footerSubGroups)[number];
const subOrderSchema = z.array(z.enum(footerSubGroups)).length(footerSubGroups.length).refine((list) => new Set(list).size === footerSubGroups.length, "Mỗi nhóm chỉ xuất hiện một lần.");

/** Các khối ở cột giới thiệu (bên trái hàng menu) của chân trang, xếp từ trên xuống theo `profileOrder`. */
export const footerProfileBlocks = ["company", "description", "contact", "socials"] as const;
export type FooterProfileBlock = (typeof footerProfileBlocks)[number];
// Bản thử trước đó có khối "offices" trong cột giới thiệu (nay ở dải thông tin): bỏ đi khi đọc cấu hình đã lưu.
const profileOrderSchema = z.preprocess((value) => Array.isArray(value) ? value.filter((key) => key !== "offices") : value, z.array(z.enum(footerProfileBlocks)).length(footerProfileBlocks.length).refine((list) => new Set(list).size === footerProfileBlocks.length, "Mỗi khối chỉ xuất hiện một lần."));

const optionalUrl = z.string().trim().url().max(1000).nullable();

export const footerConfigSchema = z.object({
  description: z.string().trim().max(500).nullable(),
  showCompanyInfo: z.boolean(),
  showDescription: z.boolean(),
  showContact: z.boolean(),
  showSocials: z.boolean(),
  showNavigation: z.boolean(),
  showAddresses: z.boolean(),
  showAppDownloads: z.boolean(),
  // Cấu hình lưu từ trước chưa có trường này: mặc định ẩn để chân trang không tự đổi.
  showBankAccounts: z.boolean().default(false),
  // Cấu hình lưu từ trước chưa có thứ tự: dùng thứ tự mặc định.
  subOrder: subOrderSchema.default([...footerSubGroups]),
  profileOrder: profileOrderSchema.default([...footerProfileBlocks]),
  showCopyright: z.boolean(),
  copyrightName: z.string().trim().min(1).max(180),
  developerName: z.string().trim().max(180).nullable(),
  developerUrl: optionalUrl,
  showDmca: z.boolean(),
  dmcaLabel: z.string().trim().min(1).max(80),
  dmcaUrl: optionalUrl,
}).strict();

export type FooterConfig = z.infer<typeof footerConfigSchema>;

export const defaultFooterConfig: FooterConfig = {
  description: null,
  showCompanyInfo: true,
  showDescription: true,
  showContact: true,
  showSocials: true,
  showNavigation: true,
  showAddresses: true,
  showAppDownloads: true,
  showBankAccounts: false,
  subOrder: [...footerSubGroups],
  profileOrder: [...footerProfileBlocks],
  showCopyright: true,
  copyrightName: "iOrder.vn",
  developerName: "iOrder.vn",
  developerUrl: "https://iorder.vn/",
  showDmca: true,
  dmcaLabel: "DMCA",
  dmcaUrl: "https://www.dmca.com/Protection/Status.aspx?ID=55ed00a2-083d-43ee-ac48-18341d415669&refurl=https://iorder.vn/",
};
