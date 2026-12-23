import type { ReactNode } from "react";

type SpecGroup = { title: string; items: Array<{ label: string; value: string }> };

/**
 * Bảng thông số của trang chi tiết thiết bị: một khung liền cho mọi nhóm, tên nhóm ở cột trái, thông số ở cột phải.
 * Nhóm cách nhau bằng đường kẻ nên nhóm chỉ có một dòng không để lại thẻ trống hay ô hụt trong lưới.
 */
export function EquipmentSpecTable({ freeTextLabel, groups }: { freeTextLabel: (group: string) => ReactNode; groups: SpecGroup[] }) {
  return <div className="overflow-hidden rounded-card border border-line bg-white shadow-card">{groups.map((group, index) => <section className="grid border-t border-line first:border-t-0 md:grid-cols-[minmax(0,1fr)_minmax(0,3fr)]" data-builder-field={`specGroup:${index}`} key={index}>
    <h3 className="m-0 min-w-0 border-b border-line bg-surface-tinted px-5 py-3 text-base font-bold text-ink md:border-r md:border-b-0 md:px-7 md:py-4">{group.title}</h3>
    <dl className="m-0 min-w-0 divide-y divide-line px-5 md:px-7">{group.items.map((spec, i) => {
      // Dòng nhập từ văn bản tự do ("Thông tin 1"…): không có tên thật nên giá trị chiếm cả hàng.
      const importedFreeText = /^Thông tin \d+$/.test(spec.label);
      return <div className={`grid gap-1 py-3 md:py-4 ${importedFreeText ? "grid-cols-1" : "sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-4"}`} data-builder-field={`spec:${index}:${i}`} key={i}><dt className={importedFreeText ? "sr-only" : "text-muted"}>{importedFreeText ? freeTextLabel(group.title) : spec.label}</dt><dd className="m-0 font-medium whitespace-pre-line text-ink">{spec.value}</dd></div>;
    })}</dl>
  </section>)}</div>;
}
