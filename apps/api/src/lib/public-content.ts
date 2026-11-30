import { z } from "zod";

// Phần đọc tham số và hàm dùng chung của GET /api/v1/public/content (route.ts chỉ còn bảng "loại nội dung → hàm xử lý").

const resourceSchema = z.enum([
  "shared", "page", "page-summaries", "post", "post-summaries", "post-taxonomy",
  "taxonomy", "offering", "offering-summaries", "equipment", "downloads", "partners", "testimonials", "author", "author-summaries", "messages",
]);
const offeringTypeSchema = z.enum(["software", "solution"]);
const postTypeSchema = z.enum(["announcement", "case_study", "guide", "news", "promotion"]);

export type PublicContentResource = z.infer<typeof resourceSchema>;
export type PublicContentOfferingType = z.infer<typeof offeringTypeSchema>;
export type PublicContentPostType = z.infer<typeof postTypeSchema>;

export type PublicContentQuery = {
  resource: PublicContentResource;
  slug: string | undefined;
  postType: PublicContentPostType | undefined;
  offeringType: PublicContentOfferingType | undefined;
  /** Ngôn ngữ website xin (?lang=en); thiếu thì null. Giá trị lạ được xử lý ở bước áp bản dịch. */
  lang: string | null;
  /** Token xem trước nguyên văn (chưa kiểm chữ ký). */
  previewToken: string | null;
};

export type PublicContentParseResult = { ok: true; query: PublicContentQuery } | { ok: false; message: string };

/** `postType`/`offeringType` rỗng coi như không gửi; gửi giá trị lạ thì báo lỗi. Thứ tự kiểm: loại nội dung → loại bài → loại catalog. */
export function parsePublicContentQuery(params: URLSearchParams): PublicContentParseResult {
  const resource = resourceSchema.safeParse(params.get("resource") ?? "shared");
  if (!resource.success) return { ok: false, message: "Loại nội dung public không hợp lệ." };

  const rawPostType = params.get("postType");
  const postType = rawPostType ? postTypeSchema.safeParse(rawPostType) : undefined;
  const rawOfferingType = params.get("offeringType");
  const offeringType = rawOfferingType ? offeringTypeSchema.safeParse(rawOfferingType) : undefined;
  if (postType && !postType.success) return { ok: false, message: "Loại bài viết không hợp lệ." };
  if (offeringType && !offeringType.success) return { ok: false, message: "Loại catalog không hợp lệ." };

  return {
    ok: true,
    query: {
      resource: resource.data,
      slug: params.get("slug")?.trim(),
      postType: postType?.data,
      offeringType: offeringType?.data,
      lang: params.get("lang"),
      previewToken: params.get("preview"),
    },
  };
}

/**
 * Nội dung đã xuất bản, có xem trước: token xem trước hợp lệ (previewId) thì thử bản của token trước (cho phép cả nháp), không có thì
 * rơi về bản công khai; không có gì thì null.
 */
export async function preferPreview<T>(previewId: string | undefined, load: (previewId?: string) => Promise<T | null | undefined>): Promise<T | null> {
  return (previewId ? await load(previewId) : undefined) ?? await load() ?? null;
}
