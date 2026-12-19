"use client";

import { RefreshCw } from "lucide-react";
import Link from "next/link";
import React, { useCallback, useEffect, useState } from "react";

import { AdminApiError, requestAdminJson } from "../../lib/admin-api";

import { maintenanceTaskNames, type MaintenanceResult, type MaintenanceTask } from "@iorder/shared/server/system/maintenance.contract";
import type { SystemCheck, SystemCheckState, SystemStatus, SystemUsage } from "@iorder/shared/server/system/system-status.contract";

import { AdminButton } from "./ui/admin-button";
import { AdminPageBarActions, AdminPageBarMeta } from "./ui/admin-page-bar";
import { AdminCard, AdminCardTitle } from "./ui/admin-card";
import { useAdminConfirm } from "./ui/admin-confirm-dialog";
import { AdminNotice, AdminStatusBadge, useAdminToast } from "./ui/admin-feedback";
import { useOptionalAdminPermissions } from "./ui/admin-permissions";

const stateBadge: Record<SystemCheckState, { tone: "success" | "warning" | "error" | "neutral"; label: string }> = {
  ok: { tone: "success", label: "Ổn" },
  warn: { tone: "warning", label: "Cần chú ý" },
  error: { tone: "error", label: "Có lỗi" },
  unknown: { tone: "neutral", label: "Chưa rõ" },
};

const dateTime = new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "medium", timeZone: "Asia/Ho_Chi_Minh" });
const decimal = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });

/** 1.234.567 byte → "1,2 MB" (hệ 1024, dấu phẩy thập phân kiểu Việt Nam). */
export function formatBytes(bytes: number) {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = Math.max(0, bytes);
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
  return `${unit === 0 ? Math.round(value) : decimal.format(value)} ${units[unit]}`;
}

/** Thời gian máy chủ đã chạy liên tục: "3 ngày 2 giờ", "5 giờ 12 phút", "42 phút". */
export function formatUptime(seconds: number) {
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  if (days > 0) return `${days} ngày ${hours} giờ`;
  if (hours > 0) return `${hours} giờ ${minutes} phút`;
  return `${Math.max(1, minutes)} phút`;
}

/** "vừa xong", "5 phút trước", "3 giờ trước", "2 ngày trước". */
export function relativeTime(iso: string, now: Date) {
  const minutes = Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "vừa xong";
  if (minutes < 60) return `${minutes} phút trước`;
  const hours = Math.floor(minutes / 60);
  return hours < 48 ? `${hours} giờ trước` : `${Math.floor(hours / 24)} ngày trước`;
}

/** Các mục đang có vấn đề (cần chú ý hoặc lỗi), lỗi xếp trước; dùng cho khung tóm tắt đầu màn. */
export function problemsOf(status: SystemStatus) {
  const rows: Array<{ label: string; state: SystemCheckState; summary: string }> = [
    { label: "Database", ...status.services.database },
    { label: "Migration", ...status.services.migrations },
    { label: "Kho tệp (S3)", ...status.services.storage },
    { label: "Website", ...status.services.website },
    { label: "Thống kê Umami", ...status.services.analytics },
    { label: "Google Search Console", ...status.services.searchConsole },
    { label: "Máy chủ", ...status.server },
    { label: "Sao lưu", ...status.backup },
    ...status.jobs.map((job) => ({ label: job.label, state: job.state, summary: job.summary })),
  ];
  const missing = status.config.filter((item) => item.required && !item.ok);
  if (missing.length) rows.push({ label: "Cấu hình", state: "warn", summary: `Chưa đặt: ${missing.map((item) => item.label).join("; ")}.` });
  return rows.filter((row) => row.state === "warn" || row.state === "error").sort((a, b) => (a.state === b.state ? 0 : a.state === "error" ? -1 : 1));
}

/** Các phần của dữ liệu iOrder theo thứ tự hiển thị; phần không đọc được thì bỏ, thùng rác trống thì ẩn. */
export function usageBreakdown(usage: SystemUsage) {
  const { media, backups, databaseBytes } = usage;
  const parts: Array<{ key: string; label: string; bytes: number }> = [];
  if (media) parts.push({ key: "media", label: `Ảnh và tệp tải lên (${media.files} tệp)`, bytes: media.bytes });
  if (media && media.trashFiles > 0) parts.push({ key: "trash", label: `Ảnh và tệp trong thùng rác, chưa dọn (${media.trashFiles} tệp)`, bytes: media.trashBytes });
  if (databaseBytes !== undefined) parts.push({ key: "database", label: "Database", bytes: databaseBytes });
  if (backups) parts.push({ key: "backups", label: `Bản sao lưu (${backups.files} tệp)`, bytes: backups.bytes });
  return parts;
}

