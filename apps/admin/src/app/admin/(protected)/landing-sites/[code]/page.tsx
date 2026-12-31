import { notFound } from "next/navigation";

import { LandingDomainPanel } from "@/components/admin/landing-domain-panel";
import { LandingLeadSnippet } from "@/components/admin/landing-lead-snippet";
import { LandingRedirectsPanel } from "@/components/admin/landing-redirects-panel";
import { LandingSettingsPanel } from "@/components/admin/landing-settings-panel";
import { LandingStatusBadge } from "@/components/admin/landing-sites-manager";
import { LandingSourcePanel } from "@/components/admin/landing-source-panel";
import { AdminButton } from "@/components/admin/ui/admin-button";
import { AdminPageBarActions, AdminPageBarMeta } from "@/components/admin/ui/admin-page-bar";
import { AdminPage } from "@/components/admin/ui/admin-page";
import { requireAdminPermission } from "@/lib/admin-guard";
import { getLandingSite, getLandingSites } from "@/lib/backend";

export const dynamic = "force-dynamic";

// Một landing page trong một màn: mã nguồn và tên miền là hai việc chính, phần ít dùng gập sẵn bên dưới.
export default async function LandingSitePage({ params }: { params: Promise<{ code: string }> }) {
  await requireAdminPermission("settings.view");
  const [{ code }, sites] = await Promise.all([params, getLandingSites()]);
  const summary = sites.find((site) => site.code === code);
  const site = summary && await getLandingSite(summary.id);
  if (!site) notFound();
  // Khóa theo đúng dữ liệu của từng biểu mẫu: lưu xong thì nhận giá trị mới từ máy chủ, còn việc ở phần khác không xóa chỗ đang sửa.
  return <AdminPage>
    <h1 className="sr-only">Landing page {site.name}</h1>
    <AdminPageBarMeta><LandingStatusBadge site={site} /></AdminPageBarMeta>
    {site.domain && site.domainVerified && site.isEnabled ? <AdminPageBarActions><AdminButton href={`https://${site.domain}/`} rel="noopener" target="_blank" variant="secondary">Mở {site.domain}</AdminButton></AdminPageBarActions> : null}
    <LandingSourcePanel site={site} />
    <LandingDomainPanel key={`domain-${site.domain}`} site={site} />
    <div className="admin-landing-sections">
      <LandingRedirectsPanel key={`redirects-${JSON.stringify([site.entryPaths, site.redirectRules])}`} site={site} />
      <LandingLeadSnippet name={site.name} />
      <LandingSettingsPanel key={`settings-${JSON.stringify([site.name, site.isEnabled, site.notFoundMode])}`} site={site} />
    </div>
  </AdminPage>;
}
