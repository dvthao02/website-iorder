import { cookies } from "next/headers";
import Link from "next/link";
import { FileText, Image, PackagePlus, PenLine } from "lucide-react";

import { AdminCard } from "@/components/admin/ui/admin-card";
import { AdminPage } from "@/components/admin/ui/admin-page";
import { AdminPageBarActions, AdminPageBarMeta } from "@/components/admin/ui/admin-page-bar";
import { BackupStatusCard } from "@/components/admin/backup-status-card";
import { DashboardCallList } from "@/components/admin/dashboard-call-list";
import { SearchConsoleCard } from "@/components/admin/search-console-card";
import { editorHref as seoEditorHref, issueLabels as seoIssueLabels } from "@/components/admin/seo-audit-panel";
import { DashboardRecentTable } from "@/components/admin/dashboard-recent-table";
import { DayBars, SegmentLegend, StackedRow } from "@/components/admin/dashboard-charts";
import { DashboardRangeFilter } from "@/components/admin/dashboard-range-filter";
import { parseDashboardRange } from "@iorder/shared/server/dashboard/dashboard-range";
import { contentSegments, seoAverageScore, sumDays } from "@/lib/dashboard-metrics";
import { AnalyticsMetricTiles, AnalyticsTrafficPanel, TopPagesList } from "@/components/admin/analytics-status";
import { hasCmsPermission, type CmsPermissionCode } from "@iorder/shared/server/auth/permissions";
import { administratorSessionCookieName, getAnalyticsOverview, getBackupStatus, getCurrentAdministrator, getDashboardContentSummary, getLeadsPage, getPublishingReadiness, getSeoAudit } from "@/lib/backend";
import { leadListQuerySchema } from "@iorder/shared/server/leads/leads.contract";

type ContentStatus = "draft" | "review" | "scheduled" | "published" | "archived";
type DashboardContent = { id: string; title: string; type: string; status: ContentStatus; updatedAt: Date; href: string };
type WorkItem = { label: string; detail: string; href: string };
type ContentStats = { pending: number; scheduled: number };

const postTypeLabels: Record<string, string> = { news: "Tin tức", promotion: "Khuyến mãi", case_study: "Câu chuyện khách hàng", announcement: "Thông báo", guide: "Hướng dẫn" };
const offeringTypeLabels: Record<string, string> = { software: "Phần mềm", solution: "Giải pháp" };

// "Cần xử lý" chỉ gồm việc nội dung đang chờ (nháp, chờ duyệt, hẹn giờ). Thiếu SEO đã có thẻ "Việc SEO nên làm" và mục chưa sẵn sàng xuất bản đã có thẻ "Sẵn sàng xuất bản", nên không lặp lại ở đây.
function contentWarnings(label: string, href: string, { pending, scheduled }: ContentStats): WorkItem[] {
  return [
    ...(pending ? [{ label: `${label}: chưa xuất bản`, detail: `${pending} mục đang là bản nháp hoặc chờ duyệt.`, href }] : []),
    ...(scheduled ? [{ label: `${label}: hẹn giờ xuất bản`, detail: `${scheduled} mục đang chờ thời điểm xuất bản.`, href }] : []),
  ];
}

function offeringManagerHref(type: string) {
  if (type === "software") return "/admin/products";
  return "/admin/solutions";
}

type Analytics = Awaited<ReturnType<typeof getAnalyticsOverview>>;
type Content = Awaited<ReturnType<typeof getDashboardContentSummary>>;
type Readiness = Awaited<ReturnType<typeof getPublishingReadiness>>;
type SeoAudit = NonNullable<Awaited<ReturnType<typeof getSeoAudit>>>;
type RecentItem = Content["recent"][number];
type ContentRow = { label: string; href: string; stat: Parameters<typeof contentSegments>[0] };
type DownloadsRow = { label: string; href: string; segments: ReturnType<typeof contentSegments> } | null;
type QuickAction = { href: string; label: string; icon: typeof FileText };

function recentTypeLabel(item: RecentItem) {
  if (item.kind === "page") return "Trang";
  if (item.kind === "post") return postTypeLabels[item.type] ?? "Bài viết";
  if (item.kind === "offering") return offeringTypeLabels[item.type] ?? "Nội dung catalog";
  return "Thiết bị";
}

