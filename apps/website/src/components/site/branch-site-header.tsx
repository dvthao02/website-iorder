import { branchProductsPath, type BranchSiteId } from "@iorder/shared/server/shared/branch-site-paths";
import { getBranchNavigation, getBranchSiteFrame, getEquipment, getMediaById, getSiteLocales, getSiteProfile } from "@/lib/backend";
import { branchCategoryHref, branchProducts, catalogCategories } from "@/lib/branch-catalog";
import { getLocale } from "@/lib/locale";
import { requireBranchSite } from "@/lib/branch-site";
import { descendantsOf } from "@/lib/navigation-tree";
import { isSiteLocale, siteLocaleName, type SiteLocale } from "@iorder/shared/server/translations/locales";
import { BranchHeaderSearch } from "./branch-header-search";
import { SiteHeaderBar, type HeaderLink } from "./site-header-bar";

// Đầu trang của một website nhánh: cùng giao diện với đầu trang chính nhưng dữ liệu riêng (CMS › Website nhánh › Giao diện & điều hướng và menu đầu trang
// của nhánh): logo dẫn về trang chủ nhánh, một nút nổi bật (vd. "Yêu cầu tư vấn"), ô tìm sản phẩm (nhánh có sản phẩm) và liên kết quay về website iOrder;
// kiểu trình bày riêng của website nhánh (variant "branch").
export async function BranchSiteHeader({ siteId }: { siteId: BranchSiteId }) {
  const site = await requireBranchSite(siteId);
  const productsPath = branchProductsPath(site);
  const [frame, items, siteLocales, locale] = await Promise.all([getBranchSiteFrame(siteId), getBranchNavigation(siteId, "header"), getSiteLocales(), getLocale()]);
  const languages = siteLocales.filter(isSiteLocale).map((code: SiteLocale) => ({ code, short: code.toUpperCase(), name: siteLocaleName(code) }));
  // Chưa có logo riêng thì hiện chữ thương hiệu của nhánh. Logo iOrder nằm ở ô riêng bên trái (dẫn về website chính), không thay cho thương hiệu nhánh.
  const logo = frame.logoMediaId ? await getMediaById(frame.logoMediaId) : null;
  const parentLogoId = frame.showParentLogo ? frame.parentLogoMediaId ?? (await getSiteProfile())?.logoMediaId ?? null : null;
  const parentLogo = parentLogoId ? await getMediaById(parentLogoId) : null;
  const enabled = (items ?? []).filter((item) => item.isEnabled);
  const links: HeaderLink[] = enabled.filter((item) => item.parentKey === null).map((item) => ({
    key: item.key, label: item.label, url: item.url, target: item.target,
    children: descendantsOf(enabled, item.key).map((child) => ({ key: child.key, label: child.label, url: child.url, target: child.target, children: [] })),
  }));
  // Mục menu trỏ tới danh sách sản phẩm (/ev/products…) mở bảng ảnh danh mục sản phẩm: mục con nhập trong CMS trùng địa chỉ danh mục thì lấy ảnh của danh mục;
  // chưa nhập mục con nào thì tự liệt kê mọi danh mục. Ảnh danh mục = ảnh bìa nhóm thiết bị, chưa có thì ảnh sản phẩm đầu tiên.
  const productsIndex = links.findIndex((link) => link.url.split(/[?#]/)[0] === productsPath);
  if (site.hasProducts && productsIndex >= 0) {
    const categories = catalogCategories(branchProducts(site, await getEquipment(true)));
    const images = new Map(await Promise.all(categories.map(async (category) => {
      const cover = category.coverMediaId ? await getMediaById(category.coverMediaId) : null;
      const first = category.items.find((item) => item.coverUrl);
      const url = cover?.mimeType.startsWith("image/") ? cover.url : first?.coverUrl ?? null;
      return [branchCategoryHref(site, category.slug), url ? { url, alt: category.name } : null] as const;
    })));
    const link = links[productsIndex];
    const children = link.children.length
      ? link.children.map((child) => ({ ...child, image: images.get(child.url) ?? null }))
      : categories.map((category) => ({ key: `${site.id}-category-${category.slug}`, label: category.name, url: branchCategoryHref(site, category.slug), target: "_self" as const, children: [], image: images.get(branchCategoryHref(site, category.slug)) ?? null }));
    links[productsIndex] = { ...link, children };
  }
  const actions: HeaderLink[] = frame.ctaLabel && frame.ctaUrl ? [{ key: `${site.id}-cta`, label: frame.ctaLabel, url: frame.ctaUrl, target: "_self", children: [] }] : [];
  return <SiteHeaderBar
    actions={actions}
    backLink={{ label: frame.backLabel, url: frame.backUrl }}
    brand={frame.brandName}
    homeHref={site.path}
    languages={languages.length > 1 ? { current: locale, options: languages } : null}
    links={links}
    parentBrand={frame.showParentLogo ? { href: frame.backUrl, label: frame.backLabel, logo: parentLogo ? { url: parentLogo.url, width: parentLogo.width, height: parentLogo.height } : null } : null}
    logo={logo ? { url: logo.url, alt: logo.altText ?? frame.brandName, width: logo.width, height: logo.height } : null}
    tools={site.hasProducts ? <BranchHeaderSearch action={productsPath} /> : null}
    variant="branch"
  />;
}
