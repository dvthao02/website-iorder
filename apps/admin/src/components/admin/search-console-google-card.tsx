"use client";

import { CheckCircle2, Circle, ExternalLink, LogIn, RefreshCw, Unplug } from "lucide-react";
import Link from "next/link";
import React, { useCallback, useEffect, useState, type FormEvent } from "react";

import { searchConsoleConnectStatusSchema, type SearchConsoleConnectStatus, type SearchConsoleSetupStepId } from "@iorder/shared/server/search-console/search-console.connect.contract";

import { AdminApiError, adminErrorTextWithLogHint, requestAdminJson } from "../../lib/admin-api";
import { AdminButton } from "./ui/admin-button";
import { AdminCard } from "./ui/admin-card";
import { AdminNotice, AdminStatusBadge, useAdminToast } from "./ui/admin-feedback";
import { AdminFormField } from "./ui/admin-form-field";
import { AdminPasswordInput } from "./ui/admin-password-input";
import { useOptionalAdminPermissions } from "./ui/admin-permissions";

// "Đăng nhập Google" cho Search Console: người vận hành chỉ đăng nhập Google và cấp quyền; CMS tự xác minh website, thêm vào Search Console,
// gửi sitemap và dùng chính kết nối đó để đọc số liệu. Xem search-console.connect.service.ts.

const endpoint = "/api/v1/admin/search-console/connect";
const dateTime = new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" });

const errorByCode: Record<string, string> = {
  INVALID_PASSWORD: "Mật khẩu không đúng.",
  TOO_MANY_ATTEMPTS: "Nhập sai mật khẩu quá nhiều lần. Chờ vài phút rồi thử lại.",
};
const failureText = (error: unknown) => error instanceof AdminApiError ? errorByCode[error.code ?? ""] ?? adminErrorTextWithLogHint(error) : "Không kết nối được máy chủ. Thử lại sau.";

const stepLabels: Record<SearchConsoleSetupStepId, { label: string; hint: string }> = {
  verify: { label: "Xác minh website là của bạn", hint: "CMS tự gắn mã xác minh của Google lên trang chủ." },
  property: { label: "Thêm website vào Search Console", hint: "Website xuất hiện trong Search Console của tài khoản Google này." },
  sitemap: { label: "Gửi sơ đồ trang (sitemap.xml)", hint: "Google biết mọi trang cần đọc, kể cả trang mới." },
};

async function loadStatus(): Promise<{ status: SearchConsoleConnectStatus } | { error: string }> {
  try {
    const body = await requestAdminJson(endpoint, "GET", undefined, "Không đọc được trạng thái kết nối Google.", { cache: "no-store" }) as { status?: unknown } | null;
    const parsed = searchConsoleConnectStatusSchema.safeParse(body?.status);
    return parsed.success ? { status: parsed.data } : { error: "Không đọc được trạng thái kết nối Google." };
  } catch (error) {
    return { error: failureText(error) };
  }
}

type Prompt = "connect" | "disconnect" | null;
type Connection = NonNullable<SearchConsoleConnectStatus["connection"]>;

const isComplete = (connection: Connection | null) => Boolean(connection && connection.status === "connected" && connection.steps.verify.done && connection.steps.property.done && connection.steps.sitemap.done);

function ConnectionBadge({ connection }: { connection: Connection | null }) {
  if (!connection) return <AdminStatusBadge tone="neutral">Chưa kết nối</AdminStatusBadge>;
  if (connection.status === "needs_reconnect") return <AdminStatusBadge tone="warning">Cần đăng nhập lại</AdminStatusBadge>;
  return isComplete(connection) ? <AdminStatusBadge tone="success">Đã xong</AdminStatusBadge> : <AdminStatusBadge tone="warning">Còn bước chưa xong</AdminStatusBadge>;
}

