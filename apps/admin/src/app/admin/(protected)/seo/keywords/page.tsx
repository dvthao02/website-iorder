import { requireAdminPermission } from "@/lib/admin-guard";
import { SeoKeywordsManager } from "@/components/admin/seo-keywords-manager";
import { getSeoKeywordSuggestions } from "@/lib/backend";

export const dynamic = "force-dynamic";

export default async function SeoKeywordsPage() {
  await requireAdminPermission(["offerings.view", "equipment.view"]);
  const data = await getSeoKeywordSuggestions();
  return <SeoKeywordsManager candidates={data?.candidates} coverage={data?.coverage} initialRows={data?.items ?? []} targets={data?.targets ?? []} targetsVersion={data?.targetsVersion ?? 0} />;
}
