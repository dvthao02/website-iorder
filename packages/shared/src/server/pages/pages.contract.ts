import { branchSiteIdPattern } from "../shared/branch-site-paths";
import { contentSeoSchema } from "../shared/content-seo";
import { z } from "zod";
import { richDocumentSchema } from "../shared/rich-text";
import { adminListQuerySchema } from "../shared/admin-list.contract";
import { pricingDataSchema } from "../shared/pricing.contract";
import { blockIconSchema } from "../shared/block-icons";
import { youtubeVideoId } from "../shared/youtube";
import { blockAppearanceSchema, cardBackgroundSchema } from "../shared/appearance";
export { blockAppearanceSchema, blockOverlayLimits, blockSpacingSchema, blockToneSchema, blockWidthLimits, type BlockAppearance, type BlockSpacing, type BlockTone } from "../shared/appearance";
import type { CmsModuleKey, CmsPermissionCode } from "../auth/permissions";

// `kind`: "custom" = trang admin tự tạo, "system" = trang có sẵn của website (route thuộc code, gồm Trang chủ);
// màn "Trang tĩnh" dùng "static" (mọi trang trừ Trang chủ), "standard" (trang nội dung có sẵn trừ Trang chủ), "listing" (trang danh sách).
// Mã một website nhánh (ev…): trang của nhánh đó (/ev…); custom và static không gồm trang của website nhánh.
// Mã một website nhánh (vd. "ev") lọc trang của nhánh đó; mã không có nhánh nào thì không ra trang nào.
export const pageKindFilterSchema = z.union([z.enum(["custom", "system", "static", "standard", "listing"]), z.string().regex(branchSiteIdPattern)]);
export type PageKindFilter = z.infer<typeof pageKindFilterSchema>;
export const pageListQuerySchema = adminListQuerySchema.extend({ status: z.enum(["draft", "review", "scheduled", "published", "archived"]).optional(), kind: pageKindFilterSchema.optional() });
export const pageSaveRequestSchema = z.object({ id: z.string().uuid().nullable(), values: z.unknown(), expectedVersion: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional() }).strict().superRefine((value, context) => {
  if (value.id && value.expectedVersion === undefined) context.addIssue({ code: "custom", path: ["expectedVersion"], message: "Vui lòng tải lại trang để lấy phiên bản trước khi lưu." });
});

// Route thuộc về code; CMS chỉ quản lý nội dung, SEO và trạng thái của các trang này.
// `kind: "listing"` là trang danh sách của một bộ sưu tập (bài viết, thiết bị…): phần đầu
// trang lấy từ khối "Mở đầu", danh sách do route render. `ownerModule` cho phép người quản lý
// module đó sửa trang danh sách của mình mà không cần quyền "Trang website".
type FixedWebsitePage = {
  slug: string;
  publicPath: string;
  label: string;
  template: string;
  kind: "standard" | "listing";
  ownerModule: CmsModuleKey | null;
};

export const fixedWebsitePages = [
  { slug: "home", publicPath: "/", label: "Trang chủ", template: "homepage", kind: "standard", ownerModule: null },
  { slug: "about", publicPath: "/about", label: "Giới thiệu", template: "default", kind: "standard", ownerModule: null },
  { slug: "contact", publicPath: "/contact", label: "Liên hệ", template: "contact", kind: "standard", ownerModule: null },
  { slug: "support-faq", publicPath: "/support/faq", label: "Câu hỏi thường gặp", template: "default", kind: "standard", ownerModule: null },
  { slug: "support-videos", publicPath: "/support/videos", label: "Video hướng dẫn", template: "default", kind: "standard", ownerModule: null },
  { slug: "remote-support", publicPath: "/support/remote", label: "Hỗ trợ từ xa", template: "default", kind: "standard", ownerModule: null },
  { slug: "terms", publicPath: "/terms-of-use", label: "Điều khoản dịch vụ", template: "default", kind: "standard", ownerModule: null },
  { slug: "privacy-policy", publicPath: "/privacy-policy", label: "Chính sách bảo mật", template: "default", kind: "standard", ownerModule: null },
  { slug: "complaint-policy", publicPath: "/complaint-policy", label: "Giải quyết khiếu nại", template: "default", kind: "standard", ownerModule: null },
  { slug: "pricing-policy", publicPath: "/pricing-policy", label: "Chính sách giá", template: "default", kind: "standard", ownerModule: null },
  { slug: "payment-policy", publicPath: "/payment-policy", label: "Chính sách thanh toán", template: "default", kind: "standard", ownerModule: null },
  { slug: "supply-conditions", publicPath: "/supply-conditions", label: "Điều kiện cung cấp", template: "default", kind: "standard", ownerModule: null },
  { slug: "delivery-return-policy", publicPath: "/delivery-return-policy", label: "Giao hàng, đổi trả, hoàn tiền", template: "default", kind: "standard", ownerModule: null },
  { slug: "online-support", publicPath: "/online-support", label: "Hỗ trợ trực tuyến", template: "default", kind: "standard", ownerModule: null },
  { slug: "listing-news", publicPath: "/news", label: "Danh sách tin tức", template: "listing", kind: "listing", ownerModule: "posts" },
  { slug: "listing-equipment", publicPath: "/equipment", label: "Danh sách thiết bị", template: "listing", kind: "listing", ownerModule: "equipment" },
  { slug: "listing-support", publicPath: "/support/setup", label: "Hỗ trợ cài đặt", template: "listing", kind: "listing", ownerModule: "support_downloads" },
  { slug: "listing-guides", publicPath: "/support/guides", label: "Hướng dẫn sử dụng", template: "listing", kind: "listing", ownerModule: "posts" },
  { slug: "listing-software", publicPath: "/software", label: "Danh sách phần mềm", template: "listing", kind: "listing", ownerModule: "offerings" },
  { slug: "listing-solution", publicPath: "/solutions", label: "Danh sách giải pháp", template: "listing", kind: "listing", ownerModule: "offerings" },
] as const satisfies ReadonlyArray<FixedWebsitePage>;

