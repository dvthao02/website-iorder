import { settingLinkHref } from "@iorder/shared/server/pages/setting-links";
import type { ColumnItem, PageBlock } from "@iorder/shared/server/pages/pages.contract";

// Khối mới và biến thể khởi tạo của thư viện thành phần (page-blocks-editor.tsx): hàm thuần, không đụng React nên test được.

type BlockType = PageBlock["type"];
// Khối có loại `Type`; lưới thẻ, quy trình, lĩnh vực và hệ sinh thái chung một dạng dữ liệu nên `type` của dạng đó là cả bốn giá trị.
type BlockOf<Type extends BlockType> = PageBlock extends infer Block ? Block extends { type: infer Types } ? Type extends Types ? Block : never : never : never;

// Nhóm xếp theo mạch đọc của một trang từ trên xuống: mở đầu → giới thiệu → sản phẩm → tạo niềm tin → bài viết → chuyển đổi;
// hai nhóm cuối là công cụ tự do (chữ, ảnh, video và khung nhiều cột) dùng ở bất kỳ đâu.
export const blockGroups = ["Mở đầu", "Giới thiệu", "Sản phẩm & giải pháp", "Tạo niềm tin", "Tin tức & tài liệu", "Chuyển đổi", "Văn bản & hình ảnh", "Bố cục"] as const;
export type BlockGroup = (typeof blockGroups)[number];
export type LibraryBlockOption = { id: string; type: BlockType; label: string; description: string; group: BlockGroup };

