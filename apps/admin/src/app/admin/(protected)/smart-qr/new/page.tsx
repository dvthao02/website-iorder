import { SmartQrEditor } from "@/components/admin/smart-qr-editor";
import { requireAdminPermission } from "@/lib/admin-guard";

export const dynamic = "force-dynamic";

export default async function NewSmartQrPage() {
  await requireAdminPermission("smart_qr.create");
  return <main className="admin-editor-detail-page"><SmartQrEditor /></main>;
}