export type FixedWebsitePageSlug = (typeof fixedWebsitePages)[number]["slug"];
export type ListingPageSlug = Extract<(typeof fixedWebsitePages)[number], { kind: "listing" }>["slug"];

export function getFixedWebsitePage(slug: string): FixedWebsitePage | undefined {
  return fixedWebsitePages.find(page => page.slug === slug);
}

export function isListingPageSlug(slug: string): slug is ListingPageSlug {
  return getFixedWebsitePage(slug)?.kind === "listing";
}

// Quyền đủ để thao tác một trang: luôn có quyền "Trang website"; trang danh sách
// có thêm quyền cùng hành động của module sở hữu (người dùng cần một trong số đó).
export function pagePermissionCodes(slug: string | null | undefined, action: "view" | "update" | "publish"): CmsPermissionCode[] {
  const owner = slug ? getFixedWebsitePage(slug)?.ownerModule : null;
  return owner ? [`pages.${action}`, `${owner}.${action}` as CmsPermissionCode] : [`pages.${action}`];
}

/** Module có trang danh sách; dùng cho kiểm tra quyền thô ở proxy. */
export const listingPageOwnerModules = [...new Set(fixedWebsitePages.flatMap(page => page.ownerModule ? [page.ownerModule] : []))];

// Nguồn của khối "Danh sách nội dung": cùng một khối hiển thị được ở trang danh sách
// lẫn bất kỳ trang nào (trang chủ, landing page…).
export const collectionSources = [
  { value: "posts", label: "Bài viết & tin tức" },
  { value: "guides", label: "Hướng dẫn sử dụng" },
  { value: "downloads", label: "Tệp cài đặt" },
  { value: "equipment", label: "Thiết bị" },
  { value: "software", label: "Phần mềm" },
  { value: "solution", label: "Giải pháp" },
] as const;
export type CollectionSource = (typeof collectionSources)[number]["value"];
const collectionSourceSchema = z.enum(collectionSources.map(source => source.value) as [CollectionSource, ...CollectionSource[]]);
// Bố cục danh sách bài viết (nguồn "Bài viết & tin tức"): lưới thẻ, một bài nổi bật cùng danh sách gọn, hoặc từng hàng ảnh trái – chữ phải.
// Thiếu = lưới thẻ như trước, nên dữ liệu đã lưu không cần đổi. Nguồn Thiết bị/Phần mềm/Giải pháp có thêm "Lưới catalogue" (thẻ ảnh vuông,
// rê chuột dải chữ chuyển xanh) và "Trình chiếu sản phẩm" (thanh chọn phía trên, ảnh lớn tự chuyển bên dưới).
export const collectionListLayouts = [
  { value: "grid", label: "Lưới thẻ" },
  { value: "featured", label: "Nổi bật + danh sách" },
  { value: "list", label: "Danh sách ngang" },
  { value: "showcase", label: "Trình chiếu sản phẩm" },
  { value: "catalog", label: "Lưới catalogue" },
] as const;
export type CollectionListLayout = (typeof collectionListLayouts)[number]["value"];
// Loại bài lọc cho nguồn "Bài viết & tin tức": cho phép một phần trên trang chủ chỉ hiện ưu đãi hoặc câu chuyện khách hàng. Thiếu = mọi loại (trừ hướng dẫn).
export const collectionPostTypes = [
  { value: "all", label: "Tất cả loại bài" },
  { value: "news", label: "Tin tức & kinh nghiệm" },
  { value: "case_study", label: "Câu chuyện khách hàng" },
  { value: "promotion", label: "Khuyến mãi" },
  { value: "announcement", label: "Thông báo" },
] as const;
export type CollectionPostType = (typeof collectionPostTypes)[number]["value"];
export const collectionListDataSchema = z.object({
  source: collectionSourceSchema,
  eyebrow: z.string().trim().max(160).nullable(),
  title: z.string().trim().max(220).nullable(),
  description: z.string().trim().max(2_000).nullable(),
  limit: z.number().int().min(1).max(100).nullable(),
  anchor: z.string().trim().max(60).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).nullable(),
  layout: z.enum(collectionListLayouts.map(layout => layout.value) as [CollectionListLayout, ...CollectionListLayout[]]).optional(),
  postType: z.enum(collectionPostTypes.map(type => type.value) as [CollectionPostType, ...CollectionPostType[]]).optional(),
}).strict();
export type CollectionListData = z.infer<typeof collectionListDataSchema>;

