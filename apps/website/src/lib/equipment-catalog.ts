// Thông tin rút gọn của thiết bị cho kiểu “Lưới catalogue” và “Trình chiếu sản phẩm” của khối Danh sách nội dung.

type CatalogItem = { slug: string; name: string; modelCode?: string | null; specificationGroups: Array<{ title: string; items: Array<{ label: string; value: string }> }> };

/** Đường dẫn trang chi tiết của một thiết bị; như equipmentPublicPath nhưng không kéo zod vào trình duyệt. */
export function productHref(slug: string) {
  return `/equipment/${slug}`;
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
