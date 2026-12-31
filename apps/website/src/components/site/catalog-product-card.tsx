import { CatalogCard } from "@/components/site/catalog-card";
import { productCardChips, productHref, productShortLabel } from "@/lib/equipment-catalog";

type CardItem = Parameters<typeof productShortLabel>[0] & { id: string; slug: string; coverUrl: string | null; coverAlt?: string | null };

// Thẻ sản phẩm thiết bị trên lưới catalogue: nhãn công suất, tên và hai viên thông số (cấp bảo vệ, chuẩn kết nối, số súng…).
export async function CatalogProductCard({ item, Heading = "h3" }: { item: CardItem; Heading?: "h2" | "h3" }) {
  const label = productShortLabel(item);
  return <CatalogCard Heading={Heading} card={{ href: productHref(item.slug), name: item.name, label: label !== item.name ? label : null, imageUrl: item.coverUrl, imageAlt: item.coverAlt, chips: productCardChips(item) }} />;
}
