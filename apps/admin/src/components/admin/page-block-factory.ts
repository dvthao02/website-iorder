import { settingLinkHref } from "@iorder/shared/server/pages/setting-links";
import type { ColumnItem, PageBlock } from "@iorder/shared/server/pages/pages.contract";

// Khối mới và biến thể khởi tạo của thư viện thành phần (page-blocks-editor.tsx): hàm thuần, không đụng React nên test được.

type BlockType = PageBlock["type"];
// Khối có loại `Type`; lưới thẻ, quy trình, lĩnh vực và hệ sinh thái chung một dạng dữ liệu nên `type` của dạng đó là cả bốn giá trị.
type BlockOf<Type extends BlockType> = PageBlock extends infer Block ? Block extends { type: infer Types } ? Type extends Types ? Block : never : never : never;

export const blockGroups = ["Mở đầu", "Giới thiệu", "Bố cục", "Sản phẩm & nội dung", "Tạo niềm tin", "Chuyển đổi", "Văn bản & hình ảnh"] as const;
export type BlockGroup = (typeof blockGroups)[number];
export type LibraryBlockOption = { id: string; type: BlockType; label: string; description: string; group: BlockGroup };

// Mỗi nhóm giữ 3–5 lựa chọn. Một vài lựa chọn là biến thể khởi tạo của cùng loại khối,
// để người soạn chọn đúng kiểu hiển thị ngay từ đầu thay vì thêm rồi tự dò trong phần thiết lập.
export const libraryBlockOptions: ReadonlyArray<LibraryBlockOption> = [
  { id: "hero-split", type: "hero", label: "Tiêu đề + ảnh", description: "Chữ trái, ảnh phải; hợp giới thiệu sản phẩm hoặc dịch vụ.", group: "Mở đầu" },
  { id: "hero-background", type: "hero", label: "Ảnh nền tràn màn hình", description: "Ảnh phủ khung với chữ bên trên; hợp ảnh không gian hoặc công trình.", group: "Mở đầu" },
  { id: "hero-centered", type: "hero", label: "Tiêu đề căn giữa", description: "Trang ngắn hoặc thông điệp thương hiệu, ảnh nằm phía dưới.", group: "Mở đầu" },

  { id: "media-right", type: "media_text", label: "Chữ trái · ảnh phải", description: "Ảnh minh họa nằm bên phải; tiêu đề, mô tả và nút nằm bên trái.", group: "Giới thiệu" },
  { id: "media-auto", type: "media_text", label: "Ảnh + chữ xen kẽ (ảnh thêm sau)", description: "Thêm nhiều khối liền nhau: ảnh tự đổi bên trái/phải lần lượt; chưa có ảnh vẫn hiện ô giữ chỗ. Mỗi khối đủ tiêu đề, mô tả, danh sách ✓ và hai nút.", group: "Giới thiệu" },
  { id: "media-left", type: "media_text", label: "Ảnh trái · chữ phải", description: "Ảnh minh họa nằm bên trái; tiêu đề, mô tả và nút nằm bên phải.", group: "Giới thiệu" },
  { id: "features-compact", type: "features", label: "Lưới lợi ích", description: "Thẻ gọn có biểu tượng, tiêu đề và mô tả ngắn.", group: "Giới thiệu" },
  { id: "features-visual", type: "features", label: "Lưới thẻ ảnh", description: "Thẻ ảnh phù hợp giới thiệu các mảng sản phẩm hoặc dịch vụ.", group: "Giới thiệu" },
  { id: "features-gallery", type: "features", label: "Ảnh cửa hàng thực tế", description: "Lưới ảnh các cửa hàng đang dùng iOrder, kèm tên và loại hình; thay cho phần đánh giá.", group: "Tạo niềm tin" },
  { id: "features-orbit", type: "features", label: "Hệ sinh thái quỹ đạo", description: "Vòng tròn thương hiệu ở giữa, các nhóm giải pháp xếp quanh kèm ảnh sản phẩm.", group: "Giới thiệu" },
  { id: "features-slider", type: "features", label: "Dải ảnh cửa hàng trượt tự động", description: "Hàng ảnh cửa hàng tự trượt, rê chuột vào ảnh mới hiện tên và mô tả; thay cho phần đánh giá khách hàng.", group: "Tạo niềm tin" },
  { id: "features-mosaic", type: "features", label: "Hệ sinh thái ảnh ghép", description: "Các ô ảnh lớn xếp hai hàng, tiêu đề đè lên ảnh; rê chuột hiện mô tả và các mục con.", group: "Giới thiệu" },
  { id: "features-document-slider", type: "features", label: "Giấy tờ trượt (ảnh lớn)", description: "Giấy chứng nhận khổ lớn, tự trượt từng tờ kèm tiêu đề đậm bên dưới; bấm để xem ảnh đầy đủ.", group: "Tạo niềm tin" },
  { id: "features-document", type: "features", label: "Giấy tờ & chứng nhận", description: "Ảnh bản chụp giấy chứng nhận, giấy phép, công văn trong khung; bấm vào thẻ để xem ảnh lớn.", group: "Tạo niềm tin" },
  { id: "columns-two", type: "columns", label: "2 cột", description: "Hai cột đều nhau; mỗi cột tự xếp tiêu đề, đoạn văn, ảnh, nút hoặc danh sách.", group: "Bố cục" },
  { id: "columns-two-wide", type: "columns", label: "2 cột 60/40", description: "Cột trái rộng hơn: chữ nhiều bên trái, ảnh hoặc nút bên phải.", group: "Bố cục" },
  { id: "columns-three", type: "columns", label: "3 cột", description: "Ba cột đều nhau cho ba ý ngắn song song.", group: "Bố cục" },
  { id: "columns-four", type: "columns", label: "4 cột", description: "Bốn cột đều nhau; trên máy tính bảng tự xếp hai hàng.", group: "Bố cục" },
  { id: "process", type: "process", label: "Quy trình ngang", description: "Các bước nối nhau thành một hàng; hợp 3–5 bước ngắn.", group: "Giới thiệu" },
  { id: "process-stepper", type: "process", label: "Quy trình trượt từng bước", description: "Danh sách bước bên trái, ảnh và mô tả từng bước trượt bên phải.", group: "Giới thiệu" },

  { id: "grouped-list", type: "grouped_list", label: "Danh sách theo nhóm", description: "Nhóm ngành, nhóm thiết bị hoặc các nhu cầu thường gặp.", group: "Sản phẩm & nội dung" },
  { id: "collection-software", type: "collection_list", label: "Danh sách phần mềm", description: "Tự lấy các phần mềm đã xuất bản từ mục Sản phẩm & Giải pháp.", group: "Sản phẩm & nội dung" },
  { id: "collection-solution", type: "collection_list", label: "Danh sách giải pháp", description: "Tự lấy các giải pháp đã xuất bản từ mục Sản phẩm & Giải pháp.", group: "Sản phẩm & nội dung" },
  { id: "pricing", type: "pricing", label: "Bảng giá", description: "So sánh 1–4 gói với tính năng, giá và nút đăng ký.", group: "Sản phẩm & nội dung" },

  { id: "stats", type: "stats", label: "Số liệu nổi bật", description: "Các con số tạo điểm nhấn: cửa hàng, đơn hàng, năm kinh nghiệm…", group: "Tạo niềm tin" },
  { id: "partners", type: "partners", label: "Logo đối tác", description: "Hiển thị logo đối tác đã quản lý trong CMS.", group: "Tạo niềm tin" },
  { id: "customers", type: "partners", label: "Logo khách hàng", description: "Hiển thị riêng logo khách hàng đã quản lý trong CMS.", group: "Tạo niềm tin" },
  { id: "testimonials", type: "testimonials", label: "Cảm nhận khách hàng", description: "Hiển thị đánh giá đã quản lý trong CMS.", group: "Tạo niềm tin" },
  { id: "bank-accounts", type: "bank_accounts", label: "Tài khoản ngân hàng", description: "Hiện số tài khoản công ty nhập ở Cài đặt website › Thông tin website, có nút sao chép.", group: "Tạo niềm tin" },

  { id: "cta-contact", type: "cta", label: "Kêu gọi liên hệ", description: "Một thông điệp ngắn với nút dẫn tới trang Liên hệ.", group: "Chuyển đổi" },
  { id: "cta-trial", type: "cta", label: "Kêu gọi dùng thử", description: "Nút dùng địa chỉ Đăng ký dùng thử trong Cài đặt.", group: "Chuyển đổi" },
  { id: "lead-form", type: "lead_form", label: "Biểu mẫu nhận tư vấn", description: "Khách để lại thông tin, CMS chuyển vào Khách hàng tiềm năng.", group: "Chuyển đổi" },
  { id: "faq", type: "faq", label: "Câu hỏi thường gặp", description: "Giải đáp các băn khoăn trước khi khách liên hệ.", group: "Chuyển đổi" },

  { id: "rich-text", type: "rich_text", label: "Đoạn văn bản", description: "Nội dung chữ tự do với tiêu đề tùy chọn.", group: "Văn bản & hình ảnh" },
  { id: "image", type: "image", label: "Hình ảnh", description: "Một ảnh từ thư viện media, có mô tả và chú thích.", group: "Văn bản & hình ảnh" },
  { id: "video", type: "video", label: "Video YouTube", description: "Video 16:9, tiêu đề và chú thích tùy chọn.", group: "Văn bản & hình ảnh" },
  { id: "media-story", type: "media_text", label: "Câu chuyện bằng ảnh", description: "Ảnh trái + chữ phải, phù hợp câu chuyện thương hiệu hoặc dự án.", group: "Văn bản & hình ảnh" },
];

