// Bề ngang thật của website trong canvas theo thiết bị; canvas thu nhỏ vừa khung (không bao giờ phóng to quá 100%),
// nên website luôn dựng đúng bố cục máy tính / máy tính bảng / điện thoại dù khung canvas hẹp.
// Máy tính là bề ngang tối thiểu: canvas rộng hơn thì trang dựng đúng theo bề ngang canvas (tối đa `desktopMaxWidth`, như cửa sổ trình duyệt trên màn hình lớn)
// thay vì chỉ một cột 1280px nằm giữa hai dải trống.
export const deviceWidths = { desktop: 1280, tablet: 768, mobile: 390 } as const;
export const desktopMaxWidth = 2560;

export type CanvasDevice = keyof typeof deviceWidths;
export type CanvasZoom = "fit" | 0.5 | 0.75 | 1;

/** Bề ngang (px) của khung trang bên trong canvas và tỉ lệ thu nhỏ; `boxWidth` là bề ngang khả dụng của canvas (0 = chưa đo). */
export function canvasSize(device: CanvasDevice, zoom: CanvasZoom, boxWidth: number) {
  const virtualWidth = device === "desktop" && boxWidth > 0
    ? Math.min(desktopMaxWidth, Math.max(deviceWidths.desktop, Math.round(boxWidth / (zoom === "fit" ? 1 : zoom))))
    : deviceWidths[device];
  const fitScale = boxWidth ? Math.min(1, boxWidth / virtualWidth) : 1;
  return { virtualWidth, fitScale, scale: zoom === "fit" ? fitScale : zoom };
}
