import Image from "next/image";

import { YouTubeFrame } from "./youtube-frame";
import type { CSSProperties, ReactNode } from "react";
import { getT } from "@/lib/messages";

import {
  bannerOverlayDefaults, richPlainText, richTableOfContents, type BannerHeight, type BannerOverlay, type ImageAlign, type RichDocument, type RichMark, type RichNode,
} from "@iorder/shared/server/shared/rich-text";

// Render nội dung soạn thảo bằng React (không chèn HTML thô). Dữ liệu đã được Backend làm sạch,
// ở đây chỉ dựng đúng các thành phần trong danh sách trắng.

function withMarks(text: ReactNode, marks: RichMark[] | undefined, key: string): ReactNode {
  return (marks ?? []).reduce<ReactNode>((child, mark, index) => {
    const markKey = `${key}-${index}`;
    switch (mark.type) {
      case "bold": return <strong key={markKey}>{child}</strong>;
      case "italic": return <em key={markKey}>{child}</em>;
      case "underline": return <u key={markKey}>{child}</u>;
      case "strike": return <s key={markKey}>{child}</s>;
      case "code": return <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[0.9em]" key={markKey}>{child}</code>;
      case "link": {
        const external = /^https?:\/\//i.test(mark.attrs.href);
        return <a className="font-semibold text-brand-700 underline decoration-brand-300 underline-offset-2 hover:text-brand-900" href={mark.attrs.href} key={markKey} {...(external ? { rel: "noopener noreferrer", target: "_blank" } : {})}>{child}</a>;
      }
    }
  }, text);
}

// Độ rộng ảnh theo % khung bài. Ảnh chữ bao quanh (trái/phải) trên điện thoại rộng hết khung;
// ảnh "trên và dưới" giữ tỉ lệ nhưng không nhỏ hơn 60% để vẫn nhìn rõ.
const imageAlign: Record<ImageAlign, string> = {
  center: "mx-auto w-[max(var(--image-width),60%)] md:w-[var(--image-width)]",
  left: "w-full md:float-left md:mb-3 md:mr-6 md:w-[var(--image-width)]",
  right: "w-full md:float-right md:mb-3 md:ml-6 md:w-[var(--image-width)]",
};
// Lớp phủ khối ảnh nền: màu theo kiểu, độ đậm do người soạn kéo (attrs.opacity, %); chưa kéo thì theo mặc định của kiểu.
const bannerOverlay: Record<BannerOverlay, { layer: string | null; text: string }> = {
  dark: { layer: "#020617", text: "text-white" },
  light: { layer: "#ffffff", text: "text-slate-950" },
  none: { layer: null, text: "text-white [text-shadow:0_1px_4px_rgb(0_0_0/0.6)]" },
};
const bannerOpacity = (overlay: BannerOverlay, opacity: number | null | undefined) => (opacity ?? (overlay === "light" ? bannerOverlayDefaults.light : bannerOverlayDefaults.dark)) / 100;
const bannerHeight: Record<BannerHeight, string> = { short: "min-h-48", medium: "min-h-72", tall: "min-h-[26rem]" };

function children(nodes: RichNode[] | undefined, key: string) {
  return (nodes ?? []).map((node, index) => <RichNodeView key={`${key}-${index}`} node={node} path={`${key}-${index}`} />);
}

type NodeOf<K extends RichNode["type"]> = RichNode & { type: K };
type NodeRenderers = { [K in RichNode["type"]]: (node: NodeOf<K>, path: string, headingId?: string) => ReactNode };

const headingClass: Record<2 | 3 | 4, string> = {
  2: "clear-both pt-6 text-2xl font-bold tracking-tight text-slate-950",
  3: "pt-2 text-xl font-bold text-slate-950",
  4: "text-lg font-bold text-slate-900",
};

function headingNode(node: NodeOf<"heading">, path: string, headingId?: string) {
  const className = headingClass[node.attrs.level] ?? headingClass[4];
  if (node.attrs.level === 2) return <h2 className={className} id={headingId}>{children(node.content, path)}</h2>;
  if (node.attrs.level === 3) return <h3 className={className} id={headingId}>{children(node.content, path)}</h3>;
  return <h4 className={className}>{children(node.content, path)}</h4>;
}

function imageNode(node: NodeOf<"image">) {
  const width = node.attrs.width ?? 100;
  const align = width >= 100 ? "center" : node.attrs.align ?? "center";
  return <figure className={`grid gap-2 ${imageAlign[align]}`} style={{ "--image-width": `${width}%` } as CSSProperties}><Image alt={node.attrs.alt ?? ""} className="h-auto w-full rounded-xl" height={800} sizes={`(min-width: 768px) ${Math.ceil(7.6 * width)}px, 100vw`} src={node.attrs.src} width={1200} />{node.attrs.title ? <figcaption className="text-center text-sm text-slate-500">{node.attrs.title}</figcaption> : null}</figure>;
}