const isMaintenanceTask = (name: string): name is MaintenanceTask => (maintenanceTaskNames as readonly string[]).includes(name);

/** Câu hỏi xác nhận trước khi xóa hẳn: nêu số lượng đã xem trước (kèm từng loại với nội dung), nói rõ không khôi phục được. */
export function cleanupConfirmation(preview: MaintenanceResult) {
  const detail = preview.lines.length ? ` (${preview.lines.map((line) => `${line.label}: ${line.count}`).join("; ")})` : "";
  return {
    title: preview.task === "media-cleanup" ? "Dọn tệp trong thùng rác?" : "Dọn thùng rác nội dung?",
    message: `${preview.summary}${detail} Xóa xong không khôi phục được.`,
    confirmLabel: "Xóa vĩnh viễn",
    tone: "danger" as const,
  };
}

function overallText(status: SystemStatus) {
  if (status.overall === "ok") return "Mọi thứ đang ổn";
  if (status.overall === "error") return `${status.counts.error} mục lỗi${status.counts.warn ? `, ${status.counts.warn} mục cần chú ý` : ""}`;
  return `${status.counts.warn} mục cần chú ý`;
}

function Row({ label, check, children, action }: { label: string; check: SystemCheck; children?: React.ReactNode; action?: React.ReactNode }) {
  const badge = stateBadge[check.state];
  return <li className="admin-status-row">
    <strong>{label}</strong>
    <span>{check.summary}{children ? <small className="admin-status-note">{children}</small> : null}{action ? <span className="admin-status-action">{action}</span> : null}</span>
    <span><AdminStatusBadge tone={badge.tone}>{badge.label}</AdminStatusBadge></span>
  </li>;
}

function Meter({ label, usedRatio, detail, state }: { label: string; usedRatio: number; detail: string; state: SystemCheckState }) {
  const width = `${Math.min(100, Math.max(0, usedRatio * 100))}%`;
  const color = state === "error" ? "var(--cms-status-error-text)" : state === "warn" ? "var(--cms-status-warning-text)" : "var(--cms-primary)";
  return <div className="admin-status-meter">
    <div className="admin-status-meter__head"><span>{label}</span><span>{detail}</span></div>
    <span aria-hidden="true" className="admin-status-meter__bar" style={{ "--meter-color": color } as React.CSSProperties}><span style={{ width }} /></span>
  </div>;
}

type CanOpenPath = ReturnType<typeof useOptionalAdminPermissions>["canOpenPath"];

function ProblemsCard({ problems, status }: { problems: ReturnType<typeof problemsOf>; status: SystemStatus }) {
  if (!problems.length) return null;
  return <AdminCard>
    <div className="admin-status-stack">
      <AdminNotice tone={status.overall === "error" ? "error" : "warning"}>{status.overall === "error" ? "Có phần đang hỏng, cần xử lý ngay:" : "Có phần cần chú ý:"}</AdminNotice>
      <ul className="admin-status-list admin-status-list--tight">{problems.map((problem) => <li key={`${problem.label}-${problem.summary}`}><AdminStatusBadge tone={stateBadge[problem.state].tone}>{stateBadge[problem.state].label}</AdminStatusBadge> <strong>{problem.label}</strong>: {problem.summary}</li>)}</ul>
    </div>
  </AdminCard>;
}

function ServicesCard({ canOpenPath, now, services }: { canOpenPath: CanOpenPath; now: Date; services: SystemStatus["services"] }) {
  const database = services.database;
  return <AdminCard>
    <header><div><AdminCardTitle hint="Các thành phần hệ thống phụ thuộc vào nhau; hỏng một thành phần có thể làm lỗi chức năng khác.">Dịch vụ</AdminCardTitle></div></header>
    <ul className="admin-status-list">
      <Row check={database} label="Database (PostgreSQL)">{[database.version, database.sizeBytes !== undefined ? `dung lượng ${formatBytes(database.sizeBytes)}` : null, database.connections ? `${database.connections.used}/${database.connections.max} kết nối` : null].filter(Boolean).join(" · ")}</Row>
      <Row check={services.migrations} label="Migration database">{[services.migrations.lastAppliedAt ? `lần áp dụng gần nhất ${relativeTime(services.migrations.lastAppliedAt, now)}` : null].filter(Boolean).join(" · ")}</Row>
      <Row check={services.storage} label="Kho tệp (S3)" />
      <Row check={services.website} label="Website" />
      <Row check={services.analytics} label="Thống kê Umami">{services.analytics.state !== "ok" && canOpenPath("/admin/analytics") ? <Link className="admin-link" href="/admin/analytics">Nối Umami</Link> : null}</Row>
      <Row check={services.searchConsole} label="Google Search Console">{services.searchConsole.state !== "ok" && canOpenPath("/admin/search-console") ? <Link className="admin-link" href="/admin/search-console">Mở cài đặt</Link> : null}</Row>
    </ul>
  </AdminCard>;
}

