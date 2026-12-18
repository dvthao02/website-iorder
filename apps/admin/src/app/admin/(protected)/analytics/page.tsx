import Link from "next/link";

import { analyticsQueryToParams, parseAnalyticsQuery, type AnalyticsQuery } from "@iorder/shared/server/analytics/analytics-query";
import type { AnalyticsFilterOptions } from "@iorder/shared/server/analytics/analytics-report";
import { hasCmsPermission, isSuperAdmin } from "@iorder/shared/server/auth/permissions";
import { visitSortKeys, type VisitLogPage } from "@iorder/shared/server/visits/visits.contract";

import { AnalyticsContentView, AnalyticsOverviewView, AnalyticsSourcesView, AnalyticsVisitorsView } from "@/components/admin/analytics-report-view";
import { AnalyticsFilterBar } from "@/components/admin/analytics-filter-bar";
import { AnalyticsIpLog } from "@/components/admin/analytics-ip-log";
import { AnalyticsStatusBar, type AnalyticsSourceStatus } from "@/components/admin/analytics-status-bar";
import { ConnectionPanelButton } from "@/components/admin/connection-panel";
import { IntegrationSecretsPanel } from "@/components/admin/integration-secrets-panel";
import { AdminCard, AdminCardTitle } from "@/components/admin/ui/admin-card";
import { AdminPage } from "@/components/admin/ui/admin-page";
import { AdminRouteTabs } from "@/components/admin/ui/admin-route-tabs";
import { requireAdminPermission } from "@/lib/admin-guard";
import { getAnalyticsReport, getVisitorLog } from "@/lib/backend";

type Params = Record<string, string | string[] | undefined>;
const tabs = ["overview", "sources", "content", "visitors", "ip"] as const;
type Tab = (typeof tabs)[number];
const tabLabels: Record<Tab, string> = { overview: "Tổng quan", sources: "Nguồn truy cập", content: "Nội dung", visitors: "Khách truy cập", ip: "Nhật ký IP" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)?.trim() || undefined;
const positive = (value: string | undefined, fallback: number) => { const parsed = Number(value); return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback; };

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const administrator = await requireAdminPermission("dashboard.view");
  const params = await searchParams;
  // Nhật ký IP là thông tin nhạy cảm (system.view): không có quyền thì không có tab này, Backend vẫn là nơi quyết định.
  const canSeeIp = hasCmsPermission(administrator, "system.view");
  const requested = first(params.tab);
  const tab: Tab = (tabs as readonly string[]).includes(requested ?? "") && (requested !== "ip" || canSeeIp) ? requested as Tab : "overview";
  const query = parseAnalyticsQuery(params);

  // Địa chỉ của từng tab giữ khoảng thời gian và bộ lọc, bỏ trạng thái riêng của bảng (trang, tìm kiếm, sắp xếp).
  const shared = analyticsQueryToParams(query);
  const hrefFor = (target: string) => {
    const next = new URLSearchParams(shared);
    if (target !== "overview") next.set("tab", target);
    const text = next.toString();
    return text ? `/admin/analytics?${text}` : "/admin/analytics";
  };
  const items = tabs.filter((item) => item !== "ip" || canSeeIp).map((item) => ({ label: tabLabels[item], value: item, href: hrefFor(item) }));

  const page = positive(first(params.page), 1);
  const pageSize = positive(first(params.pageSize), 25);
  const search = first(params.q) ?? "";

  const view = tab === "ip"
    ? await ipView({ query, page, pageSize, search, params, retry: hrefFor("ip") })
    : await umamiView({ tab, shared, page, pageSize, search, hrefFor });
  const { body, statuses, asOf, internalLastSeen, options } = view;
  // Khóa Umami (chỉ Super Admin): nút Quản lý kết nối cạnh trạng thái nguồn số liệu; chưa nối được thì khung khóa hiện luôn dưới hướng dẫn. Lưu xong thì làm mới số liệu.
  const canManageKeys = isSuperAdmin(administrator) && tab !== "ip";
  const keys = canManageKeys && !view.connected ? <IntegrationSecretsPanel refreshPage tools={["umami"]} /> : null;
  const manage = canManageKeys && view.connected ? <div className="admin-analytics-connection"><ConnectionPanelButton description="Umami đo lượt truy cập website. Xem tình trạng từng khóa và đổi khóa ở đây." title="Kết nối Umami"><IntegrationSecretsPanel refreshPage tools={["umami"]} /></ConnectionPanelButton></div> : null;

  return <AdminPage className="admin-analytics">
    <h1 className="sr-only">Thống kê truy cập</h1>
    <header className="admin-analytics-head">
      <AdminRouteTabs ariaLabel="Các phần của thống kê truy cập" items={items} value={tab} />
      <AnalyticsStatusBar asOf={asOf} internalLastSeen={internalLastSeen} sources={statuses} />
      {manage}
    </header>
    <AnalyticsFilterBar options={options} query={query} scope={tab === "ip" ? "ip" : "umami"} />
    <div className="admin-analytics-body">{body}{keys}</div>
  </AdminPage>;
}