/** Khối mới ở trạng thái bật; `data` được TypeScript kiểm theo đúng loại khối. */
function block<Type extends BlockType>(type: Type, data: BlockOf<Type>["data"]) {
  return { type, isEnabled: true, data } as BlockOf<Type>;
}

export function newColumnItem(kind: ColumnItem["kind"]): ColumnItem {
  switch (kind) {
    case "heading": return { kind, text: "Tiêu đề mới", level: "h3", align: "left" };
    case "text": return { kind, text: "Nội dung mới", align: "left" };
    case "image": return { kind, mediaId: null, extraMediaIds: [], alt: null, fit: "contain" };
    case "button": return { kind, label: "Nút mới", href: "/contact", style: "primary" };
    case "list": return { kind, items: ["Mục đầu tiên"] };
  }
}

const textColumn = () => ({ items: [newColumnItem("heading"), newColumnItem("text")] });

// Thẻ của "Lưới thẻ" và "Quy trình" cùng dạng dữ liệu; khối cũ (lĩnh vực, hệ sinh thái) vẫn tạo được để đủ mọi loại.
const stepsData = () => ({ eyebrow: null, title: "Các bước thực hiện", description: null, items: [1, 2, 3].map(step => ({ title: `Bước ${step}`, description: "Mô tả ngắn của bước này", href: null })) });