// Vỏ chung của mọi khối (lưu ở cột page_blocks.appearance): mã neo, nền, khoảng cách, độ rộng, ảnh nền (shared/appearance.ts).

export const videoBlockDataSchema = z.object({
  eyebrow: z.string().trim().max(160).nullable(),
  title: z.string().trim().max(220).nullable(),
  description: z.string().trim().max(2_000).nullable(),
  url: z.string().trim().min(1, "Nhập link video YouTube.").max(500).refine((value) => youtubeVideoId(value) !== null, "Link YouTube không hợp lệ (ví dụ https://www.youtube.com/watch?v=… hoặc https://youtu.be/…)."),
  caption: z.string().trim().max(500).nullable(),
}).strict();
export type VideoBlockData = z.infer<typeof videoBlockDataSchema>;

const actionSchema = z.object({ label: z.string().trim().min(1).max(120), href: z.string().trim().min(1).max(1000) }).strict();
// Phần đầu trang có nhiều kiểu bố cục; CMS cho chọn bằng hình minh họa, website vẽ theo kiểu đã chọn.
export const heroLayoutSchema = z.enum(["split", "split_reverse", "background", "slider", "centered"]);
export type HeroLayout = z.infer<typeof heroLayoutSchema>;
// Nền của một phần trang: sáng (trắng) hoặc nhạt (màu nền thương hiệu rất nhạt) để xen kẽ các phần liền nhau.
export const sectionToneSchema = z.enum(["light", "tinted"]);
// Nền phần đầu trang: trắng, xanh biển nhạt hoặc tối (chữ trắng, dùng cho kiểu ảnh nền và trượt nhiều ảnh).
export const heroToneSchema = z.enum(["light", "tinted", "dark"]);
export type HeroTone = z.infer<typeof heroToneSchema>;
// Mặc định xanh biển nhạt cho mọi kiểu (kể cả ảnh nền: lớp phủ sáng, chữ đậm); nền tối phải chọn rõ.
// Riêng kiểu trượt nhiều ảnh mặc định tối (menu trong suốt chữ trắng phía trên ảnh, như trước khi chọn được nền) và cũng cho chọn tối.
export function heroToneOf(data: { layout: HeroLayout; tone?: HeroTone | null }): HeroTone {
  const tone = data.tone ?? (data.layout === "slider" ? "dark" : "tinted");
  return tone === "dark" && data.layout !== "background" && data.layout !== "slider" ? "tinted" : tone;
}
// Một slide của kiểu "Trượt nhiều ảnh": ảnh bắt buộc; chữ và nút tùy chọn (ảnh đã có chữ thì để trống).
// Khối nội dung trượt của các kiểu chữ – ảnh, ảnh nền, chữ ở giữa: mỗi khối có chữ, nút và ảnh riêng;
// khối 1 là nội dung chính của phần đầu trang (tiêu đề là h1), các khối này trượt nối tiếp.
// Căn chữ riêng của một mục con (thẻ, số liệu…); thiếu = căn trái. Khác "Bố cục chung" của khối cha (nền, độ rộng, khoảng cách, chiều cao).
export const itemAlignSchema = z.enum(["left", "center", "right"]);
export type ItemAlign = z.infer<typeof itemAlignSchema>;
const heroHighlightSchema = z.object({ isEnabled: z.boolean().optional(), title: z.string().trim().min(1).max(120), note: z.string().trim().max(160).nullable() }).strict();
const heroPanelSchema = z.object({ isEnabled: z.boolean().optional(),
  eyebrow: z.string().trim().max(160).nullable(),
  title: z.string().trim().min(1).max(220),
  description: z.string().trim().max(10_000).nullable(),
  primaryAction: actionSchema.nullable(),
  secondaryAction: actionSchema.nullable(),
  mediaId: z.string().uuid().nullable(),
  // Ảnh thứ 2 trở đi của khối; có từ 2 ảnh thì website tự chuyển ảnh.
  extraMediaIds: z.array(z.string().uuid()).max(7).default([]),
  // Thiếu trường này: giữ cách hiển thị cũ, dùng điểm nổi bật chung của phần đầu trang.
  highlights: z.array(heroHighlightSchema).max(4).optional(),
}).strict();
export type HeroPanel = z.infer<typeof heroPanelSchema>;
const heroSlideSchema = z.object({ isEnabled: z.boolean().optional(), mediaId: z.string().uuid(), title: z.string().trim().max(220).nullable(), description: z.string().trim().max(2_000).nullable(), action: actionSchema.nullable() }).strict();
// Thẻ của "Lưới thẻ": có biểu tượng thì hiện biểu tượng, không thì hiện số thứ tự (dữ liệu cũ chưa có trường này).
// `mediaId`: ảnh đầu thẻ (ảnh người dùng, cửa hàng, sản phẩm…); có ảnh thì thẻ chuyển sang kiểu thẻ ảnh (website quyết giao diện).
// `background`: màu nền riêng của thẻ (màu tối thì chữ trắng); thiếu = thẻ trắng.
const cardSchema = z.object({ isEnabled: z.boolean().optional(), title: z.string().trim().min(1).max(220), description: z.string().trim().max(10_000), href: z.string().trim().max(1000).nullable(), icon: blockIconSchema.nullable().optional(), mediaId: z.string().uuid().nullable().optional(), extraMediaIds: z.array(z.string().uuid()).max(7).optional(), background: cardBackgroundSchema, align: itemAlignSchema.optional(), iconPosition: z.enum(["top", "left"]).optional() }).strict();
const groupedListItemSchema = z.object({ isEnabled: z.boolean().optional(), label: z.string().trim().min(1).max(120), icon: blockIconSchema.nullable(), href: z.string().trim().max(1000).nullable() }).strict();
const groupedListGroupSchema = z.object({ isEnabled: z.boolean().optional(),
  title: z.string().trim().min(1).max(120),
  icon: blockIconSchema.nullable(),
  items: z.array(groupedListItemSchema).max(30),
  // Nút nhỏ cuối thẻ (ví dụ "Tư vấn triển khai theo mô hình").
  action: actionSchema.nullable(),
  background: cardBackgroundSchema,
  align: itemAlignSchema.optional(),
}).strict();
// Khối nhiều cột: người soạn tự dựng bố cục 2–4 cột, mỗi cột xếp các mục nhỏ (tiêu đề, đoạn văn, ảnh, nút, danh sách).
// Chỉ lồng một cấp (khối → cột → mục) để dữ liệu và hiệu năng ổn định.
export const columnAlignSchema = z.enum(["left", "center", "right"]);
export const columnItemSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("heading"), text: z.string().trim().min(1).max(220), level: z.enum(["h2", "h3", "h4"]).default("h3"), align: columnAlignSchema.default("left") }).strict(),
  z.object({ kind: z.literal("text"), text: z.string().trim().min(1).max(5_000), align: columnAlignSchema.default("left") }).strict(),
  z.object({ kind: z.literal("image"), mediaId: z.string().uuid().nullable(), extraMediaIds: z.array(z.string().uuid()).max(7).default([]), alt: z.string().trim().max(500).nullable(), fit: z.enum(["contain", "cover"]).default("contain") }).strict(),
  z.object({ kind: z.literal("button"), label: z.string().trim().min(1).max(120), href: z.string().trim().min(1).max(1000), style: z.enum(["primary", "secondary"]).default("primary") }).strict(),
  z.object({ kind: z.literal("list"), items: z.array(z.string().trim().min(1).max(200)).min(1).max(12) }).strict(),
]);
export type ColumnItem = z.infer<typeof columnItemSchema>;
export const columnsLayoutSchema = z.enum(["equal", "left_wide", "right_wide"]);
export const columnsBlockDataSchema = z.object({
  eyebrow: z.string().trim().max(160).nullable(),
  title: z.string().trim().max(220).nullable(),
  // Tỉ lệ cột: chỉ áp dụng khi có đúng 2 cột (đều, cột trái rộng 60/40, cột phải rộng 40/60); 3–4 cột luôn chia đều.
  layout: columnsLayoutSchema.default("equal"),
  gap: z.enum(["sm", "md", "lg"]).default("md"),
  verticalAlign: z.enum(["top", "center", "bottom"]).default("center"),
  // Trên điện thoại các cột xếp dọc; "reverse" đưa cột cuối lên trên (ví dụ ảnh nằm trên chữ).
  stack: z.enum(["normal", "reverse"]).default("normal"),
  columns: z.array(z.object({ items: z.array(columnItemSchema).max(12) }).strict()).min(2).max(4),
}).strict();
export type ColumnsBlockData = z.infer<typeof columnsBlockDataSchema>;

