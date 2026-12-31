import { SmartQrManager } from "@/components/admin/smart-qr-manager";
import { AdminPage } from "@/components/admin/ui/admin-page";
import { requireAdminPermission } from "@/lib/admin-guard";
import { getSmartQrs } from "@/lib/backend";

export const dynamic = "force-dynamic";

export default async function SmartQrPage() {
  await requireAdminPermission("smart_qr.view");
  return <AdminPage variant="flush"><SmartQrManager codes={await getSmartQrs()} /></AdminPage>;
}
