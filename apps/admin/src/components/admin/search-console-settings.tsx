"use client";

import { Copy, RefreshCw } from "lucide-react";
import Link from "next/link";
import React, { useCallback, useEffect, useState, type ReactNode } from "react";

import { AdminApiError, requestAdminJson } from "../../lib/admin-api";

import type { SearchConsoleDiagnosis } from "@iorder/shared/server/search-console/search-console.contract";

import { AdminButton } from "./ui/admin-button";
import { AdminCard } from "./ui/admin-card";
import { AdminNotice, AdminStatusBadge, useAdminToast } from "./ui/admin-feedback";
import { useOptionalAdminPermissions } from "./ui/admin-permissions";
import { IntegrationSecretsPanel } from "./integration-secrets-panel";
import { SearchConsoleGoogleCard } from "./search-console-google-card";
import { SearchConsolePageHeader, type SearchConsoleConnectionInfo } from "./search-console-header";
import { SearchConsoleReportSection } from "./search-console-report";

type Configured = Extract<SearchConsoleDiagnosis, { configured: true }>;

const permissionLabels: Record<string, string> = {
  siteOwner: "Chủ sở hữu",
  siteFullUser: "Đầy đủ",
  siteRestrictedUser: "Hạn chế (chỉ đọc)",
  siteUnverifiedUser: "Chưa xác minh",
};

const dateFormat = (value: string) => value.split("-").reverse().join("/");

type Status = { tone: "success" | "error" | "neutral"; label: string };

/** Trạng thái chung của kết nối, suy ra từ kết quả kiểm tra. */
export function searchConsoleStatus(diagnosis: SearchConsoleDiagnosis): Status {
  if (!diagnosis.configured) return { tone: "neutral", label: "Chưa nối" };
  if (diagnosis.problem) return { tone: "error", label: "Chưa được" };
  return { tone: "success", label: "Đã nối" };
}


// Khung khóa cuối màn chỉ Super Admin có: người khác được bảo nhờ Super Admin.
function KeyStepLead({ isSuperAdmin }: { isSuperAdmin: boolean }) {
  return isSuperAdmin ? <>Ở thẻ “Search Console: tài khoản dịch vụ” cuối màn này, bấm Cấu hình,</> : <>Nhờ Super Admin, ở thẻ “Search Console: tài khoản dịch vụ” cuối màn này,</>;
}

function Sites({ sites }: { sites: Configured["sites"] }) {
  if (!sites.length) return <>Chưa thấy website nào</>;
  return <ul className="m-0 grid list-none gap-0.5 p-0">{sites.map((site) => <li key={site.siteUrl}>{site.siteUrl}{site.permissionLevel ? <small className="admin-text-muted whitespace-nowrap"> · {permissionLabels[site.permissionLevel] ?? site.permissionLevel}</small> : null}</li>)}</ul>;
}

function ConnectedNotice({ configured }: { configured: Configured }) {
  return <div className="mb-3"><AdminNotice tone="success">{configured.sampleQueries
    ? <>Đã nối được: Google trả về {configured.sampleQueries} cụm tìm kiếm mẫu{configured.period ? ` (${dateFormat(configured.period.startDate)} – ${dateFormat(configured.period.endDate)})` : ""}. Số liệu chi tiết ở phần trên của màn này.</>
    : <>Đã nối được, nhưng Google chưa có cụm tìm kiếm nào trong khoảng ngày này. Website mới thường cần vài ngày đến vài tuần.</>}</AdminNotice></div>;
}

