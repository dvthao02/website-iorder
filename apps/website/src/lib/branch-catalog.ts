import { branchEquipmentPath, branchOfEquipmentSlug, branchProductsPath, type BranchSiteConfig } from "@iorder/shared/server/shared/branch-site-paths";

// Danh mục sản phẩm của website nhánh (iOrder EV…): thiết bị (CMS › Thiết bị) có slug theo tiền tố của nhánh, chia danh mục theo nhóm thiết bị.
// Chỉ chạy ở máy chủ: danh sách website nhánh tạo ở CMS được nạp ở máy chủ (getSharedContent), trình duyệt không có.

type CatalogItem = { slug: string; groupName: string; groupSlug?: string; groupCoverMediaId?: string | null; coverUrl?: string | null; coverAlt?: string | null; name: string; modelCode?: string | null; specificationGroups: Array<{ title: string; items: Array<{ label: string; value: string }> }> };

/** Chỉ sản phẩm của một website nhánh. */
export function branchProducts<Item extends { slug: string }>(site: BranchSiteConfig, items: Item[]) {
  return items.filter((item) => branchOfEquipmentSlug(item.slug)?.id === site.id);
}

/** Thiết bị của website chính (bỏ sản phẩm của mọi website nhánh). */
export function mainSiteEquipment<Item extends { slug: string }>(items: Item[]) {
  return items.filter((item) => !branchOfEquipmentSlug(item.slug));
}

/** Đường dẫn trang chi tiết của một thiết bị/sản phẩm (website nhánh hoặc website chính); như equipmentPublicPath nhưng không kéo zod vào trình duyệt. */
export function productHref(slug: string) {
  return branchEquipmentPath(slug) ?? `/equipment/${slug}`;
}

/** Trang danh sách sản phẩm của nhánh lọc theo một danh mục (slug nhóm thiết bị). */
export function branchCategoryHref(site: BranchSiteConfig, slug: string) {
  return `${branchProductsPath(site)}?category=${encodeURIComponent(slug)}`;
}

// coverMediaId: ảnh bìa của nhóm thiết bị (CMS › Thiết bị › Nhóm); chưa có thì menu dùng ảnh sản phẩm đầu tiên của danh mục.
export type CatalogCategory<Item> = { slug: string; name: string; coverMediaId: string | null; items: Item[] };

/** Danh mục theo nhóm thiết bị, giữ thứ tự xuất hiện của sản phẩm (thứ tự sắp xếp trong CMS). */
export function catalogCategories<Item extends CatalogItem>(items: Item[]): Array<CatalogCategory<Item>> {
  const categories = new Map<string, CatalogCategory<Item>>();
  for (const item of items) {
    const slug = item.groupSlug || item.groupName;
    const category = categories.get(slug) ?? { slug, name: item.groupName, coverMediaId: item.groupCoverMediaId ?? null, items: [] };
    category.items.push(item);
    categories.set(slug, category);
  }
  return [...categories.values()];
}

// Dòng thông số có nhãn "Công suất…" (vd. "Công suất định mức: 60 kW") làm nhãn ngắn của sản phẩm trên thanh chọn và danh sách con.
const powerLabel = /^công\s*suất/i;

/** Nhãn ngắn của sản phẩm: giá trị dòng Công suất trong thông số, không có thì mã/quy cách, cuối cùng là tên. */
export function productShortLabel(item: CatalogItem) {
  for (const group of item.specificationGroups) {
    const spec = group.items.find((row) => powerLabel.test(row.label.trim()) && row.value.trim());
    if (spec) return spec.value.trim();
  }
  return item.modelCode?.trim() || item.name;
}

/** Các dòng thông số chính (tối đa `limit`) hiện cạnh ảnh: lấy lần lượt từ các nhóm, bỏ dòng chữ tự do nhập từ Excel. */
export function productKeySpecs(item: CatalogItem, limit = 6) {
  return item.specificationGroups.flatMap((group) => group.items).filter((row) => row.label.trim() && row.value.trim() && !/^Thông tin \d+$/.test(row.label)).slice(0, limit);
}

// Viên thông số trên thẻ: ưu tiên các dòng khách hay so (số súng, chuẩn kết nối, cấp bảo vệ, điện áp), giá trị ngắn mới hiện.
const chipLabels = [/^số súng/i, /^chuẩn kết nối/i, /^cấp bảo vệ/i, /^điện áp/i];

/** Tối đa hai viên thông số cho thẻ sản phẩm (giá trị ≤ 24 ký tự, bỏ phần sau dấu phẩy/ngoặc). */
export function productCardChips(item: CatalogItem) {
  const rows = item.specificationGroups.flatMap((group) => group.items);
  const chips: Array<{ text: string; title: string }> = [];
  for (const pattern of chipLabels) {
    const row = rows.find((entry) => pattern.test(entry.label.trim()));
    const text = row?.value.split(/[,(;]/)[0].trim();
    if (row && text && text.length <= 24 && !chips.some((chip) => chip.text === text)) chips.push({ text, title: `${row.label}: ${row.value}` });
    if (chips.length === 2) break;
  }
  return chips;
}

/** Số công suất (kW/kVA) đọc từ nhãn ngắn, để sắp xếp theo công suất; không đọc được thì null. */
export function productPowerValue(item: CatalogItem) {
  const match = productShortLabel(item).replace(",", ".").match(/(\d+(?:\.\d+)?)\s*(k?w|kva)/i);
  return match ? Number(match[1]) : null;
}
