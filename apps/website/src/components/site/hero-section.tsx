import Image from "next/image";
import { Fragment, type CSSProperties } from "react";
import { ShieldCheck } from "lucide-react";
import type { BlockFrame } from "@iorder/shared/server/pages/block-layout";
import { heroToneOf, type HeroTone, type PageBlock } from "@iorder/shared/server/pages/pages.contract";
import { getMediaById } from "@/lib/backend";
import { customHeight } from "@/lib/custom-height";
import { Actions, Eyebrow } from "@/components/ui";
import { HeroImages, type HeroImage } from "./hero-images";
import { HeroRotator } from "./hero-rotator";
import { HeroSlider, type HeroSlide } from "./hero-slider";
import { loadBlockImages } from "./section-blocks";

type HeroData = Extract<PageBlock, { type: "hero" }>["data"];
const container = "site-container";

async function imageOf(id: string | null | undefined) {
  if (!id) return null;
  const media = await getMediaById(id);
  return media?.mimeType.startsWith("image/") ? media : null;
}

// Giao diện chọn ở vỏ chung (resolveBlockFrames): màu tự chọn (dark = chữ trắng), ảnh nền phủ lớp màu, độ rộng nội dung.
type HeroSkin = { color: string | null; imageUrl: string | null; overlay: number; width: number | null; dark: boolean; anchor: string | null };
function skinOf(frame: BlockFrame | null | undefined, data: HeroData): HeroSkin {
  return {
    anchor: frame?.anchor ?? null,
    color: frame?.background?.color ?? null,
    imageUrl: frame?.background?.imageUrl ?? null,
    overlay: frame?.background?.overlay ?? frame?.overlay ?? 80,
    width: frame?.width && frame.width < 100 ? frame.width : null,
    dark: frame ? frame.tone === "dark" : heroToneOf(data) === "dark",
  };
}
// Khung ngang của phần đầu trang; có độ rộng tự chọn thì thu hẹp theo % (từ máy tính bảng, CSS .hero-width).
function box(skin: HeroSkin, className: string) {
  return { className: `${container} ${skin.width ? "hero-width " : ""}${className}`, style: skin.width ? { "--hero-width": skin.width / 100 } as CSSProperties : undefined };
}
// Nền của kiểu chữ – ảnh và căn giữa: màu tự chọn thay nền mặc định; ảnh nền nằm dưới cùng, phủ lớp màu nền.
function skinSection(skin: HeroSkin, sectionTone: string) {
  return {
    className: `${skin.color ? "" : sectionTone} ${skin.imageUrl ? "relative isolate overflow-hidden" : ""}`,
    style: skin.color ? { backgroundColor: skin.color } : undefined,
  };
}
function SkinLayers({ skin, tone }: { skin: HeroSkin; tone: HeroTone }) {
  if (!skin.imageUrl) return null;
  return <>
    <Image alt="" className="-z-20 object-cover" fill sizes="100vw" src={skin.imageUrl} />
    <span aria-hidden="true" className="absolute inset-0 -z-10" style={{ background: skin.color ?? (tone === "light" ? "#ffffff" : "var(--color-brand-50)"), opacity: skin.overlay / 100 }} />
  </>;
}