function ConnectionDetails({ configured, emailBlock }: { configured: Configured; emailBlock: ReactNode }) {
  const viaGoogleLogin = configured.source === "oauth";
  return <dl className="admin-description-list">
    <div><dt>{viaGoogleLogin ? "Tài khoản Google" : "Tài khoản dịch vụ"}</dt><dd>{emailBlock ?? "—"}</dd></div>
    <div><dt>Website khai trong CMS</dt><dd>{configured.websiteUrl ?? "Chưa đặt"}<span className="block"><Link className="admin-link" href="/admin/seo">Sửa ở Tên miền &amp; SEO</Link></span></dd></div>
    <div><dt>Thuộc tính đang dùng</dt><dd>{configured.property ?? "—"}{configured.propertyFromSetting ? <small className="admin-text-muted block">Đặt cố định bằng SEARCH_CONSOLE_PROPERTY</small> : null}</dd></div>
    <div><dt>Nối bằng</dt><dd>{configured.source === "oauth" ? "Đăng nhập Google (khung trên)" : configured.source === "file" ? "Tệp trên máy chủ (GOOGLE_SERVICE_ACCOUNT_FILE)" : configured.source === "cms" ? "Khóa nhập ở CMS (đã mã hóa, khung cuối màn này)" : "Biến GOOGLE_SERVICE_ACCOUNT_JSON"}</dd></div>
    <div><dt>Website tài khoản này thấy</dt><dd><Sites sites={configured.sites} /></dd></div>
  </dl>;
}

/** Phần hiển thị thuần của màn (tách khỏi việc tải dữ liệu để kiểm thử được). */
export function SearchConsoleSettingsView({ diagnosis, checking = false, onCheck, onCopyEmail, googleCard, keysCard, report }: {
  diagnosis: SearchConsoleDiagnosis;
  checking?: boolean;
  onCheck?: () => void;
  onCopyEmail?: (email: string) => void;
  /** Khung "Kết nối bằng tài khoản Google" (cách dễ nhất), đứng đầu màn. */
  googleCard?: ReactNode;
  /** Khung khóa kết nối (mã khách Google, tài khoản dịch vụ): chỉ Super Admin, đứng cuối màn. */
  keysCard?: (viaGoogleLogin: boolean) => ReactNode;
  /** Báo cáo khi đã nối được (search-console-report.tsx), tự vẽ phần đầu màn kèm khoảng thời gian và dải trạng thái kết nối; nhận khung kết nối để đặt vào tab Thông tin & cài đặt. */
  report?: (settings: ReactNode) => ReactNode;
}) {
  const { isSuperAdmin } = useOptionalAdminPermissions();
  const status = searchConsoleStatus(diagnosis);
  const configured = diagnosis.configured ? diagnosis : undefined;
  const email = configured?.email;
  const connected = Boolean(configured && !configured.problem);
  const viaGoogleLogin = configured?.source === "oauth";
  const emailBlock = email
    ? <span className="inline-flex flex-wrap items-center gap-2"><code>{email}</code>{onCopyEmail ? <AdminButton leadingIcon={<Copy aria-hidden="true" />} onClick={() => onCopyEmail(email)} size="sm" variant="secondary">Sao chép</AdminButton> : null}</span>
    : null;

  const body = <>
    {googleCard}
    <AdminCard>
      <header>
        <div><h2>Kiểm tra đọc số liệu</h2><p>CMS chỉ đọc số liệu tìm kiếm; không sửa gì trên Google ngoài các bước ở khung trên.</p></div>
        <span className="inline-flex items-center gap-2"><AdminStatusBadge tone={status.tone}>{status.label}</AdminStatusBadge>
          <AdminButton disabled={checking} leadingIcon={<RefreshCw aria-hidden="true" />} onClick={onCheck} variant="secondary">{checking ? "Đang kiểm tra…" : "Kiểm tra kết nối"}</AdminButton></span>
      </header>

      {!configured ? <AdminNotice tone="info">Chưa nối. Cách dễ nhất là bấm “Đăng nhập Google” ở khung trên.</AdminNotice> : null}
      {configured?.problem ? <div className="mb-3"><AdminNotice tone="error">{configured.problem}</AdminNotice></div> : null}
      {connected && configured ? <ConnectedNotice configured={configured} /> : null}

      {configured ? <ConnectionDetails configured={configured} emailBlock={emailBlock} /> : null}
    </AdminCard>

    {viaGoogleLogin ? null : <AdminCard>
      <details>
      <summary className="admin-link">Cách khác cho người kỹ thuật: tài khoản dịch vụ (khóa JSON)</summary>
      <p className="admin-text-muted mt-2 text-[13px]">Chỉ cần khi không muốn dùng “Đăng nhập Google”. Bước 1–3 làm trên Google; bước 4 nhờ Super Admin hoặc người quản trị máy chủ.</p>
      <ol className="m-0 mt-2 grid max-w-[90ch] list-decimal gap-2.5 pl-5 text-[13px]">
        <li><strong>Thêm website vào Search Console.</strong> Vào Google Search Console, thêm website, chọn loại “Tên miền” và xác minh bằng bản ghi TXT trong DNS (đừng xóa bản ghi sau đó). Gửi sơ đồ <code>sitemap.xml</code>.</li>
        <li><strong>Tạo tài khoản dịch vụ.</strong> Vào Google Cloud Console, tạo project, bật “Google Search Console API”, tạo Service Account rồi tạo khóa dạng JSON và tải về.</li>
        <li><strong>Cho tài khoản đó xem dữ liệu.</strong> Trong Search Console: Cài đặt → Người dùng và quyền → Thêm người dùng. Dán email của tài khoản dịch vụ {emailBlock ?? <>(dạng <code>…@….iam.gserviceaccount.com</code>)</>}, chọn quyền <strong>Hạn chế</strong>. Nếu sau này báo lỗi 403 mới nâng lên Đầy đủ.</li>
        <li><strong>Đặt khóa.</strong> <KeyStepLead isSuperAdmin={isSuperAdmin} /> chọn tệp JSON và nhập lại mật khẩu của mình (cần máy chủ đã đặt <code>SECRETS_MASTER_KEY</code>). Hoặc người quản trị máy chủ đặt <code>GOOGLE_SERVICE_ACCOUNT_FILE</code> (đường dẫn tới tệp JSON, để ngoài thư mục dự án) hay <code>GOOGLE_SERVICE_ACCOUNT_JSON</code> (nội dung tệp trên một dòng, dùng cho Docker) rồi khởi động lại Backend; biến môi trường luôn thắng. Khóa là bí mật: không gửi qua chat hay đưa lên git.</li>
        <li><strong>Kiểm tra.</strong> Bấm “Kiểm tra kết nối” ở trên. Thiếu gì màn này sẽ nói cách sửa. Số liệu thật thường có sau 2–3 ngày.</li>
      </ol>
      </details>
    </AdminCard>}
    {keysCard?.(viaGoogleLogin)}
  </>;
  // Đã nối được: báo cáo chiếm cả màn, phần kết nối nằm ở tab Thông tin & cài đặt của báo cáo.
  return connected && report ? <>{report(body)}</> : <div className="grid gap-4"><SearchConsolePageHeader />{body}</div>;
}

