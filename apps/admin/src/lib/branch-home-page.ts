import { libraryBlock } from "@/components/admin/page-block-factory";
import { requestAdminJson } from "@/lib/admin-api";
import { pageInputSchema, type PageBlock } from "@iorder/shared/server/pages/pages.contract";

/**
 * Trang chủ nháp của website nhánh vừa tạo: đường dẫn bằng mã nhánh (mở ở /<mã> khi xuất bản), một khối mở đầu căn giữa mang tên website
 * để người vận hành có chỗ bắt đầu soạn. Là bản nháp nên khách chưa thấy gì cho tới khi xuất bản. Trả về mã trang để mở thẳng trình chỉnh sửa.
 */
export async function createBranchHomePage(site: { id: string; name: string }): Promise<string> {
  const hero = libraryBlock("hero-centered", "hero");
  const blocks: PageBlock[] = [hero.type === "hero" ? { ...hero, data: { ...hero.data, title: site.name } } : hero];
  const values = pageInputSchema.parse({ title: site.name, slug: site.id, template: "default", status: "draft", seoTitle: null, seoDescription: null, canonicalUrl: null, seo: {}, scheduledAt: null, blocks });
  const body = await requestAdminJson("/api/v1/admin/pages", "POST", { id: null, values }, "Không thể tạo trang chủ cho website nhánh.");
  const id = typeof body === "object" && body !== null && "page" in body ? (body.page as { id?: unknown } | null)?.id : undefined;
  if (typeof id !== "string") throw new Error("Phản hồi tạo trang chủ không hợp lệ.");
  return id;
}
