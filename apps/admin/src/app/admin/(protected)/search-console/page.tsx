import { requireAdminPermission } from "@/lib/admin-guard";
import { SearchConsoleSettings } from "@/components/admin/search-console-settings";
import { SettingsDetailPage } from "@/components/admin/settings-detail-page";

export const dynamic = "force-dynamic";

export default async function SearchConsoleSettingsPage() {
  await requireAdminPermission("settings.view");
  return <SettingsDetailPage bare ownHeading description="Đăng nhập Google một lần: CMS tự xác minh website, thêm vào Search Console, gửi sơ đồ trang và đọc khách gõ gì trên Google để tìm website." title="Google Search Console">
    <SearchConsoleSettings />
  </SettingsDetailPage>;
}
