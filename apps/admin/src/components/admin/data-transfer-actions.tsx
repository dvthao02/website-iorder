"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type MouseEvent, type SyntheticEvent } from "react";
import { z } from "zod";
import { ChevronDown, FileSpreadsheet } from "lucide-react";

import type { CmsModuleKey } from "@iorder/shared/server/auth/permissions";
import { importPlanSchema, importResultSchema, type TransferDatasetId } from "@iorder/shared/server/data-transfer/data-transfer.contract";
import type { ImportPlan, ImportRow } from "@iorder/shared/server/data-transfer/transfer";
import { adminApiError, readAdminJson } from "@/lib/admin-api";
import { saveResponseAsFile } from "@/lib/download-file";
import { AdminButton } from "@/components/admin/ui/admin-button";
import { AdminFileIcon, fileKindOf } from "@/components/admin/ui/admin-file-icon";
import { AdminNotice, AdminStatusBadge, useAdminToast, type AdminFeedbackTone } from "@/components/admin/ui/admin-feedback";
import { AdminPopover } from "@/components/admin/ui/admin-popover";
import { AdminHelpTip } from "@/components/admin/ui/admin-help-tip";
import { AdminSidePanel } from "@/components/admin/ui/admin-side-panel";
import { useAdminPermissions } from "@/components/admin/ui/admin-permissions";
import { AdminSelect } from "./ui/admin-select";

// Khung nhập Word kéo theo bộ soạn thảo Tiptap (~500 KB): chỉ tải khi người dùng mở, không nạp cùng màn danh sách.
const WordImportPanel = dynamic(() => import("@/components/admin/word-import-panel").then((loaded) => loaded.WordImportPanel), { ssr: false });

const actionLabels: Record<ImportRow["action"], { label: string; tone: AdminFeedbackTone }> = {
  create: { label: "Thêm mới", tone: "success" },
  update: { label: "Cập nhật", tone: "info" },
  unchanged: { label: "Không đổi", tone: "neutral" },
  error: { label: "Lỗi", tone: "error" },
};
const numberFormatter = new Intl.NumberFormat("vi-VN");
const shown = (value: string) => !value ? "(trống)" : /^\d{4,}$/.test(value) ? numberFormatter.format(Number(value)) : value.length > 120 ? `${value.slice(0, 120)}…` : value;

/**
 * Phạm vi xuất của màn danh sách. Đã chọn: các dòng đang tick. Đang lọc: mọi mục khớp bộ lọc (không chỉ trang đang xem) —
 * danh sách phân trang ở máy chủ gửi `filter` (cùng tên tham số với API danh sách), danh sách lọc trong trình duyệt gửi `ids`.
 * `base`: bộ lọc luôn kèm theo (ví dụ website nhánh của Thiết bị), để "Tất cả" là tất cả của màn này.
 */
export type TransferScope = {
  selectedIds?: readonly string[];
  filtered?: { count: number; filter?: Record<string, string | undefined>; ids?: readonly string[] } | null;
  total?: number;
  base?: Record<string, string>;
};
type ScopeKey = "selected" | "filtered" | "all";
type ExportFormat = "xlsx" | "csv" | "word";
const formatLabels: Record<ExportFormat, string> = { xlsx: "Excel (.xlsx)", csv: "CSV", word: "Word (.zip)" };
const formatHints: Record<ExportFormat, string> = { xlsx: "Cũng là file mẫu để sửa rồi nhập lại", csv: "Mở được bằng mọi phần mềm bảng tính", word: "Mỗi bài một file .docx, giữ định dạng và ảnh" };
const compactFilter = (filter: Record<string, string | undefined>) => Object.fromEntries(Object.entries(filter).filter((entry): entry is [string, string] => Boolean(entry[1])));

/** Các phạm vi có ở màn hiện tại, theo thứ tự mặc định: đang chọn dòng → các dòng đó; đang lọc → kết quả lọc; còn lại → tất cả. */
function scopeOptions(scope: TransferScope): { key: ScopeKey; label: string; count?: number }[] {
  const selected = scope.selectedIds?.length ?? 0;
  return [
    ...(selected ? [{ key: "selected" as const, label: "Đã chọn", count: selected }] : []),
    ...(scope.filtered ? [{ key: "filtered" as const, label: "Đang lọc", count: scope.filtered.count }] : []),
    { key: "all", label: "Tất cả", count: scope.filtered ? undefined : scope.total },
  ];
}