function ServerCard({ server }: { server: SystemStatus["server"] }) {
  const diskRatio = server.disk && server.disk.totalBytes > 0 ? 1 - server.disk.freeBytes / server.disk.totalBytes : null;
  const memoryRatio = server.memory.totalBytes > 0 ? 1 - server.memory.freeBytes / server.memory.totalBytes : 0;
  return <AdminCard>
    <header><div><h2>Máy chủ</h2><p>Số đo của máy đang chạy Backend ({server.platform}).</p></div><AdminStatusBadge tone={stateBadge[server.state].tone}>{stateBadge[server.state].label}</AdminStatusBadge></header>
    <p className="admin-status-lead">{server.summary}</p>
    <div className="admin-status-stack">
      {diskRatio !== null && server.disk ? <Meter detail={`đã dùng ${formatBytes(server.disk.totalBytes - server.disk.freeBytes)} / ${formatBytes(server.disk.totalBytes)}`} label="Ổ đĩa" state={server.state} usedRatio={diskRatio} /> : <p className="admin-status-note">Không đọc được dung lượng ổ đĩa.</p>}
      <Meter detail={`đang dùng ${formatBytes(server.memory.totalBytes - server.memory.freeBytes)} / ${formatBytes(server.memory.totalBytes)}`} label="RAM" state={server.state === "error" ? "warn" : server.state} usedRatio={memoryRatio} />
    </div>
    <dl className="admin-description-list admin-status-dl">
      <div><dt>Thời gian chạy liên tục</dt><dd>{formatUptime(server.uptimeSeconds)}</dd></div>
      <div><dt>Tiến trình Backend dùng</dt><dd>{formatBytes(server.memory.processBytes)}</dd></div>
      <div><dt>Tải CPU (1 / 5 / 15 phút)</dt><dd>{server.loadAverage ? `${server.loadAverage.map((value) => decimal.format(value)).join(" / ")} (${server.cpuCount} lõi)` : `${server.cpuCount} lõi`}</dd></div>
      <div><dt>Node.js</dt><dd>{server.nodeVersion}</dd></div>
    </dl>
  </AdminCard>;
}

function BackupCard({ backup, canOpenPath, now }: { backup: SystemStatus["backup"]; canOpenPath: CanOpenPath; now: Date }) {
  return <AdminCard>
    <header>
      <div><h2>Sao lưu</h2><p>Chi tiết và lịch sử ở màn Sao lưu &amp; phục hồi.</p></div>
      <span className="admin-status-tags"><AdminStatusBadge tone={stateBadge[backup.state].tone}>{stateBadge[backup.state].label}</AdminStatusBadge>{canOpenPath("/admin/backup") ? <Link className="admin-link" href="/admin/backup">Mở Sao lưu &amp; phục hồi</Link> : null}</span>
    </header>
    <p className="admin-status-lead">{backup.summary}{backup.lastSuccessAt ? <small className="admin-status-note">Bản thành công gần nhất: {dateTime.format(new Date(backup.lastSuccessAt))} ({relativeTime(backup.lastSuccessAt, now)})</small> : null}</p>
  </AdminCard>;
}