function recentHref(item: RecentItem) {
  if (item.kind === "page") return `/admin/pages/${item.id}`;
  if (item.kind === "post") return `/admin/news/${item.id}`;
  if (item.kind === "offering") return `${offeringManagerHref(item.type)}/${item.id}`;
  return `/admin/equipment/${item.id}`;
}

// Chưa kết nối/lỗi: một dòng báo gọn thay cho 4 ô "—" và khung biểu đồ rỗng chiếm nửa màn hình.
function analyticsBlock(analytics: Analytics) {
  if (analytics.connection !== "connected") return <AdminCard className="admin-dashboard__analytics-off"><AnalyticsTrafficPanel overview={analytics} /></AdminCard>;
  return <>
    <AnalyticsMetricTiles overview={analytics} />
    <section aria-label="Dữ liệu truy cập" className="admin-dashboard__analytics-grid">
      <AdminCard><header><h2>Lượt xem trang</h2><Link href="/admin/analytics">Xem thống kê</Link></header><AnalyticsTrafficPanel overview={analytics} /></AdminCard>
      <AdminCard><header><h2>Trang xem nhiều nhất</h2></header><TopPagesList days={analytics.periodDays} pages={analytics.topPages.slice(0, 5)} titles={analytics.pageTitles} /></AdminCard>
    </section>
  </>;
}

function activityCharts({ canViewLeads, content, contentRows, days, leadsInRange }: { canViewLeads: boolean; content: Content; contentRows: ContentRow[]; days: number; leadsInRange: number }) {
  if (!canViewLeads && !contentRows.length) return null;
  return <section aria-label={`Hoạt động ${days} ngày`} className="admin-dashboard__charts">
    {canViewLeads ? <AdminCard><header><div><h2>Khách liên hệ</h2><p>{leadsInRange} liên hệ trong {days} ngày gần đây</p></div><Link href="/admin/leads">Xem danh sách</Link></header><DayBars days={content.leadsDaily} emptyText={`Chưa có khách liên hệ nào trong ${days} ngày qua.`} tone="leads" unit="liên hệ" /></AdminCard> : null}
    {contentRows.length ? <AdminCard><header><div><h2>Nội dung được chỉnh sửa</h2><p>{days} ngày gần đây</p></div></header><DayBars days={content.activity} emptyText={`Chưa có nội dung nào được chỉnh sửa trong ${days} ngày qua.`} tone="edits" unit="lượt chỉnh sửa" /></AdminCard> : null}
  </section>;
}

function contentMixCard({ contentRows, contentTotal, downloadsRow, publishedTotal }: { contentRows: ContentRow[]; contentTotal: number; downloadsRow: DownloadsRow; publishedTotal: number }) {
  if (!contentRows.length && !downloadsRow) return null;
  return <AdminCard><header><div><h2>Cơ cấu nội dung</h2><p>{contentTotal ? `${publishedTotal}/${contentTotal} mục đã xuất bản` : "Theo trạng thái từng loại"}</p></div><SegmentLegend /></header><div className="admin-stack-list">{contentRows.map((row) => <StackedRow href={row.href} key={row.label} label={row.label} segments={contentSegments(row.stat)} />)}{downloadsRow ? <StackedRow href={downloadsRow.href} label={downloadsRow.label} segments={downloadsRow.segments} /> : null}</div></AdminCard>;
}

function workItemsCard(workItems: WorkItem[]) {
  if (!workItems.length) return null;
  return <AdminCard><header><h2>Cần xử lý</h2></header><div className="admin-dashboard__list">{workItems.map((item) => <Link href={item.href} key={`${item.label}-${item.detail}`} title={item.detail}><i className="admin-status" /><span><strong>{item.label}</strong><small>{item.detail}</small></span></Link>)}</div></AdminCard>;
}

function quickActionsCard(quickActions: QuickAction[]) {
  if (!quickActions.length) return null;
  return <AdminCard><header><h2>Tạo nhanh</h2></header><div className="admin-dashboard__list">{quickActions.map((action, index) => { const Icon = action.icon; return <Link href={action.href} key={action.label}><span aria-hidden="true" className="admin-quick-icon" data-series={(index % 4) + 1}><Icon size={14} /></span><strong>{action.label}</strong></Link>; })}</div></AdminCard>;
}