/** Trạng thái lỗi của một tab: nói rõ không phải "không có dữ liệu", kèm nút thử lại (tải lại đúng địa chỉ hiện tại). */
function ErrorCard({ message, href }: { message: string; href?: string }) {
  return <AdminCard><div className="admin-analytics-error" role="alert"><strong>Không lấy được số liệu</strong><span>{message}</span>{href ? <Link className="admin-link" href={href} prefetch={false}>Thử lại</Link> : null}</div></AdminCard>;
}

function SetupCard() {
  return <AdminCard>
    <header><div><h2>Kết nối Umami</h2><p>Số liệu đo bằng Umami tự host, không dùng cookie, tính theo giờ Việt Nam.</p></div></header>
    <ol className="m-0 grid list-decimal gap-1.5 pl-5 text-[13px]">
      <li>Chạy dịch vụ <code>umami</code> (Compose production đã có; local: <code>docker compose --profile analytics up -d</code>).</li>
      <li>Đăng nhập giao diện Umami, đổi mật khẩu mặc định, thêm website và tạo API key.</li>
      <li>Điền <code>UMAMI_WEBSITE_ID</code>, <code>UMAMI_API_KEY</code> vào cấu hình môi trường rồi khởi động lại Backend và website, hoặc Super Admin nhập địa chỉ Umami, mã website và API key ở khung Umami bên dưới.</li>
    </ol>
  </AdminCard>;
}

type View = { connected?: boolean; body: React.ReactNode; statuses: AnalyticsSourceStatus[]; asOf?: string; internalLastSeen?: string | null; options: AnalyticsFilterOptions | null };

/** Tab Nhật ký IP: phân trang, tìm kiếm và sắp xếp ở Backend (cần system.view). Lỗi hoặc thiếu quyền hiện đúng trạng thái đó, không giả làm "chưa có dữ liệu". */
async function ipView({ query, page, pageSize, search, params, retry }: { query: AnalyticsQuery; page: number; pageSize: number; search: string; params: Params; retry: string }): Promise<View> {
  const logParams = new URLSearchParams({ page: String(page), pageSize: String(pageSize), from: query.from, to: query.to });
  if (search) logParams.set("q", search);
  if (query.filters.country) logParams.set("country", query.filters.country);
  const sortKey = first(params.sort);
  const sort = (visitSortKeys as readonly string[]).includes(sortKey ?? "") ? { key: sortKey as string, dir: first(params.dir) === "asc" ? "asc" as const : "desc" as const } : { key: "last", dir: "desc" as const };
  logParams.set("sort", sort.key);
  logParams.set("dir", sort.dir);
  let log: VisitLogPage | null = null;
  try { log = await getVisitorLog(logParams); } catch {
    return { body: <ErrorCard href={retry} message="Không tải được nhật ký IP. Vui lòng thử lại." />, statuses: [{ label: "Theo dõi IP nội bộ: lỗi", tone: "error" }], options: null };
  }
  if (!log) return { body: <ErrorCard message="Bạn không có quyền xem nhật ký IP." />, statuses: [{ label: "Theo dõi IP nội bộ: không có quyền xem", tone: "warning" }], options: null };
  return {
    statuses: [{ label: "Theo dõi IP nội bộ: đang ghi", tone: "success", detail: `giữ ${log.retentionDays} ngày` }],
    internalLastSeen: log.lastSeen,
    options: null,
    body: <AdminCard>
      <header><div><AdminCardTitle hint={<>Website tự ghi mỗi lần khách mở trang (không qua Umami); IP tự xóa sau {log.retentionDays} ngày nên khoảng thời gian cũ hơn không còn dữ liệu. Mỗi dòng là một lần vào website.</>}>Nhật ký IP truy cập</AdminCardTitle></div></header>
      <AnalyticsIpLog country={query.filters.country} from={query.from} log={log} search={search} sort={sort} to={query.to} />
    </AdminCard>,
  };
}

/** Các tab theo Umami: mỗi tab chỉ gọi Backend cho phần số liệu của mình. */
async function umamiView({ tab, shared, page, pageSize, search, hrefFor }: { tab: Exclude<Tab, "ip">; shared: URLSearchParams; page: number; pageSize: number; search: string; hrefFor: (target: string) => string }): Promise<View> {
  const backend = new URLSearchParams(shared);
  backend.set("section", tab);
  if (tab === "visitors") { backend.set("page", String(page)); backend.set("pageSize", String(pageSize)); if (search) backend.set("q", search); }
  const report = await getAnalyticsReport(backend);
  if (report.connection === "error") return { body: <ErrorCard href={hrefFor(tab)} message={report.message} />, statuses: [{ label: "Umami: lỗi kết nối", tone: "error" }], options: null };
  if (report.connection !== "connected") return { body: <SetupCard />, statuses: [{ label: "Umami: chưa cấu hình", tone: "warning" }], options: null };
  const { data, unavailable } = report;
  const body = data.section === "overview" ? <AnalyticsOverviewView data={data} query={report.query} tabHref={hrefFor} titles={report.pageTitles} unavailable={unavailable} />
    : data.section === "sources" ? <AnalyticsSourcesView data={data} unavailable={unavailable} />
    : data.section === "content" ? <AnalyticsContentView data={data} titles={report.pageTitles} unavailable={unavailable} />
    : <AnalyticsVisitorsView data={data} search={search} unavailable={unavailable} />;
  return { connected: true, body, statuses: [{ label: "Umami: đã kết nối", tone: "success" }], asOf: report.asOf, options: report.filterOptions };
}