// Chữ của phần đầu trang dùng chung cho mọi kiểu; `dark` khi chữ nằm trên ảnh nền.
// `headingAs`: khối nội dung trượt thứ 2 trở đi dùng thẻ p (trang chỉ có một h1 là tiêu đề chính).
function HeroText({ data, first, dark = false, center = false, headingAs, itemId = "hero.primary" }: { data: HeroData; first: boolean; dark?: boolean; center?: boolean; headingAs?: "h1" | "h2" | "p"; itemId?: string }) {
  const Heading = headingAs ?? (first ? "h1" : "h2");
  return <div className={`hero-text ${center ? "mx-auto max-w-3xl text-center" : ""}`} data-builder-item={itemId}>
    {data.eyebrow ? <Eyebrow dark={dark}>{data.eyebrow}</Eyebrow> : null}
    <Heading data-builder-field="title" className={`mb-0 text-4xl leading-[1.12] font-bold tracking-tight text-balance sm:text-5xl lg:text-[clamp(2.25rem,5.4svh,5rem)] ${dark ? "text-white" : "text-ink"}`}>{data.title}</Heading>
    {data.description ? <p data-builder-field="description" className={`mt-6 text-lg leading-8 sm:text-xl ${dark ? "text-white/90" : "text-muted"}`}>{data.description}</p> : null}
    {/* Điểm nổi bật: số cột theo bề ngang của cột chữ (không theo màn hình) nên cột chữ hẹp bên cạnh ảnh không bị ép ba cột chật. */}
    {data.highlights.length ? <div className="hero-highlights-box"><ul className={`hero-highlights ${center ? "text-left" : ""}`}>{data.highlights.map((item, index) => <li className="min-w-0" data-builder-item={`${itemId.startsWith("panels:") ? `panels.${itemId.slice(7)}.highlights` : "highlights"}:${index}`} key={`${item.title}-${index}`}>
      <span className="min-w-0"><strong className={`block leading-snug ${dark ? "text-white" : "text-ink"}`} data-builder-field="title">{item.title}</strong>{item.note ? <span className={`mt-1 block text-sm leading-snug ${dark ? "text-white/75" : "text-muted"}`} data-builder-field="note">{item.note.replace(/->/g, "→")}</span> : null}</span>
    </li>)}</ul></div> : null}
    <Actions center={center} dark={dark} primary={data.primaryAction} secondary={data.secondaryAction} />
    {data.footnote ? <p data-builder-field="footnote" className={`mt-6 inline-flex items-center gap-2 text-sm font-semibold ${dark ? "text-white/85" : "text-muted"}`}><ShieldCheck aria-hidden="true" className={dark ? "" : "text-accent-green"} size={18} />{data.footnote}</p> : null}
  </div>;
}

// Phần đầu trang theo kiểu bố cục người vận hành chọn trong CMS.
// Phần đầu trang đứng đầu trang nằm dưới header trong suốt (như iorder.com.vn); báo nền sáng/tối để header đổi màu chữ.
// CSS: `[data-hero-top]` trong globals.css: phần đầu trang đệm phía trên bằng chiều cao header để chữ và ảnh không nằm dưới menu;
// dải đệm đó mang màu nền của phần đầu trang nên menu trong suốt đọc được theo `tone`.
function heroTop(first: boolean, tone: "light" | "dark") {
  return first ? { "data-hero-top": tone } : {};
}

// Kiểu ảnh nền: nền khi chưa có ảnh và lớp phủ lên ảnh theo màu đã chọn. Nền sáng thì chữ đậm; trên điện thoại
// chữ chiếm cả bề ngang nên lớp phủ sáng đều, từ màn hình lớn mới nhạt dần sang phải.
// `top`: khi phần đầu trang nằm dưới header trong suốt, phủ thêm dải sáng từ mép trên mờ dần xuống để menu dễ đọc.
// Lớp phủ (CSS .hero-backdrop): màu của nền đã chọn; điện thoại phủ đều `mobile`, màn lớn đậm `from` tới 34% rồi nhạt dần qua `via` (56%) tới trong suốt (82%).
const backgroundTones: Record<HeroTone, { section: string; backdrop: { color: string; mobile: number; from: number; via: number }; top: string | null }> = {
  dark: { section: "bg-navy", backdrop: { color: "#020617", mobile: .7, from: .85, via: .5 }, top: null },
  light: { section: "bg-white", backdrop: { color: "#ffffff", mobile: .92, from: 1, via: .6 }, top: "bg-gradient-to-b from-white via-white/85 to-transparent" },
  tinted: { section: "bg-brand-50", backdrop: { color: "var(--color-brand-50)", mobile: .92, from: 1, via: .6 }, top: "bg-gradient-to-b from-brand-50 via-brand-50/85 to-transparent" },
};
// Độ phủ kéo ở "Độ phủ màu nền" (vỏ chung, mặc định 80%) nhân đều cho mọi điểm dừng: 80% giữ đúng lớp phủ chuẩn ở trên,
// kéo thấp thì ảnh rõ hơn, kéo cao thì chữ dễ đọc hơn (tối đa phủ kín).
const defaultOverlay = 80;
function backdropStyle(tone: HeroTone, overlay: number): CSSProperties {
  const { color, mobile, from, via } = backgroundTones[tone].backdrop;
  const alpha = (value: number) => `${Math.round(Math.min(1, value * overlay / defaultOverlay) * 100)}%`;
  return { "--backdrop-color": color, "--backdrop-mobile": alpha(mobile), "--backdrop-from": alpha(from), "--backdrop-via": alpha(via) } as CSSProperties;
}
function Backdrop({ skin, tone }: { skin: HeroSkin; tone: HeroTone }) {
  return skin.color
    ? <div aria-hidden className="hero-fade absolute inset-0 -z-10" style={{ "--fade-color": skin.color, "--fade-opacity": skin.overlay / 100 } as CSSProperties} />
    : <div aria-hidden className="hero-backdrop absolute inset-0 -z-10" style={backdropStyle(tone, skin.overlay)} />;
}

