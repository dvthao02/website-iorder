import { AdminPage } from "@/components/admin/ui/admin-page";
import { requireAdminPermission } from "@/lib/admin-guard";
import { PagesManager, type StaticPageType } from "@/components/admin/pages-manager";
import { ensureBranchSites, getAdminPagesPage } from "@/lib/backend";
import { redirect } from "next/navigation";
import { isBranchSiteId } from "@iorder/shared/server/shared/branch-site-paths";

export const dynamic = "force-dynamic";

// Tab của màn "Trang website" → bộ lọc `kind` của Backend. "Tất cả" = mọi trang trừ Trang chủ (Trang chủ có mục riêng).
// ?type=<mã nhánh> (vd. ev) là danh sách trang riêng của website nhánh đó.
const kindOfType = { all: "static", standard: "standard", listing: "listing", custom: "custom" } as const;
const kindOf = (type: StaticPageType) => isBranchSiteId(type) ? type : kindOfType[type];

export default async function PagesManagerPage({ searchParams }: { searchParams: Promise<{ page?: string; pageSize?: string; query?: string; status?: string; sort?: string; dir?: string; type?: string }> }) {
  await requireAdminPermission("pages.view");
  await ensureBranchSites();
  const params = await searchParams;
  if (isBranchSiteId(params.type)) {
    const keep = new URLSearchParams(Object.entries({ page: params.page, pageSize: params.pageSize, query: params.query, status: params.status, sort: params.sort, dir: params.dir }).filter((entry): entry is [string, string] => Boolean(entry[1])));
    redirect(`/admin/branch-sites/${params.type}?tab=pages${keep.size ? `&${keep}` : ""}`);
  }
  const type: StaticPageType = params.type === "standard" || params.type === "listing" || params.type === "custom" || isBranchSiteId(params.type) ? params.type : "all";
  // Chỉ lấy tham số của danh sách: địa chỉ có thêm tham số khác (from, utm…) không được làm hỏng màn.
  const listParams = { page: params.page, pageSize: params.pageSize, query: params.query, status: params.status, sort: params.sort, dir: params.dir };
  // Số trang của từng tab (không theo từ khóa/trạng thái) để người vận hành biết mỗi loại có bao nhiêu.
  const [result, ...totals] = await Promise.all([
    // Mặc định xếp theo tên (danh mục trang cố định, tìm theo tên dễ hơn theo ngày sửa).
    getAdminPagesPage({ ...listParams, sort: listParams.sort ?? "title", dir: listParams.sort ? listParams.dir : "asc", kind: kindOf(type) }),
    ...(["all", "standard", "listing", "custom"] as const).map((entry) => getAdminPagesPage({ kind: kindOfType[entry], pageSize: 5 })),
  ]);
  if (result.page > result.totalPages) {
    const next = new URLSearchParams({ page: String(result.totalPages), pageSize: String(result.pageSize) });
    if (params.query) next.set("query", params.query);
    if (params.status) next.set("status", params.status);
    if (params.sort) next.set("sort", params.sort);
    if (params.dir) next.set("dir", params.dir);
    if (type !== "all") next.set("type", type);
    redirect(`/admin/pages?${next}`);
  }
  const status = ["draft", "review", "scheduled", "published", "archived"].includes(params.status ?? "") ? params.status as "draft" | "review" | "scheduled" | "published" | "archived" : "all";
  const counts = { all: totals[0].total, standard: totals[1].total, listing: totals[2].total, custom: totals[3].total };
  return <AdminPage variant="flush"><PagesManager counts={counts} initialQuery={params.query ?? ""} initialStatus={status} initialType={type} key={`${type}:${params.query ?? ""}`} result={result} /></AdminPage>;
}