/** Phần hiển thị thuần của màn (tách khỏi việc tải dữ liệu để kiểm thử được). `now` truyền vào để thời gian tương đối ổn định khi kiểm thử. */
export function SystemStatusView({ status, now = new Date(), checking = false, onRefresh, canCleanup = false, cleaning = null, onCleanup }: {
  status: SystemStatus; now?: Date; checking?: boolean; onRefresh?: () => void;
  /** Super Admin: hiện nút "Dọn ngay" ở hai tác vụ chạy tay (media đã xóa, thùng rác nội dung). */
  canCleanup?: boolean; cleaning?: MaintenanceTask | null; onCleanup?: (task: MaintenanceTask) => void;
}) {
  const { services, server, usage, backup, jobs, config } = status;
  // Màn này chỉ cần system.view còn các trang đích cần quyền khác: lối tắt chỉ hiện khi người xem mở được trang đó, kẻo bấm vào là "Không có quyền".
  const { canOpenPath } = useOptionalAdminPermissions();
  const problems = problemsOf(status);
  const overall = stateBadge[status.overall];
  const usageParts = usageBreakdown(usage);

  return <div className="admin-status-stack admin-status-stack--wide">
    {/* Câu trả lời cho "có ổn không" đứng một dòng trên cùng; chỉ khi có vấn đề mới thêm khung liệt kê. */}
    <AdminPageBarMeta><span className="admin-status-summary"><AdminStatusBadge tone={overall.tone}>{overallText(status)}</AdminStatusBadge> <span title={`${status.app.environment}${status.app.commit ? ` · bản ${status.app.commit}` : ""}. Tự làm mới mỗi phút.`}>Kiểm tra lúc {dateTime.format(new Date(status.checkedAt))}</span></span></AdminPageBarMeta>
    <AdminPageBarActions><AdminButton disabled={checking} leadingIcon={<RefreshCw aria-hidden="true" />} onClick={onRefresh} variant="secondary">{checking ? "Đang kiểm tra…" : "Kiểm tra lại"}</AdminButton></AdminPageBarActions>
    <ProblemsCard problems={problems} status={status} />

    <div className="admin-status-columns">
    <div className="admin-status-stack admin-status-stack--wide">
        <ServicesCard canOpenPath={canOpenPath} now={now} services={services} />

        <ServerCard server={server} />

    <AdminCard>
      <header><div><h2>Dữ liệu của iOrder</h2><p>Dung lượng riêng của dự án, không tính phần còn lại của máy.</p></div></header>
      <p className="admin-status-lead">iOrder đang lưu tổng cộng <strong>{formatBytes(usage.totalBytes)}</strong> dữ liệu.</p>
      <div className="admin-status-stack">
        {usageParts.map((part) => <Meter detail={formatBytes(part.bytes)} key={part.key} label={part.label} state="ok" usedRatio={usage.totalBytes > 0 ? part.bytes / usage.totalBytes : 0} />)}
      </div>
    </AdminCard>
    </div>

    <div className="admin-status-stack admin-status-stack--wide">
        <BackupCard backup={backup} canOpenPath={canOpenPath} now={now} />

    <AdminCard>
      <header><div><h2>Tác vụ định kỳ</h2><p>Mỗi script tự ghi lần chạy gần nhất khi kết thúc.</p></div></header>
      <ul className="admin-status-list">
        {jobs.map((job) => <Row action={canCleanup && isMaintenanceTask(job.name) ? <AdminButton disabled={cleaning !== null || checking} onClick={() => onCleanup?.(job.name as MaintenanceTask)} size="sm" variant="secondary">{cleaning === job.name ? "Đang dọn…" : "Dọn ngay"}</AdminButton> : undefined} check={job} key={job.name} label={job.label}>{[job.schedule, job.lastRunAt ? `chạy lần cuối ${relativeTime(job.lastRunAt, now)}` : null].filter(Boolean).join(" · ")}</Row>)}
      </ul>
    </AdminCard>

    <AdminCard>
      <header><div><h2>Cấu hình</h2><p>Chỉ báo đã đặt hay chưa, không hiển thị giá trị.</p></div></header>
      <ul className="admin-status-list">
        {config.map((item) => <li className="admin-status-row admin-status-row--config" key={item.key}>
          <span>{item.label}{!item.ok && item.hint ? <small className="admin-status-note">{item.hint}</small> : null}</span>
          <span className="admin-status-tags">{!item.ok && item.href && canOpenPath(item.href) ? <Link className="admin-link" href={item.href}>Mở cài đặt</Link> : null}{item.required ? <small className="admin-text-muted">Bắt buộc</small> : null}<AdminStatusBadge tone={item.ok ? "success" : item.required ? "warning" : "neutral"}>{item.ok ? "Đã đặt" : "Chưa đặt"}</AdminStatusBadge></span>
        </li>)}
      </ul>
    </AdminCard>
    </div>
    </div>
  </div>;
}

type CheckResult = { ok: true; status: SystemStatus } | { ok: false; message: string };

/** Hỏi backend tình trạng hệ thống. Hàm thuần: không đổi state. */
async function requestStatus(): Promise<CheckResult> {
  try {
    const body = await requestAdminJson("/api/v1/admin/system-status", "GET", undefined, "Không đọc được tình trạng hệ thống lúc này. Thử lại sau.", { cache: "no-store" }) as { status?: SystemStatus } | null;
    if (!body?.status) return { ok: false, message: "Không đọc được tình trạng hệ thống lúc này. Thử lại sau." };
    return { ok: true, status: body.status };
  } catch (error) {
    return { ok: false, message: error instanceof AdminApiError ? error.message : "Không kết nối được máy chủ để kiểm tra." };
  }
}

