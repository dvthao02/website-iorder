import { redirect } from "next/navigation";
import { branchOfMenuLocation } from "@iorder/shared/server/shared/branch-site-paths";
import { branchAdminHref } from "@/lib/branch-admin";
import { ensureBranchSites } from "@/lib/backend";

export const dynamic = "force-dynamic";

// Đường dẫn cũ: menu website chính nằm ở Giao diện & điều hướng (tab Header: đầu trang, nút tư vấn; tab Footer: menu chân trang),
// menu riêng của website nhánh (vd. iOrder EV) nằm ở màn của nhánh (tab Giao diện & điều hướng).
export default async function MenuPage({ searchParams }: { searchParams: Promise<{ location?: string | string[] }> }) {
  await ensureBranchSites();
  const raw = (await searchParams).location;
  const location = Array.isArray(raw) ? raw[0] : raw;
  const branch = location ? branchOfMenuLocation(location) : undefined;
  if (branch) redirect(`${branchAdminHref(branch.site, "appearance")}&location=${location}`);
  if (location === "footer") redirect("/admin/website/navigation?tab=footer#footer-menu");
  redirect(location === "header_cta" ? "/admin/website/navigation?location=header_cta" : "/admin/website/navigation");
}
