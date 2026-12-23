import { isDarkColor, resolveCustomHeight, type BlockMinHeightUnit, type BlockAppearance, type BlockHeight, type BlockVerticalAlign } from "../shared/appearance";
import { heroToneOf, type PageBlock } from "./pages.contract";

export { isDarkColor } from "../shared/appearance";

// Bố cục chung của các khối trang: một quy luật cho nền, khoảng cách và mã neo, để trang ghép từ
// nhiều khối vẫn có nhịp đều (website vẽ theo kết quả này, CMS chỉ chọn "Tự động" hoặc ghi đè).
export type SectionSurface = "white" | "tinted" | "dark";
export type SectionSpacing = "sm" | "md" | "lg";
// Nền riêng của khối: màu tự chọn và/hoặc ảnh nền (mediaId; website điền imageUrl) phủ lớp màu overlay %.
export type BlockBackground = { color: string | null; mediaId: string | null; overlay: number; imageUrl?: string | null };
// `tone` luôn là sắc thái chữ của khối (dark = chữ trắng), kể cả khi khối có nền riêng; `width`: % độ rộng nội dung.
export type BlockFrame = { overlay?: number; tone: SectionSurface; spacing: SectionSpacing; anchor: string | null; width?: number | null; background?: BlockBackground | null; height?: BlockHeight; minHeight?: number; minHeightUnit?: BlockMinHeightUnit; align?: BlockVerticalAlign; hidden?: boolean };

// Khối mang sẵn nền riêng khi để "Tự động" (số liệu nổi bật là dải nền tối).
const fixedTone: Partial<Record<PageBlock["type"], SectionSurface>> = { stats: "dark" };
// Nền tối chỉ hợp với khối mà nội dung nằm trong thẻ trắng hoặc chữ đã có màu cho nền tối;
// khối chữ dài, biểu mẫu đặt trên nền tối sẽ khó đọc nên "Tối" được đổi thành xanh nhạt (ảnh + chữ và quy trình đã có màu chữ cho nền tối).
const darkCapable = new Set<PageBlock["type"]>(["hero", "stats", "cta", "media_text", "process", "features", "industries", "ecosystem", "testimonials", "faq", "pricing", "grouped_list", "collection_list", "featured_posts", "download_list", "bank_accounts", "partners", "video", "columns"]);
export function blockSupportsDarkTone(type: PageBlock["type"]) { return darkCapable.has(type); }

// Dải mỏng (logo, ảnh đơn) và danh sách nằm ngay dưới phần đầu trang danh sách (không tiêu đề) dùng khoảng cách gọn.
function defaultSpacing(block: PageBlock): SectionSpacing {
  if (block.type === "partners" || block.type === "image" || block.type === "cta") return "sm";
  if (block.type === "collection_list" && !block.data.title) return "sm";
  return "md";
}

/** Chỉ dùng nhịp toàn màn hình cho khoảng cách Tự động; lựa chọn cụ thể từ CMS được ưu tiên. */
export function blockUsesScreenHeight(block: PageBlock, screens: boolean) {
  const height = block.appearance?.height;
  if (height && height !== "default") return false; // Chiều cao chọn tay thay cho nhịp một màn hình tự động.
  return screens && block.type !== "hero" && (!block.appearance?.spacing || block.appearance.spacing === "auto") && defaultSpacing(block) !== "sm";
}

/** Mã neo của khối: vỏ chung trước, rồi trường cũ của "Kêu gọi hành động" và "Danh sách nội dung". */
export function blockAnchor(block: PageBlock): string | null {
  if (block.appearance?.anchor) return block.appearance.anchor;
  if (block.type === "cta") return block.data.id;
  if (block.type === "collection_list") return block.data.anchor;
  return null;
}

// "Ảnh + chữ" cũ có ô chọn nền riêng: "xanh nhạt" vẫn được tôn trọng, "trắng" (mặc định) coi như tự động.
function legacyTone(block: PageBlock): SectionSurface | null {
  return block.type === "media_text" && block.data.tone === "tinted" ? "tinted" : null;
}

type FrameAppearance = Partial<BlockAppearance> | null | undefined;

// Màu tự chọn chỉ có hiệu lực khi chọn nền "Tự chọn" và đã nhập màu.
function customColorOf(appearance: FrameAppearance) {
  return appearance?.tone === "custom" && appearance.backgroundColor ? appearance.backgroundColor : null;
}

function pickedSurface(chosen: BlockAppearance["tone"] | undefined, custom: string | null, fallback: SectionSurface): SectionSurface {
  if (custom) return isDarkColor(custom) ? "dark" : "white";
  return chosen && chosen !== "auto" && chosen !== "custom" ? chosen : fallback;
}