// Chiều cao tự chọn trong Bố cục khối (theo nội dung / 3/4 / một nửa màn hình, căn dọc): CSS [data-hero-height] trong globals.css tác động lên
// .screen-hero bên trong. "Cả màn hình" luôn đủ một màn hình trên máy tính; "Mặc định" giữ nhịp chung của phần đầu trang
// (đủ một màn hình, riêng trang chủ cao theo nội dung — xem `[data-page="home"]` trong globals.css), nên "Cả màn hình" mới có lớp bọc để CSS phân biệt được.
export async function HeroSection({ data, first, frame }: { data: HeroData; first: boolean; frame?: BlockFrame | null }) {
  const content = await HeroSectionContent({ data, first, frame });
  const height = frame?.height;
  if (!height || height === "default") return content;
  const custom = height === "custom" ? customHeight("hero", frame) : null;
  return <div className="contents" data-hero-align={height === "auto" ? undefined : frame?.align} data-hero-height={height} data-hero-ratio={custom?.ratio ? "" : undefined} style={custom?.style}>{content}</div>;
}

type HeroView = { data: HeroData; first: boolean; skin: HeroSkin; images: HeroImage[]; tone: HeroTone };

const skinTop = (first: boolean, skin: HeroSkin) => heroTop(first, skin.dark ? "dark" : "light");
const sectionToneOf = (tone: HeroTone) => tone === "light" ? "bg-white" : "bg-brand-50";

// Kiểu trượt ảnh: ảnh nào không còn (đã xóa, không phải ảnh) thì bỏ khỏi dải trượt.
async function heroSlides(data: HeroData) {
  return (await Promise.all(data.slides.map(async (slide) => ({ slide, image: await imageOf(slide.mediaId) }))))
    .filter((entry) => entry.image)
    .map(({ slide, image }): HeroSlide => ({ url: image!.url, alt: image!.altText ?? slide.title ?? "", title: slide.title, description: slide.description, action: slide.action }));
}

async function sliderHero(data: HeroData, first: boolean, skin: HeroSkin) {
  const slides = await heroSlides(data);
  // Nền chọn ở ô "Màu nền" của phần đầu trang (mặc định tối); ảnh trượt nằm ngay dưới menu, cao đúng phần màn hình còn lại sau menu
  // (CSS `section .hero-slider`), nên dải sau menu trong suốt mang màu nền đã chọn và menu không che ảnh.
  const surface = { className: skin.color ? "" : backgroundTones[heroToneOf(data)].section, style: skin.color ? { backgroundColor: skin.color } : undefined };
  if (slides.length) return <section id={skin.anchor ?? undefined} className={`relative border-b border-line ${surface.className}`} style={surface.style} {...skinTop(first, skin)}>
    {first ? <h1 className="sr-only">{data.title}</h1> : <h2 className="sr-only">{data.title}</h2>}
    <HeroSlider preload={first} slides={slides} />
  </section>;
  // Chưa có ảnh: vẫn hiện tiêu đề trên nền màu thay vì khoảng trống.
  return <section id={skin.anchor ?? undefined} className={`screen-hero border-b border-line ${surface.className}`} style={surface.style} {...skinTop(first, skin)}><div className={`${container} py-20 sm:py-28 lg:pt-10 lg:pb-24`}><HeroText center dark={skin.dark} data={data} first={first} /></div></section>;
}

