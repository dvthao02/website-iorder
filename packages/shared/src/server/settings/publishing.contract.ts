import { z } from "zod";

export const publishingConfigSchema = z.object({
  siteUrl: z.string().url().max(1_000).refine(value => {
    try {
      const url = new URL(value);
      return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password;
    } catch { return false; }
  }, "URL website phải dùng HTTP hoặc HTTPS và không chứa thông tin đăng nhập.").nullable(),
  defaultTitle: z.string().trim().min(1).max(220).nullable(),
  defaultDescription: z.string().trim().min(1).max(180).nullable(),
  defaultOgMediaId: z.string().uuid().nullable(),
  allowSearchIndexing: z.boolean(),
  // Mã xác minh quyền sở hữu của Google Search Console (phần content của thẻ meta google-site-verification). Không phải khóa bí mật:
  // Google đọc nó công khai trên trang chủ. Khác với khóa tài khoản dịch vụ dùng để đọc số liệu qua API (CMS › Google Search Console).
  googleSiteVerification: z.string().trim().regex(/^[A-Za-z0-9_-]{20,120}$/, "Mã xác minh chỉ gồm chữ, số, dấu gạch và dài 20–120 ký tự.").nullable().default(null),
  // GEO: robot của trợ lý AI (robots.txt, danh sách ở publishing/ai-crawlers.ts). Mặc định cho phép như trước khi có tùy chọn.
  /** Trợ lý AI đọc trang để trả lời và trích dẫn kèm liên kết (ChatGPT Search, Perplexity, Claude…). Chặn thì website không được AI nhắc tới. */
  aiSearchAccess: z.boolean().default(true),
  /** Công ty AI thu thập nội dung để huấn luyện mô hình (GPTBot, ClaudeBot, Google-Extended…). Không ảnh hưởng Google Tìm kiếm. */
  aiTrainingAccess: z.boolean().default(true),
}).strict();

export type PublishingConfig = z.infer<typeof publishingConfigSchema>;

/** Người vận hành hay dán cả thẻ meta Google đưa; chỉ giữ phần content. */
export function extractGoogleSiteVerification(raw: string) {
  const value = raw.trim();
  return (value.match(/content\s*=\s*["']([^"']+)["']/i)?.[1] ?? value).trim();
}

/**
 * Địa chỉ website công khai (canonical, sitemap, Open Graph, JSON-LD) không được là tên miền CMS: nếu trùng, mọi canonical sẽ trỏ về trang quản trị.
 * `cmsOrigin` là Origin của trình duyệt đang lưu cấu hình (CMS). Trả câu báo lỗi hoặc null.
 */
export function publicSiteUrlProblem(siteUrl: string | null, cmsOrigin: string | null) {
  if (!siteUrl || !cmsOrigin) return null;
  try {
    const site = new URL(siteUrl).hostname.replace(/^www\./, "").toLowerCase();
    const cms = new URL(cmsOrigin).hostname.replace(/^www\./, "").toLowerCase();
    return site === cms ? `Địa chỉ website công khai đang trùng tên miền CMS (${cms}). Nhập tên miền khách xem, ví dụ https://iorder.vn.` : null;
  } catch { return null; }
}