function imageBannerNode(node: NodeOf<"imageBanner">, path: string) {
  const overlay = bannerOverlay[node.attrs.overlay] ?? bannerOverlay.dark;
  return <section className={`relative isolate clear-both grid content-center gap-3 overflow-hidden rounded-2xl bg-slate-700 px-6 py-10 text-center md:px-12 ${bannerHeight[node.attrs.height] ?? bannerHeight.medium} ${overlay.text} [&>*]:m-0 [&>*]:pt-0! [&_:is(h2,h3,h4)]:text-current [&_h2]:text-3xl md:[&_h2]:text-4xl [&_blockquote]:border-current [&_blockquote]:bg-transparent [&_blockquote]:text-current`}>
    <Image alt="" className="-z-20 object-cover" fill sizes="(min-width: 768px) 760px, 100vw" src={node.attrs.src} />
    {overlay.layer ? <span aria-hidden className="absolute inset-0 -z-10" style={{ background: overlay.layer, opacity: bannerOpacity(node.attrs.overlay, node.attrs.opacity) }} /> : null}
    {children(node.content, path)}
  </section>;
}

// Video YouTube: khung 16:9 căn giữa, rộng theo % khung bài (điện thoại rộng hết khung).
function youtubeNode(node: NodeOf<"youtube">) {
  return <figure className="clear-both mx-auto grid w-full gap-2 md:w-[var(--video-width)]" style={{ "--video-width": `${node.attrs.width ?? 100}%` } as CSSProperties}>
    <YouTubeFrame className="rounded-xl" title={node.attrs.caption ?? "Video YouTube"} videoId={node.attrs.videoId} />
    {node.attrs.caption ? <figcaption className="text-center text-sm text-slate-500">{node.attrs.caption}</figcaption> : null}
  </figure>;
}

const nodeRenderers: NodeRenderers = {
  text: (node, path) => withMarks(node.text, node.marks, path),
  hardBreak: () => <br />,
  paragraph: (node, path) => <p>{children(node.content, path)}</p>,
  heading: headingNode,
  bulletList: (node, path) => <ul className="grid list-disc gap-2 pl-6 marker:text-brand-700">{children(node.content, path)}</ul>,
  orderedList: (node, path) => <ol className="grid list-decimal gap-2 pl-6 marker:font-bold marker:text-brand-700" start={node.attrs.start}>{children(node.content, path)}</ol>,
  listItem: (node, path) => <li className="[&>p]:m-0">{children(node.content, path)}</li>,
  blockquote: (node, path) => <blockquote className="border-l-4 border-brand-200 bg-slate-50 py-3 pl-5 pr-4 italic text-slate-600">{children(node.content, path)}</blockquote>,
  codeBlock: (node) => <pre className="overflow-x-auto rounded-xl bg-slate-900 p-4 text-sm leading-6 text-slate-100"><code>{richPlainText({ type: "doc", content: node.content ?? [] })}</code></pre>,
  horizontalRule: () => <hr className="clear-both border-slate-200" />,
  image: imageNode,
  imageBanner: imageBannerNode,
  youtube: youtubeNode,
  table: (node, path) => <div className="clear-both overflow-x-auto rounded-xl border border-slate-200"><table className="w-full border-collapse text-left text-base"><tbody>{children(node.content, path)}</tbody></table></div>,
  tableRow: (node, path) => <tr className="border-b border-slate-200 last:border-0">{children(node.content, path)}</tr>,
  tableHeader: (node, path) => <th className="bg-slate-50 px-4 py-3 align-top font-bold text-slate-900 [&>p]:m-0" colSpan={node.attrs.colspan} rowSpan={node.attrs.rowspan}>{children(node.content, path)}</th>,
  tableCell: (node, path) => <td className="px-4 py-3 align-top [&>p]:m-0" colSpan={node.attrs.colspan} rowSpan={node.attrs.rowspan}>{children(node.content, path)}</td>,
};

function RichNodeView({ node, path, headingId }: { node: RichNode; path: string; headingId?: string }): ReactNode {
  if (!Object.hasOwn(nodeRenderers, node.type)) return undefined;
  const render = nodeRenderers[node.type] as (node: RichNode, path: string, headingId?: string) => ReactNode;
  return render(node, path, headingId);
}

/** Mục lục từ tiêu đề H2/H3; chỉ hiện khi bài có từ 2 mục trở lên. */
export async function RichTableOfContents({ doc, className = "", label, title }: { doc: RichDocument; className?: string; label?: string; title?: string }) {
  const t = await getT();
  const entries = richTableOfContents(doc);
  if (entries.length < 2) return null;
  return <nav aria-label={label ?? t("article.tocLabel")} className={`mb-10 rounded-lg border border-slate-200 p-5 text-base ${className}`}>
    <p className="mb-3 text-[0.95rem] font-bold text-slate-900">{title ?? t("article.tocTitle")}</p>
    <ol className="grid gap-2">{entries.map((entry) => <li className={entry.level === 3 ? "pl-5 text-slate-600" : "font-semibold text-slate-800"} key={entry.id}><a className="hover:text-brand-700 hover:underline" href={`#${entry.id}`}>{entry.text}</a></li>)}</ol>
  </nav>;
}

export function RichContent({ doc }: { doc: RichDocument }) {
  // Id của H2/H3 cấp đầu khớp đúng thứ tự mục lục.
  const ids = richTableOfContents(doc).map((entry) => entry.id);
  let headingIndex = 0;
  // flow-root (không dùng grid) để ảnh căn trái/phải cho chữ chạy quanh.
  return <div className="flow-root text-lg leading-8 text-slate-700 [&>*+*]:mt-5">
    {doc.content.map((node, index) => {
      const id = node.type === "heading" && node.attrs.level <= 3 && richPlainText({ type: "doc", content: [node] }) ? ids[headingIndex++] : undefined;
      return <RichNodeView headingId={id} key={`n-${index}`} node={node} path={`n-${index}`} />;
    })}
  </div>;
}
