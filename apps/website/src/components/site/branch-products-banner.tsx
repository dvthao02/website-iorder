import { ChevronDown, ChevronRight, House, Zap, type LucideIcon } from "lucide-react";
import { branchProductsPath, type BranchSite, type BranchSiteId } from "@iorder/shared/server/shared/branch-site-paths";
import { SiteLink as Link } from "@/components/site/site-link";
import { branchCategoryHref, productHref, productShortLabel, type CatalogCategory } from "@/lib/branch-catalog";
import { getT } from "@/lib/messages";

type BannerProduct = Parameters<typeof productShortLabel>[0];
export type BranchCrumb = { name: string; href?: string };

// Hình trang trí mờ ở góc dải đầu trang sản phẩm, riêng từng nhánh (nhánh chưa khai báo thì không có).
const bannerIcons: Partial<Record<BranchSiteId, LucideIcon>> = { ev: Zap };

// Phần đầu trang sản phẩm của website nhánh: dải nền xanh biển nhạt có tên thương hiệu lớn và tiêu đề nhỏ viết hoa, thanh danh mục nổi đè
// lên mép dưới (rê chuột vào danh mục hiện danh sách sản phẩm của nó theo công suất), rồi dải "đường dẫn" dạng viên thuốc.
// heading: "h1" ở trang danh sách; trang chi tiết dùng "p" vì tiêu đề trang là tên sản phẩm. stats: vài con số ngắn (số sản phẩm, số danh mục) bên phải dải.
export async function BranchProductsBanner<Item extends BannerProduct & { slug: string }>({ activeCategory = null, brand, categories, crumbs, heading = "h1", site, stats = [], title }: { activeCategory?: string | null; brand: string; site: BranchSite; categories: Array<CatalogCategory<Item>>; crumbs: BranchCrumb[]; heading?: "h1" | "p"; stats?: string[]; title: string }) {
  const t = await getT();
  const Title = heading;
  const Icon = bannerIcons[site.id];
  return <>
    <section className="ev-banner">
      {Icon ? <Icon aria-hidden="true" className="ev-banner__bolt" strokeWidth={1.2} /> : null}
      <div className="site-container ev-banner__inner">
        <p className="ev-banner__brand">{brand}</p>
        <Title className="ev-banner__title">{title}</Title>
        {stats.length ? <ul className="ev-banner__stats">{stats.map((stat) => <li key={stat}>{stat}</li>)}</ul> : null}
      </div>
    </section>
    {categories.length ? <nav aria-label={t("evProducts.categories")} className="site-container ev-catnav">
      <ul className="ev-catnav__list">
        <li className="ev-catnav__item"><Link aria-current={activeCategory === null ? "page" : undefined} className="ev-catnav__link" href={branchProductsPath(site)}>{t("evProducts.all")}</Link></li>
        {categories.map((category) => <li className="ev-catnav__item" key={category.slug}>
          <Link aria-current={activeCategory === category.slug ? "page" : undefined} className="ev-catnav__link" href={branchCategoryHref(site, category.slug)}>{category.name}{category.items.length > 1 ? <ChevronDown aria-hidden="true" className="ev-catnav__caret" size={16} /> : null}</Link>
          {category.items.length > 1 ? <ul className="ev-catnav__sub">{category.items.map((item) => <li key={item.slug}><Link className="ev-catnav__sublink" href={productHref(item.slug)}>{productShortLabel(item)}</Link></li>)}</ul> : null}
        </li>)}
      </ul>
    </nav> : null}
    <div className="site-container ev-crumbs">
      <nav aria-label={t("article.breadcrumb")}>
        <ol className="ev-crumbs__list">
          <li><Link aria-label={brand} className="ev-crumbs__home" href={site.path}><House aria-hidden="true" size={16} /></Link></li>
          {crumbs.map((crumb, index) => <li className="ev-crumbs__item" key={`${index}-${crumb.name}`}>
            <ChevronRight aria-hidden="true" size={14} />
            {crumb.href && index < crumbs.length - 1 ? <Link href={crumb.href}>{crumb.name}</Link> : <span aria-current="page">{crumb.name}</span>}
          </li>)}
        </ol>
      </nav>
    </div>
  </>;
}
