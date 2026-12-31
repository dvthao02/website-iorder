import { notFound } from "next/navigation";

import { SmartQrEditor } from "@/components/admin/smart-qr-editor";
import { requireAdminPermission } from "@/lib/admin-guard";
import { getSmartQr } from "@/lib/backend";

export const dynamic = "force-dynamic";

export default async function SmartQrDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPermission("smart_qr.view");
  const code = await getSmartQr((await params).id);
  if (!code) notFound();
  return <main className="admin-editor-detail-page"><SmartQrEditor code={code} key={code.id} /></main>;
}
