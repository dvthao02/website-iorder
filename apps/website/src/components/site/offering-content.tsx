import type { ReactNode } from "react";
import { SiteLink as Link } from "@/components/site/site-link";
import { ArrowRight, Check, Sparkles, UsersRound } from "lucide-react";
import type { OfferingContent, OfferingSectionKey } from "@iorder/shared/server/offerings/offering-content.contract";
import { nextSurface, resolveBlockFrames, sectionFrame, type BlockFrame, type SectionSurface } from "@iorder/shared/server/pages/block-layout";
import { resolveSettingLinks } from "@iorder/shared/server/pages/setting-links";
import { getExternalLinks, getMediaById } from "@/lib/backend";
import { FaqList, FrameSection, IconTile, SectionHeading, cardFlex } from "@/components/ui";
import { ConsultBand } from "./consult-band";
import { getT } from "@/lib/messages";
import { PricingSection } from "./section-blocks";
import { PageBlockRenderer } from "./page-block-renderer";
import { BuilderAnchor } from "./builder-anchor";
import { getBuilderPreviewContext } from "@/lib/builder-preview";
import { withBackgroundImage } from "@/lib/frame-media";

type Closing = { title: string; hotline: string | null };
type T = Awaited<ReturnType<typeof getT>>;
type RelatedItem = OfferingContent["items"][number];

// "Tự động" xen kẽ trắng / xanh nhạt bắt đầu bằng trắng; phần chọn nền riêng vẫn làm mốc cho phần sau.
async function offeringFrames(content: OfferingContent, present: readonly OfferingSectionKey[]) {
  let last: SectionSurface = "tinted";
  const frames = {} as Record<OfferingSectionKey, BlockFrame>;
  for (const key of present) {
    const frame = sectionFrame(content.appearance?.[key], { fallback: nextSurface(last), darkAllowed: true, spacing: "md", anchor: key === "pricing" ? "bang-gia" : null });
    last = frame.tone;
    const media = frame.background?.mediaId ? await getMediaById(frame.background.mediaId) : null;
    frames[key] = frame.background ? { ...frame, background: { ...frame.background, imageUrl: media?.mimeType.startsWith("image/") ? media.url : null } } : frame;
  }
  return frames;
}

function relatedList(items: RelatedItem[], className: string) {
  return <ul className={className}>{items.map((item, index) => <li key={index}>{typeof item === "string"
    ? <span className="flex h-full items-center rounded-card border border-line bg-white px-5 py-4 text-ink shadow-card">{item}</span>
    : <Link className="feature-card group flex h-full items-center justify-between gap-3 rounded-card border border-line bg-white px-5 py-4 font-semibold text-ink shadow-card hover:text-brand-700" href={item.href}>{item.title}<ArrowRight aria-hidden="true" className="shrink-0 text-brand-600 transition group-hover:translate-x-0.5" size={18} /></Link>}</li>)}</ul>;
}

// Dải tư vấn cuối trang: người đọc hết trang có lối đi tiếp ngay (tư vấn hoặc gọi), hotline lấy từ Cài đặt.
function consultBand(closing: Closing | null, frame: BlockFrame, inBuilder: boolean, t: T) {
  return closing && !frame.hidden ? <BuilderAnchor active={inBuilder} index={-12}><ConsultBand description={t("offering.consultText")} frame={frame} hotline={closing.hotline} title={t("offering.consultTitle", { name: closing.title })} /></BuilderAnchor> : null;
}

// "Phù hợp với" và "Giá trị nổi bật" (CMS › Sản phẩm): người đọc biết ngay giải pháp có dành cho mình không.
function overviewFacts(content: OfferingContent, t: T) {
  return content.bestFor || content.keyValue ? <dl className="m-0 mt-8 grid gap-4 sm:grid-cols-2">
    {content.bestFor ? <div className="rounded-card border border-line bg-white p-5 shadow-card">
      <dt className="flex items-center gap-2 text-small font-bold tracking-wide text-brand-700 uppercase"><UsersRound aria-hidden="true" size={18} />{t("offering.bestFor")}</dt>
      <dd className="m-0 mt-2 text-body font-semibold text-ink">{content.bestFor}</dd>
    </div> : null}
    {content.keyValue ? <div className="rounded-card border border-line bg-white p-5 shadow-card">
      <dt className="flex items-center gap-2 text-small font-bold tracking-wide text-accent-violet uppercase"><Sparkles aria-hidden="true" size={18} />{t("offering.keyValue")}</dt>
      <dd className="m-0 mt-2 text-body font-semibold text-ink">{content.keyValue}</dd>
    </div> : null}
  </dl> : null;
}

