import Image from "next/image";
import { ArrowRight } from "lucide-react";
import { SiteLink as Link } from "@/components/site/site-link";
import { EquipmentImagePlaceholder } from "@/components/site/equipment-image-placeholder";
import { getT } from "@/lib/messages";

export type CatalogCardData = { href: string; name: string; label: string | null; summary?: string | null; imageUrl: string | null; imageAlt?: string | null; chips?: Array<{ text: string; title?: string }> };

// Thẻ kiểu catalogue (lưới sản phẩm website iOrder EV, kiểu "Lưới catalogue" của khối Danh sách nội dung): ảnh vuông nằm gọn trên nền nhạt,
// dưới là nhãn, tên, tóm tắt ngắn và tối đa 3 viên thông số; rê chuột thì thẻ nhô lên, ảnh phóng nhẹ, dải chữ chuyển nền xanh iOrder.
export async function CatalogCard({ card, Heading = "h3" }: { card: CatalogCardData; Heading?: "h2" | "h3" }) {
  const t = await getT();
  return <Link className="catalog-card" href={card.href}>
    <span className="catalog-card__media">{card.imageUrl ? <Image alt={card.imageAlt ?? card.name} className="catalog-card__image" height={600} sizes="(min-width: 1280px) 25vw, (min-width: 640px) 50vw, 50vw" src={card.imageUrl} width={600} /> : <EquipmentImagePlaceholder label={t("common.noImage")} />}</span>
    <span className="catalog-card__body">
      {card.label ? <span className="catalog-card__label">{card.label}</span> : null}
      <Heading className="catalog-card__name">{card.name}</Heading>
      {card.summary ? <span className="catalog-card__summary">{card.summary}</span> : null}
      {card.chips?.length ? <span className="catalog-card__chips">{card.chips.slice(0, 3).map((chip) => <span className="catalog-card__chip" key={chip.text} title={chip.title}>{chip.text}</span>)}</span> : null}
      <span className="catalog-card__more">{t("evProducts.viewDetail")}<ArrowRight aria-hidden="true" size={16} /></span>
    </span>
  </Link>;
}