function readinessCard(readiness: Readiness) {
  const readyChecks = readiness.filter((item) => item.status === "ready").length;
  // Thẻ ghi "13/14 mục đạt" thì mục chưa đạt phải hiện trước, không bị 4 mục đạt đầu danh sách che mất (sort ổn định: giữ thứ tự gốc trong từng nhóm).
  const readinessPreview = [...readiness].sort((a, b) => Number(a.status === "ready") - Number(b.status === "ready")).slice(0, 4);
  return <AdminCard><header><div><h2>Sẵn sàng xuất bản</h2><p>{readyChecks}/{readiness.length} mục đạt</p></div><Link href="/admin/seo/publish-check">Chi tiết</Link></header><div className="admin-dashboard__list">{readinessPreview.map((item) => <Link href={item.href} key={item.id} title={item.detail}><i className={item.status === "ready" ? "admin-status admin-status--ready" : "admin-status"} /><span><strong>{item.label}</strong><small>{item.detail}</small></span></Link>)}</div></AdminCard>;
}

function seoCard(seoAudit: SeoAudit | null) {
  if (!seoAudit) return null;
  const seoScore = seoAverageScore(seoAudit);
  return <AdminCard>
    <header><div><h2>Việc SEO nên làm</h2><p>{seoScore !== null ? `Điểm trung bình ${seoScore}/100 · ` : ""}{seoAudit.rows.length ? `${seoAudit.rows.length}/${seoAudit.checked} nội dung cần xem lại` : `${seoAudit.checked} nội dung đều ổn`}</p></div><Link href="/admin/seo/publish-check">Chi tiết</Link></header>
    {seoAudit.rows.length ? <div className="admin-dashboard__list">{seoAudit.rows.slice(0, 5).map((row) => <Link href={seoEditorHref(row)} key={`${row.kind}-${row.id}`} title={row.issues.map((issue) => issue.message).join(" ")}><i className="admin-status" /><span><strong>{row.label}</strong><small>{seoIssueLabels[row.issues[0].code]}{row.issues.length > 1 ? ` và ${row.issues.length - 1} việc khác` : ""}</small></span></Link>)}</div> : <p className="admin-dashboard__empty">SEO các nội dung đang hiển thị đều ổn.</p>}
  </AdminCard>;
}