export const groupedListDataSchema = z.object({
  eyebrow: z.string().trim().max(160).nullable(),
  title: z.string().trim().min(1).max(220),
  description: z.string().trim().max(2_000).nullable(),
  // Nhãn nhỏ phía trên tên mỗi nhóm (ví dụ "Nhóm ngành"); để trống thì không hiện.
  groupLabel: z.string().trim().max(60).nullable(),
  showCount: z.boolean().default(true),
  groups: z.array(groupedListGroupSchema).min(1).max(6),
}).strict();
export type GroupedListData = z.infer<typeof groupedListDataSchema>;
// `cardStyle`: "gallery" (chỉ "Lưới thẻ") = lưới ảnh cửa hàng thực tế có chú thích đè ở chân ảnh; "orbit" (chỉ "Lưới thẻ") = vòng tròn thương hiệu ở giữa, các thẻ xếp quanh kèm ảnh nền trong suốt; "stepper" (chỉ khối Quy trình) = danh sách bước bên trái, nội dung từng bước (ảnh, mô tả) trượt bên phải; "slider" (chỉ "Lưới thẻ") = dải ảnh cửa hàng tự trượt ngang, rê chuột/bàn phím thì dừng và hiện tên, mô tả (mỗi thẻ dùng ảnh đầu); "mosaic" (chỉ "Lưới thẻ") = lưới ảnh ghép hai hàng (nửa trên ít thẻ, nửa dưới nhiều thẻ hơn), mỗi thẻ là một ô ảnh phủ kín có tiêu đề đè lên, rê chuột/bấm phím thì hiện mô tả (mỗi dòng của mô tả thành một ý) và “Xem thêm”; ảnh PNG/WebP nền trong suốt được đặt to ở góc ô trên nền xanh đặc; "bento" = thẻ đầu tiên to (ảnh nền, chữ phủ lên) chiếm hai hàng bên trái, bốn thẻ ảnh nhỏ bên phải (cần đúng 5 thẻ, khác 5 thì vẽ như "visual"); "document" (chỉ "Lưới thẻ") = giấy tờ, chứng nhận, công văn: ảnh bản chụp đặt trong khung trên nền nhạt, tiêu đề và dòng mô tả ngắn (ví dụ "Xem giấy chứng nhận") phía dưới; bấm thẻ thì mở ảnh lớn ngay trên trang, thẻ có đường dẫn (ví dụ tệp PDF) thì dẫn tới đường dẫn đó;
// "visual" = thẻ ảnh (ảnh hoặc biểu tượng lớn trên mảng màu) kể cả khi chưa thẻ nào có ảnh; bỏ trống/"compact" = thẻ gọn,
// tự chuyển sang thẻ ảnh khi có thẻ nào chọn ảnh. Chỉ "Lưới thẻ" dùng; "Các bước" luôn là các bước.
const cardBlockDataSchema =z.object({ cardStyle: z.enum(["compact", "visual", "bento", "network", "stepper", "orbit", "gallery", "mosaic", "slider", "document", "document_slider"]).optional(), eyebrow: z.string().trim().max(160).nullable(), title: z.string().trim().min(1).max(220), description: z.string().trim().max(10_000).nullable(), items: z.array(cardSchema).max(30) }).strict();

