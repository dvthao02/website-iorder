// Nhập file vào trình soạn thảo: .docx (mammoth), .md (bộ chuyển tự viết), .html/.htm.
// Kết quả là HTML đã gom ảnh về Thư viện media; Tiptap đọc HTML này theo schema của nó
// (thẻ lạ bị bỏ), và máy chủ còn kiểm tra lại khi lưu.

import { outlineHeadingLevel } from "@iorder/shared/server/shared/rich-text";
import { youtubeLineVideoId } from "@iorder/shared/server/shared/youtube";

export type ImportResult = { html: string; title: string | null; warnings: string[] };
export type UploadImage = (file: File) => Promise<string>;

const supportedImageTypes = new Set(["image/png", "image/jpeg", "image/webp"]);

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function inlineMarkdown(text: string) {
  return escapeHtml(text)
    .replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, (_, alt: string, src: string) => `<img alt="${alt}" src="${src}">`)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label: string, href: string) => `<a href="${href}">${label}</a>`)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, (_, a?: string, b?: string) => `<strong>${a ?? b}</strong>`)
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>")
    .replace(/(^|[^_\w])_([^_\s][^_]*)_/g, "$1<em>$2</em>")
    .replace(/~~([^~]+)~~/g, "<s>$1</s>");
}

type BlockRead = { html: string; next: number };

const isTableRow = (line: string) => /^\s*\|.*\|\s*$/.test(line);
const tableCells = (line: string) => line.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim());
const listItemPattern = /^\s*([-*+]|\d+[.)])\s+/;

function readCodeBlock(lines: string[], start: number): BlockRead | null {
  if (!/^```/.test(lines[start])) return null;
  const code: string[] = [];
  let index = start + 1;
  while (index < lines.length && !/^```/.test(lines[index])) code.push(lines[index++]);
  return { html: `<pre><code>${escapeHtml(code.join("\n"))}</code></pre>`, next: index + 1 };
}