/** Website, tài khoản và sơ đồ trang cho dải "Đã kết nối" (sơ đồ trang đúng như Google đọc thì báo cáo thay sau khi tải). */
function connectionInfo(configured: Configured): SearchConsoleConnectionInfo {
  const website = configured.websiteUrl ?? null;
  return { website, email: configured.email ?? null, sitemap: website && URL.canParse(website) ? new URL("/sitemap.xml", website).toString() : null };
}

type CheckResult = { ok: true; diagnosis: SearchConsoleDiagnosis } | { ok: false; message: string };

/** Hỏi backend kết quả kiểm tra kết nối (backend gọi Google, không dùng bộ nhớ đệm). Hàm thuần: không đổi state. */
async function requestDiagnosis(): Promise<CheckResult> {
  try {
    const body = await requestAdminJson("/api/v1/admin/search-console?diagnose=1", "GET", undefined, "Không kiểm tra được kết nối lúc này. Thử lại sau.", { cache: "no-store" }) as { diagnosis?: SearchConsoleDiagnosis } | null;
    if (!body?.diagnosis) return { ok: false, message: "Không kiểm tra được kết nối lúc này. Thử lại sau." };
    return { ok: true, diagnosis: body.diagnosis };
  } catch (error) {
    return { ok: false, message: error instanceof AdminApiError ? error.message : "Không kết nối được máy chủ để kiểm tra." };
  }
}

