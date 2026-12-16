import type { ReactNode } from "react";

import { FooterSettingsManager } from "@/components/admin/footer-settings-manager";
import { NavigationEditor } from "@/components/admin/navigation-editor";
import { RedirectsManager } from "@/components/admin/redirects-manager";
import { SiteHubTabs, hubTab } from "@/components/admin/site-hub";
import { AdminPage } from "@/components/admin/ui/admin-page";
import { AdminPageBarHelp } from "@/components/admin/ui/admin-page-bar";
import { requireAdminPermission } from "@/lib/admin-guard";
import { getAllAdminNavigation, getExternalLinks, getFooterConfig, getFooterConfigVersion, getPublishedNavigationTargets, getPublishingConfig, getRedirects, getSiteProfile } from "@/lib/backend";
import { hasAnyCmsPermission, type CmsPermissionCode } from "@iorder/shared/server/auth/permissions";
import { navigationLocationSchema } from "@iorder/shared/server/navigation/navigation.contract";

export const dynamic = "force-dynamic";

const navigationHubHref = "/admin/website/navigation";

const tabs: ReadonlyArray<{ value: "header" | "footer" | "redirects"; label: string; permission: CmsPermissionCode[]; help: string }> = [
  { value: "header", label: "Header", permission: ["navigation.view"], help: "Thanh trên cùng của mọi trang website chính: menu đầu trang và nút tư vấn bên phải. Logo lấy từ Cài đặt website › Thông tin website. Menu chỉ đổi trên website sau khi bấm Lưu." },
  { value: "footer", label: "Footer", permission: ["settings.view", "navigation.view"], help: "Cuối mọi trang website chính: cột giới thiệu, menu chân trang, dải thông tin và dòng bản quyền. Thay đổi chỉ áp dụng sau khi bấm Lưu." },
  { value: "redirects", label: "Chuyển hướng URL", permission: ["redirects.view"], help: "Đường dẫn cũ chuyển sang đường dẫn mới (301/302), dùng chung cho cả tên miền, gồm cả website nhánh." },
];

// Website iOrder.vn › Giao diện & điều hướng: một mục trên thanh bên, cấp 4 là tab Header | Footer | Chuyển hướng URL. Menu của website
// nhánh (iOrder EV) sửa ở màn của nhánh, không hiện ở đây. Đường dẫn cũ /admin/menu, /admin/footer, /admin/redirects chuyển về tab tương ứng.
export default async function WebsiteNavigationPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[]; location?: string | string[] }> }) {
  const administrator = await requireAdminPermission(["navigation.view", "settings.view", "redirects.view"]);
  const params = await searchParams;
  const allowed = tabs.filter((tab) => hasAnyCmsPermission(administrator, tab.permission));
  const tab = hubTab(allowed, params.tab);
  const current = allowed.find((entry) => entry.value === tab) ?? allowed[0];
  const canMenu = hasAnyCmsPermission(administrator, ["navigation.view"]);
  const canFooter = hasAnyCmsPermission(administrator, ["settings.view"]);
  const location = navigationLocationSchema.safeParse(Array.isArray(params.location) ? params.location[0] : params.location);

  let body: ReactNode = null;
  if (tab === "header") {
    const [menus, targets] = await Promise.all([getAllAdminNavigation(), getPublishedNavigationTargets()]);
    body = <NavigationEditor headingLevel={1} initialLocation={location.success ? location.data : undefined} locations={["header", "header_cta"]} menus={menus} targets={targets} title="Header" />;
  } else if (tab === "footer") {
    const [menus, targets, footer] = await Promise.all([
      canMenu ? getAllAdminNavigation() : Promise.resolve(null),
      canMenu ? getPublishedNavigationTargets() : Promise.resolve([]),
      canFooter ? Promise.all([getFooterConfig(), getFooterConfigVersion(), getSiteProfile(), getExternalLinks(), getPublishingConfig()]) : Promise.resolve(null),
    ]);
    body = <>
      <h1 className="sr-only">Footer</h1>
      {footer ? <FooterSettingsManager initial={footer[0]} initialVersion={footer[1]} links={footer[3]} navigation={menus?.footer.items ?? []} profile={footer[2]} seoDescription={footer[4].defaultDescription} /> : null}
      {menus ? <section id="footer-menu" className="scroll-mt-4"><NavigationEditor headingLevel={2} locations={["footer"]} menus={menus} showPreview={!footer} targets={targets} title="Menu chân trang" /></section> : null}
    </>;
  } else {
    body = <RedirectsManager initialRedirects={await getRedirects()} />;
  }
  // Tab Chuyển hướng là một màn danh sách: bảng tràn khít như các danh sách khác.
  return <AdminPage variant={tab === "redirects" ? "flush" : "padded"}>
    <AdminPageBarHelp>{current.help}</AdminPageBarHelp>
    <SiteHubTabs basePath={navigationHubHref} label="Các phần của Giao diện & điều hướng" tabs={allowed} value={tab} />
    {body}
  </AdminPage>;
}
