import type { Metadata, ResolvingMetadata } from "next";
import { notFound } from "next/navigation";
import { Phone } from "lucide-react";
import { branchPageSlug, branchProductsPageSlug, branchProductsPath, type BranchSite, type BranchSiteId } from "@iorder/shared/server/shared/branch-site-paths";
import { ContentJsonLd } from "@/components/site/content-json-ld";
import { EquipmentInquiry } from "@/components/site/equipment-inquiry";
import { BranchProductCard } from "@/components/site/branch-product-card";
import { BranchProductGallery } from "@/components/site/branch-product-gallery";
import { BranchProductsBanner } from "@/components/site/branch-products-banner";
import { PageBlockRenderer } from "@/components/site/page-block-renderer";
import { loadBlockImages } from "@/components/site/section-blocks";
import { getBranchSiteFrame, getEquipment, getPublishedPage, getPublishingConfig } from "@/lib/backend";
import { equipmentPriceText } from "@/lib/equipment-price";
import { branchCategoryHref, branchProducts, catalogCategories, productHref, productKeySpecs } from "@/lib/branch-catalog";
import { requireBranchSite } from "@/lib/branch-site";
import { getT } from "@/lib/messages";
import { contentMetadata } from "@/lib/page-metadata";
import { breadcrumbJsonLd, faqItemsOfBlocks, productJsonLd } from "@/lib/structured-data";

// /ev/products/<phần sau tiền tố> ứng với thiết bị slug `<tiền tố><phần đó>` (vd. ev-tru-sac-60kw).
async function findProduct(site: BranchSite, segment: string) {
  if (!site.hasProducts) notFound();
  const products = branchProducts(site, await getEquipment(true));
  return { products, item: products.find((row) => row.slug === branchPageSlug(site, segment)) };
}

export async function branchProductMetadata(siteId: BranchSiteId, slug: string, parent: ResolvingMetadata): Promise<Metadata> {
  const [{ item }, frame, t] = await Promise.all([findProduct(await requireBranchSite(siteId), slug), getBranchSiteFrame(siteId), getT()]);
  if (!item) return { title: t("equipment.notFoundTitle") };
  return contentMetadata({ title: item.seoTitle || t("evProducts.metaTitle", { name: item.name, brand: frame.brandName }), description: item.seoDescription || item.summary, path: productHref(item.slug), canonicalUrl: item.canonicalUrl, seo: item.seo, image: item.coverUrl ? { url: item.coverUrl, alt: item.coverAlt } : null }, parent);
}

// Chi tiết sản phẩm website nhánh: dải đầu trang + thanh danh mục và đường dẫn; ảnh lớn có hàng ảnh nhỏ (ảnh bìa + Ảnh trượt thêm) bên trái,
// bên phải tên, tóm tắt, các dòng thông số chính, giá và nút Yêu cầu tư vấn/Gọi hotline của nhánh; tiếp theo bảng thông số đầy đủ theo nhóm,
// các khối nội dung của thiết bị (Mô tả sản phẩm) và Sản phẩm khác (ưu tiên cùng danh mục, tối đa 4).
export async function BranchProductPage({ siteId, slug }: { siteId: BranchSiteId; slug: string }) {
  const site = await requireBranchSite(siteId);
  const productsPath = branchProductsPath(site);
  const [{ products, item }, frame, t, listPage, config] = await Promise.all([findProduct(site, slug), getBranchSiteFrame(siteId), getT(), getPublishedPage(branchProductsPageSlug(site)), getPublishingConfig()]);
  if (!item) notFound();
  const path = productHref(item.slug);
  const listTitle = listPage?.title || t("evProducts.title");
  const others = [...products.filter((row) => row.id !== item.id && row.groupName === item.groupName), ...products.filter((row) => row.id !== item.id && row.groupName !== item.groupName)].slice(0, 4);
  const images = await productImages(item);
  const groupHref = branchCategoryHref(site, item.groupSlug);
  const siteUrl = config.siteUrl;
  // Thanh mục trong trang (dính dưới đầu trang khi cuộn): chỉ các phần trang này có.
  const sections = [...(item.specificationGroups.length ? [{ id: "thong-so", label: t("evProducts.specs") }] : []), ...(item.blocks?.length ? [{ id: "mo-ta", label: t("evProducts.description") }] : []), ...(others.length ? [{ id: "san-pham-khac", label: t("evProducts.others") }] : [])];
  return <>
    {siteUrl ? <ContentJsonLd seo={item.seo} title={item.name} description={item.seoDescription || item.summary} path={path} faq={faqItemsOfBlocks(item.blocks ?? [])} defaults={[productJsonLd(siteUrl, { name: item.name, description: item.seoDescription || item.summary, path, imagePath: item.coverUrl ?? null, sku: item.modelCode, priceVnd: item.priceVnd, availability: item.availability, brand: item.brand, category: item.groupName, specs: item.specificationGroups.flatMap((group) => group.items) }), breadcrumbJsonLd(siteUrl, [{ name: t("crumb.home"), path: "/" }, { name: frame.brandName, path: site.path }, { name: listTitle, path: productsPath }, { name: item.groupName, path: groupHref }, { name: item.name, path }])]} /> : null}
    <BranchProductsBanner activeCategory={item.groupSlug} brand={frame.brandName} categories={catalogCategories(products)} crumbs={[{ name: listTitle, href: productsPath }, { name: item.groupName, href: groupHref }, { name: item.name }]} heading="p" site={site} title={item.groupName} />
    <main className="ev-products" id="noi-dung">
      <section className="site-container ev-product">
        <BranchProductGallery images={images} />
        <BranchProductInfo hotline={frame.hotline} item={item} />
      </section>
      {productBody({ contact: { hotline: frame.hotline, email: frame.email }, item, others, sections, siteId, t })}
    </main>
  </>;
}