export const pageBlockInputSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("hero"), data: z.object({ eyebrow: z.string().trim().max(160).nullable(), title: z.string().trim().min(1).max(220), description: z.string().trim().max(10_000).nullable(), primaryAction: actionSchema.nullable(), secondaryAction: actionSchema.nullable(), mediaId: z.string().uuid().nullable().optional(),
    // Kiểu bố cục; dữ liệu cũ (chưa có trường này) giữ bố cục chữ trái – ảnh phải.
    layout: heroLayoutSchema.default("split"),
    highlights: z.array(heroHighlightSchema).max(4).default([]),
    footnote: z.string().trim().max(220).nullable().default(null),
    slides: z.array(heroSlideSchema).max(8).default([]),
    // Ảnh thứ 2 trở đi của các kiểu có ảnh (trừ "Trượt nhiều ảnh"): có từ 2 ảnh thì website tự chuyển ảnh.
    extraMediaIds: z.array(z.string().uuid()).max(7).default([]),
    // Màu nền (kiểu ảnh nền: màu lớp phủ lên ảnh). null = mặc định xanh biển nhạt (xem heroToneOf).
    tone: heroToneSchema.nullable().default(null),
    // Khối nội dung thứ 2 trở đi (trừ kiểu "Trượt nhiều ảnh"); có khối thì phần đầu trang tự trượt cả chữ và ảnh.
    panels: z.array(heroPanelSchema).max(7).default([]),
  }).strict(), isEnabled: z.boolean(), appearance: blockAppearanceSchema.optional() }).strict(),
  z.object({ type: z.literal("stats"), data: z.object({ eyebrow: z.string().trim().max(160).nullable(), title: z.string().trim().max(220).nullable(), items: z.array(z.object({ isEnabled: z.boolean().optional(), value: z.string().trim().min(1).max(120), label: z.string().trim().min(1).max(220), note: z.string().trim().max(500).nullable(), align: itemAlignSchema.optional() }).strict()).min(1).max(12) }).strict(), isEnabled: z.boolean(), appearance: blockAppearanceSchema.optional() }).strict(),
  z.object({ type: z.enum(["features", "industries", "ecosystem", "process"]), data: cardBlockDataSchema, isEnabled: z.boolean(), appearance: blockAppearanceSchema.optional() }).strict(),
  z.object({ type: z.literal("testimonials"), data: z.object({ eyebrow: z.string().trim().max(160).nullable(), title: z.string().trim().min(1).max(220), limit: z.number().int().min(1).max(30) }).strict(), isEnabled: z.boolean(), appearance: blockAppearanceSchema.optional() }).strict(),
  z.object({ type: z.literal("partners"), data: z.object({ description: z.string().trim().max(2000).nullable().optional(), eyebrow: z.string().trim().max(160).nullable(), title: z.string().trim().min(1).max(220), kind: z.enum(["partner", "customer", "all"]), limit: z.number().int().min(1).max(60) }).strict(), isEnabled: z.boolean(), appearance: blockAppearanceSchema.optional() }).strict(),
  z.object({ type: z.literal("featured_posts"), data: z.object({ eyebrow: z.string().trim().max(160).nullable(), title: z.string().trim().min(1).max(220), limit: z.number().int().min(1).max(12) }).strict(), isEnabled: z.boolean(), appearance: blockAppearanceSchema.optional() }).strict(),
  z.object({ type: z.literal("faq"), data: z.object({ eyebrow: z.string().trim().max(160).nullable(), title: z.string().trim().min(1).max(220), items: z.array(z.object({ isEnabled: z.boolean().optional(), question: z.string().trim().min(1).max(500), answer: z.string().trim().min(1).max(10_000), align: itemAlignSchema.optional() }).strict()).min(1).max(40) }).strict(), isEnabled: z.boolean(), appearance: blockAppearanceSchema.optional() }).strict(),
  z.object({ type: z.literal("cta"), data: z.object({ id: z.string().trim().max(100).nullable(), eyebrow: z.string().trim().max(160).nullable(), title: z.string().trim().min(1).max(220), action: actionSchema }).strict(), isEnabled: z.boolean(), appearance: blockAppearanceSchema.optional() }).strict(),
  // `trialTitle`/`trialLabel`: chữ của thẻ Đăng ký dùng thử cạnh biểu mẫu (null = chữ mặc định của website).
  z.object({ type: z.literal("lead_form"), data: z.object({ title: z.string().trim().min(1).max(220), description: z.string().trim().max(2_000).nullable(), submitLabel: z.string().trim().min(1).max(120), needOptions: z.array(z.string().trim().min(1).max(200)).max(20), trialTitle: z.string().trim().max(160).nullable().optional(), trialLabel: z.string().trim().max(60).nullable().optional() }).strict(), isEnabled: z.boolean(), appearance: blockAppearanceSchema.optional() }).strict(),
  // body: chữ thuần (khối cũ) hoặc tài liệu soạn thảo kiểu Word (xem shared/rich-text).
  z.object({ type: z.literal("rich_text"), data: z.object({ heading: z.string().trim().max(220).nullable(), body: z.union([z.string().trim().min(1).max(50_000), richDocumentSchema]) }).strict(), isEnabled: z.boolean(), appearance: blockAppearanceSchema.optional() }).strict(),
  // `extraMediaIds`: ảnh thứ 2 trở đi; có từ 2 ảnh thì website tự chuyển ảnh (cùng cách với phần đầu trang).
  z.object({ type: z.literal("image"), data: z.object({ mediaId: z.string().uuid(), extraMediaIds: z.array(z.string().uuid()).max(7).default([]), alt: z.string().trim().max(500).nullable(), caption: z.string().trim().max(2_000).nullable() }).strict(), isEnabled: z.boolean(), appearance: blockAppearanceSchema.optional() }).strict(),
  // Video YouTube: lưu link người vận hành dán (website đọc mã video và nhúng khung 16:9).
  z.object({ type: z.literal("video"), data: videoBlockDataSchema, isEnabled: z.boolean(), appearance: blockAppearanceSchema.optional() }).strict(),
  z.object({ type: z.literal("collection_list"), data: collectionListDataSchema, isEnabled: z.boolean(), appearance: blockAppearanceSchema.optional() }).strict(),
  // Tài khoản ngân hàng lấy từ Thông tin doanh nghiệp (CMS › Cài đặt), khối chỉ giữ tiêu đề; chưa nhập tài khoản thì khối không hiện.
  z.object({ type: z.literal("bank_accounts"), data: z.object({ eyebrow: z.string().trim().max(160).nullable(), title: z.string().trim().min(1).max(220), description: z.string().trim().max(2_000).nullable() }).strict(), isEnabled: z.boolean(), appearance: blockAppearanceSchema.optional() }).strict(),
  z.object({ type: z.literal("download_list"), data: z.object({ eyebrow: z.string().trim().max(160).nullable(), title: z.string().trim().min(1).max(220) }).strict(), isEnabled: z.boolean(), appearance: blockAppearanceSchema.optional() }).strict(),
  // Ảnh + chữ hai cột: giới thiệu một tính năng/lợi ích kèm ảnh chụp màn hình; xếp nhiều khối xen kẽ trái/phải.
  z.object({ type: z.literal("media_text"), data: z.object({
    // "auto" = xen kẽ tự động: các khối "Ảnh + chữ" nằm liền nhau đổi bên lần lượt (khối đầu của dãy: ảnh trái), website tự tính.
    layout: z.enum(["image_right", "image_left", "auto"]).default("image_right"),
    tone: sectionToneSchema.default("light"),
    eyebrow: z.string().trim().max(160).nullable(),
    title: z.string().trim().min(1).max(220),
    description: z.string().trim().max(10_000).nullable(),
    bullets: z.array(z.string().trim().min(1).max(200)).max(8).default([]),
    mediaId: z.string().uuid().nullable(),
    // Ảnh thứ 2 trở đi; có từ 2 ảnh thì website tự chuyển ảnh.
    extraMediaIds: z.array(z.string().uuid()).max(7).default([]),
    // Chưa có ảnh mà bật cờ này: vẫn giữ hai cột và hiện ô giữ chỗ (số thứ tự trên nền nhạt) để thêm ảnh sau; không bật thì khối chỉ có chữ, căn giữa.
    imagePlaceholder: z.boolean().optional(),
    primaryAction: actionSchema.nullable(),
    secondaryAction: actionSchema.nullable(),
  }).strict(), isEnabled: z.boolean(), appearance: blockAppearanceSchema.optional() }).strict(),
  // Bảng giá: 1–4 gói; gói "nổi bật" được làm to và có nhãn (schema dùng chung với trang sản phẩm).
  z.object({ type: z.literal("pricing"), data: pricingDataSchema, isEnabled: z.boolean(), appearance: blockAppearanceSchema.optional() }).strict(),
  // Danh sách theo nhóm: mỗi nhóm một thẻ (biểu tượng, tên, số mục) chứa danh sách mục ngắn có biểu tượng
  // và một nút cuối thẻ, ví dụ "Phù hợp nhiều mô hình kinh doanh" chia theo nhóm ngành.
  z.object({ type: z.literal("grouped_list"), data: groupedListDataSchema, isEnabled: z.boolean(), appearance: blockAppearanceSchema.optional() }).strict(),
  z.object({ type: z.literal("columns"), data: columnsBlockDataSchema, isEnabled: z.boolean(), appearance: blockAppearanceSchema.optional() }).strict(),
]);

