import { fixedWebsitePages } from "@iorder/shared/server/pages/pages.contract";

// Trang không nằm trong danh sách trang hệ thống nhưng có đường dẫn cố định trên website.
const extraLabels: Record<string, string> = { "/support": "Trung tâm hỗ trợ" };

/** Tên nội dung theo đường dẫn do Backend tra ở CMS (bài viết, sản phẩm, thiết bị, trang tự tạo), kèm theo báo cáo. */
export type AnalyticsPageTitles = Record<string, string> | undefined;

/**
 * Tên dễ đọc của một đường dẫn trong báo cáo truy cập của CMS: "/" thành "Trang chủ", các trang hệ thống (Giới thiệu, Liên hệ, danh sách…)
 * lấy đúng tên đang dùng trong CMS; bài viết, sản phẩm, thiết bị… lấy tên trong `titles` (Backend gửi kèm). Không biết tên thì giữ đường dẫn.
 * Chỉ đổi cách hiện trong báo cáo: URL công khai không đổi.
 */
export function analyticsPageLabel(path: string, titles?: AnalyticsPageTitles): string {
  const bare = path.split(/[?#]/)[0] || "/";
  const normalized = bare.length > 1 ? bare.replace(/\/+$/, "") || "/" : bare;
  return fixedWebsitePages.find((page) => page.publicPath === normalized)?.label ?? extraLabels[normalized] ?? titles?.[normalized] ?? path;
}