// Ảnh đầu là `mediaId`, các ảnh sau là `extraMediaIds` (dữ liệu cũ có thể chưa có); từ 2 ảnh thì tự chuyển ảnh.
async function heroImages(data: HeroData) {
  return (await Promise.all([data.mediaId, ...(data.extraMediaIds ?? [])].map(imageOf)))
    .flatMap((media): HeroImage[] => media ? [{ url: media.url, alt: media.altText ?? (data.layout === "background" ? "" : data.title) }] : []);
}

function backgroundHero({ data, first, skin, images, tone }: HeroView) {
  const image = images[0];
  const many = images.length > 1;
  // Màu tự chọn thay nền; lớp phủ trên ảnh theo màu nền và độ phủ của vỏ chung (Backdrop).
  const style = backgroundTones[tone];
  const dark = skin.dark;
  const overlay = <Backdrop skin={skin} tone={tone} />;
  const topFade = first && style.top && !skin.color ? <div aria-hidden className={`absolute inset-x-0 top-0 -z-10 h-[calc(var(--header-height)+160px)] ${style.top}`} /> : null;
  return <section id={skin.anchor ?? undefined} className={`screen-hero relative isolate overflow-hidden border-b border-line ${skin.color ? "" : style.section}`} style={skin.color ? { backgroundColor: skin.color } : undefined} {...heroTop(first, dark ? "dark" : "light")}>
    {image ? <>{many ? <HeroImages images={images} onLight={!dark} preload={first} sizes="100vw" variant="fill" /> : <Image alt={image.alt} className="-z-10 object-cover" data-builder-field="image" data-builder-item="hero.primary" fill preload={first} fetchPriority={first ? "high" : undefined} sizes="100vw" src={image.url} />}{overlay}{topFade}</> : null}
    <div {...box(skin, "flex min-h-[520px] items-center py-20 sm:min-h-[620px] lg:min-h-0 lg:pt-10 lg:pb-24")}><div className="max-w-2xl"><HeroText dark={dark} data={data} first={first} /></div></div>
  </section>;
}

function centeredHero({ data, first, skin, images, tone }: HeroView) {
  const image = images[0];
  const frame = "h-auto w-full rounded-xl border border-line";
  const sizes = "(min-width: 1024px) 70vw, 100vw";
  // Không có ảnh (ví dụ trang Liên hệ): chỉ cao theo nội dung, không chiếm trọn một màn hình để nội dung chính hiện ngay.
  const surface = skinSection(skin, sectionToneOf(tone));
  const single = image ? <Image alt={image.alt} className={`mx-auto mt-10 max-w-4xl ${frame}`} data-builder-field="image" data-builder-item="hero.primary" height={800} preload={first} fetchPriority={first ? "high" : undefined} sizes={sizes} src={image.url} width={1400} /> : null;
  return <section id={skin.anchor ?? undefined} className={`${image ? "screen-hero" : ""} border-b border-line ${surface.className}`} style={surface.style} {...skinTop(first, skin)}>
    <SkinLayers skin={skin} tone={tone} />
    <div {...box(skin, `py-12 sm:py-16 ${image ? "lg:pt-10 lg:pb-24" : "lg:py-20"}`)}>
      <HeroText center dark={skin.dark} data={data} first={first} />
      {images.length > 1 ? <HeroImages className="mx-auto mt-10 max-w-4xl" imageClassName={frame} images={images} preload={first} sizes={sizes} variant="inline" /> : single}
    </div>
  </section>;
}

// Chữ – ảnh hai cột (mặc định) hoặc đảo chiều.
function splitHero({ data, first, skin, images, tone }: HeroView) {
  const image = images[0];
  const reverse = data.layout === "split_reverse";
  const splitSizes = "(min-width: 1024px) 50vw, 100vw";
  const surface = skinSection(skin, sectionToneOf(tone));
  const columns = reverse ? "lg:grid-cols-[1fr_1.05fr]" : "lg:grid-cols-[1.05fr_1fr]";
  const imageOrder = reverse ? "lg:order-1" : "";
  const single = image ? <Image alt={image.alt} className={`h-auto w-full ${imageOrder}`} data-builder-field="image" data-builder-item="hero.primary" height={800} preload={first} fetchPriority={first ? "high" : undefined} sizes={splitSizes} src={image.url} width={1200} /> : null;
  return <section id={skin.anchor ?? undefined} className={`${image ? "screen-hero" : ""} relative overflow-hidden border-b border-line ${surface.className}`} style={surface.style} {...skinTop(first, skin)}>
    <SkinLayers skin={skin} tone={tone} />
    <div {...box(skin, `hero-split grid items-center gap-12 py-12 sm:py-16 ${image ? `lg:pt-10 lg:pb-24 ${columns}` : "lg:py-20"}`)} data-reverse={reverse ? "" : undefined}>
      <div className={`${image ? "" : "max-w-3xl"} ${reverse ? "lg:order-2" : ""}`}><HeroText dark={skin.dark} data={data} first={first} /></div>
      {images.length > 1 ? <HeroImages className={imageOrder} images={images} preload={first} sizes={splitSizes} variant="inline" /> : single}
    </div>
  </section>;
}

