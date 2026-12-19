import { PackageSearch, Phone } from "lucide-react";
import type { Metadata, ResolvingMetadata } from "next";
import { notFound } from "next/navigation";
import { branchProductsPageSlug, branchProductsPath, type BranchSite, type BranchSiteId } from "@iorder/shared/server/shared/branch-site-paths";
import { suggestPageSeoDescription } from "@iorder/shared/server/shared/seo";
import { BranchProductCard } from "@/components/site/branch-product-card";
import { BranchProductsBanner } from "@/components/site/branch-products-banner";
import { JsonLd } from "@/components/site/json-ld";
import { PageBlockRenderer } from "@/components/site/page-block-renderer";
import { getBranchSiteFrame, getEquipment, getPublishedPage, getPublishingConfig } from "@/lib/backend";
import { branchCategoryHref, branchProducts, catalogCategories, productPowerValue } from "@/lib/branch-catalog";
import { SiteLink as Link } from "@/components/site/site-link";
import { requireBranchSite } from "@/lib/branch-site";
import { getT } from "@/lib/messages";
import { contentMetadata } from "@/lib/page-metadata";
import { breadcrumbJsonLd } from "@/lib/structured-data";

export type BranchProductsSearchParams = Promise<{ category?: string | string[]; q?: string | string[]; sort?: string | string[] }>;
const sorts = [[null, "evProducts.sortDefault"], ["power-asc", "evProducts.sortPowerAsc"], ["power-desc", "evProducts.sortPowerDesc"]] as const;
type Sort = (typeof sorts)[number][0];
const firstParam = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)?.trim() || null;
// So khớp tìm kiếm không phân biệt dấu và hoa/thường ("tru sac" tìm được "Trụ sạc").
const fold = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase();

async function loadCatalog(site: BranchSite, searchParams: BranchProductsSearchParams) {
  if (!site.hasProducts) notFound();
  const [all, frame, page, params] = await Promise.all([getEquipment(true), getBranchSiteFrame(site.id), getPublishedPage(branchProductsPageSlug(site)), searchParams]);
  const products = branchProducts(site, all);
  const categories = catalogCategories(products);
  const categorySlug = firstParam(params.category);
  const category = categorySlug ? categories.find((entry) => entry.slug === categorySlug) ?? null : null;
  const query = firstParam(params.q)?.slice(0, 80) ?? null;
  const sortParam = firstParam(params.sort);
  const sort: Sort = sorts.find(([value]) => value === sortParam)?.[0] ?? null;
  return { products, categories, categorySlug, category, query, sort, frame, page };
}

type Product = Awaited<ReturnType<typeof loadCatalog>>["products"][number];
// Lọc theo từ khóa (không dấu, trong tên, mã, tóm tắt, danh mục và giá trị thông số) rồi sắp xếp theo công suất đọc từ nhãn ngắn
// ("60 kW", "1000 kVA"); sản phẩm không có công suất đứng cuối, còn lại giữ thứ tự CMS.
function filterAndSort(products: Product[], query: string | null, sort: Sort) {
  const needle = query ? fold(query) : null;
  const found = needle ? products.filter((item) => fold([item.name, item.modelCode ?? "", item.summary ?? "", item.groupName, ...item.specificationGroups.flatMap((group) => group.items.map((row) => row.value))].join(" ")).includes(needle)) : products;
  if (!sort) return found;
  const power = (item: Product) => productPowerValue(item) ?? (sort === "power-desc" ? -1 : Number.MAX_SAFE_INTEGER);
  return [...found].sort((a, b) => sort === "power-asc" ? power(a) - power(b) : power(b) - power(a));
}
// Địa chỉ danh sách giữ danh mục và từ khóa đang lọc, đổi cách sắp xếp.
function catalogHref(site: BranchSite, category: string | null, query: string | null, sort: Sort) {
  const params = new URLSearchParams();
  if (category) params.set("category", category);
  if (query) params.set("q", query);
  if (sort) params.set("sort", sort);
  const text = params.toString();
  const path = branchProductsPath(site);
  return text ? `${path}?${text}` : path;
}

