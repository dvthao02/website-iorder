import { z } from "zod";

/**
 * Tùy chỉnh giao diện CMS của từng tài khoản (cột users.cms_preferences, JSONB), đi theo tài khoản trên mọi máy.
 * Hiện có thanh bên: mục ẩn, mục ghim (theo thứ tự), hiện đường dẫn website, và thứ tự tự sắp. `order` ghi theo vùng chứa:
 * "groups" là thứ tự nhóm, mã nhóm là thứ tự mục/thư mục trong nhóm, mã thư mục là thứ tự mục trong thư mục. Mục nhận diện bằng
 * đường dẫn /admin… (không trùng trong cả cây), thư mục và nhóm bằng mã. Giá trị cũ hoặc lạ (mục đã đổi tên) bị bỏ qua khi vẽ.
 */
const adminHref = z.string().min(1).max(300).startsWith("/admin");
const orderKey = z.string().min(1).max(300);
const uniqueList = <T extends z.ZodType<string>>(item: T, max: number) => z.array(item).max(max).transform((list) => [...new Set(list)]);

export const sidebarPreferencesSchema = z.object({
  hidden: uniqueList(adminHref, 200).default([]),
  pinned: uniqueList(adminHref, 50).default([]),
  showHints: z.boolean().default(true),
  order: z.record(orderKey, uniqueList(orderKey, 100)).refine((value) => Object.keys(value).length <= 100, "Quá nhiều vùng sắp xếp.").default({}),
}).strict();

export type SidebarPreferences = z.output<typeof sidebarPreferencesSchema>;
export const defaultSidebarPreferences: SidebarPreferences = { hidden: [], pinned: [], showHints: true, order: {} };

export const cmsPreferencesSchema = z.object({ sidebar: sidebarPreferencesSchema.optional() });
export type CmsPreferences = z.output<typeof cmsPreferencesSchema>;

/** Đọc giá trị đã lưu: hỏng hoặc thiếu thì dùng mặc định (không để dữ liệu cũ làm hỏng khung CMS). */
export function readSidebarPreferences(value: unknown): SidebarPreferences {
  const parsed = cmsPreferencesSchema.safeParse(value ?? {});
  return parsed.success && parsed.data.sidebar ? parsed.data.sidebar : defaultSidebarPreferences;
}

export function isDefaultSidebarPreferences(preferences: SidebarPreferences) {
  return !preferences.hidden.length && !preferences.pinned.length && preferences.showHints && !Object.keys(preferences.order).length;
}