function featureCard(features: string[], t: T) {
  return features.length ? <div className="self-start rounded-card border border-line bg-white p-6 shadow-card sm:p-8">
    <h2 className="mb-2 text-h3 font-bold tracking-tight text-ink">{t("offering.features")}</h2>
    <ol className="m-0 list-none p-0">{features.map((feature, index) => <li className="flex items-start gap-4 border-b border-line py-4 last:border-b-0 last:pb-0" key={`${feature}-${index}`}>
      <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-control bg-brand-50 text-small font-bold text-brand-700">{String(index + 1).padStart(2, "0")}</span>
      <span className="pt-1 text-body font-semibold text-ink">{feature}</span>
    </li>)}</ol>
  </div> : null;
}

// Tổng quan bên trái, tính năng chính là một thẻ danh sách đánh số bên phải (không còn 5 thẻ giống hệt nhau).
function overviewSection(content: OfferingContent, frame: BlockFrame, dark: boolean, t: T) {
  return <FrameSection frame={frame}>
    <div className={`grid gap-10 ${content.features.length ? "lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-16" : "max-w-3xl"}`}>
      <div>
        <SectionHeading align="left" className="mb-6" dark={dark} title={t("offering.overview")} />
        <p className={`mb-0 text-lead whitespace-pre-line ${dark ? "text-white/85" : "text-ink/80"}`}>{content.description}</p>
        {overviewFacts(content, t)}
      </div>
      {featureCard(content.features, t)}
    </div>
  </FrameSection>;
}

// Tiêu đề phần Lợi ích căn trái nên 1–2 thẻ cũng căn theo mép trái (không thu hẹp giữa khung như lưới thẻ có tiêu đề căn giữa).
// Cùng kiểu thẻ gọn như lưới Lợi ích của trang sản phẩm: ô dấu ✓ nền đặc, hàng cuối không đủ thẻ nằm giữa, thẻ nổi nhẹ khi rê chuột.
function benefitsSection(benefits: string[], frame: BlockFrame, dark: boolean, t: T) {
  if (!benefits.length) return null;
  const benefitClass = benefits.length === 1 ? "max-w-xl" : "";
  return <FrameSection frame={frame}>
    <SectionHeading align="left" dark={dark} eyebrow={t("offering.benefitsEyebrow")} title={t("offering.benefitsTitle")} />
    <ul className={`card-flex m-0 list-none p-0 ${benefitClass}`.trim()} data-cols={cardFlex(benefits.length).cols}>{benefits.map((benefit, index) => <li className="feature-card flex items-center gap-4 rounded-card border border-line bg-white p-5 shadow-card sm:p-6" key={`${benefit}-${index}`}>
      <IconTile tone="solid"><Check size={22} strokeWidth={2.6} /></IconTile>
      <span className="min-w-0 text-lead font-semibold text-ink">{benefit}</span>
    </li>)}</ul>
  </FrameSection>;
}

// Nội dung liên quan và hỏi đáp đặt cạnh nhau trên máy tính để trang ngắn lại và không lặp tiêu đề giữa.
function relatedSection(content: OfferingContent, frame: BlockFrame, dark: boolean, t: T) {
  return <FrameSection frame={frame}>
    <div className={`grid gap-12 ${content.items.length && content.faq.length ? "lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16" : "max-w-4xl"}`}>
      {content.items.length ? <div>
        <SectionHeading align="left" className="mb-6" dark={dark} eyebrow={t("offering.relatedEyebrow")} title={t("offering.relatedTitle")} />
        {relatedList(content.items, "m-0 grid list-none gap-3 p-0")}
      </div> : null}
      {content.faq.length ? <div>
        <SectionHeading align="left" className="mb-6" dark={dark} eyebrow={t("offering.faqEyebrow")} title={t("offering.faqTitle")} />
        <FaqList items={content.faq.map(([question, answer]) => ({ question, answer }))} />
      </div> : null}
    </div>
  </FrameSection>;
}

