import { contentSeoSchema } from "../shared/content-seo";
import { pageBlockInputSchema } from "../pages/pages.contract";
import { blockAppearanceSchema, detailHeroLayoutSchema } from "../shared/appearance";
import { z } from "zod";
import { equipmentAvailabilityLabels, equipmentAvailabilitySchemaOrg, equipmentAvailabilityValues, type EquipmentAvailability } from "./equipment-availability";

const slug = z.string().min(1).max(180).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const equipmentGroupInputSchema = z.object({
  name: z.string().trim().min(1).max(180), slug,
  description: z.string().max(10000).nullable(), coverMediaId: z.string().uuid().nullable(),
  sortOrder: z.number().int().min(0).max(10000), isEnabled: z.boolean(),
}).strict();
// Bố cục phần cố định của trang chi tiết thiết bị: phần đầu trang (ảnh trái/phải/giữa, chiều cao, nền) và giao diện (vỏ chung)
// của phần thông số, "Thiết bị khác" và dải tư vấn cuối trang.
export const equipmentPageLayoutSchema = z.object({
  hero: detailHeroLayoutSchema.optional(),
  specs: blockAppearanceSchema.optional(),
  related: blockAppearanceSchema.optional(),
  consult: blockAppearanceSchema.optional(),
}).strict();
export type EquipmentPageLayout = z.infer<typeof equipmentPageLayoutSchema>;

// Tình trạng bán: ghi kèm liên hệ hỏi mua và khai trong dữ liệu cấu trúc cùng giá (website hiện không hiện nhãn này). Không gửi trường này thì giữ giá trị đã lưu (mặc định còn hàng).
export const equipmentAvailabilitySchema = z.enum(equipmentAvailabilityValues);
export { equipmentAvailabilityLabels, equipmentAvailabilitySchemaOrg, equipmentAvailabilityValues, type EquipmentAvailability };
export const equipmentInputSchema = z.object({
  groupId: z.string().uuid(), name: z.string().trim().min(1).max(220), slug,
  modelCode: z.string().max(80).nullable(),
  // Thương hiệu (Product.brand). Không gửi thì giữ giá trị đã lưu; gửi chuỗi rỗng hoặc null thì xóa.
  brand: z.string().trim().max(80).nullable().transform((value) => value || null).optional(),
  coverMediaId: z.string().uuid().nullable(),
  priceVnd: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  warrantyMonths: z.number().int().min(0).max(1200).nullable(), summary: z.string().max(20000).nullable(),
  specificationGroups: z.array(z.object({ title: z.string().trim().min(1).max(180), items: z.array(z.object({ label: z.string().trim().min(1).max(180), value: z.string().trim().min(1).max(2000) }).strict()).max(100) }).strict()).max(50),
  status: z.enum(["draft", "review", "scheduled", "published", "archived"]),
  scheduledAt: z.coerce.date().nullable(),
  sortOrder: z.number().int().min(0).max(10000), isFeatured: z.boolean(),
  availability: equipmentAvailabilitySchema.optional(),
  seo: contentSeoSchema.optional(), blocks: z.array(pageBlockInputSchema).max(100).nullable().optional(),
  pageLayout: equipmentPageLayoutSchema.nullable().optional(),
  seoTitle: z.string().max(70).nullable(), seoDescription: z.string().max(180).nullable(), canonicalUrl: z.string().url().nullable(),
}).strict().superRefine((value, context) => {
  if (value.status === "scheduled" && !value.scheduledAt) {
    context.addIssue({ code: "custom", path: ["scheduledAt"], message: "Thiết bị hẹn giờ cần có thời điểm xuất bản." });
  }
});
export type EquipmentInput = z.infer<typeof equipmentInputSchema>;
export type EquipmentGroupInput = z.infer<typeof equipmentGroupInputSchema>;

export const equipmentWriteRequestSchema = z.object({
  kind: z.enum(["groups", "items"]),
  id: z.string().uuid().nullable(),
  values: z.unknown(),
  expectedVersion: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
}).strict().superRefine((value, context) => {
  if (value.id && value.expectedVersion === undefined) {
    context.addIssue({ code: "custom", path: ["expectedVersion"], message: "Vui lòng tải lại để lấy phiên bản mới nhất trước khi lưu." });
  }
});
