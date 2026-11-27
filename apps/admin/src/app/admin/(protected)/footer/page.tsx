import { FooterSettingsManager } from "@/components/admin/footer-settings-manager";
import { requireAdminPermission } from "@/lib/admin-guard";
import { getAdminNavigation, getExternalLinks, getFooterConfig, getFooterConfigVersion, getPublishingConfig, getSiteProfile } from "@/lib/backend";

export const dynamic = "force-dynamic";

export default async function FooterSettingsPage() {
  await requireAdminPermission("settings.view");
  const [config, version, profile, links, footerMenu, publishing] = await Promise.all([
    getFooterConfig(), getFooterConfigVersion(), getSiteProfile(), getExternalLinks(), getAdminNavigation("footer"), getPublishingConfig(),
  ]);
  return <FooterSettingsManager initial={config} initialVersion={version} links={links} navigation={footerMenu.items} profile={profile} seoDescription={publishing.defaultDescription} />;
}