// Trang dựng bằng khối: chỉ thêm phần liên quan (giao diện từ Bố cục khối) sau các khối.
function blockRelated(items: RelatedItem[], frame: BlockFrame, inBuilder: boolean, t: T) {
  return items.length && !frame.hidden ? <BuilderAnchor active={inBuilder} index={-11}><FrameSection frame={frame}>
    <div>
      <SectionHeading align="left" className="mb-6" dark={frame.tone === "dark"} eyebrow={t("offering.relatedEyebrow")} title={t("offering.relatedTitle")} />
      {relatedList(items, "m-0 grid list-none gap-3 p-0 md:grid-cols-2")}
    </div>
  </FrameSection></BuilderAnchor> : null;
}

// "Đọc thêm" nhận nền xen kẽ với phần ngay trên nó nên được truyền vào dưới dạng hàm.
type Reading = (tone: "white" | "tinted") => ReactNode;

// Trang dựng bằng khối: các khối CMS → phần liên quan → "Đọc thêm"; hai phần sau xen kẽ tiếp theo khối cuối cùng đang bật.
async function blockBody(content: OfferingContent, blocks: NonNullable<OfferingContent["blocks"]>, reading: Reading | null, inBuilder: boolean, t: T) {
  const lastBlockTone = resolveBlockFrames(blocks.filter(block => block.isEnabled), "white").at(-1)?.tone ?? "white";
  // Giao diện từ Bố cục khối; ảnh nền lưu theo mã media nên phải tra thành địa chỉ ảnh.
  const relatedFrame = await withBackgroundImage(sectionFrame(content.appearance?.related, { fallback: nextSurface(lastBlockTone), darkAllowed: true, spacing: "md" }));
  const related = content.items.length > 0 && !relatedFrame.hidden;
  return <>
    <PageBlockRenderer blocks={blocks} previous="white" />
    {blockRelated(content.items, relatedFrame, inBuilder, t)}
    {reading?.(nextSurface(related ? relatedFrame.tone : lastBlockTone))}
  </>;
}

// Nội dung trang chi tiết sản phẩm/giải pháp/dịch vụ (dữ liệu từ CMS › Sản phẩm), cùng hệ thống với trang chủ:
// tổng quan + tính năng (hai cột) → lợi ích (thẻ) → bảng giá → nội dung liên quan + hỏi đáp (hai cột) → dải tư vấn cuối trang.
// Mỗi phần một bố cục khác nhau thay vì chuỗi "tiêu đề giữa + hàng thẻ" giống hệt; nền trắng / xanh nhạt xen kẽ.
// Nền, màu tự chọn, ảnh nền, độ rộng, khoảng cách của từng phần chỉnh ở CMS › Sản phẩm › Giao diện các phần (cùng vỏ chung với khối trang).
// `reading`: phần "Đọc thêm" (bài viết liên quan) đặt ngay trước dải tư vấn; nhận nền xen kẽ với phần ngay trên nó.
export async function OfferingContent({ content, closing = null, reading = null }: { content: OfferingContent; closing?: Closing | null; reading?: Reading | null }) {
  const t = await getT();
  const inBuilder = Boolean(await getBuilderPreviewContext());
  const pricing = content.pricing ? resolveSettingLinks(content.pricing, await getExternalLinks()) : null;
  const related = (content.items.length > 0 || content.faq.length > 0) && !content.appearance?.related?.hidden;
  const present = (["overview", content.benefits.length ? "benefits" : null, pricing ? "pricing" : null, related ? "related" : null] as const).filter((key): key is OfferingSectionKey => key !== null);
  const frames = await offeringFrames(content, present);
  // Dải tư vấn cuối trang: giao diện từ Bố cục khối.
  const consultFrame = await withBackgroundImage(sectionFrame(content.appearance?.consult, { fallback: "dark", darkAllowed: true, spacing: "sm" }));
  const dark = (key: OfferingSectionKey) => frames[key]?.tone === "dark";
  if (content.blocks) return <>
    {await blockBody(content, content.blocks, reading, inBuilder, t)}
    {consultBand(closing, consultFrame, inBuilder, t)}
  </>;
  return <>
    {overviewSection(content, frames.overview, dark("overview"), t)}
    {benefitsSection(content.benefits, frames.benefits, dark("benefits"), t)}
    {pricing ? <PricingSection data={pricing} frame={frames.pricing} /> : null}
    {related ? relatedSection(content, frames.related, dark("related"), t) : null}
    {reading?.(nextSurface(frames[present[present.length - 1]].tone))}
    {consultBand(closing, consultFrame, inBuilder, t)}
  </>;
}