// Một hàm tạo cho mỗi loại khối: thêm loại khối mới vào schema thì TypeScript báo thiếu ở đây.
const blockDefaults: { [Type in BlockType]: () => BlockOf<Type> } = {
  hero: () => block("hero", { eyebrow: null, title: "Tiêu đề mới", description: null, primaryAction: null, secondaryAction: null, mediaId: null, layout: "split", highlights: [], footnote: null, slides: [], extraMediaIds: [], tone: null, panels: [] }),
  stats: () => block("stats", { eyebrow: null, title: null, items: [{ value: "0", label: "Nhãn số liệu", note: null }] }),
  features: () => block("features", stepsData()),
  industries: () => block("industries", stepsData()),
  ecosystem: () => block("ecosystem", stepsData()),
  process: () => block("process", stepsData()),
  testimonials: () => block("testimonials", { eyebrow: null, title: "Khách hàng nói gì", limit: 6 }),
  partners: () => block("partners", { eyebrow: null, title: "Đối tác và khách hàng", kind: "all", limit: 12 }),
  featured_posts: () => block("featured_posts", { eyebrow: null, title: "Bài viết nổi bật", limit: 3 }),
  faq: () => block("faq", { eyebrow: null, title: "Câu hỏi thường gặp", items: [{ question: "Câu hỏi mới", answer: "Nội dung trả lời" }] }),
  cta: () => block("cta", { id: null, eyebrow: null, title: "Sẵn sàng bắt đầu?", action: { label: "Liên hệ tư vấn", href: "/contact" } }),
  lead_form: () => block("lead_form", { title: "Nhận tư vấn", description: null, submitLabel: "Gửi yêu cầu", needOptions: [] }),
  rich_text: () => block("rich_text", { heading: null, body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Nội dung mới" }] }] } }),
  image: () => block("image", { mediaId: "", extraMediaIds: [], alt: null, caption: null }),
  video: () => block("video", { eyebrow: null, title: null, description: null, url: "", caption: null }),
  download_list: () => block("download_list", { eyebrow: null, title: "Tài liệu tải về" }),
  bank_accounts: () => block("bank_accounts", { eyebrow: null, title: "Tài khoản ngân hàng", description: "Quý khách chuyển khoản theo thông tin bên dưới." }),
  media_text: () => block("media_text", { layout: "image_right", tone: "light", eyebrow: null, title: "Tiêu đề mới", description: null, bullets: [], mediaId: null, extraMediaIds: [], primaryAction: null, secondaryAction: null }),
  pricing: () => block("pricing", { eyebrow: null, title: "Bảng giá", description: null, note: null, plans: [{ name: "Cơ bản", price: "Liên hệ", period: null, description: null, features: ["Tính năng 1"], action: { label: "Đăng ký", href: "/contact" }, highlighted: false, badge: null }] }),
  columns: () => block("columns", { eyebrow: null, title: null, layout: "equal", gap: "md", verticalAlign: "center", stack: "normal", columns: [textColumn(), { items: [newColumnItem("image")] }] }),
  grouped_list: () => block("grouped_list", { eyebrow: "Theo ngành hàng", title: "Phù hợp nhiều mô hình kinh doanh", description: null, groupLabel: "Nhóm ngành", showCount: true, groups: [{ title: "Bán buôn, bán lẻ", icon: "store", items: [{ label: "Thời trang", icon: "shirt", href: null }, { label: "Tạp hóa & siêu thị", icon: "shopping-cart", href: null }], action: { label: "Tư vấn triển khai theo mô hình", href: "/contact" } }] }),
  collection_list: () => block("collection_list", { source: "posts", eyebrow: null, title: "Bài viết mới nhất", description: null, limit: 6, anchor: null }),
};

export function newBlock(type: BlockType): PageBlock {
  return blockDefaults[type]();
}

/** Khối mới của `type` với một phần `data` được thay (biến thể khởi tạo trong thư viện thành phần). */
function variant<Type extends BlockType>(type: Type, data: Partial<BlockOf<Type>["data"]>): PageBlock {
  const base = blockDefaults[type]();
  return { ...base, data: { ...base.data, ...data } } as PageBlock;
}

/** Thẻ mẫu từ danh sách (tiêu đề, mô tả) cho các kiểu thẻ có ảnh/giấy tờ. */
const sampleCards = (rows: ReadonlyArray<readonly [string, string]>) => rows.map(([title, description]) => ({ title, description, href: null }));
const storeCards = (count: number) => sampleCards(Array.from({ length: count }, (_, index) => [`Tên cửa hàng ${index + 1}`, "Loại hình · Khu vực"] as const));

const solutionCards = [
  { title: "Phần mềm", icon: "monitor", description: "Các phần mềm quản lý bán hàng, vận hành và nhân sự của doanh nghiệp." },
  { title: "Thiết bị bán hàng", icon: "printer", description: "Máy POS, máy in hóa đơn, máy quét mã vạch và thiết bị hỗ trợ vận hành." },
  { title: "Giải pháp hạ tầng", icon: "wifi", description: "Mạng LAN, Wi-Fi, camera và giải pháp kết nối, giám sát." },
  { title: "Dịch vụ công nghệ", icon: "laptop", description: "Tư vấn, thiết kế, gia công và phát triển phần mềm theo yêu cầu." },
  { title: "Hỗ trợ khách hàng", icon: "headphones", description: "Cài đặt, hướng dẫn sử dụng, bảo trì và hỗ trợ kỹ thuật." },
] as const;
const mosaicCards = [
  { title: "Phần mềm", description: "Phần mềm 1\nPhần mềm 2\nPhần mềm 3" },
  ...solutionCards.slice(1).map(({ title, description }) => ({ title, description })),
] as const;
const solutionTitle = "Đa dạng giải pháp, kết nối mọi nhu cầu";

// Mỗi lựa chọn của thư viện thành phần (id trong `libraryBlockOptions`) là một biến thể khởi tạo của một loại khối,
// để người soạn chọn đúng kiểu hiển thị ngay từ đầu thay vì thêm rồi tự dò trong phần thiết lập.
const libraryVariants: Record<string, () => PageBlock> = {
  "columns-two-wide": () => variant("columns", { layout: "left_wide" }),
  "columns-three": () => variant("columns", { columns: [0, 1, 2].map(textColumn) }),
  "columns-four": () => variant("columns", { columns: [0, 1, 2, 3].map(textColumn) }),
  "process-stepper": () => variant("process", { cardStyle: "stepper" }),
  "hero-background": () => variant("hero", { layout: "background", tone: "dark" }),
  "hero-centered": () => variant("hero", { layout: "centered" }),
  "media-right": () => variant("media_text", { layout: "image_right" }),
  "media-auto": () => variant("media_text", { layout: "auto", imagePlaceholder: true }),
  "media-left": () => variant("media_text", { layout: "image_left" }),
  "media-story": () => variant("media_text", { layout: "image_left" }),
  "features-compact": () => variant("features", { cardStyle: "compact" }),
  "features-gallery": () => variant("features", { cardStyle: "gallery", eyebrow: "Khách hàng chia sẻ", title: "Cửa hàng thực tế đang dùng iOrder", items: storeCards(5) }),
  "features-orbit": () => variant("features", { cardStyle: "orbit", title: solutionTitle, items: solutionCards.map(card => ({ ...card, href: null })) }),
  "features-slider": () => variant("features", { cardStyle: "slider", eyebrow: "Khách hàng", title: "Cửa hàng đang dùng iOrder", items: storeCards(4) }),
  "features-document-slider": () => variant("features", { cardStyle: "document_slider", eyebrow: "Pháp lý", title: "Giấy tờ và chứng nhận", description: "Các giấy chứng nhận, giấy phép và công văn của công ty.", items: sampleCards([["Giấy chứng nhận 1", "Xem giấy chứng nhận"], ["Giấy chứng nhận 2", "Xem giấy chứng nhận"], ["Giấy chứng nhận 3", "Xem giấy chứng nhận"], ["Giấy chứng nhận 4", "Xem giấy chứng nhận"]]) }),
  "features-document": () => variant("features", { cardStyle: "document", eyebrow: "Pháp lý", title: "Giấy tờ và chứng nhận", description: "Các giấy chứng nhận, giấy phép và công văn của công ty.", items: sampleCards([["Giấy chứng nhận 1", "Xem giấy chứng nhận"], ["Giấy chứng nhận 2", "Xem giấy chứng nhận"], ["Giấy chứng nhận 3", "Xem giấy chứng nhận"]]) }),
  "features-mosaic": () => variant("features", { cardStyle: "mosaic", title: solutionTitle, items: mosaicCards.map(card => ({ ...card, href: null })) }),
  "features-visual": () => variant("features", { cardStyle: "visual" }),
  "collection-software": () => variant("collection_list", { source: "software", title: "Phần mềm nổi bật" }),
  "collection-solution": () => variant("collection_list", { source: "solution", title: "Giải pháp nổi bật" }),
  partners: () => variant("partners", { kind: "partner", title: "Đối tác" }),
  customers: () => variant("partners", { kind: "customer", title: "Khách hàng" }),
  "cta-trial": () => variant("cta", { title: "Sẵn sàng dùng thử?", action: { label: "Đăng ký dùng thử", href: settingLinkHref("trial") } }),
};

/** Khối cho một lựa chọn của thư viện; lựa chọn không có biến thể riêng thì là khối mới của `baseType` (loại khối của lựa chọn đó). */
export function libraryBlock(id: string, baseType: BlockType): PageBlock {
  return Object.hasOwn(libraryVariants, id) ? libraryVariants[id]() : newBlock(baseType);
}

// Bản sao của một khối để nhân bản: bỏ mã neo (neo phải là duy nhất trên trang).
export function duplicateBlock(source: PageBlock): PageBlock {
  const copy = structuredClone(source);
  if (copy.appearance) copy.appearance = { ...copy.appearance, anchor: null };
  if (copy.type === "cta") copy.data = { ...copy.data, id: null };
  if (copy.type === "collection_list") copy.data = { ...copy.data, anchor: null };
  return copy;
}
