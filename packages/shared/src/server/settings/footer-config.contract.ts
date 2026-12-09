import { z } from "zod";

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
  showCopyright: true,
  copyrightName: "iOrder.vn",
  developerName: "iOrder.vn",
  developerUrl: "https://iorder.vn/",
  showDmca: true,
  dmcaLabel: "DMCA",
  dmcaUrl: "https://www.dmca.com/Protection/Status.aspx?ID=55ed00a2-083d-43ee-ac48-18341d415669&refurl=https://iorder.vn/",
};
