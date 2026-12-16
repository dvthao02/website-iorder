import { z } from "zod";

import { safeLinkSchema } from "../shared/url.contract";
import type { BranchSiteConfig } from "../shared/branch-site-paths";

const optionalText = (max: number) => z.string().trim().max(max).nullable();

/**
 * Khung riêng của một website nhánh (iOrder EV ở /ev…): thương hiệu, nút trên header, liên kết quay về iOrder và thông tin ở chân trang.
 * Menu của nhánh là hai vị trí menu riêng (`ev_header`, `ev_footer`…); nội dung từng trang là Trang CMS theo slug của nhánh.
 * Lưu ở khóa site_settings của nhánh (`settingKey` trong branch-site-paths.ts). Trường để trống (null) thì website dùng thông tin chung ở Thông tin doanh nghiệp.
 */
export const branchSiteFrameSchema = z.object({
  brandName: z.string().trim().min(1).max(80),
  logoMediaId: z.string().uuid().nullable(),
  // Biểu tượng tab trình duyệt của website nhánh; trống thì dùng biểu tượng của website chính. Dữ liệu lưu từ trước chưa có các trường dưới đây nên mặc định như bên dưới.
  faviconMediaId: z.string().uuid().nullable().default(null),
  description: optionalText(500),
  hotline: optionalText(60),
  email: z.string().trim().email().max(320).nullable(),
  // Nút nổi bật bên phải header (ví dụ "Nhận báo giá" → /ev/lien-he); không nhập tên thì không hiện nút.
  ctaLabel: optionalText(40),
  ctaUrl: safeLinkSchema.nullable(),
  // Liên kết quay về website iOrder, luôn hiện trên header và chân trang của website EV.
  backLabel: z.string().trim().min(1).max(60),
  backUrl: safeLinkSchema,
  copyrightName: z.string().trim().min(1).max(180),
  // Mạng xã hội riêng của nhánh: trống (null) thì dùng liên kết của website chính (CMS › Kết nối & khóa API › Liên kết ngoài); nhập thì chỉ đổi ở website nhánh.
  facebookUrl: safeLinkSchema.nullable().default(null),
  zaloUrl: safeLinkSchema.nullable().default(null),
  youtubeUrl: safeLinkSchema.nullable().default(null),
  // Cụm nút liên hệ nổi (Zalo, Facebook, Email, Gọi) ở góc màn hình; tắt thì website nhánh không hiện cụm này.
  showFloatingActions: z.boolean().default(true),
  // Ô logo iOrder ở đầu trang nhánh, dẫn về website chính (liên kết về iOrder). Không chọn logo riêng thì dùng logo của website chính (Thông tin doanh nghiệp); tắt thì chỉ còn liên kết chữ.
  showParentLogo: z.boolean().default(true),
  parentLogoMediaId: z.string().uuid().nullable().default(null),
}).strict().superRefine((value, context) => {
  if (value.ctaLabel && !value.ctaUrl) context.addIssue({ code: "custom", path: ["ctaUrl"], message: "Nhập đường dẫn cho nút trên header." });
});

export type BranchSiteFrame = z.infer<typeof branchSiteFrameSchema>;

/** Khung mặc định của một nhánh chưa cấu hình. */
export const defaultBranchSiteFrame = (site: Pick<BranchSiteConfig, "name">): BranchSiteFrame => ({
  brandName: site.name,
  logoMediaId: null,
  faviconMediaId: null,
  description: null,
  hotline: null,
  email: null,
  ctaLabel: null,
  ctaUrl: null,
  backLabel: "Về iOrder",
  backUrl: "/",
  copyrightName: "iOrder.vn",
  facebookUrl: null,
  zaloUrl: null,
  youtubeUrl: null,
  showFloatingActions: true,
  showParentLogo: true,
  parentLogoMediaId: null,
});
