import Image from "next/image";
import { SiteLink as Link } from "@/components/site/site-link";
import { ArrowLeft } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { Actions, EyebrowPill, type ActionData } from "@/components/ui";
import { getMediaById } from "@/lib/backend";
import { HeroImages } from "./hero-images";
import { resolveHero, type DetailHeroLayoutInput, type DetailImage, type HeroSlides } from "./detail-hero-model";

// Phần đầu của trang chi tiết (sản phẩm, giải pháp, dịch vụ, thiết bị, bài viết): cùng kiểu với "Phần đầu trang"
// của trang chủ — nằm dưới header trong suốt, chữ trái ảnh phải, nhãn chip, nút. Phần tính toán (nền, chiều cao, cột, màu chữ) ở detail-hero-model.ts.
const imageSizes = "(min-width: 1024px) 50vw, 100vw";

export type DetailHeroProps = DetailHeroLayoutInput & {
  back: { href: string; label: string };
  label?: string | null;
  title: string;
  summary?: string | null;
  primary?: ActionData | null;
  /** Thay nút chính bằng thành phần riêng (xem Actions). */
  primaryNode?: ReactNode;
  secondary?: ActionData | null;
  children?: ReactNode;
};

// Ảnh nền phủ kín phần đầu trang, kèm lớp màu phủ lên trên.
function HeroBackdrop({ url, slides, color, opacity }: { url: string; slides: HeroSlides | null; color: string; opacity: number }) {
  return <>
    {slides ? <HeroImages builderItem={null} images={slides} preload sizes="100vw" variant="fill" /> : <Image alt="" className="-z-20 object-cover" fetchPriority="high" fill loading="eager" sizes="100vw" src={url} />}
    <span aria-hidden="true" className="hero-fade absolute inset-0 -z-10" style={{ "--fade-color": color, "--fade-opacity": opacity } as CSSProperties} />
  </>;
}

// Ảnh bên cạnh chữ: nhiều ảnh thì chuỗi ảnh trượt, một ảnh thì ảnh tĩnh; kiểu `product` đặt trong khung 4:3 nền nhạt.
function HeroMedia({ image, slides, imageStyle }: { image: DetailImage; slides: HeroSlides | null; imageStyle: "cover" | "product" }) {
  if (imageStyle === "product") {
    return <div className="rounded-card border border-line bg-white p-4 shadow-card" data-builder-field="image">{slides
      ? <HeroImages builderItem={null} imageClassName="aspect-[4/3] w-full rounded-xl bg-slate-50 object-contain p-4" images={slides} onLight preload sizes={imageSizes} variant="inline" />
      : <Image alt={image.alt} className="aspect-[4/3] w-full rounded-xl bg-slate-50 object-contain p-4" height={image.height ?? 750} preload fetchPriority="high" sizes={imageSizes} src={image.url} width={image.width ?? 1000} />}</div>;
  }
  return slides
    ? <HeroImages builderItem={null} imageClassName="h-auto w-full rounded-card border border-line bg-white shadow-card" images={slides} onLight preload sizes={imageSizes} variant="inline" />
    : <Image alt={image.alt} className="h-auto w-full rounded-card border border-line bg-white shadow-card" data-builder-field="image" height={image.height ?? 630} preload fetchPriority="high" sizes={imageSizes} src={image.url} width={image.width ?? 1200} />;
}

export async function DetailHero(props: DetailHeroProps) {
  const { back, label, title, summary, primary, primaryNode, secondary, appearance, children } = props;
  const media = appearance?.backgroundMediaId ? await getMediaById(appearance.backgroundMediaId) : null;
  const hero = resolveHero(props, media);
  const { image, slides, centered, dark, backgroundUrl } = hero;
  return <section className={hero.sectionClassName} data-hero-height={hero.heightAttr} data-hero-top={dark ? "dark" : "light"} data-hero-ratio={hero.heightCustom?.ratio ? "" : undefined} style={hero.sectionStyle}>
    {backgroundUrl ? <HeroBackdrop color={hero.overlayColor} opacity={hero.overlayOpacity} slides={hero.slidesAsBackdrop ? slides : null} url={backgroundUrl} /> : null}
    {hero.glow ? <span aria-hidden="true" className={hero.glowClassName} /> : null}
    <div className={hero.containerClassName} style={hero.containerStyle}>
      <div className={hero.textClassName}>
        <Link className="mb-6 inline-flex items-center gap-1.5 text-sm font-semibold text-muted transition hover:text-brand-700" href={back.href}><ArrowLeft aria-hidden="true" size={16} />{back.label}</Link>
        {label ? <EyebrowPill dark={dark} field="category">{label}</EyebrowPill> : null}
        <h1 className="mb-0 text-[2.25rem] leading-[1.12] font-bold tracking-tight text-balance text-ink sm:text-5xl" data-builder-field="title">{title}</h1>
        {summary ? <p className="mt-5 text-lg leading-8 text-muted sm:text-xl" data-builder-field="summary">{summary}</p> : null}
        {children}
        <Actions center={centered} dark={dark} primary={primary} primaryNode={primaryNode} secondary={secondary} />
      </div>
      {image ? <HeroMedia image={image} imageStyle={hero.imageStyle} slides={slides} /> : null}
    </div>
  </section>;
}

// Hàng nhãn nhỏ dưới mô tả (chủ đề, chuyên mục, thẻ).
export function ChipList({ items, label, field }: { items: { key: string; text: string; href?: string }[]; label: string; field?: string }) {
  if (!items.length) return null;
  const chip = "hero-chip inline-flex rounded-full border border-line bg-white px-3 py-1 text-sm font-medium text-ink";
  return <ul aria-label={label} className="mt-6 flex flex-wrap gap-2" data-builder-field={field}>{items.map(item => <li key={item.key}>{item.href ? <Link className={`${chip} transition hover:border-brand-300 hover:text-brand-700`} href={item.href}>{item.text}</Link> : <span className={chip}>{item.text}</span>}</li>)}</ul>;
}
