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
}).strict().superRefine((value, context) => {
  if (value.ctaLabel && !value.ctaUrl) context.addIssue({ code: "custom", path: ["ctaUrl"], message: "Nhập đường dẫn cho nút trên header." });
});

export type BranchSiteFrame = z.infer<typeof branchSiteFrameSchema>;

/** Khung mặc định của một nhánh chưa cấu hình. */
export const defaultBranchSiteFrame = (site: Pick<BranchSiteConfig, "name">): BranchSiteFrame => ({
  brandName: site.name,
  logoMediaId: null,
  description: null,
  hotline: null,
  email: null,
  ctaLabel: null,
  ctaUrl: null,
  backLabel: "Về iOrder",
  backUrl: "/",
  copyrightName: "iOrder.vn",
});