export async function branchProductsMetadata(siteId: BranchSiteId, searchParams: BranchProductsSearchParams, parent: ResolvingMetadata): Promise<Metadata> {
  const t = await getT();
  const site = await requireBranchSite(siteId);
  const { category, categorySlug, query, frame, page } = await loadCatalog(site, searchParams);
  const listTitle = page?.seoTitle || t("evProducts.listMetaTitle", { brand: frame.brandName });
  const description = page?.seoDescription || (page ? suggestPageSeoDescription(page.blocks) : frame.description);
  // Trang danh mục có địa chỉ riêng (?category=…); kết quả tìm kiếm và danh mục không có thì không cho Google lập chỉ mục.
  const noindex = Boolean(query) || (categorySlug !== null && !category);
  return contentMetadata({
    title: category ? t("evProducts.metaTitle", { name: category.name, brand: frame.brandName }) : listTitle,
    description,
    path: category ? branchCategoryHref(site, category.slug) : branchProductsPath(site),
    canonicalUrl: category ? null : page?.canonicalUrl,
    seo: noindex ? { ...(page?.seo ?? {}), index: false } : page?.seo,
  }, parent);
}

type T = Awaited<ReturnType<typeof getT>>;
type Catalog = Awaited<ReturnType<typeof loadCatalog>>;
type Category = NonNullable<Catalog["category"]>;
type Frame = Catalog["frame"];

// Nút liên hệ khi chưa có sản phẩm: đường dẫn tự đặt ở CMS, không có thì gọi hotline (đủ 8 số).
function contactAction(frame: Frame) {
  const phone = frame.hotline?.replace(/[^\d+]/g, "") ?? "";
  const isPhone = !frame.ctaUrl && phone.length >= 8;
  return { href: frame.ctaUrl ?? (isPhone ? `tel:${phone}` : null), isPhone };
}

function breadcrumbData(siteUrl: string | null | undefined, site: BranchSite, frame: Frame, listTitle: string, category: Category | null, t: T) {
  if (!siteUrl) return null;
  const productsPath = branchProductsPath(site);
  return <JsonLd data={[breadcrumbJsonLd(siteUrl, [{ name: t("crumb.home"), path: "/" }, { name: frame.brandName, path: site.path }, { name: listTitle, path: productsPath }, ...(category ? [{ name: category.name, path: branchCategoryHref(site, category.slug) }] : [])])]} />;
}

function productCrumbs(site: BranchSite, listTitle: string, category: Category | null, query: string | null, t: T) {
  return [{ name: listTitle, href: branchProductsPath(site) }, ...(category ? [{ name: category.name, href: branchCategoryHref(site, category.slug) }] : []), ...(query ? [{ name: t("evProducts.searchTitle", { query }) }] : [])];
}

// Thanh công cụ: số sản phẩm đang hiện, sắp xếp theo công suất (liên kết thường, giữ danh mục và từ khóa đang lọc).
function catalogToolbar(count: number, query: string | null, sort: Sort, sortHref: (value: Sort) => string, t: T) {
  return <div className="ev-toolbar">
    {count || query ? <p className="ev-products__count">{t("evProducts.count", { count })}</p> : <span />}
    {count > 1 ? <nav aria-label={t("evProducts.sortLabel")} className="ev-toolbar__sort"><span className="ev-toolbar__label">{t("evProducts.sortLabel")}</span>{sorts.map(([value, key]) => <Link aria-current={sort === value ? "true" : undefined} className="ev-toolbar__option" href={sortHref(value)} key={key} rel="nofollow" scroll={false}>{t(key)}</Link>)}</nav> : null}
  </div>;
}