/** Điều kiện còn thiếu trước khi đăng nhập được, và việc cần làm khi một bước tự động chưa xong. */
function SetupNotices({ status }: { status: SearchConsoleConnectStatus }) {
  const problem = status.connection?.problem;
  return <>
    {status.masterKey !== "ok" ? <AdminNotice tone="warning">CMS chưa có khóa chủ hợp lệ nên chưa lưu được quyền Google. Super Admin bấm <strong>Tạo khóa chủ</strong> ở khung “Mã khách Google (Client ID)” cuối màn này.</AdminNotice>
      : !status.clientConfigured ? <AdminNotice tone="warning">Chưa có Client ID và Client secret của Google (dùng chung với Gmail báo liên hệ). Super Admin điền một lần ở khung “Mã khách Google (Client ID)” cuối màn này (bấm Cấu hình); cách tạo Client ID có ở màn Gmail báo liên hệ.</AdminNotice> : null}
    {!status.websiteUrl ? <AdminNotice tone="warning">Chưa đặt địa chỉ website. Đặt ở <Link className="admin-link" href="/admin/seo">Tên miền &amp; SEO</Link> (ví dụ https://iorder.vn) trước khi kết nối.</AdminNotice> : null}
    {problem ? <AdminNotice tone="warning">
      {problem.message}
      {problem.activationUrl ? <span className="mt-2 flex flex-wrap gap-2">
        <AdminButton href={problem.activationUrl} leadingIcon={<ExternalLink aria-hidden="true" />} rel="noreferrer" size="sm" target="_blank" variant="primary">Bật {problem.serviceName ?? "API"} trên Google</AdminButton>
      </span> : null}
    </AdminNotice> : null}
  </>;
}

function SetupSteps({ connection }: { connection: Connection }) {
  return <ol className="admin-gsc-steps">
    {(["verify", "property", "sitemap"] as const).map((step) => {
      const done = connection.steps[step].done;
      return <li data-done={done || undefined} key={step}>
        {done ? <CheckCircle2 aria-hidden="true" /> : <Circle aria-hidden="true" />}
        <div><strong>{stepLabels[step].label}</strong><small>{done ? stepLabels[step].hint : "Chưa xong"}</small></div>
      </li>;
    })}
  </ol>;
}

type ActionProps = {
  connection: Connection | null;
  allDone: boolean;
  blocked: boolean;
  busy: boolean;
  prompt: Prompt;
  password: string;
  onPrompt?: (prompt: Prompt) => void;
  onPassword?: (value: string) => void;
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
  onRetry?: () => void;
};

/** Nút đăng nhập/làm lại/ngắt kết nối; đăng nhập và ngắt kết nối hỏi lại mật khẩu CMS trước. */
function CardActions({ connection, allDone, blocked, busy, prompt, password, onPrompt, onPassword, onSubmit, onRetry }: ActionProps) {
  if (prompt) return <form className="admin-status-stack admin-integration-form" noValidate onSubmit={onSubmit}>
    <AdminFormField hint="Mật khẩu đăng nhập CMS của chính bạn, để xác nhận đây đúng là bạn." id="gsc-password" label="Mật khẩu của bạn">
      <AdminPasswordInput autoComplete="current-password" disabled={busy} id="gsc-password" onChange={(event) => onPassword?.(event.target.value)} value={password} />
    </AdminFormField>
    <div className="admin-status-tags">
      <AdminButton disabled={busy} type="submit" variant={prompt === "disconnect" ? "danger" : "primary"}>{busy ? "Đang xử lý…" : prompt === "connect" ? "Tiếp tục sang Google" : "Ngắt kết nối"}</AdminButton>
      <AdminButton disabled={busy} onClick={() => onPrompt?.(null)} variant="secondary">Hủy</AdminButton>
    </div>
  </form>;
  const connected = connection?.status === "connected";
  return <div className="admin-status-tags">
    <AdminButton disabled={busy || blocked} leadingIcon={<LogIn aria-hidden="true" />} onClick={() => onPrompt?.("connect")} variant={connected ? "secondary" : "primary"}>{connection ? "Đăng nhập lại" : "Đăng nhập Google"}</AdminButton>
    {connected && !allDone ? <AdminButton disabled={busy} leadingIcon={<RefreshCw aria-hidden="true" />} onClick={onRetry} variant="primary">{busy ? "Đang làm…" : "Làm lại"}</AdminButton> : null}
    {connection ? <AdminButton disabled={busy} leadingIcon={<Unplug aria-hidden="true" />} onClick={() => onPrompt?.("disconnect")} variant="danger">Ngắt kết nối</AdminButton> : null}
  </div>;
}

/** Phần hiển thị thuần (tách để xem thử và kiểm thử không cần Backend). */
export function SearchConsoleGoogleCardView({ status, canManage, busy = false, prompt = null, password = "", onPrompt, onPassword, onSubmit, onRetry }: {
  status: SearchConsoleConnectStatus;
  canManage: boolean;
  busy?: boolean;
  prompt?: Prompt;
  password?: string;
  onPrompt?: (prompt: Prompt) => void;
  onPassword?: (value: string) => void;
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
  onRetry?: () => void;
}) {
  const connection = status.connection;
  const allDone = isComplete(connection);
  const blocked = status.masterKey !== "ok" || !status.clientConfigured || !status.websiteUrl;

  return <AdminCard className="admin-gmail-card">
    <header>
      <div>
        <h2>{connection ? connection.email : "Kết nối bằng tài khoản Google"}</h2>
        <p>{connection
          ? `Đăng nhập lúc ${dateTime.format(new Date(connection.connectedAt))}${connection.lastRunAt ? ` · kiểm lại lúc ${dateTime.format(new Date(connection.lastRunAt))}` : ""}`
          : "Cách dễ nhất: bấm Đăng nhập Google, chọn tài khoản và bấm Cho phép. CMS tự làm phần còn lại, không cần sửa DNS hay tạo khóa."}</p>
      </div>
      <ConnectionBadge connection={connection} />
    </header>
    <div className="admin-gmail-card__body">
      <div className="admin-status-stack">
        <SetupNotices status={status} />
        {connection ? <SetupSteps connection={connection} /> : null}
        {connection?.property ? <small className="admin-status-note">Thuộc tính đang dùng: <code>{connection.property}</code></small> : null}
        {allDone ? <small className="admin-status-note">Số liệu tìm kiếm thường có sau 2–3 ngày; xem ở thẻ “Cơ hội trên Google” trong <Link className="admin-link" href="/admin">Bảng điều khiển</Link>.</small> : null}

        {canManage ? <CardActions allDone={allDone} blocked={blocked} busy={busy} connection={connection} onPassword={onPassword} onPrompt={onPrompt} onRetry={onRetry} onSubmit={onSubmit} password={password} prompt={prompt} />
          : <small className="admin-status-note">Chỉ Super Admin được đăng nhập Google cho Search Console.</small>}
      </div>

      <details className="admin-gmail-card__guide" open={!connection}>
        <summary className="admin-link">CMS sẽ làm gì sau khi bạn cho phép</summary>
        <ol className="admin-status-list admin-status-list--tight">
          <li><strong>1.</strong> Xin Google mã xác minh và tự gắn lên trang chủ {status.websiteUrl ? <code>{status.websiteUrl}</code> : "website"}, rồi nhờ Google kiểm. Đã là chủ sở hữu trong Search Console thì bỏ qua bước này.</li>
          <li><strong>2.</strong> Thêm website vào Search Console của tài khoản bạn vừa đăng nhập.</li>
          <li><strong>3.</strong> Gửi sơ đồ trang để Google đọc hết các trang.</li>
          <li><strong>4.</strong> Từ đó Bảng điều khiển tự lấy số liệu khách tìm gì trên Google.</li>
          <li>Google có thể hiện “Google chưa xác minh ứng dụng này”: đây là ứng dụng của chính bạn, bấm <strong>Nâng cao → Đi tới…</strong> rồi Cho phép. Nếu Google báo chưa bật API, màn này hiện nút bật (một lần).</li>
        </ol>
      </details>
    </div>
  </AdminCard>;
}

/** Khung "Kết nối bằng tài khoản Google" ở màn Google Search Console. `onChanged` để màn cha kiểm tra lại kết nối đọc số liệu. */
export function SearchConsoleGoogleCard({ onChanged }: { onChanged?: () => void }) {
  const [state, setState] = useState<{ status: SearchConsoleConnectStatus } | { error: string } | null>(null);
  const [prompt, setPrompt] = useState<Prompt>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const { isSuperAdmin } = useOptionalAdminPermissions();
  const { show } = useAdminToast();

  const announce = useCallback((status: SearchConsoleConnectStatus) => {
    const connection = status.connection;
    if (!connection) return;
    if (connection.problem) show("Đã đăng nhập Google nhưng còn bước chưa xong. Xem hướng dẫn trong khung.", "error");
    else show("Đã kết nối Google Search Console và gửi sơ đồ trang.", "success");
  }, [show]);

  useEffect(() => {
    let cancelled = false;
    void loadStatus().then((result) => {
      if (cancelled) return;
      setState(result);
      // Quay về từ trang Google (gmail-callback.tsx): báo một lần rồi bỏ tham số khỏi địa chỉ.
      if ("status" in result && new URLSearchParams(window.location.search).get("gsc") === "connected") {
        announce(result.status);
        window.history.replaceState(null, "", window.location.pathname);
      }
    });
    return () => { cancelled = true; };
  }, [announce]);

  // Giữ sẵn chỗ gần bằng thẻ thật để các thẻ bên dưới không bị đẩy xuống khi trạng thái tải xong.
  if (!state) return <p aria-busy="true" className="admin-dashboard__empty" style={{ minHeight: 315 }}>Đang tải trạng thái kết nối Google…</p>;
  if ("error" in state) return <AdminNotice tone="error">{state.error}</AdminNotice>;
  const { status } = state;

  async function post(body: Record<string, unknown>, fallback: string) {
    const response = await requestAdminJson(endpoint, "POST", body, fallback, { cache: "no-store" }) as { status?: unknown; authUrl?: unknown } | null;
    return response;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!password) { show("Nhập mật khẩu của bạn để xác nhận.", "error"); return; }
    setBusy(true);
    try {
      if (prompt === "connect") {
        const body = await post({ action: "connect", password, redirectUri: `${window.location.origin}${status.callbackPath}` }, "Không bắt đầu được đăng nhập Google.");
        if (typeof body?.authUrl !== "string") throw new Error("Phản hồi không hợp lệ.");
        window.location.assign(body.authUrl);
        return;
      }
      const body = await post({ action: "disconnect", password }, "Không ngắt được kết nối Google.");
      const parsed = searchConsoleConnectStatusSchema.safeParse(body?.status);
      if (parsed.success) setState({ status: parsed.data });
      setPrompt(null);
      show("Đã ngắt kết nối Google Search Console.", "success");
      onChanged?.();
    } catch (error) {
      show(failureText(error), "error");
    } finally {
      setPassword("");
      setBusy(false);
    }
  }

  async function retry() {
    if (busy) return;
    setBusy(true);
    try {
      const body = await post({ action: "setup" }, "Không chạy lại được các bước.");
      const parsed = searchConsoleConnectStatusSchema.safeParse(body?.status);
      if (parsed.success) { setState({ status: parsed.data }); announce(parsed.data); }
      onChanged?.();
    } catch (error) {
      show(failureText(error), "error");
    } finally {
      setBusy(false);
    }
  }

  return <SearchConsoleGoogleCardView busy={busy} canManage={isSuperAdmin} onPassword={setPassword} onPrompt={(next) => { setPrompt(next); setPassword(""); }} onRetry={() => void retry()} onSubmit={(event) => void submit(event)} password={password} prompt={prompt} status={status} />;
}