/** Màn "Google Search Console" trong Cài đặt: kiểm tra kết nối lúc mở màn và mỗi lần bấm nút. */
export function SearchConsoleSettings() {
  const [state, setState] = useState<{ status: "loading" } | { status: "error"; message: string } | { status: "ready"; diagnosis: SearchConsoleDiagnosis }>({ status: "loading" });
  const [checking, setChecking] = useState(false);
  // Lưu khóa xong thì dựng lại khung Google (tải lại tình trạng) và kiểm lại phần đọc số liệu.
  const [keysRound, setKeysRound] = useState(0);
  const { isSuperAdmin } = useOptionalAdminPermissions();
  const { show } = useAdminToast();

  useEffect(() => {
    let cancelled = false;
    void requestDiagnosis().then((result) => {
      if (!cancelled) setState(result.ok ? { status: "ready", diagnosis: result.diagnosis } : { status: "error", message: result.message });
    });
    return () => { cancelled = true; };
  }, []);

  // Sau khi đăng nhập/ngắt Google: kiểm lại phần đọc số liệu, không báo toast (khung Google đã báo).
  const recheck = useCallback(async () => {
    const result = await requestDiagnosis();
    if (result.ok) setState({ status: "ready", diagnosis: result.diagnosis });
  }, []);

  const check = useCallback(async () => {
    setChecking(true);
    const result = await requestDiagnosis();
    setState(result.ok ? { status: "ready", diagnosis: result.diagnosis } : { status: "error", message: result.message });
    if (!result.ok) show(result.message, "error");
    else if (!result.diagnosis.configured) show("Chưa nối Google Search Console.", "info");
    else if (result.diagnosis.problem) show("Chưa nối được. Xem lý do ở mục Kết nối.", "error");
    else show("Đã nối được Google Search Console.", "success");
    setChecking(false);
  }, [show]);

  const keysChanged = useCallback(() => {
    setKeysRound((value) => value + 1);
    void recheck();
  }, [recheck]);
  const keysCard = isSuperAdmin ? function renderKeys(viaGoogleLogin: boolean) { return <IntegrationSecretsPanel onChanged={keysChanged} tools={viaGoogleLogin ? ["gmail"] : ["gmail", "google_search_console"]} />; } : undefined;
  const googleCard = <SearchConsoleGoogleCard key={keysRound} onChanged={() => void recheck()} />;

  const copyEmail = useCallback(async (email: string) => {
    try { await navigator.clipboard.writeText(email); show("Đã sao chép email tài khoản dịch vụ.", "success"); } catch { show("Không sao chép được. Hãy bôi đen email rồi sao chép thủ công.", "error"); }
  }, [show]);

  if (state.status === "loading") return <div className="grid gap-4"><SearchConsolePageHeader /><p aria-busy="true" className="admin-dashboard__empty">Đang kiểm tra kết nối…</p></div>;
  if (state.status === "error") return <div className="grid gap-4"><SearchConsolePageHeader />{googleCard}<div className="grid gap-3"><AdminNotice tone="error">{state.message}</AdminNotice><div><AdminButton disabled={checking} onClick={() => void check()} variant="secondary">Thử lại</AdminButton></div></div>{keysCard?.(false)}</div>;
  const connection = state.diagnosis.configured ? connectionInfo(state.diagnosis) : null;
  return <SearchConsoleSettingsView checking={checking} diagnosis={state.diagnosis} googleCard={googleCard} keysCard={keysCard} onCheck={() => void check()} onCopyEmail={(email) => void copyEmail(email)} report={connection ? function renderReport(settings: ReactNode) { return <SearchConsoleReportSection connection={connection} settings={settings} />; } : undefined} />;
}
