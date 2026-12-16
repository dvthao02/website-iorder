import { redirect } from "next/navigation";

import { productsSections } from "@/components/admin/products-section-tabs";
import { requireAdminPermission } from "@/lib/admin-guard";

export const dynamic = "force-dynamic";

// Website iOrder.vn › Trang website › Sản phẩm: mục trên thanh bên trỏ về đây rồi mở thẳng tab đầu tiên người này xem được
// (Phần mềm iOrder | Giải pháp | Thiết bị | Nhóm thiết bị, xem products-section-tabs.tsx). Liên kết cũ ?tab=settings mở Nhóm thiết bị.
export default async function ProductsHubPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  const administrator = await requireAdminPermission(["offerings.view", "equipment.view"]);
  const sections = productsSections(administrator);
  const groups = sections.find((section) => section.value === "groups");
  if ((await searchParams).tab === "settings" && groups) redirect(groups.href);
  redirect(sections[0]?.href ?? "/admin/forbidden");
}