type MaintenanceCall = { ok: true; result: MaintenanceResult } | { ok: false; message: string };

/** Xem trước (apply=false) hoặc dọn thật (apply=true) một việc dọn thùng rác. Hàm thuần: không đổi state. */
async function requestMaintenance(task: MaintenanceTask, apply: boolean): Promise<MaintenanceCall> {
  const fallback = "Không dọn được dữ liệu lúc này. Thử lại sau.";
  try {
    const body = await requestAdminJson("/api/v1/admin/system-maintenance", "POST", { task, apply }, fallback) as { result?: MaintenanceResult } | null;
    return body?.result ? { ok: true, result: body.result } : { ok: false, message: fallback };
  } catch (error) {
    return { ok: false, message: error instanceof AdminApiError ? error.message : "Không kết nối được máy chủ để dọn dữ liệu." };
  }
}

const autoRefreshMilliseconds = 60_000;

/** Màn "Tình trạng hệ thống": kiểm tra lúc mở, mỗi phút (khi tab đang hiện) và mỗi lần bấm "Kiểm tra lại". */
export function SystemStatusPanel() {
  const [state, setState] = useState<{ status: "loading" } | { status: "error"; message: string } | { status: "ready"; value: SystemStatus }>({ status: "loading" });
  const [checking, setChecking] = useState(false);
  const [cleaning, setCleaning] = useState<MaintenanceTask | null>(null);
  const { show } = useAdminToast();
  const { confirm } = useAdminConfirm();
  const { isSuperAdmin } = useOptionalAdminPermissions();

  useEffect(() => {
    let cancelled = false;
    const apply = (result: CheckResult, keepOnError: boolean) => {
      if (cancelled) return;
      if (result.ok) setState({ status: "ready", value: result.status });
      // Làm mới tự động thất bại thì giữ số liệu cũ thay vì xóa trắng màn.
      else setState((current) => (keepOnError && current.status === "ready" ? current : { status: "error", message: result.message }));
    };
    void requestStatus().then((result) => apply(result, false));
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void requestStatus().then((result) => apply(result, true));
    }, autoRefreshMilliseconds);
    return () => { cancelled = true; clearInterval(timer); };
  }, []);

  const refresh = useCallback(async () => {
    setChecking(true);
    const result = await requestStatus();
    setState(result.ok ? { status: "ready", value: result.status } : { status: "error", message: result.message });
    if (!result.ok) show(result.message, "error");
    else if (result.status.overall === "ok") show("Hệ thống đang ổn.", "success");
    else show(result.status.overall === "error" ? "Có phần đang lỗi. Xem khung đầu trang." : "Có phần cần chú ý. Xem khung đầu trang.", result.status.overall === "error" ? "error" : "info");
    setChecking(false);
  }, [show]);

  // Dọn thùng rác: xem trước số lượng → hỏi xác nhận → xóa thật → làm mới số liệu. Không có gì để dọn thì chỉ báo, không hỏi.
  const cleanup = useCallback(async (task: MaintenanceTask) => {
    setCleaning(task);
    try {
      const preview = await requestMaintenance(task, false);
      if (!preview.ok) { show(preview.message, "error"); return; }
      if (preview.result.total === 0) { show(preview.result.summary, "info"); return; }
      if (!await confirm(cleanupConfirmation(preview.result))) return;
      const done = await requestMaintenance(task, true);
      if (!done.ok) { show(done.message, "error"); return; }
      show(done.result.summary, done.result.partial ? "info" : "success");
      const fresh = await requestStatus();
      if (fresh.ok) setState({ status: "ready", value: fresh.status });
    } finally {
      setCleaning(null);
    }
  }, [confirm, show]);

  if (state.status === "loading") return <p aria-busy="true" className="admin-dashboard__empty">Đang kiểm tra hệ thống…</p>;
  if (state.status === "error") return <div className="admin-status-stack"><AdminNotice tone="error">{state.message}</AdminNotice><div><AdminButton disabled={checking} onClick={() => void refresh()} variant="secondary">Thử lại</AdminButton></div></div>;
  return <SystemStatusView canCleanup={isSuperAdmin} checking={checking} cleaning={cleaning} now={new Date()} onCleanup={(task) => void cleanup(task)} onRefresh={() => void refresh()} status={state.value} />;
}
