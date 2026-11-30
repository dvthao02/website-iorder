import type { CSSProperties } from "react";
import type { BlockAppearance } from "@iorder/shared/server/shared/appearance";
import { isDarkColor } from "@iorder/shared/server/shared/color";
import { customHeight } from "../../lib/custom-height";

// Phần tính toán của DetailHero (nền, chiều cao, cột, màu chữ sáng/tối, lớp CSS của các khung), tách khỏi phần dựng HTML để đọc và kiểm thử riêng.
// Dùng import tương đối vì file này được test chạy trực tiếp bằng tsx (không có bí danh "@/").

export type DetailImage = { url: string; alt: string; width?: number | null; height?: number | null };
export type HeroSlides = { url: string; alt: string }[];
type HeroLayout = NonNullable<DetailHeroLayoutInput["layout"]>;

// `background`: nền sẵn (xám nhạt / trắng / xanh nhạt / tối); `appearance`: màu tự chọn và ảnh nền phủ lớp màu (cùng vỏ chung với khối trang),
// ghi đè nền sẵn. Nền tối hoặc màu tối thì chữ chuyển sang màu sáng (CSS .card-on-dark, cùng quy tắc với thẻ có màu nền riêng).
export const surfaces = { default: { className: "bg-[#f7f9fc]", color: "#f7f9fc", dark: false }, white: { className: "bg-white", color: "#ffffff", dark: false }, tinted: { className: "bg-surface-tinted", color: "var(--color-surface-tinted)", dark: false }, dark: { className: "bg-navy", color: "var(--color-navy)", dark: true } } as const;

export type DetailHeroLayoutInput = {
  image?: DetailImage | null;
  /** Ảnh trượt thêm (ngoài ảnh bìa): từ 2 ảnh thì tự chuyển ảnh, mỗi ảnh vài giây, kèm chấm để xem từng ảnh. */
  extraImages?: DetailImage[];
  imageStyle?: "cover" | "product";
  /** `fill`: cao đúng một màn hình trên máy tính (.screen-hero); bài viết để `false` cho người đọc thấy ngay nội dung. */
  fill?: boolean;
  /** Chiều cao chọn trong CMS: cả màn hình / 3/4 / một nửa / theo nội dung. Có `height` thì thay cho `fill`. */
  height?: "screen" | "three_quarter" | "half" | "auto" | "custom";
  /** Vị trí ảnh: chữ trái ảnh phải (mặc định), ảnh trái chữ phải, chữ căn giữa với ảnh bên dưới, hoặc ảnh bìa trải làm nền. */
  layout?: "split" | "split_reverse" | "centered" | "background";
  background?: keyof typeof surfaces;
  appearance?: Partial<BlockAppearance> | null;
};

// Ô nền chung (appearance.tone) thắng ô nền cũ (background) của dữ liệu đã lưu trước đây.
function pickSurface(tone: BlockAppearance["tone"] | undefined, background: keyof typeof surfaces) {
  return surfaces[tone === "white" || tone === "tinted" || tone === "dark" ? tone : background];
}

function isDarkHero(custom: string | null, coverBackground: DetailImage | null, presetDark: boolean) {
  if (custom) return isDarkColor(custom);
  return coverBackground ? true : presetDark;
}

function gridColumns(layout: HeroLayout, hasSideImage: boolean) {
  if (!hasSideImage) return "";
  return layout === "split_reverse" ? "lg:grid-cols-[1fr_1.05fr] lg:gap-14" : "lg:grid-cols-[1.05fr_1fr] lg:gap-14";
}

// Ảnh trong phần đầu: ảnh bìa + ảnh trượt thêm. Bố cục "ảnh nền tràn màn hình": ảnh bìa trải làm nền phần đầu trang, phủ lớp tối để chữ trắng
// đọc được; không còn ảnh ở bên cạnh.
function resolveImages({ image: coverImage, extraImages = [] }: DetailHeroLayoutInput, layout: HeroLayout) {
  const gallery = [coverImage, ...extraImages].filter((item): item is DetailImage => Boolean(item));
  const first = gallery[0] ?? null;
  const slides: HeroSlides | null = gallery.length > 1 ? gallery.map(item => ({ url: item.url, alt: item.alt })) : null;
  const coverBackground = layout === "background" ? first : null;
  return { image: coverBackground ? null : first, slides, coverBackground };
}

// Nền: ô nền chung và màu tự chọn; màu chữ sáng hay tối theo nền.
function resolveSurface({ appearance, background = "default" }: DetailHeroLayoutInput, coverBackground: DetailImage | null) {
  const preset = pickSurface(appearance?.tone, background);
  const custom = appearance?.tone === "custom" && appearance.backgroundColor ? appearance.backgroundColor : null;
  return { preset, custom, dark: isDarkHero(custom, coverBackground, preset.dark) };
}

// Chiều cao: có `height` thì thay cho `fill` (cao đúng một màn hình); "theo nội dung" thì không.
function resolveHeight({ height, fill = true, appearance }: DetailHeroLayoutInput) {
  return {
    filled: height ? height !== "auto" : fill,
    heightAttr: height === "three_quarter" || height === "half" || height === "custom" ? height : undefined,
    heightCustom: height === "custom" ? customHeight("hero", appearance) : null,
  };
}