export const pageInputSchema = z.object({
  title: z.string().trim().min(1).max(220), slug: z.string().trim().min(1).max(180).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/), template: z.string().trim().min(1).max(80),
  status: z.enum(["draft", "review", "scheduled", "published", "archived"]), seoTitle: z.string().trim().max(70).nullable(), seoDescription: z.string().trim().max(180).nullable(), canonicalUrl: z.string().url().nullable(), seo: contentSeoSchema.optional(), scheduledAt: z.coerce.date().nullable(), blocks: z.array(pageBlockInputSchema).max(100),
}).strict().superRefine((value, ctx) => {
  if (value.status === "scheduled" && !value.scheduledAt) ctx.addIssue({ code: "custom", path: ["scheduledAt"], message: "Trang hẹn giờ cần thời điểm xuất bản." });
});

const adminPageMetaShape = { id: z.string().uuid(), draftVersion: z.number().int().nonnegative(), publishedAt: z.date().nullable(), updatedAt: z.date() };
export const adminPageSchema = pageInputSchema.safeExtend(adminPageMetaShape);
// Dòng danh sách trang: không kèm khối (có thể hàng chục KB mỗi trang). Đổi trạng thái từ danh sách dùng
// PATCH /api/v1/admin/pages/[id] { action }, server tự đọc trang đầy đủ nên không cần gửi khối lên.
const pageShape = pageInputSchema.shape;
export const adminPageListItemSchema = z.object({
  title: pageShape.title, slug: pageShape.slug, template: pageShape.template, status: pageShape.status, seoTitle: pageShape.seoTitle,
  seoDescription: pageShape.seoDescription, canonicalUrl: pageShape.canonicalUrl, seo: pageShape.seo, scheduledAt: pageShape.scheduledAt, ...adminPageMetaShape,
});
export type AdminPageListItem = z.infer<typeof adminPageListItemSchema>;
export const adminPagesPageSchema = z.object({
  items: z.array(adminPageListItemSchema), page: z.number().int().positive(), pageSize: z.number().int().min(5).max(100),
  total: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER), totalPages: z.number().int().positive(),
}).superRefine((value, context) => {
  const expected = Math.max(0, Math.min(value.pageSize, value.total - (value.page - 1) * value.pageSize));
  if (value.totalPages !== Math.max(1, Math.ceil(value.total / value.pageSize)) || value.items.length !== expected || new Set(value.items.map(page => page.id)).size !== value.items.length) {
    context.addIssue({ code: "custom", message: "Phản hồi danh sách trang không nhất quán." });
  }
});
export type AdminPage = z.infer<typeof adminPageSchema>;
// Dữ liệu trang cho website: không có trạng thái, phiên bản, lịch hẹn giờ hay khối đã tắt.
export const publicPageSchema = z.object({
  title: z.string(), slug: z.string(), template: z.string(),
  seoTitle: z.string().nullable(), seoDescription: z.string().nullable(), canonicalUrl: z.string().nullable(),
  seo: contentSeoSchema.optional(),
  // Ngày sửa gần nhất (dateModified trong dữ liệu cấu trúc); bản xem trước từ trình dựng không có.
  updatedAt: z.date().optional(),
  blocks: z.array(pageBlockInputSchema),
}).strict();
export type PublicPage = z.infer<typeof publicPageSchema>;
export type PageInput = z.infer<typeof pageInputSchema>;
export type PageBlock = z.infer<typeof pageBlockInputSchema>;