async function HeroSectionContent({ data, first, frame }: { data: HeroData; first: boolean; frame?: BlockFrame | null }) {
  const skin = skinOf(frame, data);
  if (data.layout === "slider") return sliderHero(data, first, skin);
  if (data.panels?.length) return <PanelHero data={data} first={first} skin={skin} />;
  const view: HeroView = { data, first, skin, images: await heroImages(data), tone: heroToneOf(data) };
  if (data.layout === "background") return backgroundHero(view);
  if (data.layout === "centered") return centeredHero(view);
  return splitHero(view);
}

// Phần đầu trang có nhiều khối nội dung (khối 1 = nội dung chính, các khối sau = `panels`): cả chữ và ảnh trượt cùng nhau
// theo đúng kiểu bố cục đã chọn. Mỗi khối dùng một ảnh của riêng nó (ảnh thêm của khối 1 không dùng ở chế độ này).
// Mã mục của khối nội dung thứ `index` của phần đầu trang (0 = nội dung chính).
const panelItemId = (index: number) => index === 0 ? "hero.primary" : `panels:${index - 1}`;

async function PanelHero({ data, first, skin }: { data: HeroData; first: boolean; skin: HeroSkin }) {
  const entries = [{ text: data, mediaIds: [data.mediaId, ...(data.extraMediaIds ?? [])] }, ...data.panels.map(panel => ({ text: { ...data, ...panel, highlights: panel.highlights ?? data.highlights }, mediaIds: [panel.mediaId, ...(panel.extraMediaIds ?? [])] }))];
  // Mỗi khối có thể có nhiều ảnh; từ 2 ảnh thì ảnh trong khối tự chuyển (khối vẫn trượt cùng chữ).
  const galleries = await Promise.all(entries.map(entry => loadBlockImages(entry.mediaIds)));
  const images = galleries.map(gallery => gallery[0] ?? null);
  const heroImagesOf = (index: number, fallbackAlt: string): HeroImage[] => galleries[index].map(media => ({ url: media.url, alt: media.altText ?? fallbackAlt }));
  const headingAs = (index: number) => index === 0 ? (first ? "h1" : "h2") : "p";
  const tone = heroToneOf(data);

  if (data.layout === "background") {
    const style = backgroundTones[tone];
    const dark = skin.dark;
    // Ảnh và lớp phủ nằm trong từng khối, định vị theo cả phần đầu trang (khối không có transform khi chỉ mờ dần).
    const panels = entries.map((entry, index) => {
      const image = images[index];
      return <Fragment key={index}>
        {image ? <>{galleries[index].length > 1 ? <HeroImages builderItem={panelItemId(index)} images={heroImagesOf(index, "")} onLight={!dark} preload={first && index === 0} sizes="100vw" variant="fill" /> : <Image alt={image.altText ?? ""} className="-z-10 object-cover" data-builder-field="image" data-builder-item={panelItemId(index)} fill preload={first && index === 0} fetchPriority={(first && index === 0) ? "high" : undefined} sizes="100vw" src={image.url} />}<Backdrop skin={skin} tone={tone} /></> : null}
        <div className="flex min-h-[420px] items-center sm:min-h-[520px] lg:min-h-0"><div className="max-w-2xl"><HeroText dark={dark} data={entry.text} first={first} headingAs={headingAs(index)} itemId={panelItemId(index)} /></div></div>
      </Fragment>;
    });
    return <section id={skin.anchor ?? undefined} className={`screen-hero relative isolate overflow-hidden border-b border-line ${skin.color ? "" : style.section}`} style={skin.color ? { backgroundColor: skin.color } : undefined} {...heroTop(first, dark ? "dark" : "light")}>
      {first && style.top && !skin.color ? <div aria-hidden className={`absolute inset-x-0 top-0 -z-10 h-[calc(var(--header-height)+160px)] ${style.top}`} /> : null}
      <div {...box(skin, "py-16 lg:pt-10 lg:pb-20")}><HeroRotator dark={dark} fade panels={panels} /></div>
    </section>;
  }

  const sectionTone = tone === "light" ? "bg-white" : "bg-brand-50";
  if (data.layout === "centered") {
    const panels = entries.map((entry, index) => {
      const image = images[index];
      return <div key={index}>
        <HeroText center dark={skin.dark} data={entry.text} first={first} headingAs={headingAs(index)} itemId={panelItemId(index)} />
        {image ? (galleries[index].length > 1 ? <HeroImages builderItem={panelItemId(index)} className="mx-auto mt-10 max-w-4xl" imageClassName="h-auto w-full rounded-xl border border-line" images={heroImagesOf(index, entry.text.title ?? "")} preload={first && index === 0} sizes="(min-width: 1024px) 70vw, 100vw" variant="inline" /> : <Image alt={image.altText ?? entry.text.title ?? ""} className="mx-auto mt-10 h-auto w-full max-w-4xl rounded-xl border border-line" data-builder-field="image" data-builder-item={panelItemId(index)} height={800} preload={first && index === 0} fetchPriority={(first && index === 0) ? "high" : undefined} sizes="(min-width: 1024px) 70vw, 100vw" src={image.url} width={1400} />) : null}
      </div>;
    });
    const surface = skinSection(skin, sectionTone);
    return <section id={skin.anchor ?? undefined} className={`screen-hero border-b border-line ${surface.className}`} style={surface.style} {...heroTop(first, skin.dark ? "dark" : "light")}>
      <SkinLayers skin={skin} tone={tone} />
      <div {...box(skin, "py-12 sm:py-16 lg:pt-10 lg:pb-20")}><HeroRotator center dark={skin.dark} panels={panels} /></div>
    </section>;
  }

  // Chữ – ảnh hai cột hoặc đảo chiều; khối không có ảnh thì chữ chiếm cột trái, cột ảnh để trống cho các khối thẳng hàng.
  const reverse = data.layout === "split_reverse";
  const panels = entries.map((entry, index) => {
    const image = images[index];
    return <div className={`hero-split grid items-center gap-12 ${reverse ? "lg:grid-cols-[1fr_1.05fr]" : "lg:grid-cols-[1.05fr_1fr]"}`} data-reverse={reverse ? "" : undefined} key={index}>
      <div className={reverse ? "lg:order-2" : ""}><HeroText dark={skin.dark} data={entry.text} first={first} headingAs={headingAs(index)} itemId={panelItemId(index)} /></div>
      {image ? (galleries[index].length > 1 ? <HeroImages builderItem={panelItemId(index)} className={reverse ? "lg:order-1" : ""} images={heroImagesOf(index, "")} preload={first && index === 0} sizes="(min-width: 1024px) 50vw, 100vw" variant="inline" /> : <Image alt={image.altText ?? ""} className={`h-auto w-full ${reverse ? "lg:order-1" : ""}`} data-builder-field="image" data-builder-item={panelItemId(index)} height={800} preload={first && index === 0} fetchPriority={(first && index === 0) ? "high" : undefined} sizes="(min-width: 1024px) 50vw, 100vw" src={image.url} width={1200} />) : <div aria-hidden className="hidden lg:block" />}
    </div>;
  });
  const surface = skinSection(skin, sectionTone);
  return <section id={skin.anchor ?? undefined} className={`screen-hero relative overflow-hidden border-b border-line ${surface.className}`} style={surface.style} {...heroTop(first, skin.dark ? "dark" : "light")}>
    <SkinLayers skin={skin} tone={tone} />
    <div {...box(skin, "py-12 sm:py-16 lg:pt-10 lg:pb-20")}><HeroRotator dark={skin.dark} panels={panels} /></div>
  </section>;
}