export default async function AdministratorHomePage({ searchParams }: { searchParams: Promise<{ range?: string | string[] }> }) {
  const { range } = await searchParams;
  // Khoảng thời gian của bộ lọc thống kê (7 / 30 / 90 ngày) áp cho ô chỉ số, biểu đồ và số liệu truy cập.
  const days = parseDashboardRange(Array.isArray(range) ? range[0] : range);
  const cookieStore = await cookies();
  const administrator = await getCurrentAdministrator(cookieStore.get(administratorSessionCookieName)?.value);
  if (!administrator) return null;

  // Kiểm tra SEO là phần phụ của Tổng quan: không có quyền xem (null) hoặc lỗi thì ẩn thẻ, không làm hỏng cả trang.
  const [analytics, readiness, content, backup, seoAudit] = await Promise.all([getAnalyticsOverview(days), getPublishingReadiness(days), getDashboardContentSummary(days), getBackupStatus(days), getSeoAudit().catch(() => null)]);
  const can = (permission: CmsPermissionCode) => hasCmsPermission(administrator, permission);
  // Cơ cấu nội dung theo trạng thái: mỗi loại một thanh xếp chồng (đã xuất bản / nháp / hẹn giờ / lưu trữ), chỉ hiện loại người xem có quyền.
  const contentRows = ([
    { label: "Trang nội dung", stat: content.pages, href: "/admin/pages", permission: "pages.view" },
    { label: "Tin tức", stat: content.posts, href: "/admin/news", permission: "posts.view" },
    { label: "Phần mềm", stat: content.offerings.products, href: "/admin/products?type=software", permission: "offerings.view" },
    { label: "Giải pháp", stat: content.offerings.solutions, href: "/admin/products?type=solution", permission: "offerings.view" },
    { label: "Thiết bị", stat: content.equipment, href: "/admin/equipment", permission: "equipment.view" },
  ] satisfies Array<{ permission: CmsPermissionCode } & Record<string, unknown>>).filter((item) => can(item.permission));
  const downloadsRow = can("support_downloads.view") ? { label: "Tệp cài đặt", href: "/admin/resources", segments: contentSegments({ total: content.downloads.total, published: content.downloads.enabled, pending: 0, scheduled: 0 }) } : null;
  const publishedTotal = contentRows.reduce((sum, row) => sum + row.stat.published, 0);
  const contentTotal = contentRows.reduce((sum, row) => sum + row.stat.total, 0);
  const canViewLeads = can("leads.view");
  // Khách chưa được liên hệ, chờ lâu nhất xếp trước. Lỗi tải chỉ làm riêng khung này báo lỗi.
  const waitingLeads = canViewLeads ? await getLeadsPage(leadListQuerySchema.parse({ status: "new", sort: "createdAt", dir: "asc", pageSize: 5 })).catch(() => null) : null;
  const leadsInRange = sumDays(content.leadsDaily);
  const quickActions = ([
    { href: "/admin/pages/new", label: "Tạo trang mới", icon: FileText, permission: "pages.create" },
    { href: "/admin/news/new", label: "Viết bài viết", icon: PenLine, permission: "posts.create" },
    { href: "/admin/products/new", label: "Thêm phần mềm", icon: PackagePlus, permission: "offerings.create" },
    { href: "/admin/media", label: "Tải lên media", icon: Image, permission: "media.create" },
  ] satisfies Array<{ permission: CmsPermissionCode } & Record<string, unknown>>).filter((item) => can(item.permission));
  const contentForRecent: DashboardContent[] = content.recent.map((item) => ({ ...item, type: recentTypeLabel(item), href: recentHref(item) }));
  const workItems = [
    ...contentWarnings("Trang nội dung", "/admin/pages", content.pages),
    ...contentWarnings("Tin tức", "/admin/news", content.posts),
    ...contentWarnings("Phần mềm", "/admin/products?type=software", content.offerings.products),
    ...contentWarnings("Giải pháp", "/admin/products?type=solution", content.offerings.solutions),
    ...contentWarnings("Thiết bị", "/admin/equipment", content.equipment),
  ].slice(0, 6);
  const canViewAnalytics = can("dashboard.view");

  return <AdminPage>
    <h1 className="sr-only">Bảng điều khiển</h1>
    <AdminPageBarMeta>Xin chào {administrator.fullName}</AdminPageBarMeta>
    <AdminPageBarActions>
      <DashboardRangeFilter value={days} />
    </AdminPageBarActions>
    <div className="admin-dashboard__layout">
      <div className="admin-dashboard__primary">
        {canViewLeads ? <DashboardCallList leads={waitingLeads?.items ?? null} total={waitingLeads?.total ?? 0} /> : null}
        {/* Người không có quyền xem thống kê không thấy khối này (trước đây hiện nhầm "chưa kết nối"). */}
        {canViewAnalytics ? analyticsBlock(analytics) : null}
        {activityCharts({ canViewLeads, content, contentRows, days, leadsInRange })}
        {contentMixCard({ contentRows, contentTotal, downloadsRow, publishedTotal })}
        <AdminCard className="admin-dashboard__recent"><header><h2>Cập nhật gần đây</h2></header><DashboardRecentTable items={contentForRecent} /></AdminCard>
      </div>
      <aside className="admin-dashboard__aside">
        {workItemsCard(workItems)}
        {quickActionsCard(quickActions)}
        {readinessCard(readiness)}
        {seoCard(seoAudit)}
        {/* Số liệu từ Google Search Console: tải sau khi trang mở (lần đầu phải hỏi Google); chưa nối thì thẻ nói rõ, không có quyền xem cài đặt thì không hiện. */}
        {can("settings.view") ? <SearchConsoleCard /> : null}
        {backup ? <BackupStatusCard detailsHref="/admin/backup" status={backup} /> : null}
      </aside>
    </div>
  </AdminPage>;
}
