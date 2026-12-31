import { smartQrGeometry, smartQrSvg } from "@iorder/shared/server/smart-qr/qr-svg";
import type { SmartQrStyle } from "@iorder/shared/server/smart-qr/smart-qr.contract";

// Tạo ảnh mã QR ngay trong trình duyệt (chỉ chạy ở máy người dùng). Bản xem trước, tệp SVG và tệp PNG cùng một cách vẽ nên luôn giống nhau.

const logoPixels = 512;

function loadImage(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Không đọc được ảnh."));
    image.src = url;
  });
}

function createCanvas(size: number) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Trình duyệt này không tạo được ảnh. Hãy dùng Chrome, Edge, Safari hoặc Firefox bản mới.");
  return { canvas, context };
}

/** Ảnh logo từ thư viện (mọi định dạng) thành PNG vuông nền trong suốt nhúng thẳng, để tệp SVG tải về mở được ở mọi nơi mà không cần website. */
export async function logoDataUrl(url: string) {
  const image = await loadImage(url);
  // SVG không khai báo kích thước có naturalWidth bằng 0.
  const [width, height] = [image.naturalWidth || logoPixels, image.naturalHeight || logoPixels];
  const side = Math.min(logoPixels, Math.max(width, height, 128));
  const scale = side / Math.max(width, height);
  const { canvas, context } = createCanvas(side);
  context.imageSmoothingQuality = "high";
  context.drawImage(image, (side - width * scale) / 2, (side - height * scale) / 2, width * scale, height * scale);
  return canvas.toDataURL("image/png");
}

export type SmartQrDrawing = { url: string; style: SmartQrStyle; logo: string | null; title: string };

export function drawSmartQrSvg({ url, style, logo, title }: SmartQrDrawing) {
  return smartQrSvg(smartQrGeometry(url, style, logo !== null), style, { title, logoDataUrl: logo });
}

export const svgDataUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/** Ảnh PNG đúng số điểm ảnh đã chọn. Logo vẽ riêng lên trên vì vài trình duyệt chưa giải mã xong ảnh nhúng khi vẽ SVG. */
export async function smartQrPng(drawing: SmartQrDrawing) {
  const geometry = smartQrGeometry(drawing.url, drawing.style, drawing.logo !== null);
  const { canvas, context } = createCanvas(geometry.size);
  context.drawImage(await loadImage(svgDataUrl(smartQrSvg(geometry, drawing.style))), 0, 0, geometry.size, geometry.size);
  if (drawing.logo && geometry.logo) context.drawImage(await loadImage(drawing.logo), geometry.logo.x, geometry.logo.y, geometry.logo.size, geometry.logo.size);
  return new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Trình duyệt không tạo được ảnh PNG. Hãy thử cỡ ảnh nhỏ hơn.")), "image/png"));
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  // Safari bắt đầu đọc tệp sau khi hàm này kết thúc: thu hồi ngay thì tệp tải về rỗng.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