// Mỗi lựa chọn là một kiểu hiển thị website có thật: tên trùng tên kiểu ở tab "Bố cục" của thành phần (đổi kiểu sau khi thêm vẫn nhận ra),
// mô tả ngắn vừa hai dòng của thẻ trong hộp thoại. Thêm kiểu hiển thị mới (bố cục đầu trang, kiểu thẻ, nguồn danh sách) thì thêm lựa chọn ở đây,
// biến thể ở `libraryVariants` bên dưới và hình minh họa ở `ui/block-library.tsx`.
export const libraryBlockOptions: ReadonlyArray<LibraryBlockOption> = [
  { id: "hero-split", type: "hero", label: "Chữ trái, ảnh phải", description: "Tiêu đề, mô tả và nút bên trái, ảnh sản phẩm bên phải.", group: "Mở đầu" },
  { id: "hero-split-reverse", type: "hero", label: "Ảnh trái, chữ phải", description: "Như trên nhưng ảnh nằm bên trái, chữ bên phải.", group: "Mở đầu" },
  { id: "hero-background", type: "hero", label: "Ảnh nền tràn màn hình", description: "Ảnh phủ kín khung, chữ đè lên lớp phủ chỉnh được độ đậm.", group: "Mở đầu" },
  { id: "hero-slider", type: "hero", label: "Trượt nhiều ảnh", description: "Nhiều ảnh banner tự chuyển, có mũi tên và chấm; mỗi ảnh có chữ riêng.", group: "Mở đầu" },
  { id: "hero-centered", type: "hero", label: "Chữ ở giữa", description: "Tiêu đề căn giữa, ảnh (nếu có) bên dưới; hợp trang ngắn.", group: "Mở đầu" },

  { id: "media-right", type: "media_text", label: "Chữ trái · ảnh phải", description: "Tiêu đề, mô tả, danh sách ✓ và nút bên trái, ảnh bên phải.", group: "Giới thiệu" },
  { id: "media-left", type: "media_text", label: "Ảnh trái · chữ phải", description: "Ảnh bên trái; tiêu đề, mô tả, danh sách ✓ và nút bên phải.", group: "Giới thiệu" },
  { id: "media-auto", type: "media_text", label: "Ảnh + chữ xen kẽ", description: "Thêm nhiều khối liền nhau, ảnh tự đổi bên; chưa có ảnh vẫn giữ chỗ.", group: "Giới thiệu" },
  { id: "features-compact", type: "features", label: "Thẻ gọn", description: "Biểu tượng, tiêu đề, mô tả ngắn: lợi ích, tính năng. Nền tối thành hai cột.", group: "Giới thiệu" },
  { id: "features-visual", type: "features", label: "Thẻ ảnh", description: "Ảnh ngang trên mỗi thẻ; hợp giới thiệu các mảng sản phẩm, dịch vụ.", group: "Giới thiệu" },
  { id: "features-bento", type: "features", label: "Thẻ lớn nổi bật", description: "Một thẻ ảnh lớn bên trái, bốn thẻ nhỏ bên phải (đúng 5 thẻ).", group: "Giới thiệu" },
  { id: "process", type: "process", label: "Quy trình ngang", description: "Các bước nối nhau thành một hàng; hợp 3–5 bước ngắn.", group: "Giới thiệu" },
  { id: "process-stepper", type: "process", label: "Quy trình trượt từng bước", description: "Danh sách bước bên trái, ảnh và mô tả từng bước bên phải.", group: "Giới thiệu" },

  { id: "features-orbit", type: "features", label: "Hệ sinh thái quỹ đạo", description: "Logo ở giữa, các nhóm giải pháp xếp quanh kèm ảnh sản phẩm (3–6 thẻ).", group: "Sản phẩm & giải pháp" },
  { id: "features-mosaic", type: "features", label: "Ảnh ghép", description: "Ô ảnh lớn xếp hai hàng, tiêu đề đè lên ảnh; rê chuột hiện các mục con.", group: "Sản phẩm & giải pháp" },
  { id: "features-network", type: "features", label: "Sơ đồ kết nối", description: "Nút iOrder ở giữa nối tới từng thẻ: các phần liên thông dữ liệu.", group: "Sản phẩm & giải pháp" },
  { id: "collection-software", type: "collection_list", label: "Danh sách phần mềm", description: "Tự lấy phần mềm đã xuất bản; chọn lưới thẻ, catalogue hoặc trình chiếu.", group: "Sản phẩm & giải pháp" },
  { id: "collection-solution", type: "collection_list", label: "Danh sách giải pháp", description: "Tự lấy giải pháp đã xuất bản; chọn lưới thẻ, catalogue hoặc trình chiếu.", group: "Sản phẩm & giải pháp" },
  { id: "collection-equipment", type: "collection_list", label: "Danh sách thiết bị", description: "Tự lấy thiết bị đã xuất bản; lưới thiết bị, catalogue hoặc trình chiếu.", group: "Sản phẩm & giải pháp" },
  { id: "grouped-list", type: "grouped_list", label: "Danh sách theo nhóm", description: "Thẻ theo nhóm ngành, nhóm thiết bị; mỗi thẻ vài mục ngắn và một nút.", group: "Sản phẩm & giải pháp" },
  { id: "pricing", type: "pricing", label: "Bảng giá", description: "So sánh 1–4 gói: giá, tính năng và nút đăng ký; gói nổi bật được làm to.", group: "Sản phẩm & giải pháp" },

  { id: "stats", type: "stats", label: "Số liệu nổi bật", description: "Con số lớn kèm nhãn: số cửa hàng, đơn hàng, năm kinh nghiệm.", group: "Tạo niềm tin" },
  { id: "testimonials", type: "testimonials", label: "Cảm nhận khách hàng", description: "Thẻ đánh giá có số sao, lấy từ mục Đối tác & đánh giá.", group: "Tạo niềm tin" },
  { id: "partners", type: "partners", label: "Logo đối tác", description: "Dải logo đối tác trong CMS; từ 8 logo tự chạy ngang.", group: "Tạo niềm tin" },
  { id: "customers", type: "partners", label: "Logo khách hàng", description: "Dải logo khách hàng trong CMS; từ 8 logo tự chạy ngang.", group: "Tạo niềm tin" },
  { id: "features-gallery", type: "features", label: "Ảnh cửa hàng thực tế", description: "Lưới ảnh cửa hàng đang dùng iOrder, tên đè ở chân ảnh.", group: "Tạo niềm tin" },
  { id: "features-slider", type: "features", label: "Dải ảnh trượt tự động", description: "Hàng ảnh cửa hàng tự trượt, rê chuột hiện tên và mô tả (từ 4 ảnh).", group: "Tạo niềm tin" },
  { id: "features-document", type: "features", label: "Giấy tờ & chứng nhận", description: "Bản chụp giấy phép, chứng nhận trong khung; bấm xem ảnh lớn.", group: "Tạo niềm tin" },
  { id: "features-document-slider", type: "features", label: "Giấy tờ trượt (ảnh lớn)", description: "Tờ giấy khổ lớn tự trượt kèm tiêu đề đậm; bấm để xem toàn màn hình.", group: "Tạo niềm tin" },

  { id: "collection-posts", type: "collection_list", label: "Bài viết mới nhất", description: "Tự lấy tin tức mới; lưới thẻ, nổi bật + danh sách hoặc danh sách ngang.", group: "Tin tức & tài liệu" },
  { id: "collection-guides", type: "collection_list", label: "Hướng dẫn sử dụng", description: "Thẻ gọn các bài hướng dẫn đã xuất bản, kèm ngày cập nhật.", group: "Tin tức & tài liệu" },
  { id: "collection-downloads", type: "collection_list", label: "Tệp cài đặt", description: "Danh sách tệp tải về, mỗi tệp một dòng, tự gom theo nhóm.", group: "Tin tức & tài liệu" },

  { id: "cta-contact", type: "cta", label: "Kêu gọi liên hệ", description: "Dải màu thương hiệu: một câu ngắn và nút tới trang Liên hệ.", group: "Chuyển đổi" },
  { id: "cta-trial", type: "cta", label: "Kêu gọi dùng thử", description: "Như trên, nút dẫn tới địa chỉ Đăng ký dùng thử trong Cài đặt.", group: "Chuyển đổi" },
  { id: "lead-form", type: "lead_form", label: "Biểu mẫu nhận tư vấn", description: "Hotline, email bên trái, form bên phải; gửi về Khách hàng tiềm năng.", group: "Chuyển đổi" },
  { id: "faq", type: "faq", label: "Câu hỏi thường gặp", description: "Câu hỏi bấm mở câu trả lời; giải đáp băn khoăn trước khi liên hệ.", group: "Chuyển đổi" },
  { id: "bank-accounts", type: "bank_accounts", label: "Tài khoản ngân hàng", description: "Tài khoản công ty (nhập ở Thông tin website), có nút sao chép số.", group: "Chuyển đổi" },

  { id: "rich-text", type: "rich_text", label: "Đoạn văn bản", description: "Nội dung chữ tự do với tiêu đề tùy chọn, khung đọc vừa mắt.", group: "Văn bản & hình ảnh" },
  { id: "image", type: "image", label: "Hình ảnh", description: "Ảnh từ thư viện media, có chú thích; nhiều ảnh thì tự chuyển.", group: "Văn bản & hình ảnh" },
  { id: "video", type: "video", label: "Video YouTube", description: "Dán link YouTube: khung 16:9, tiêu đề và chú thích tùy chọn.", group: "Văn bản & hình ảnh" },

  { id: "columns-two", type: "columns", label: "2 cột", description: "Hai cột đều nhau; mỗi cột tự xếp tiêu đề, đoạn văn, ảnh, nút.", group: "Bố cục" },
  { id: "columns-two-wide", type: "columns", label: "2 cột 60/40", description: "Cột trái rộng hơn: chữ nhiều bên trái, ảnh hoặc nút bên phải.", group: "Bố cục" },
  { id: "columns-three", type: "columns", label: "3 cột", description: "Ba cột đều nhau cho ba ý ngắn song song.", group: "Bố cục" },
  { id: "columns-four", type: "columns", label: "4 cột", description: "Bốn cột đều nhau; máy tính bảng hai hàng, điện thoại một cột.", group: "Bố cục" },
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
  "hero-split-reverse": () => variant("hero", { layout: "split_reverse" }),
  "hero-background": () => variant("hero", { layout: "background", tone: "dark" }),
  "hero-slider": () => variant("hero", { layout: "slider" }),
  "hero-centered": () => variant("hero", { layout: "centered" }),
  "media-right": () => variant("media_text", { layout: "image_right" }),
  "media-auto": () => variant("media_text", { layout: "auto", imagePlaceholder: true }),
  "media-left": () => variant("media_text", { layout: "image_left" }),
  "features-compact": () => variant("features", { cardStyle: "compact" }),
  "features-gallery": () => variant("features", { cardStyle: "gallery", eyebrow: "Khách hàng chia sẻ", title: "Cửa hàng thực tế đang dùng iOrder", items: storeCards(5) }),
  "features-orbit": () => variant("features", { cardStyle: "orbit", title: solutionTitle, items: solutionCards.map(card => ({ ...card, href: null })) }),
  "features-slider": () => variant("features", { cardStyle: "slider", eyebrow: "Khách hàng", title: "Cửa hàng đang dùng iOrder", items: storeCards(4) }),
  "features-document-slider": () => variant("features", { cardStyle: "document_slider", eyebrow: "Pháp lý", title: "Giấy tờ và chứng nhận", description: "Các giấy chứng nhận, giấy phép và công văn của công ty.", items: sampleCards([["Giấy chứng nhận 1", "Xem giấy chứng nhận"], ["Giấy chứng nhận 2", "Xem giấy chứng nhận"], ["Giấy chứng nhận 3", "Xem giấy chứng nhận"], ["Giấy chứng nhận 4", "Xem giấy chứng nhận"]]) }),
  "features-document": () => variant("features", { cardStyle: "document", eyebrow: "Pháp lý", title: "Giấy tờ và chứng nhận", description: "Các giấy chứng nhận, giấy phép và công văn của công ty.", items: sampleCards([["Giấy chứng nhận 1", "Xem giấy chứng nhận"], ["Giấy chứng nhận 2", "Xem giấy chứng nhận"], ["Giấy chứng nhận 3", "Xem giấy chứng nhận"]]) }),
  "features-mosaic": () => variant("features", { cardStyle: "mosaic", title: solutionTitle, items: mosaicCards.map(card => ({ ...card, href: null })) }),
  "features-visual": () => variant("features", { cardStyle: "visual" }),
  "features-bento": () => variant("features", { cardStyle: "bento", title: solutionTitle, items: solutionCards.map(({ title, description }) => ({ title, description, href: null })) }),
  "features-network": () => variant("features", { cardStyle: "network", title: "Mọi phần kết nối trên một nền tảng", items: solutionCards.slice(0, 3).map(card => ({ ...card, href: null })) }),
  "collection-software": () => variant("collection_list", { source: "software", title: "Phần mềm nổi bật" }),
  "collection-solution": () => variant("collection_list", { source: "solution", title: "Giải pháp nổi bật" }),
  "collection-equipment": () => variant("collection_list", { source: "equipment", title: "Thiết bị bán hàng" }),
  "collection-posts": () => variant("collection_list", { source: "posts", title: "Bài viết mới nhất", limit: 3 }),
  "collection-guides": () => variant("collection_list", { source: "guides", title: "Hướng dẫn sử dụng" }),
  "collection-downloads": () => variant("collection_list", { source: "downloads", title: "Tệp cài đặt" }),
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
