import { PanelsTopLeft } from "lucide-react";

import { hasCmsPermission, type CmsActor, type CmsPermissionCode } from "@iorder/shared/server/auth/permissions";

import { AdminButton } from "./ui/admin-button";
import { AdminPageBarActions } from "./ui/admin-page-bar";
import { AdminRouteTabs } from "./ui/admin-route-tabs";
import { getAdminSystemPageBySlug } from "@/lib/backend";
import { withEditorFrom } from "@/lib/editor-context";

// Màn Sản phẩm của website chính (cấp 3 trên thanh bên): cấp 4 là tab, mỗi tab mở thẳng danh sách (cấp 5), không qua màn chọn danh mục.
// Tab có trang trên website (/software, /solutions, /equipment) thêm nút sửa trang đó lên thanh trên cùng.
export type ProductsSection = "software" | "solution" | "equipment" | "groups";

const sections: ReadonlyArray<{ value: ProductsSection; label: string; href: string; permission: CmsPermissionCode; page?: { slug: string; path: string } }> = [
  { value: "software", label: "Phần mềm iOrder", href: "/admin/products?type=software", permission: "offerings.view", page: { slug: "listing-software", path: "/software" } },
  { value: "solution", label: "Giải pháp", href: "/admin/products?type=solution", permission: "offerings.view", page: { slug: "listing-solution", path: "/solutions" } },
  { value: "equipment", label: "Thiết bị", href: "/admin/equipment", permission: "equipment.view", page: { slug: "listing-equipment", path: "/equipment" } },
  { value: "groups", label: "Nhóm thiết bị", href: "/admin/equipment?tab=groups", permission: "equipment.view" },
];

/** Các tab người này mở được, theo thứ tự hiển thị. */
export function productsSections(actor: CmsActor) {
  return sections.filter((section) => hasCmsPermission(actor, section.permission));
}

export async function ProductsSectionTabs({ actor, value }: { actor: CmsActor; value: ProductsSection }) {
  const allowed = productsSections(actor);
  const current = allowed.find((section) => section.value === value);
  const page = current?.page && hasCmsPermission(actor, "pages.view") ? await getAdminSystemPageBySlug(current.page.slug).catch(() => null) : null;
  return <>
    <AdminRouteTabs ariaLabel="Các phần của Sản phẩm" items={allowed.map(({ value: tab, label, href }) => ({ value: tab, label, href }))} value={value} />
    {page && current?.page ? <AdminPageBarActions><AdminButton href={withEditorFrom(`/admin/pages/${page.id}`, "products")} title={`Banner, các khối và SEO của trang khách xem tại ${current.page.path}`} leadingIcon={<PanelsTopLeft aria-hidden="true" size={16} />} variant="secondary"><span className="admin-button__label">Sửa trang {current.page.path}</span></AdminButton></AdminPageBarActions> : null}
  </>;
}
