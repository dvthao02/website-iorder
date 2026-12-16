import { requireAdminPermission } from "@/lib/admin-guard";
import { BacklinksManager } from "@/components/admin/backlinks-manager";
import { getBacklinks } from "@/lib/backend";

export const dynamic = "force-dynamic";

export default async function BacklinksPage() {
  await requireAdminPermission("settings.view");
  return <BacklinksManager initialItems={(await getBacklinks()) ?? []} />;
}