export type ListingHeader = { eyebrow: string | null; title: string; description: string | null };

// Phần đầu trang danh sách = khối "Mở đầu" đầu tiên đang bật của trang.
export function listingHeaderFromBlocks(blocks: readonly PageBlock[]): ListingHeader | undefined {
  const hero = blocks.find((block): block is Extract<PageBlock, { type: "hero" }> => block.type === "hero" && block.isEnabled);
  return hero ? { eyebrow: hero.data.eyebrow, title: hero.data.title, description: hero.data.description } : undefined;
}

// Danh sách mặc định của từng trang danh sách khi trang chưa có khối "Danh sách nội dung".
export const defaultListingCollections: Record<ListingPageSlug, CollectionListData[]> = {
  "listing-news": [{ source: "posts", eyebrow: null, title: null, description: null, limit: null, anchor: null }],
  "listing-equipment": [{ source: "equipment", eyebrow: null, title: null, description: null, limit: null, anchor: null }],
  "listing-support": [{ source: "downloads", eyebrow: null, title: null, description: null, limit: null, anchor: null }],
  "listing-guides": [{ source: "guides", eyebrow: null, title: null, description: null, limit: null, anchor: null }],
  "listing-software": [{ source: "software", eyebrow: null, title: null, description: null, limit: null, anchor: null }],
  "listing-solution": [{ source: "solution", eyebrow: null, title: null, description: null, limit: null, anchor: null }],
};

