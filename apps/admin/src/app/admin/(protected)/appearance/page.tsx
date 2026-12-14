import { AdminPage } from "@/components/admin/ui/admin-page";
import { AdminThemeSettings } from "@/components/admin/admin-theme-settings";
import { SidebarSettings } from "@/components/admin/sidebar-settings";

export default function CmsAppearancePage() {
  return <AdminPage><AdminThemeSettings /><SidebarSettings /></AdminPage>;
}