// Luôn có bước tiếp theo: đang tìm/lọc thì về cả danh mục; chưa có sản phẩm thì liên hệ tư vấn hoặc quay về iOrder.
function emptyActions(filtering: boolean, productsPath: string, frame: Frame, t: T) {
  const contact = contactAction(frame);
  const primary = filtering
    ? <Link className="button button--primary" href={productsPath}>{t("evProducts.viewAll")}</Link>
    : contact.href ? <Link className="button button--primary" href={contact.href}>{contact.isPhone ? <Phone aria-hidden="true" size={18} /> : null}{t("evProducts.contactCta")}</Link> : null;
  return <div className="ev-products__empty-actions">
    {primary}
    {filtering ? null : <Link className="button button--secondary" href={frame.backUrl}>{frame.backLabel}</Link>}
  </div>;
}

function emptyCatalog(query: string | null, filtering: boolean, productsPath: string, frame: Frame, t: T) {
  return <section aria-labelledby="ev-empty-title" className="ev-products__empty">
    <PackageSearch aria-hidden="true" className="ev-products__empty-icon" size={40} strokeWidth={1.5} />
    <h2 id="ev-empty-title">{query ? t("evProducts.noResultsTitle") : t("evProducts.emptyTitle")}</h2>
    <p>{query ? `${t("evProducts.noResults", { query })} ${t("evProducts.noResultsHint")}` : t("evProducts.emptyHint")}</p>
    {emptyActions(filtering, productsPath, frame, t)}
  </section>;
}

function listTitles(page: Catalog["page"], category: Category | null, query: string | null, t: T) {
  const listTitle = page?.title || t("evProducts.title");
  return { listTitle, title: query ? t("evProducts.searchTitle", { query }) : category?.name ?? listTitle };
}

// Danh sách sản phẩm website nhánh (thiết bị mang tiền tố của nhánh, vd. ev-…): dải đầu trang + thanh danh mục, đường dẫn, lưới thẻ sản phẩm; lọc theo
// danh mục (?category=slug nhóm thiết bị) hoặc từ khóa (?q=… từ ô tìm trên đầu trang). Trang CMS `<tiền tố>products` (vd. `ev-products`, nếu có) cho tiêu đề, SEO
// và các khối nội dung thêm bên dưới lưới.
export async function BranchProductsPage({ searchParams, siteId }: { searchParams: BranchProductsSearchParams; siteId: BranchSiteId }) {
  const t = await getT();
  const site = await requireBranchSite(siteId);
  const productsPath = branchProductsPath(site);
  const { products, categories, categorySlug, category, query, sort, frame, page } = await loadCatalog(site, searchParams);
  if (categorySlug && !category) notFound();
  const items = filterAndSort(category ? category.items : products, query, sort);
  const sortHref = (value: Sort) => catalogHref(site, category?.slug ?? null, query, value);
  const { listTitle, title } = listTitles(page, category, query, t);
  const siteUrl = (await getPublishingConfig()).siteUrl;
  const filtering = Boolean(query || category);
  return <>
    {breadcrumbData(siteUrl, site, frame, listTitle, category, t)}
    {/* Danh mục còn trống thì không khoe “0 sản phẩm · 0 danh mục”: các con số chỉ hiện khi có gì để đếm. */}
    <BranchProductsBanner activeCategory={category?.slug ?? null} brand={frame.brandName} categories={categories} crumbs={productCrumbs(site, listTitle, category, query, t)} site={site} stats={products.length ? [t("evProducts.count", { count: products.length }), t("evProducts.categoryCount", { count: categories.length })] : []} title={title} />
    <main className="ev-products" id="noi-dung">
      <div className="site-container">
        {catalogToolbar(items.length, query, sort, sortHref, t)}
        {items.length ? <div className="catalog-grid">{items.map((item) => <BranchProductCard item={item} key={item.id} Heading="h2" />)}</div> : emptyCatalog(query, filtering, productsPath, frame, t)}
      </div>
      {page && !filtering ? <PageBlockRenderer blocks={page.blocks} contact={{ hotline: frame.hotline, email: frame.email }} site={siteId} /> : null}
    </main>
  </>;
}
