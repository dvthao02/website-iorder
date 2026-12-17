// Robot của các trợ lý AI, chia theo mục đích để người vận hành chọn ở CMS › Tên miền & SEO (robots.txt của website).
// Googlebot và Bingbot không nằm ở đây: chặn chúng là chặn luôn Google/Bing Tìm kiếm (công tắc "Hiển thị trên Google").
// Tên lấy từ tài liệu công khai của từng hãng; robot không có trong danh sách theo quy tắc chung "*".

/** Đọc trang khi người dùng hỏi, để trả lời và trích dẫn kèm liên kết về website (nguồn khách mới từ AI). */
export const aiSearchCrawlers = [
  "OAI-SearchBot", "ChatGPT-User",
  "PerplexityBot", "Perplexity-User",
  "Claude-SearchBot", "Claude-User",
  "DuckAssistBot", "MistralAI-User",
] as const;

/** Thu thập nội dung để huấn luyện mô hình; chặn không làm mất lượt hiện trên Google Tìm kiếm hay trên câu trả lời có trích dẫn. */
export const aiTrainingCrawlers = [
  "GPTBot", "ClaudeBot", "anthropic-ai", "Google-Extended", "Applebot-Extended",
  "CCBot", "Bytespider", "meta-externalagent", "cohere-training-data-crawler",
] as const;

export type RobotsRule = { userAgent: string | string[]; allow?: string | string[]; disallow?: string | string[] };

/**
 * Quy tắc robots.txt theo cấu hình xuất bản. Robot có nhóm riêng sẽ bỏ qua nhóm "*", nên nhóm chặn AI ghi "Disallow: /" là đủ.
 * Không cho lập chỉ mục thì chặn mọi robot như cũ.
 */
export function robotsRules(config: { allowSearchIndexing: boolean; aiSearchAccess?: boolean; aiTrainingAccess?: boolean }, privatePaths: string[]): RobotsRule[] {
  if (!config.allowSearchIndexing) return [{ userAgent: "*", disallow: "/" }];
  return [
    { userAgent: "*", allow: "/", disallow: privatePaths },
    ...config.aiSearchAccess === false ? [{ userAgent: [...aiSearchCrawlers], disallow: "/" }] : [],
    ...config.aiTrainingAccess === false ? [{ userAgent: [...aiTrainingCrawlers], disallow: "/" }] : [],
  ];
}