type Product = NonNullable<Awaited<ReturnType<typeof findProduct>>["item"]>;

// Ảnh của sản phẩm: ảnh bìa rồi các ảnh trượt thêm (bỏ tệp không phải ảnh).
async function productImages(item: Product) {
  const extraImages = await loadBlockImages(item.pageLayout?.hero?.extraMediaIds ?? []);
  const images = [...(item.coverUrl ? [{ url: item.coverUrl, alt: item.coverAlt ?? item.name }] : []), ...extraImages.map((media) => ({ url: media.url, alt: media.altText ?? item.name }))];
  return images;
}

type ProductTranslate = Awaited<ReturnType<typeof getT>>;
type ProductSection = { id: string; label: string };
type ProductBodyProps = { contact: { hotline: string | null; email: string | null }; item: Product; others: Product[]; sections: ProductSection[]; siteId: BranchSiteId; t: ProductTranslate };

// Phần dưới ảnh: thanh mục trong trang, bảng thông số, các khối Mô tả sản phẩm và Sản phẩm khác (phần nào không có thì bỏ).
function productBody({ contact, item, others, sections, siteId, t }: ProductBodyProps) {
  return <>
    {sections.length > 1 ? <nav aria-label={t("evProducts.sections")} className="ev-section-nav"><div className="site-container ev-section-nav__inner">{sections.map((section) => <a className="ev-section-nav__link" href={`#${section.id}`} key={section.id}>{section.label}</a>)}</div></nav> : null}
    {item.specificationGroups.length ? <section className="site-container ev-section" id="thong-so">
      <h2 className="ev-section__title">{t("evProducts.specs")}</h2>
      <BranchSpecTables groups={item.specificationGroups} />
    </section> : null}
    {item.blocks?.length ? <>
      <div className="site-container ev-section ev-section--flush" id="mo-ta"><h2 className="ev-section__title">{t("evProducts.description")}</h2></div>
      <PageBlockRenderer blocks={item.blocks} contact={contact} site={siteId} />
    </> : null}
    {others.length ? <section className="site-container ev-section" id="san-pham-khac">
      <h2 className="ev-section__title">{t("evProducts.others")}</h2>
      <div className="catalog-grid">{others.map((other) => <BranchProductCard item={other} key={other.id} />)}</div>
    </section> : null}
  </>;
}

// Cột thông tin cạnh ảnh: nhóm, tên, mã, tóm tắt, tối đa 6 dòng thông số chính, giá, nút Yêu cầu tư vấn (lead thiết bị) và gọi hotline của nhánh.
async function BranchProductInfo({ item, hotline }: { item: Product; hotline: string | null }) {
  const t = await getT();
  const keySpecs = productKeySpecs(item, 6);
  const inquiry = { slug: item.slug, name: item.name, modelCode: item.modelCode ?? null };
  return <div className="ev-product__info">
      <p className="ev-product__group">{item.groupName}</p>
      <h1 className="ev-product__title">{item.name}</h1>
      {item.modelCode ? <p className="ev-product__model">{t("equipment.modelCode")} <strong>{item.modelCode}</strong></p> : null}
      {item.summary ? <p className="ev-product__summary">{item.summary}</p> : null}
      {keySpecs.length ? <dl className="ev-product__specs">{keySpecs.map((spec, index) => <div className="ev-product__spec" key={index}><dt>{spec.label}</dt><dd>{spec.value}</dd></div>)}</dl> : null}
      <p className="ev-product__price">{equipmentPriceText(item.priceVnd, t)}</p>
      <div className="ev-product__actions">
        <EquipmentInquiry equipment={inquiry} hotline={hotline} label={t("evProducts.inquiry")} />
        {hotline ? <a className="button button--secondary" href={`tel:${hotline.replace(/[^\d+]/g, "")}`}><Phone aria-hidden="true" size={18} />{t("evProducts.call", { hotline: hotline })}</a> : null}
      </div>
    </div>;
}

// Bảng thông số đầy đủ, mỗi nhóm một bảng (dòng chữ tự do nhập từ Excel trải cả hai cột).
function BranchSpecTables({ groups }: { groups: Product["specificationGroups"] }) {
  return <div className="ev-spec-tables">{groups.map((group, index) => <table className="ev-spec-table" key={index}>
    <caption>{group.title}</caption>
    <tbody>{group.items.map((spec, i) => /^Thông tin \d+$/.test(spec.label)
      ? <tr key={i}><td className="whitespace-pre-line" colSpan={2}>{spec.value}</td></tr>
      : <tr key={i}><th scope="row">{spec.label}</th><td className="whitespace-pre-line">{spec.value}</td></tr>)}</tbody>
  </table>)}</div>;
}
