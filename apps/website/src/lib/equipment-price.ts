import type { Translate } from "./translate";

const priceFormatter = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });

/** Giá thiết bị khách thấy trên website. Chưa nhập giá (0) thì ghi "Giá liên hệ" thay vì "0 ₫". */
export function equipmentPriceText(priceVnd: number, t: Translate) {
  return priceVnd > 0 ? priceFormatter.format(priceVnd) : t("equipment.priceContact");
}
