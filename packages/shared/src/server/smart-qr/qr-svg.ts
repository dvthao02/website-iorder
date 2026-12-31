import { encodeQr, type QrMatrix } from "./qr-encode";
import type { SmartQrStyle } from "./smart-qr.contract";

// Vẽ mã QR thành SVG theo đúng số điểm ảnh đã chọn. Bản xem trước, tệp SVG và tệp PNG trong CMS đều dùng một cách tính này nên luôn giống nhau.

type Box = { x: number; y: number; size: number };
export type SmartQrGeometry = {
  matrix: QrMatrix;
  /** Cạnh ảnh và cạnh một ô, tính bằng điểm ảnh nguyên để cạnh ô không bị nhòe. */
  size: number;
  cell: number;
  /** Khoảng từ mép ảnh tới ô đầu tiên. */
  offset: number;
  /** Vùng trống giữa mã dành cho logo; null khi không có logo. */
  clearing: Box | null;
  /** Khung đặt logo, nằm trong vùng trống. */
  logo: Box | null;
};

/** Vùng logo chiếm khoảng 1/4 cạnh mã (dưới 7% diện tích), mức sửa lỗi H bù được tới 30% nên mã vẫn đọc tốt. */
const logoShare = 0.25;

export function smartQrGeometry(text: string, style: SmartQrStyle, hasLogo: boolean): SmartQrGeometry {
  const matrix = encodeQr(text, hasLogo ? "H" : "M");
  const cell = Math.max(1, Math.floor(style.size / (matrix.size + style.margin * 2)));
  const size = Math.max(style.size, cell * (matrix.size + style.margin * 2));
  const offset = Math.floor((size - cell * matrix.size) / 2);
  if (!hasLogo) return { matrix, size, cell, offset, clearing: null, logo: null };
  // Số ô lẻ để vùng trống nằm đúng tâm mã (cạnh mã luôn lẻ).
  const cells = Math.floor((matrix.size * logoShare) / 2) * 2 + 1;
  const start = offset + ((matrix.size - cells) / 2) * cell;
  const padding = Math.round(cell / 2);
  return { matrix, size, cell, offset, clearing: { x: start, y: start, size: cells * cell }, logo: { x: start + padding, y: start + padding, size: cells * cell - padding * 2 } };
}

/** Các ô tối gộp theo hàng ngang thành một đường vẽ. */
function modulePath({ matrix, cell, offset }: SmartQrGeometry) {
  const parts: string[] = [];
  matrix.modules.forEach((row, y) => {
    for (let x = 0; x < matrix.size; x++) {
      if (!row[x]) continue;
      const start = x;
      while (x + 1 < matrix.size && row[x + 1]) x++;
      const width = (x - start + 1) * cell;
      parts.push(`M${offset + start * cell} ${offset + y * cell}h${width}v${cell}h-${width}z`);
    }
  });
  return parts.join("");
}

const escapeAttribute = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** `logoDataUrl`: ảnh nhúng thẳng (data:image/png…) để tệp tải về tự đủ, không phụ thuộc website. */
export function smartQrSvg(geometry: SmartQrGeometry, style: Pick<SmartQrStyle, "foreground" | "background">, options: { title?: string; logoDataUrl?: string | null } = {}) {
  const { size, clearing, logo } = geometry;
  const image = logo && options.logoDataUrl ? `<image href="${escapeAttribute(options.logoDataUrl)}" x="${logo.x}" y="${logo.y}" width="${logo.size}" height="${logo.size}" preserveAspectRatio="xMidYMid meet"/>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">`
    + (options.title ? `<title>${escapeAttribute(options.title)}</title>` : "")
    + `<rect width="${size}" height="${size}" fill="${escapeAttribute(style.background)}"/>`
    + `<path d="${modulePath(geometry)}" fill="${escapeAttribute(style.foreground)}" shape-rendering="crispEdges"/>`
    + (clearing ? `<rect x="${clearing.x}" y="${clearing.y}" width="${clearing.size}" height="${clearing.size}" fill="${escapeAttribute(style.background)}"/>` : "")
    + image
    + "</svg>";
}