function frameSpacing(appearance: FrameAppearance, fallback: SectionSpacing) {
  return appearance?.spacing && appearance.spacing !== "auto" ? appearance.spacing : fallback;
}

// Độ phủ khác mặc định khi khối không có nền riêng: phần đầu trang kiểu "Ảnh nền tràn màn hình" phủ ảnh của chính nó theo độ phủ này.
function overlayOverride(appearance: FrameAppearance, hasBackground: boolean) {
  const overlay = appearance?.backgroundOverlay;
  return !hasBackground && typeof overlay === "number" && overlay !== 80 ? { overlay } : {};
}

function frameBackground(appearance: FrameAppearance, color: string | null, mediaId: string | null): BlockBackground | null {
  return color || mediaId ? { color, mediaId, overlay: appearance?.backgroundOverlay ?? 80 } : null;
}

function heightFields(appearance: FrameAppearance) {
  if (!appearance?.height || appearance.height === "default") return {};
  const custom = appearance.height === "custom" ? (({ value, unit }) => ({ minHeight: value, minHeightUnit: unit }))(resolveCustomHeight(appearance)) : {};
  return { height: appearance.height, ...custom, align: appearance.verticalAlign ?? "center" };
}

/**
 * Khung của một phần trang từ vỏ chung (dùng cho khối trang và các phần cố định như trang sản phẩm).
 * `fallback`: nền khi để "Tự động". Màu tự chọn: màu tối → chữ trắng (như nền "Tối"), màu sáng → chữ đậm;
 * phần không hợp nền tối (`darkAllowed` = false) mà chọn nền/màu tối thì về xanh nhạt.
 */
export function sectionFrame(appearance: FrameAppearance, options: { fallback: SectionSurface; darkAllowed: boolean; spacing: SectionSpacing; anchor?: string | null }): BlockFrame {
  const custom = customColorOf(appearance);
  const picked = pickedSurface(appearance?.tone, custom, options.fallback);
  const tone = picked === "dark" && !options.darkAllowed ? "tinted" : picked;
  const color = custom && !(picked === "dark" && tone !== "dark") ? custom : null;
  const mediaId = appearance?.backgroundMediaId ?? null;
  return {
    tone,
    spacing: frameSpacing(appearance, options.spacing),
    anchor: options.anchor ?? appearance?.anchor ?? null,
    ...(appearance?.hidden ? { hidden: true } : {}),
    width: appearance?.width ?? null,
    background: frameBackground(appearance, color, mediaId),
    ...overlayOverride(appearance, Boolean(color || mediaId)),
    ...heightFields(appearance),
  };
}

/** Nền "Tự động" của phần nằm ngay dưới một phần nền `previous`: trắng ↔ xanh nhạt. Không có phần phía trên thì trắng. */
export function nextSurface(previous: SectionSurface | null): "white" | "tinted" {
  return previous === "white" ? "tinted" : "white";
}

/**
 * Nền và khoảng cách của từng khối theo thứ tự trên trang. Nền "Tự động" luôn khác khối ngay trước
 * (trắng ↔ xanh nhạt), nên hai phần liền nhau không dính vào nhau dù người vận hành không chọn gì.
 * `previous`: nền của phần nằm ngay trên khối đầu tiên (ví dụ phần đầu trang danh sách).
 * Phần đầu trang: nền theo ô "Nền" của chính nó, trừ khi chọn màu tự chọn ở vỏ chung.
 */
export function resolveBlockFrames(blocks: readonly PageBlock[], previous: SectionSurface | null = null): BlockFrame[] {
  let last = previous;
  return blocks.map((block) => {
    const anchor = blockAnchor(block);
    let fallback: SectionSurface;
    if (block.type === "hero") {
      const tone = heroToneOf(block.data);
      fallback = tone === "light" ? "white" : tone;
    } else fallback = legacyTone(block) ?? fixedTone[block.type] ?? nextSurface(last);
    // Nền của phần đầu trang chọn trong dữ liệu khối; vỏ chung chỉ ghi đè bằng màu tự chọn.
    const appearance = block.type === "hero" && block.appearance?.tone !== "custom" ? { ...block.appearance, tone: "auto" as const } : block.appearance;
    const frame = sectionFrame(appearance, { fallback, darkAllowed: darkCapable.has(block.type), spacing: block.type === "hero" ? "md" : defaultSpacing(block), anchor });
    last = frame.tone;
    return frame;
  });
}