export type ListingLayout = { header: ListingHeader; hero?: Extract<PageBlock, { type: "hero" }>; blocks: PageBlock[] };

// Trang danh sách = khối "Mở đầu" đầu tiên làm phần đầu trang + các khối còn lại theo thứ tự.
// Nếu không có khối danh sách nào đang bật, thêm danh sách mặc định của trang vào cuối.
// Thiếu khối "Mở đầu" thì dùng `fallbackHeader` (thường là tên trang) nếu có.
export function listingLayoutFromBlocks(slug: ListingPageSlug, blocks: readonly PageBlock[], fallbackHeader?: ListingHeader): ListingLayout | undefined {
  const heroIndex = blocks.findIndex(block => block.type === "hero" && block.isEnabled);
  const header = listingHeaderFromBlocks(blocks) ?? fallbackHeader;
  if (!header) return undefined;
  const rest = blocks.filter((block, index) => index !== heroIndex && block.isEnabled);
  const hasCollection = rest.some(block => block.type === "collection_list");
  return { header, ...(heroIndex >= 0 ? { hero: blocks[heroIndex] as Extract<PageBlock, { type: "hero" }> } : {}), blocks: hasCollection ? rest : [...rest, ...defaultListingCollections[slug].map(data => ({ type: "collection_list" as const, isEnabled: true, data }))] };
}
