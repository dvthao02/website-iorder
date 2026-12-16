import { requireAdminPermission } from "@/lib/admin-guard";
import { SettingsDetailPage } from "@/components/admin/settings-detail-page";
import { TranslationsManager } from "@/components/admin/translations-manager";
import { getTranslationOverview } from "@/lib/backend";

export const dynamic = "force-dynamic";

export default async function TranslationsPage() {
  await requireAdminPermission("settings.view");
  return <SettingsDetailPage
    bare
    description="Dịch nội dung website sang ngôn ngữ khác mà không đổi đường dẫn: xuất file (tất cả hoặc chỉ câu chưa dịch), điền bản dịch, nhập lại. Câu nào chưa dịch vẫn hiện tiếng Việt; nút chọn ngôn ngữ chỉ hiện trên website khi ngôn ngữ đó đã có bản dịch."
    eyebrow="Cài đặt"
    title="Đa ngôn ngữ"
  ><TranslationsManager overview={await getTranslationOverview()} /></SettingsDetailPage>;
}
