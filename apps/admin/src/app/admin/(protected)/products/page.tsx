import { AdminPage } from "@/components/admin/ui/admin-page";
import { requireAdminPermission } from "@/lib/admin-guard";
import { redirect } from "next/navigation";
import { outOfRangeListHref, validPageSize } from "@/lib/admin-list-url";

import { OfferingManagerList } from "@/components/admin/offering-manager-list";
import { ProductsSectionTabs } from "@/components/admin/products-section-tabs";
import { getAdminOfferingsPage } from "@/lib/backend";

export const dynamic = "force-dynamic";

type Status = "draft" | "review" | "scheduled" | "published" | "archived";
const statuses = new Set<Status>(["draft", "review", "scheduled", "published", "archived"]);
const types = ["software", "solution"] as const;

// Danh sách Phần mềm iOrder hoặc Giải pháp, là tab của màn Sản phẩm; không có ?type= thì mở Phần mềm. /admin/solutions chuyển về đây.
export default async function OfferingsPage({ searchParams }: { searchParams: Promise<{ create?: string; edit?: string; page?: string; pageSize?: string; query?: string; status?: string; type?: string; sort?: string; dir?: string }> }) {
  const administrator = await requireAdminPermission("offerings.view");
  const params = await searchParams;
  if (params.create === "1") redirect("/admin/products/new");
  if (params.edit) redirect(`/admin/products/${encodeURIComponent(params.edit)}`);
  if (!types.some((value) => value === params.type)) {
    const query = new URLSearchParams(Object.entries(params).filter((entry): entry is [string, string] => typeof entry[1] === "string" && entry[0] !== "type"));
    query.set("type", "software");
    redirect(`/admin/products?${query}`);
  }
  const status = params.status && statuses.has(params.status as Status) ? params.status as Status : undefined;
  const type = types.find((value) => value === params.type);
  const filters = { query: params.query, status, type, sort: params.sort, dir: params.dir, pageSize: validPageSize(params.pageSize) };
  const result = await getAdminOfferingsPage({ page: params.page, ...filters });
  const correctedHref = outOfRangeListHref("/admin/products", result, filters);
  if (correctedHref) redirect(correctedHref);
  const initialType = type ?? "software";
  return <AdminPage variant="flush"><ProductsSectionTabs actor={administrator} value={initialType} /><OfferingManagerList initialQuery={params.query ?? ""} initialStatus={status ?? "all"} initialType={initialType} key={`${params.query ?? ""}:${initialType}`} result={result} /></AdminPage>;
}