/** Thân yêu cầu xuất: mã các mục (đã chọn / đang lọc trong trình duyệt) hoặc bộ lọc gửi máy chủ. */
function exportBody(key: ScopeKey, scope: TransferScope, format: ExportFormat) {
  if (key === "selected") return { format, ids: scope.selectedIds };
  if (key === "filtered") return scope.filtered?.ids ? { format, ids: scope.filtered.ids } : { format, filter: compactFilter({ ...scope.base, ...scope.filtered?.filter }) };
  return scope.base ? { format, filter: scope.base } : { format };
}

/**
 * Một nút "Nhập / Xuất" mỗi màn danh sách (như "Import/Export" của Shopify): xuất Excel/CSV (cũng là file mẫu) theo phạm vi
 * đã chọn / đang lọc / tất cả, nhập lại có xem trước từng dòng thêm/cập nhật/lỗi. Bài viết/Hướng dẫn có thêm xuất/nhập Word.
 * Khớp theo đường dẫn (slug), hoặc tên/đường dẫn cũ với bảng không có slug; không xóa mục nào vắng mặt trong file.
 */
export function DataTransferActions({ dataset, label, module, word, scope = {} }: { dataset: TransferDatasetId; label: string; module: CmsModuleKey; word?: "posts" | "guides"; scope?: TransferScope }) {
  const { can, canAny } = useAdminPermissions();
  const { show } = useAdminToast();
  const [panel, setPanel] = useState<"sheet" | "word" | null>(null);
  const [picked, setPicked] = useState<ScopeKey | null>(null);
  const [exporting, setExporting] = useState<ExportFormat | null>(null);
  const exportHref = (format: ExportFormat) => `/api/v1/admin/data-transfer/${dataset}?format=${format}`;
  const canImport = canAny([`${module}.create`, `${module}.update`] as Parameters<typeof canAny>[0]);
  const noun = label.toLocaleLowerCase("vi");
  if (!can(`${module}.view` as Parameters<typeof can>[0])) return null;
  const selected = scope.selectedIds?.length ?? 0;
  const options = scopeOptions(scope);
  // Mỗi lần mở menu chọn lại phạm vi mặc định theo ngữ cảnh.
  const active = options.find((option) => option.key === picked) ?? options[0];
  const emptyScope = active.count === 0;
  // Đóng menu <details> khi chọn một mục.
  const choose = (event: MouseEvent<HTMLElement>, next?: "sheet" | "word") => { event.currentTarget.closest("details")?.removeAttribute("open"); if (next) setPanel(next); };
  const resetOnOpen = (event: SyntheticEvent<HTMLDetailsElement>) => { if (event.currentTarget.open) setPicked(null); };

  async function download(event: MouseEvent<HTMLButtonElement>, format: ExportFormat) {
    const menu = event.currentTarget.closest("details");
    const body = exportBody(active.key, scope, format);
    setExporting(format);
    try {
      const response = await fetch(`/api/v1/admin/data-transfer/${dataset}/export`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      if (!response.ok) throw adminApiError(await readAdminJson(response), "Không xuất được file lúc này. Vui lòng thử lại.");
      const count = Number(response.headers.get("x-export-count")) || undefined;
      const name = await saveResponseAsFile(response, `${dataset}.${format === "word" ? "zip" : format}`);
      menu?.removeAttribute("open");
      show(`Đã tải ${name}${count ? ` (${count} ${format === "word" ? "bài" : "mục"})` : ""}.`, "success");
    } catch (cause) {
      show(cause instanceof Error ? cause.message : "Không xuất được file lúc này. Vui lòng thử lại.", "error");
    } finally {
      setExporting(null);
    }
  }

  const formats: ExportFormat[] = word ? ["xlsx", "csv", "word"] : ["xlsx", "csv"];
  return <>
    <AdminPopover className="admin-create-menu" label={`Nhập hoặc xuất ${noun}`} onToggle={resetOnOpen} trigger={<span className="admin-button admin-button--export admin-file-tone--excel"><FileSpreadsheet aria-hidden="true" size={16} /><span className="admin-button__label">Nhập / Xuất</span>{selected ? <b className="admin-transfer-badge" title={`Đang chọn ${selected} dòng`}>{selected}</b> : null}<ChevronDown aria-hidden="true" size={14} /></span>}>
      <div className="admin-header-popover admin-header-popover--menu admin-transfer-menu">
        <span className="admin-transfer-menu__group">{options.length > 1 ? "Xuất file" : `Xuất tất cả${active.count !== undefined ? ` (${numberFormatter.format(active.count)})` : ""}`}</span>
        {options.length > 1 ? <div aria-label="Phạm vi xuất" className="admin-transfer-scope" role="radiogroup">
          {options.map((option) => <button aria-checked={option.key === active.key} className="admin-transfer-scope__option" key={option.key} onClick={() => setPicked(option.key)} role="radio" type="button">
            <span>{option.label}</span>{option.count !== undefined ? <b>{numberFormatter.format(option.count)}</b> : null}
          </button>)}
        </div> : null}
        {formats.map((format) => <button aria-busy={exporting === format || undefined} className="admin-transfer-menu__item" disabled={Boolean(exporting) || emptyScope} key={format} onClick={(event) => void download(event, format)} title={emptyScope ? "Không có mục nào trong phạm vi này" : formatHints[format]} type="button">
          <AdminFileIcon action="export" kind={format === "xlsx" ? "excel" : format} size="sm" /><span><strong>{exporting === format ? "Đang tạo file…" : formatLabels[format]}</strong></span>
        </button>)}
        {canImport || (word && can("posts.create")) ? <span className="admin-transfer-menu__group">Nhập file</span> : null}
        {canImport ? <button className="admin-transfer-menu__item" onClick={(event) => choose(event, "sheet")} title="Xem trước thay đổi rồi mới áp dụng" type="button"><AdminFileIcon action="import" kind="excel" size="sm" /><span><strong>Từ Excel/CSV…</strong></span></button> : null}
        {word && can("posts.create") ? <button className="admin-transfer-menu__item" onClick={(event) => choose(event, "word")} title="Nhiều file .docx thành bài nháp" type="button"><AdminFileIcon action="import" kind="word" size="sm" /><span><strong>Từ Word…</strong></span></button> : null}
      </div>
    </AdminPopover>
    {panel === "sheet" ? <ImportPanel dataset={dataset} exportHref={exportHref} label={label} onClose={() => setPanel(null)} /> : null}
    {panel === "word" && word ? <WordImportPanel kind={word} onClose={() => setPanel(null)} /> : null}
  </>;
}

// Cột dùng để khớp dòng với mục đang có. Bảng không có slug khớp theo tên hoặc đường dẫn cũ.
const matchColumns: Partial<Record<TransferDatasetId, { column: string; example: string; note?: string }>> = {
  partners: { column: "Tên", example: "tên và thứ tự", note: "Đổi tên trong file sẽ thành mục mới; muốn đổi tên hãy sửa trong màn này." },
  testimonials: { column: "Người đánh giá", example: "người đánh giá và thứ tự", note: "Đổi tên người đánh giá trong file sẽ thành mục mới; muốn đổi tên hãy sửa trong màn này." },
  posts: { column: "Đường dẫn", example: "đường dẫn và trạng thái", note: "Chuyên mục, thẻ chưa có sẽ được tạo khi xác nhận (ghi lệch dấu hoặc hoa thường vẫn nhận ra mục đã có); tiêu đề trùng bài đã có hoặc trùng dòng khác bị báo lỗi." },
  guides: { column: "Đường dẫn", example: "đường dẫn và trạng thái", note: "Chuyên mục, thẻ chưa có sẽ được tạo khi xác nhận (ghi lệch dấu hoặc hoa thường vẫn nhận ra mục đã có); tiêu đề trùng hướng dẫn đã có hoặc trùng dòng khác bị báo lỗi." },
  redirects: { column: "Đường dẫn cũ", example: "đường dẫn cũ và cột Đang bật", note: "Vòng lặp chuyển hướng được báo ngay khi xem trước." },
};

type ImportResult = z.infer<typeof importResultSchema>;

/** Phiên bản lúc xem trước của các dòng sẽ ghi, để máy chủ phát hiện người khác vừa sửa. */
function expectedVersions(plan: ImportPlan) {
  return JSON.stringify(Object.fromEntries(plan.rows.filter((row) => row.action === "create" || row.action === "update").map((row) => [row.slug, row.version])));
}

function importFormData(file: File, mode: "sheets" | "preview" | "apply", sheet: string, plan: ImportPlan | null) {
  const body = new FormData();
  body.set("file", file);
  body.set("mode", mode);
  if (sheet && mode !== "sheets") body.set("sheet", sheet);
  if (mode === "apply" && plan) body.set("expected", expectedVersions(plan));
  if (mode === "apply" && plan?.newGroups) body.set("groups", JSON.stringify(plan.newGroups));
  return body;
}

function importSummary(result: ImportResult, label: string, plan: ImportPlan | null) {
  const groups = result.createdGroups?.length ? ` Đã tạo ${plan?.newGroups?.some((group) => group.kind) ? "" : "nhóm "}${result.createdGroups.join(", ")}.` : "";
  return `Đã thêm ${result.created}, cập nhật ${result.updated} ${label.toLocaleLowerCase("vi")}.${groups}`;
}

function isPlanBlocked(plan: ImportPlan | null, changes: number) {
  return !plan || plan.fileErrors.length > 0 || plan.counts.error > 0 || changes === 0;
}

function ImportFooter({ busy, file, plan, sheets, sheet, confirming, blocked, onClose, onConfirming, onSend }: { busy: boolean; file: File | null; plan: ImportPlan | null; sheets: string[] | null; sheet: string; confirming: boolean; blocked: boolean; onClose: () => void; onConfirming: (confirming: boolean) => void; onSend: (mode: "sheets" | "preview" | "apply") => void }) {
  const next = confirming ? <><AdminButton disabled={busy} onClick={() => onConfirming(false)} variant="secondary">Quay lại</AdminButton><AdminButton disabled={busy || blocked} onClick={() => onSend("apply")}>{busy ? "Đang áp dụng…" : "Xác nhận nhập"}</AdminButton></>
    : plan ? <AdminButton disabled={busy || blocked} onClick={() => onConfirming(true)}>Tiếp tục xác nhận</AdminButton>
    : sheets === null ? <AdminButton disabled={busy || !file} onClick={() => onSend("sheets")}>{busy ? "Đang đọc file…" : "Tiếp tục"}</AdminButton>
    : <AdminButton disabled={busy || !file || (sheets.length > 0 && !sheet)} onClick={() => onSend("preview")}>{busy ? "Đang kiểm tra…" : "Kiểm tra dữ liệu"}</AdminButton>;
  return <>
    <AdminButton disabled={busy} onClick={onClose} variant="secondary">Đóng</AdminButton>
    {next}
  </>;
}

function NewGroupsNotice({ plan }: { plan: ImportPlan }) {
  const groups = plan.newGroups;
  if (groups?.some((group) => group.kind)) return <AdminNotice tone="info">Sẽ tạo khi xác nhận: {(["category", "tag"] as const).map((kind) => ({ kind, names: groups.filter((group) => group.kind === kind).map((group) => group.name) })).filter((item) => item.names.length).map((item) => `${item.names.length} ${item.kind === "category" ? "chuyên mục" : "thẻ"} (${item.names.join(", ")})`).join("; ")}.</AdminNotice>;
  if (!groups?.length) return null;
  return <AdminNotice tone="info">Sẽ tạo {groups.length} nhóm khi xác nhận: {groups.map((group) => group.name).join(", ")}. {groups.some((group) => !group.isEnabled) ? "Nhóm mới sẽ được ẩn trên website cho đến khi người có quyền xuất bản bật hiển thị." : "Nhóm mới sẽ hiển thị trên website."}</AdminNotice>;
}

function changeText(change: ImportRow["changes"][number], value: string) {
  return change.field === "specificationGroups" ? value || "(trống)" : shown(value);
}

function ChangeItem({ change, action }: { change: ImportRow["changes"][number]; action: ImportRow["action"] }) {
  const specs = change.field === "specificationGroups";
  return <li style={specs ? { whiteSpace: "pre-wrap" } : undefined}><span>{change.header}:</span> {action === "create" ? specs ? change.after : shown(change.after) : <><del>{changeText(change, change.before)}</del> → <ins>{changeText(change, change.after)}</ins></>}</li>;
}

function ImportRowItem({ row }: { row: ImportRow }) {
  return <li className={`admin-import__row admin-import__row--${row.action}`}>
    <div><strong>{row.label}</strong><small>Dòng {row.row}{row.slug ? ` · ${row.slug}` : ""}</small><AdminStatusBadge tone={actionLabels[row.action].tone}>{actionLabels[row.action].label}</AdminStatusBadge></div>
    {row.errors.length ? <ul className="admin-import__errors">{row.errors.map((message) => <li key={message}>{message}</li>)}</ul> : null}
    {row.changes.length && row.action !== "error" ? <ul className="admin-import__changes">{row.changes.map((change) => <ChangeItem action={row.action} change={change} key={change.field} />)}</ul> : null}
  </li>;
}

function ImportPlanPreview({ plan, changes, busy, showUnchanged, onShowUnchanged, onRecheck }: { plan: ImportPlan; changes: number; busy: boolean; showUnchanged: boolean; onShowUnchanged: (show: boolean) => void; onRecheck: () => void }) {
  const rows = plan.rows.filter((row) => showUnchanged || row.action !== "unchanged");
  const hasErrors = plan.fileErrors.length || plan.counts.error;
  return <section aria-label="Kết quả xem trước" className="admin-import__preview">
    <div className="admin-import__counts">
      {(["create", "update", "unchanged", "error"] as const).map((action) => <AdminStatusBadge key={action} tone={plan.counts[action] ? actionLabels[action].tone : "neutral"}>{actionLabels[action].label}: {plan.counts[action]}</AdminStatusBadge>)}
    </div>
    {plan.fileErrors.map((message) => <AdminNotice key={message} tone="error">{message}</AdminNotice>)}
    <NewGroupsNotice plan={plan} />
    {plan.ignoredHeaders.length ? <AdminNotice tone="info">Bỏ qua cột không nhận ra: {plan.ignoredHeaders.join(", ")}.</AdminNotice> : null}
    {plan.counts.error ? <AdminNotice tone="warning">Sửa các dòng lỗi trong file rồi chọn lại file để xem trước; chỉ áp dụng được khi không còn lỗi.</AdminNotice> : changes === 0 && !plan.fileErrors.length ? <AdminNotice tone="info">File không có thay đổi nào so với dữ liệu hiện tại.</AdminNotice> : null}
    {hasErrors ? <AdminButton disabled={busy} onClick={onRecheck} variant="secondary">Kiểm tra lại</AdminButton> : null}
    {plan.counts.unchanged ? <label className="admin-import__toggle"><input checked={showUnchanged} onChange={(event) => onShowUnchanged(event.target.checked)} type="checkbox" />Hiện cả {plan.counts.unchanged} dòng không đổi</label> : null}
    <ul className="admin-import__rows">{rows.map((row) => <ImportRowItem key={`${row.row}-${row.slug}`} row={row} />)}</ul>
  </section>;
}

function ImportPanel({ dataset, exportHref, label, onClose }: { dataset: TransferDatasetId; exportHref: (format: "xlsx" | "csv" | "word") => string; label: string; onClose: () => void }) {
  const router = useRouter();
  const { show } = useAdminToast();
  const [file, setFile] = useState<File | null>(null);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showUnchanged, setShowUnchanged] = useState(false);
  const [sheets, setSheets] = useState<string[] | null>(null);
  const [sheet, setSheet] = useState("");
  const [confirming, setConfirming] = useState(false);
  const changes = plan ? plan.counts.create + plan.counts.update : 0;
  const blocked = isPlanBlocked(plan, changes);
  const noun = label.toLocaleLowerCase("vi");

  function receiveSheets(payload: unknown) {
    const parsed = z.object({ sheets: z.array(z.string().min(1).max(31)) }).safeParse(payload);
    if (!parsed.success) throw new Error("Không đọc được danh sách sheet. Vui lòng thử lại.");
    setSheets(parsed.data.sheets);
    setSheet(parsed.data.sheets.length === 1 ? parsed.data.sheets[0] : "");
  }

  function receivePlan(payload: unknown) {
    const parsed = importPlanSchema.safeParse((payload as { plan?: unknown })?.plan);
    if (!parsed.success) throw new Error("Phản hồi xem trước không hợp lệ. Vui lòng thử lại.");
    setPlan(parsed.data);
  }

  function receiveResult(payload: unknown) {
    const result = importResultSchema.safeParse((payload as { result?: unknown })?.result);
    if (!result.success) throw new Error("Phản hồi nhập dữ liệu không hợp lệ. Vui lòng tải lại trang để kiểm tra.");
    const summary = importSummary(result.data, label, plan);
    router.refresh();
    if (result.data.failed) {
      // Các dòng trước đã ghi (có phiên bản để khôi phục); dừng ở dòng lỗi.
      setPlan(null);
      setError(`${summary} Dừng ở dòng ${result.data.failed.row} (${result.data.failed.slug}): ${result.data.failed.message}`);
      return;
    }
    show(summary, "success");
    onClose();
  }

  async function send(mode: "sheets" | "preview" | "apply") {
    if (!file || busy) return;
    const body = importFormData(file, mode, sheet, plan);
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/v1/admin/data-transfer/${dataset}`, { method: "POST", body });
      const payload = await readAdminJson(response);
      if (!response.ok && response.status !== 207) throw adminApiError(payload, mode === "preview" ? "Không đọc được file." : "Không áp dụng được thay đổi.");
      if (mode === "sheets") receiveSheets(payload);
      else if (mode === "preview") receivePlan(payload);
      else receiveResult(payload);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không xử lý được file lúc này.");
      // Phiên bản đổi hoặc file còn lỗi: phải xem trước lại.
      if (mode === "apply") { setPlan(null); setConfirming(false); }
    } finally {
      setBusy(false);
    }
  }

  function choose(event: FormEvent<HTMLInputElement>) {
    setFile(event.currentTarget.files?.[0] ?? null);
    setPlan(null); setSheets(null); setSheet(""); setConfirming(false); setError("");
  }

  const match = matchColumns[dataset] ?? { column: "Đường dẫn", example: "đường dẫn và giá" };
  return <AdminSidePanel isOpen label={`Nhập ${noun} từ file`} onClose={busy ? () => undefined : onClose} footer={<ImportFooter blocked={blocked} busy={busy} confirming={confirming} file={file} onClose={onClose} onConfirming={setConfirming} onSend={(mode) => void send(mode)} plan={plan} sheet={sheet} sheets={sheets} />}>
    <div className="admin-import">
      <header><div className="admin-label-row"><h2>Nhập {noun} từ file</h2><AdminHelpTip label="Hướng dẫn nhập file">Mỗi dòng một mục, khớp theo cột {match.column}: trùng thì cập nhật, mới thì thêm; không xóa mục vắng mặt. {match.note ?? ""} Chọn file tối đa 2 MB, chọn sheet Excel, kiểm tra rồi xác nhận; mỗi mục thay đổi có phiên bản để khôi phục.</AdminHelpTip></div></header>
      <div className="admin-label-row"><span>Tải file mẫu: <a download href={exportHref("xlsx")}>Excel</a> hoặc <a download href={exportHref("csv")}>CSV</a>.</span><AdminHelpTip label="Giải thích cách sửa file">Giữ dòng tiêu đề. Chỉ cập nhật các cột còn trong file, ví dụ {match.example}. Ô trống ở cột số, Có/Không, trạng thái giữ nguyên; ô trống ở cột chữ hoặc danh sách xóa nội dung. Không muốn đổi thì xóa cột khỏi file.</AdminHelpTip>{dataset === "equipment" ? <AdminHelpTip label="Cách ghi thông số kỹ thuật">Trong cột Thông số kỹ thuật, ghi mỗi nhóm trên một dòng dạng [Tên nhóm], tiếp theo mỗi thông số một dòng dạng Tên: Giá trị. Xuống dòng trong ô bằng Alt+Enter. Ô trống xóa thông số; xóa cột để giữ nguyên. Với ký tự đặc biệt, giữ dấu \ trong file xuất.</AdminHelpTip> : null}</div>
      <label className="admin-import__file"><AdminFileIcon action="import" kind={file ? fileKindOf(file.name) : "excel"} /><span>{file ? file.name : "Chọn file .xlsx hoặc .csv"}</span><input accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={busy} onChange={choose} type="file" /></label>
      {sheets?.length ? <label className="admin-field">Sheet cần nhập<AdminSelect disabled={busy} value={sheet} onChange={(event) => { setSheet(event.target.value); setPlan(null); setConfirming(false); }}><option value="">Chọn sheet</option>{sheets.map((name) => <option key={name} value={name}>{name}</option>)}</AdminSelect></label> : null}
      {error ? <AdminNotice tone="error">{error}</AdminNotice> : null}
      {confirming && plan ? <AdminNotice tone="info">Xác nhận nhập {file?.name}{sheet ? ` · sheet ${sheet}` : ""}: thêm {plan.counts.create}, cập nhật {plan.counts.update}. Dữ liệu sẽ được kiểm tra lại trước khi lưu.</AdminNotice> : null}
      {plan ? <ImportPlanPreview busy={busy} changes={changes} onRecheck={() => void send("preview")} onShowUnchanged={setShowUnchanged} plan={plan} showUnchanged={showUnchanged} /> : null}
    </div>
  </AdminSidePanel>;
}