// Ảnh nền của phần đầu: ảnh chọn từ thư viện (chỉ khi là ảnh), không có thì ảnh bìa trải làm nền.
function pickBackgroundUrl(media: { mimeType: string; url: string } | null, coverBackground: DetailImage | null) {
  return (media?.mimeType.startsWith("image/") ? media.url : null) ?? coverBackground?.url ?? null;
}

// Độ rộng riêng của phần (%): chỉ áp khi nhỏ hơn 100%.
function pickWidth(appearance: DetailHeroLayoutInput["appearance"]) {
  return appearance?.width && appearance.width < 100 ? appearance.width : null;
}

// Lớp CSS của các khung chính (nối chuỗi giữ nguyên khoảng trắng của bản cũ, nên HTML không đổi).
function resolveClasses({ layout, filled, dark, isolated, surfaceClassName, width, columns, hasSideImage, centered }: { layout: HeroLayout; filled: boolean; dark: boolean; isolated: boolean; surfaceClassName: string; width: number | null; columns: string; hasSideImage: boolean; centered: boolean }) {
  return {
    sectionClassName: `${filled ? "screen-hero" : ""} relative overflow-hidden border-b border-line ${surfaceClassName} ${isolated ? "isolate" : ""} ${dark ? "card-on-dark" : ""}`.replace(/\s+/g, " ").trim(),
    glowClassName: `soft-glow top-[-12rem] size-[40rem] opacity-70 ${layout === "split_reverse" ? "left-[-10rem]" : "right-[-10rem]"}`,
    containerClassName: `site-container ${width ? "hero-width " : ""}grid items-center gap-10 py-10 sm:py-14 ${filled ? "lg:pt-0 lg:pb-28" : ""} ${columns}`,
    textClassName: `${hasSideImage && !centered ? "" : "max-w-3xl"} ${centered ? "mx-auto text-center" : ""} ${layout === "split_reverse" && hasSideImage ? "lg:order-2" : ""}`,
  };
}

// Lớp màu phủ lên ảnh nền: ảnh bìa trải làm nền (chưa chọn ảnh nền riêng) phủ màu xanh đen đậm 70%, còn lại theo màu nền và độ đậm đã chọn (mặc định 80%).
function resolveOverlay({ custom, preset, coverBackground, coverIsBackdrop, appearance }: { custom: string | null; preset: { color: string }; coverBackground: DetailImage | null; coverIsBackdrop: boolean; appearance: DetailHeroLayoutInput["appearance"] }) {
  return {
    overlayColor: custom ?? (coverBackground ? "var(--color-navy)" : preset.color),
    overlayOpacity: (coverIsBackdrop ? 70 : appearance?.backgroundOverlay ?? 80) / 100,
  };
}

/** `media` là ảnh nền chọn từ thư viện (nơi gọi tra trước vì cần gọi Backend); chỉ dùng khi là ảnh. */
export function resolveHero(input: DetailHeroLayoutInput, media: { mimeType: string; url: string } | null) {
  const { appearance, imageStyle = "cover", layout = "split" } = input;
  const { image, slides, coverBackground } = resolveImages(input, layout);
  const { preset, custom, dark } = resolveSurface(input, coverBackground);
  const { filled, heightAttr, heightCustom } = resolveHeight(input);
  const backgroundUrl = pickBackgroundUrl(media, coverBackground);
  const width = pickWidth(appearance);
  const centered = layout === "centered";
  const hasSideImage = Boolean(image) && !centered;
  // Nền sáng mặc định: một vệt sáng thương hiệu mờ phía ảnh để phần đầu trang có chiều sâu; nền tối, màu tự chọn hoặc ảnh nền thì bỏ.
  const glow = !dark && !backgroundUrl && !custom && !centered;
  // Ảnh bìa trải làm nền (chưa chọn ảnh nền riêng từ thư viện) thì chuỗi ảnh trượt cũng trải theo.
  const coverIsBackdrop = Boolean(coverBackground) && !media;
  const columns = gridColumns(layout, hasSideImage);
  const surfaceClassName = custom ? "" : preset.className;
  return {
    image,
    slides,
    imageStyle,
    centered,
    dark,
    custom,
    backgroundUrl,
    heightCustom,
    heightAttr,
    width,
    filled,
    glow,
    columns,
    surfaceClassName,
    slidesAsBackdrop: Boolean(slides) && coverIsBackdrop,
    ...resolveOverlay({ custom, preset, coverBackground, coverIsBackdrop, appearance }),
    ...resolveClasses({ layout, filled, dark, isolated: Boolean(backgroundUrl) || glow, surfaceClassName, width, columns, hasSideImage: Boolean(image), centered }),
    sectionStyle: custom || heightCustom ? { ...(custom ? { backgroundColor: custom } : {}), ...heightCustom?.style } as CSSProperties : undefined,
    containerStyle: width ? { "--hero-width": width / 100 } as CSSProperties : undefined,
  };
}