function readHeading(lines: string[], start: number): BlockRead | null {
  const heading = lines[start].match(/^(#{1,6})\s+(.*)$/);
  if (!heading) return null;
  const level = Math.min(heading[1].length, 6);
  return { html: `<h${level}>${inlineMarkdown(heading[2].replace(/\s+#+\s*$/, ""))}</h${level}>`, next: start + 1 };
}

function readRule(lines: string[], start: number): BlockRead | null {
  return /^\s*([-*_])(\s*\1){2,}\s*$/.test(lines[start]) ? { html: "<hr>", next: start + 1 } : null;
}

function readTable(lines: string[], start: number): BlockRead | null {
  if (!isTableRow(lines[start]) || start + 1 >= lines.length || !/^\s*\|?\s*:?-{2,}/.test(lines[start + 1])) return null;
  const header = tableCells(lines[start]);
  let index = start + 2;
  const rows: string[][] = [];
  while (index < lines.length && isTableRow(lines[index])) rows.push(tableCells(lines[index++]));
  return { html: `<table><tr>${header.map((cell) => `<th>${inlineMarkdown(cell)}</th>`).join("")}</tr>${rows.map((row) => `<tr>${row.map((cell) => `<td>${inlineMarkdown(cell)}</td>`).join("")}</tr>`).join("")}</table>`, next: index };
}

function readQuote(lines: string[], start: number): BlockRead | null {
  if (!/^>\s?/.test(lines[start])) return null;
  const quote: string[] = [];
  let index = start;
  while (index < lines.length && /^>\s?/.test(lines[index])) quote.push(lines[index++].replace(/^>\s?/, ""));
  return { html: `<blockquote>${markdownToHtml(quote.join("\n"))}</blockquote>`, next: index };
}

function readList(lines: string[], start: number): BlockRead | null {
  const listMatch = lines[start].match(listItemPattern);
  if (!listMatch) return null;
  const ordered = /\d/.test(listMatch[1]);
  const items: string[] = [];
  let index = start;
  while (index < lines.length && listItemPattern.test(lines[index]) && (/\d/.test(lines[index].trim()[0]) === ordered)) {
    items.push(lines[index++].replace(listItemPattern, "").replace(/^\[[ xX]\]\s+/, ""));
  }
  const tag = ordered ? "ol" : "ul";
  return { html: `<${tag}>${items.map((item) => `<li><p>${inlineMarkdown(item)}</p></li>`).join("")}</${tag}>`, next: index };
}

// Đoạn văn: gom các dòng liền nhau tới dòng trống hoặc dòng mở đầu khối khác. Dòng đầu luôn được lấy (không khối nào nhận nó),
// nên một dòng "| a | b |" đứng lẻ (không có dòng kẻ bảng bên dưới) thành đoạn văn thay vì làm vòng lặp đứng yên mãi.
function readParagraph(lines: string[], start: number): BlockRead {
  const paragraph = [lines[start].trim()];
  let index = start + 1;
  while (index < lines.length && lines[index].trim() && !/^(#{1,6}\s|```|>\s?|\s*([-*+]|\d+[.)])\s+)/.test(lines[index]) && !isTableRow(lines[index])) paragraph.push(lines[index++].trim());
  return { html: `<p>${paragraph.map(inlineMarkdown).join("<br>")}</p>`, next: index };
}

const blockReaders = [readCodeBlock, readHeading, readRule, readTable, readQuote, readList];

function readBlock(lines: string[], start: number): BlockRead {
  for (const reader of blockReaders) {
    const block = reader(lines, start);
    if (block) return block;
  }
  return readParagraph(lines, start);
}

/** Markdown thông dụng → HTML: tiêu đề, đoạn, đậm/nghiêng, liên kết, ảnh, danh sách, trích dẫn, mã, bảng, kẻ ngang. */
export function markdownToHtml(markdown: string) {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  let index = 0;
  while (index < lines.length) {
    if (!lines[index].trim()) { index++; continue; }
    const block = readBlock(lines, index);
    out.push(block.html);
    index = block.next;
  }
  return out.join("");
}

function dataUrlToFile(dataUrl: string, name: string) {
  const [meta, base64] = dataUrl.split(",");
  const type = meta.match(/data:([^;]+)/)?.[1] ?? "application/octet-stream";
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  return new File([bytes], `${name}.${type.split("/")[1] ?? "bin"}`, { type });
}

/**
 * Chuẩn hóa HTML trước khi nạp vào trình soạn: bỏ script/style, H1 → H2 (H1 là tiêu đề bài),
 * ảnh nhúng (data:) tải lên Thư viện media, ảnh ngoài thì bỏ và báo lại.
 */
export async function normalizeImportedHtml(html: string, uploadImage: UploadImage): Promise<ImportResult> {
  const warnings: string[] = [];
  const document = new DOMParser().parseFromString(html, "text/html");
  document.querySelectorAll("script, style, meta, link, iframe, object, embed, form").forEach((element) => element.remove());
  const firstH1 = document.querySelector("h1");
  const title = firstH1?.textContent?.trim() || null;
  firstH1?.remove();
  document.querySelectorAll("h1").forEach((element) => { const heading = document.createElement("h2"); heading.innerHTML = element.innerHTML; element.replaceWith(heading); });
  document.querySelectorAll("h5, h6").forEach((element) => { const heading = document.createElement("h4"); heading.innerHTML = element.innerHTML; element.replaceWith(heading); });
  // File Word không dùng kiểu Heading (chỉ in đậm "I. Giới thiệu", "1. Mở ca", "Bước 2: …"): các dòng đó thành H2/H3
  // để bài có mục lục. File đã có tiêu đề thì giữ nguyên.
  let promoted = 0;
  if (!document.querySelector("h2, h3, h4")) document.querySelectorAll("p").forEach((paragraph) => {
    const allBold = [...paragraph.childNodes].every((node) => (node.nodeType === Node.TEXT_NODE && !node.textContent?.trim()) || node.nodeName === "STRONG" || node.nodeName === "B");
    const level = allBold && paragraph.textContent ? outlineHeadingLevel(paragraph.textContent) : null;
    if (!level) return;
    const heading = document.createElement(`h${level}`);
    heading.textContent = paragraph.textContent!.replace(/\s+/g, " ").trim();
    paragraph.replaceWith(heading);
    promoted++;
  });
  // Dòng chỉ có link YouTube (gõ link, hoặc cả dòng là một liên kết tới YouTube) thành khối video ngay chỗ đó.
  let videos = 0;
  [...document.body.children].forEach((element) => {
    if (element.tagName !== "P" || element.querySelector("img")) return;
    const links = [...element.querySelectorAll("a[href]")].map((link) => ({ href: link.getAttribute("href") ?? "", text: link.textContent ?? "" }));
    const videoId = youtubeLineVideoId(element.textContent ?? "", links);
    if (!videoId) return;
    const video = document.createElement("div");
    video.setAttribute("data-youtube", "");
    video.setAttribute("data-video-id", videoId);
    element.replaceWith(video);
    videos++;
  });
  if (videos) warnings.push(`Đã chuyển ${videos} link YouTube thành khung video (chỉnh độ rộng, chú thích bằng cách bấm vào video).`);
  if (promoted) warnings.push(`Đã chuyển ${promoted} dòng in đậm đánh số (I., 1., Bước…) thành tiêu đề để bài có mục lục.`);

  let uploaded = 0, dropped = 0, unsupported = 0;
  for (const [position, image] of [...document.querySelectorAll("img")].entries()) {
    const src = image.getAttribute("src") ?? "";
    if (src.startsWith("/media/")) continue;
    if (src.startsWith("data:")) {
      const file = dataUrlToFile(src, `anh-nhap-${position + 1}`);
      if (!supportedImageTypes.has(file.type)) { image.remove(); unsupported++; continue; }
      try {
        image.setAttribute("src", await uploadImage(file));
        uploaded++;
      } catch {
        image.remove();
        dropped++;
      }
      continue;
    }
    image.remove();
    dropped++;
  }
  if (uploaded) warnings.push(`Đã tải ${uploaded} ảnh trong file vào Thư viện hình ảnh & tệp.`);
  if (unsupported) warnings.push(`Bỏ ${unsupported} ảnh có định dạng chưa hỗ trợ (chỉ nhận PNG, JPEG, WebP).`);
  if (dropped) warnings.push(`Bỏ ${dropped} ảnh nằm ngoài website hoặc tải lên thất bại; hãy chèn lại bằng nút Ảnh.`);
  return { html: document.body.innerHTML, title, warnings };
}

export const importAccept = ".docx,.md,.markdown,.html,.htm,.txt";

/** Đọc file người dùng chọn thành HTML đã chuẩn hóa. */
export async function importFile(file: File, uploadImage: UploadImage): Promise<ImportResult> {
  const name = file.name.toLowerCase();
  if (file.size > 30 * 1024 * 1024) throw new Error("File quá lớn (tối đa 30 MB).");
  if (name.endsWith(".docx")) {
    const mammoth = await import("mammoth");
    // Trích dẫn trong Word (style "Quote", gồm file CMS xuất ra) thành khối trích dẫn thay vì đoạn thường.
    const result = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() }, { styleMap: ["p[style-name='Quote'] => blockquote > p:fresh", "p[style-name='Intense Quote'] => blockquote > p:fresh"] });
    const normalized = await normalizeImportedHtml(result.value, uploadImage);
    const lost = result.messages.filter((message) => message.type === "warning").length;
    return { ...normalized, warnings: [...normalized.warnings, ...(lost ? [`Một số định dạng đặc biệt trong file Word (${lost}) không chuyển được và đã được bỏ qua.`] : [])] };
  }
  const text = await file.text();
  if (name.endsWith(".md") || name.endsWith(".markdown") || name.endsWith(".txt")) return normalizeImportedHtml(markdownToHtml(text), uploadImage);
  if (name.endsWith(".html") || name.endsWith(".htm")) return normalizeImportedHtml(text, uploadImage);
  throw new Error("Chỉ nhập được file Word (.docx), Markdown (.md) hoặc HTML (.html).");
}
