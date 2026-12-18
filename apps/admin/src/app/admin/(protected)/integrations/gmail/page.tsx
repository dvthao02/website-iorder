import { GmailSettings } from "@/components/admin/gmail-settings";
import { SettingsDetailPage } from "@/components/admin/settings-detail-page";
import { requireSuperAdmin } from "@/lib/admin-guard";

export const dynamic = "force-dynamic";

export default async function GmailNotificationsPage() {
  await requireSuperAdmin();
  return <SettingsDetailPage bare description="Kết nối Gmail của bạn để CMS gửi thư báo mỗi khi có liên hệ mới từ website, kèm danh sách địa chỉ nhận bản sao (CC), và mã khách Google mà kết nối cần. Chỉ Super Admin." title="Gmail báo liên hệ">
    <GmailSettings />
  </SettingsDetailPage>;
}
