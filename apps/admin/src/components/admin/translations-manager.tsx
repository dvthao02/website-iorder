"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { translationImportPlanSchema, translationImportResultSchema, type TranslationExportScope, type TranslationImportPlan, type TranslationOverview } from "@iorder/shared/server/translations/translations.contract";
import { adminApiError, readAdminJson, requestAdminJson } from "../../lib/admin-api";
import { saveResponseAsFile } from "../../lib/download-file";
import { AdminButton } from "./ui/admin-button";
import { AdminFileIcon, fileKindOf } from "./ui/admin-file-icon";
import { AdminNotice, AdminStatusBadge, useAdminToast, type AdminFeedbackTone } from "./ui/admin-feedback";
import { AdminHelpTip } from "./ui/admin-help-tip";
import { AdminPageBarActions } from "./ui/admin-page-bar";
import { useAdminPermissions } from "./ui/admin-permissions";
import { AdminSelect } from "./ui/admin-select";

type Locale = TranslationOverview["locales"][number];
type AvailableLocale = TranslationOverview["available"][number];

const numberFormatter = new Intl.NumberFormat("vi-VN");
const percentFormatter = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
const shown = (value: string) => !value ? "(trống)" : value.length > 140 ? `${value.slice(0, 140)}…` : value;
const countLabels: Array<{ key: keyof TranslationImportPlan["counts"]; label: string; tone: AdminFeedbackTone }> = [
  { key: "create", label: "Thêm mới", tone: "success" },
  { key: "update", label: "Cập nhật", tone: "info" },
  { key: "kept", label: "Giữ bản đã có", tone: "neutral" },
  { key: "unchanged", label: "Không đổi", tone: "neutral" },
  { key: "empty", label: "Ô dịch trống", tone: "neutral" },
  { key: "stale", label: "Câu gốc đã đổi", tone: "warning" },
  { key: "invalid", label: "Dòng không hợp lệ", tone: "warning" },
];
const statusLabels = { create: { label: "Thêm mới", tone: "success" }, update: { label: "Cập nhật", tone: "info" }, kept: { label: "Giữ bản đã có", tone: "neutral" } } as const;

/**
 * Màn "Đa ngôn ngữ": hàng đầu có lời nhắn ngắn và ô thêm ngôn ngữ từ danh mục (gỡ được ngôn ngữ chưa có bản dịch nào), dưới là mỗi ngôn ngữ một
 * bảng gập (chỉ một bảng mở một lúc; mặc định mở bảng đầu, ngôn ngữ vừa thêm thì mở luôn). Dòng tóm tắt của bảng gập đã đủ tên, tiến độ và số câu còn thiếu.
 * Mở ra thấy ngay còn thiếu ở vùng nào, rồi hai bước: tải file về để dịch (chỉ câu chưa dịch hay tất cả, Excel hoặc CSV; vùng và gợi ý nằm trong phần tùy chọn)
 * và tải file đã dịch lên (chọn hoặc kéo thả là kiểm tra luôn, xem trước rồi mới áp dụng). Nhập chỉ thêm các câu chưa có bản dịch; bản dịch đã có giữ nguyên
 * trừ khi người dùng bật "cập nhật cả bản dịch đã có".
 */
export function TranslationsManager({ overview }: { overview: TranslationOverview | null }) {
  const router = useRouter();
  return <TranslationsView onRefresh={() => router.refresh()} overview={overview} />;
}

/**
 * Bảng ngôn ngữ nào đang mở sau một sự kiện mở/đóng: bảng vừa mở là bảng duy nhất mở; đóng đúng bảng đang mở thì không bảng nào mở; sự kiện đóng của một bảng
 * đã bị gập vì bảng khác vừa mở (trình duyệt bắn sự kiện cả khi mã đổi thuộc tính `open`) thì bỏ qua, không làm gập bảng mới.
 */
export function nextOpenLocale(current: string | null, code: string, open: boolean) {
  return open ? code : current === code ? null : current;
}

/** Bảng đang mở trên màn hình: bảng đã chọn mở mà vừa bị gỡ khỏi danh sách thì chuyển sang bảng đầu; người dùng tự đóng hết (null) thì giữ nguyên. */
export function visibleOpenLocale(current: string | null, codes: readonly string[]) {
  return current !== null && !codes.includes(current) ? codes[0] ?? null : current;
}

/** Tên ngôn ngữ giữa câu thông báo: chỉ hạ chữ đầu ("Tiếng Nhật" → "tiếng Nhật"), giữ nguyên tên riêng phía sau. */
export function inSentence(label: string) {
  return label.charAt(0).toLocaleLowerCase("vi") + label.slice(1);
}

/** Phần hiển thị của màn "Đa ngôn ngữ" (tách khỏi router để kiểm thử được); `onRefresh` tải lại số liệu sau khi nhập. */
export function TranslationsView({ onRefresh, overview }: { onRefresh: () => void; overview: TranslationOverview | null }) {
  if (!overview) return <AdminNotice tone="error">Không tải được tổng quan bản dịch. Hãy tải lại trang hoặc thử lại sau.</AdminNotice>;
  return <TranslationsContent onRefresh={onRefresh} overview={overview} />;
}

function TranslationsContent({ onRefresh, overview }: { onRefresh: () => void; overview: TranslationOverview }) {
  const { show } = useAdminToast();
  const [saving, setSaving] = useState(false);

  // Gửi cả danh sách ngôn ngữ mong muốn kèm version đã đọc; người khác vừa đổi (409) thì báo và không ghi.
  async function saveLocales(codes: string[], success: string, hidden?: string[]) {
    if (saving) return false;
    setSaving(true);
    try {
      await requestAdminJson("/api/v1/admin/translations", "PUT", { locales: codes, ...(hidden ? { hidden } : {}), expectedVersion: overview.version }, "Không lưu được danh sách ngôn ngữ.");
      show(success, "success");
      onRefresh();
      return true;
    } catch (cause) {
      show(cause instanceof Error ? cause.message : "Không lưu được danh sách ngôn ngữ lúc này.", "error");
      return false;
    } finally {
      setSaving(false);
    }
  }

  const codes = overview.locales.map((locale) => locale.code);
  const hiddenCodes = overview.locales.filter((locale) => !locale.visible).map((locale) => locale.code);
  // Bật/tắt hiển thị cho khách: có hiệu lực ngay (website cập nhật trong khoảng 15 giây); bản dịch luôn được giữ.
  const setVisible = (locale: Locale, visible: boolean) => void saveLocales(codes, visible ? `Đã bật ${inSentence(locale.label)} cho khách.` : `Đã tắt ${inSentence(locale.label)}: khách không còn thấy ngôn ngữ này, bản dịch vẫn được giữ.`, visible ? hiddenCodes.filter((code) => code !== locale.code) : [...hiddenCodes, locale.code]);
  // Chỉ một bảng mở một lúc: mặc định bảng đầu; mở bảng khác thì bảng đang mở gập lại; ngôn ngữ vừa thêm mở luôn.
  const [openCode, setOpenCode] = useState<string | null>(overview.locales[0]?.code ?? null);
  const openNow = visibleOpenLocale(openCode, codes);
  const toggle = (code: string, open: boolean) => setOpenCode((current) => nextOpenLocale(visibleOpenLocale(current, codes), code, open));
  async function addLocale(locale: AvailableLocale) {
    const added = await saveLocales([...codes, locale.code], `Đã thêm ${inSentence(locale.label)}. Mở bảng của ngôn ngữ này để xuất file và bắt đầu dịch.`);
    if (added) setOpenCode(locale.code);
    return added;
  }
  return <div className="grid gap-3">
    <AdminPageBarActions><AddLocale available={overview.available} busy={saving} onAdd={addLocale} /></AdminPageBarActions>
    {overview.locales.length === 0 ? <AdminNotice tone="info">Chưa thêm ngôn ngữ nào. Chọn ở ô “Chọn ngôn ngữ để thêm” trên đầu màn để bắt đầu dịch. Nút chọn ngôn ngữ chỉ hiện trên website khi ngôn ngữ đó đã có bản dịch.</AdminNotice> : null}
    {overview.locales.map((locale) => <LocaleCard groups={overview.groups} key={locale.code} locale={locale} onRefresh={onRefresh} onRemove={() => void saveLocales(codes.filter((code) => code !== locale.code), `Đã gỡ ${inSentence(locale.label)}.`)} onToggle={(open) => toggle(locale.code, open)} onVisibleChange={(visible) => setVisible(locale, visible)} open={openNow === locale.code} removing={saving} total={overview.total} />)}
  </div>;
}

/** Chọn thêm một ngôn ngữ từ danh mục (chỉ người có quyền sửa cài đặt thấy), gọn trên một hàng. Thêm xong chưa làm website đổi gì cho tới khi nhập bản dịch. */
function AddLocale({ available, busy, onAdd }: { available: AvailableLocale[]; busy: boolean; onAdd: (locale: AvailableLocale) => Promise<boolean> }) {
  const { can } = useAdminPermissions();
  const [code, setCode] = useState("");
  if (!can("settings.update")) return null;
  if (available.length === 0) return <small className="admin-text-muted">Đã thêm mọi ngôn ngữ trong danh mục.</small>;
  const chosen = available.find((locale) => locale.code === code);
  return <form className="admin-translation-add" onSubmit={(event) => { event.preventDefault(); if (chosen) void onAdd(chosen).then((added) => { if (added) setCode(""); }); }}>
    <label className="sr-only" htmlFor="translation-add-locale">Ngôn ngữ cần thêm</label>
    <AdminSelect disabled={busy} id="translation-add-locale" onChange={(event) => setCode(event.target.value)} value={code}>
      <option value="">Chọn ngôn ngữ để thêm…</option>
      {available.map((locale) => <option key={locale.code} value={locale.code}>{locale.name} · {locale.label} ({locale.code})</option>)}
    </AdminSelect>
    <AdminButton disabled={busy || !chosen} type="submit">{busy ? "Đang lưu…" : "Thêm ngôn ngữ"}</AdminButton>
  </form>;
}

type TranslationGroup = TranslationOverview["groups"][number];
type ScopeOption = { value: TranslationExportScope; title: string; count: number; disabled?: boolean };

// Vùng còn câu chưa dịch, nhiều nhất đứng trước: nhìn là biết đang thiếu ở đâu.
function missingGroupsOf(groups: TranslationGroup[], locale: Locale) {
  return groups.map((group) => ({ ...group, missing: locale.missingByGroup[group.id] ?? 0 })).filter((group) => group.missing > 0).sort((a, b) => b.missing - a.missing);
}

// Một dòng nói rõ lựa chọn đang áp dụng (thay cho mô tả dài dưới từng lựa chọn).
function scopeHintText(complete: boolean, scope: TranslationExportScope) {
  if (complete) return "Đã dịch đủ, không còn câu nào để xuất riêng; tải tất cả để rà soát hoặc sửa bản dịch cũ.";
  return scope === "missing" ? "File chỉ gồm những câu còn thiếu." : "Mọi câu đang dùng trên website, kèm bản dịch đã điền sẵn. Dùng để rà soát hoặc sửa bản dịch cũ.";
}

function visibilityHintText(locale: Locale) {
  if (!locale.visible) return "Đang tắt: khách không thấy ngôn ngữ này. Bản dịch vẫn được giữ, bật lại là hiện ngay.";
  return locale.translated > 0 ? `Khách thấy nút chọn ${locale.name} ở đầu website.` : "Nút chọn ngôn ngữ chỉ hiện khi đã có ít nhất một bản dịch.";
}

function downloadMessage(name: string, rows: number, suggested: number) {
  const suggestedText = suggested ? `, ${numberFormatter.format(suggested)} ô dịch điền sẵn gợi ý` : "";
  return `Đã tạo file ${name}${rows ? ` (${numberFormatter.format(rows)} dòng${suggestedText})` : ""}.`;
}

function importStatusText(busy: boolean, plan: TranslationImportPlan | null, file: File | null) {
  if (busy) return plan ? "Đang áp dụng…" : "Đang kiểm tra file…";
  return file ? "Bấm hoặc kéo file khác vào để thay." : "Nhận .xlsx và .csv. Hệ thống kiểm tra trước, chưa lưu gì.";
}

function LocaleSummary({ locale, total, ratio, complete, switchDisabled, onVisibleChange }: { locale: Locale; total: number; ratio: number; complete: boolean; switchDisabled: boolean; onVisibleChange: (visible: boolean) => void }) {
  const visibilityHint = visibilityHintText(locale);
  const visibilityHintId = `translation-visibility-${locale.code}-hint`;
  return <summary>
    <span className="admin-translation__name">
      <strong>{locale.name}</strong>
      <small>{locale.label}</small>
    </span>
    <span className="admin-translation__progress">
      <span aria-label={`Tiến độ dịch ${locale.label}`} aria-valuemax={100} aria-valuemin={0} aria-valuenow={Math.round(ratio * 100)} className="admin-translation__bar" role="progressbar"><span style={{ width: `${ratio * 100}%` }} /></span>
      <small>{numberFormatter.format(locale.translated)}/{numberFormatter.format(total)} câu đã dịch ({percentFormatter.format(ratio * 100)}%)</small>
    </span>
    <AdminStatusBadge tone={complete ? "success" : "warning"}>{complete ? "Đã dịch đủ" : `Còn ${numberFormatter.format(locale.missing)} câu chưa dịch`}</AdminStatusBadge>
    <label className="admin-switch admin-translation__visibility" data-testid={`translation-visibility-${locale.code}`} onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()} title={visibilityHint}>
      <span className="sr-only" id={visibilityHintId}>{visibilityHint}</span>
      <input aria-describedby={visibilityHintId} aria-label="Hiện cho khách trên website" checked={locale.visible} disabled={switchDisabled} onChange={(event) => onVisibleChange(event.target.checked)} role="switch" type="checkbox" />
      <span aria-hidden="true" className="admin-switch__track"><span /></span>
      <span aria-hidden="true">{locale.visible ? "Đang hiện" : "Đang ẩn"}</span>
    </label>
  </summary>;
}

function LocaleFacts({ missingGroups, removable, removing, onRemove }: { missingGroups: ReturnType<typeof missingGroupsOf>; removable: boolean; removing: boolean; onRemove: () => void }) {
  return <div className="admin-translation__facts">
    {missingGroups.length ? <>
      <span>Còn thiếu ở</span>
      <ul aria-label="Số câu chưa dịch theo vùng" className="admin-translation__missing">{missingGroups.map((group) => <li key={group.id}>{group.label} <strong>{numberFormatter.format(group.missing)}</strong></li>)}</ul>
    </> : null}
    {removable ? <AdminButton disabled={removing} hideWithoutPermission onClick={onRemove} permission="settings.update" size="sm" variant="ghost">Gỡ ngôn ngữ</AdminButton> : null}
  </div>;
}

function ExportButton({ format, exporting, disabled, onDownload }: { format: "xlsx" | "csv"; exporting: "xlsx" | "csv" | null; disabled: boolean; onDownload: (format: "xlsx" | "csv") => void }) {
  const excel = format === "xlsx";
  return <button className={`admin-button admin-button--export ${excel ? "admin-file-tone--excel" : "admin-file-tone--csv"}`} disabled={disabled} onClick={() => onDownload(format)} type="button"><AdminFileIcon action="export" kind={excel ? "excel" : "csv"} size="sm" />{exporting === format ? "Đang tạo file…" : excel ? "Tải Excel (.xlsx)" : "Tải CSV"}</button>;
}

function GroupChoice({ group, count, checked, onChange }: { group: TranslationGroup; count: number; checked: boolean; onChange: (checked: boolean) => void }) {
  return <label className="admin-translation__group">
    <input checked={count > 0 && checked} disabled={count === 0} onChange={(event) => onChange(event.target.checked)} type="checkbox" />
    <span>{group.label}</span>
    <em>{count === 0 ? "đã dịch đủ" : `${numberFormatter.format(count)} câu`}</em>
  </label>;
}

function ExportSection({ locale, groups, scopes, scope, exporting, chosenCount, availableCount, groupCount, skipped, suggest, onScope, onSkipped, onSuggest, onDownload }: {
  locale: Locale;
  groups: TranslationGroup[];
  scopes: ScopeOption[];
  scope: TranslationExportScope;
  exporting: "xlsx" | "csv" | null;
  chosenCount: number;
  availableCount: number;
  groupCount: (group: TranslationGroup) => number;
  skipped: string[];
  suggest: boolean;
  onScope: (scope: TranslationExportScope) => void;
  onSkipped: (update: (list: string[]) => string[]) => void;
  onSuggest: (suggest: boolean) => void;
  onDownload: (format: "xlsx" | "csv") => void;
}) {
  const busy = Boolean(exporting);
  const downloadDisabled = busy || chosenCount === 0;
  return <section aria-label="Tải file về để dịch" className="admin-translation__section">
    <div className="admin-label-row">
      <h3>1. Tải file về để dịch</h3>
      <AdminHelpTip label="Giải thích: file xuất">Mỗi file gồm cả nội dung CMS và chữ cố định của giao diện website (đứng đầu file); mỗi dòng có khóa, câu tiếng Việt, ô điền bản dịch và nơi dùng. Các cột Dùng ở, Số nơi dùng, Vùng và Ghi chú chỉ để tham khảo (lọc hoặc sắp xếp theo “Số nơi dùng” để dịch câu lặp nhiều nhất trước).</AdminHelpTip>
    </div>
    <fieldset className="admin-translation__scopes" disabled={busy}>
      <legend className="sr-only">Các dòng cần xuất</legend>
      {scopes.map((item) => <label className={`admin-translation__scope${scope === item.value ? " admin-translation__scope--active" : ""}`} key={item.value}>
        <input checked={scope === item.value} disabled={item.disabled} name={`translation-scope-${locale.code}`} onChange={() => onScope(item.value)} type="radio" value={item.value} />
        <span><strong>{item.title}</strong> <em>{numberFormatter.format(item.count)} câu</em></span>
      </label>)}
    </fieldset>
    <small className="admin-text-muted">{scopeHintText(locale.missing === 0, scope)}</small>
    <div className="flex flex-wrap gap-2">
      <ExportButton disabled={downloadDisabled} exporting={exporting} format="xlsx" onDownload={onDownload} />
      <ExportButton disabled={downloadDisabled} exporting={exporting} format="csv" onDownload={onDownload} />
    </div>
    <small className="admin-text-muted">{chosenCount === 0 ? "Chọn ít nhất một vùng để tải file. " : ""}Điền bản dịch vào cột “{locale.code} · {locale.name}”; không sửa cột Khóa và cột tiếng Việt.</small>
    <details className="admin-translation__groups">
      <summary>Vùng cần dịch <small>({numberFormatter.format(chosenCount)}/{numberFormatter.format(availableCount)} vùng đã chọn)</small></summary>
      <fieldset className="admin-translation__group-list" disabled={busy}>
        <legend className="sr-only">Chọn vùng cần xuất</legend>
        <div className="admin-translation__group-actions">
          <AdminButton onClick={() => onSkipped(() => [])} size="sm" variant="ghost">Chọn tất cả</AdminButton>
          <AdminButton onClick={() => onSkipped(() => groups.map((group) => group.id))} size="sm" variant="ghost">Bỏ chọn tất cả</AdminButton>
        </div>
        {groups.map((group) => <GroupChoice checked={!skipped.includes(group.id)} count={groupCount(group)} group={group} key={group.id} onChange={(checked) => onSkipped((list) => checked ? list.filter((id) => id !== group.id) : [...list, group.id])} />)}
        <small className="admin-text-muted">Một câu dùng ở nhiều vùng được tính ở mỗi vùng, nên tổng các vùng có thể lớn hơn tổng số câu. Cột “Vùng” trong file cho biết từng câu thuộc vùng nào.</small>
      </fieldset>
    </details>
    {locale.suggestible > 0 ? <div className="admin-label-row">
      <label className="admin-import__toggle"><input checked={suggest} disabled={busy} onChange={(event) => onSuggest(event.target.checked)} type="checkbox" />Điền sẵn gợi ý từ câu giống đã dịch ({numberFormatter.format(locale.suggestible)} câu)</label>
      <AdminHelpTip label="Giải thích: gợi ý dịch">Chỉ áp dụng cho câu chưa dịch có câu giống đã dịch: chỉ khác hoa/thường, dấu câu cuối hoặc trùng chữ giao diện. Kiểm tra cột Ghi chú trong file rồi mới nhập.</AdminHelpTip>
    </div> : null}
  </section>;
}

function ImportActions({ plan, file, busy, changes, onApply, onRecheck }: { plan: TranslationImportPlan | null; file: File | null; busy: boolean; changes: number; onApply: () => void; onRecheck: () => void }) {
  if (plan) return <div><AdminButton disabled={busy || changes === 0} onClick={onApply}>{busy ? "Đang áp dụng…" : `Áp dụng ${numberFormatter.format(changes)} bản dịch`}</AdminButton></div>;
  return file && !busy ? <div><AdminButton onClick={onRecheck} variant="secondary">Kiểm tra lại</AdminButton></div> : null;
}

function ImportSection({ canImport, dragging, file, busy, plan, overwrite, changes, onChoose, onDragging, onOverwrite, onApply, onRecheck }: {
  canImport: boolean;
  dragging: boolean;
  file: File | null;
  busy: boolean;
  plan: TranslationImportPlan | null;
  overwrite: boolean;
  changes: number;
  onChoose: (event: FormEvent<HTMLInputElement>) => void;
  onDragging: (dragging: boolean) => void;
  onOverwrite: (overwrite: boolean) => void;
  onApply: () => void;
  onRecheck: () => void;
}) {
  return <section aria-label="Tải file đã dịch lên" className="admin-translation__section">
    <div className="admin-label-row">
      <h3>2. Tải file đã dịch lên</h3>
      <AdminHelpTip label="Giải thích: nhập file">File đầy đủ hay file chỉ có câu chưa dịch đều nhập được. Xuất lại bất cứ lúc nào để thấy câu mới hoặc câu vừa sửa. Câu đã có bản dịch chỉ bị thay khi bật “Cập nhật cả bản dịch đã có”.</AdminHelpTip>
    </div>
    {canImport ? <>
      <label className={`admin-import__file admin-translation__drop${dragging ? " admin-translation__drop--over" : ""}`}>
        <AdminFileIcon action="import" kind={file ? fileKindOf(file.name) : "excel"} />
        <strong>{file ? file.name : "Kéo file vào đây hoặc bấm để chọn"}</strong>
        <small aria-live="polite">{importStatusText(busy, plan, file)}</small>
        <input accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" aria-label="Chọn file bản dịch" disabled={busy} onChange={onChoose} onDragEnter={() => onDragging(true)} onDragLeave={() => onDragging(false)} onDrop={() => onDragging(false)} type="file" />
      </label>
      <label className="admin-import__toggle"><input checked={overwrite} disabled={busy} onChange={(event) => onOverwrite(event.target.checked)} type="checkbox" />Cập nhật cả bản dịch đã có (mặc định chỉ thêm câu còn thiếu)</label>
      <ImportActions busy={busy} changes={changes} file={file} onApply={onApply} onRecheck={onRecheck} plan={plan} />
    </> : <AdminNotice tone="info">Bạn chỉ xem và xuất được file; nhập bản dịch cần quyền sửa cài đặt website.</AdminNotice>}
  </section>;
}

function ImportPreview({ plan, changes }: { plan: TranslationImportPlan; changes: number }) {
  return <section aria-label="Kết quả xem trước" className="admin-import__preview">
    <div className="admin-import__counts">{countLabels.filter((item) => item.key === "create" || item.key === "update" || plan.counts[item.key] > 0).map((item) => <AdminStatusBadge key={item.key} tone={plan.counts[item.key] ? item.tone : "neutral"}>{item.label}: {numberFormatter.format(plan.counts[item.key])}</AdminStatusBadge>)}</div>
    {changes === 0 ? <AdminNotice tone="info">{plan.counts.kept ? "Mọi câu trong file đã có bản dịch. Bật “Cập nhật cả bản dịch đã có” nếu muốn thay bằng nội dung trong file." : "File không có bản dịch mới để thêm."}</AdminNotice> : null}
    {plan.counts.stale ? <AdminNotice tone="warning">{numberFormatter.format(plan.counts.stale)} dòng bị bỏ qua vì câu tiếng Việt đã đổi hoặc không còn trên website từ lúc xuất file. Xuất file mới để dịch các câu đó.</AdminNotice> : null}
    {plan.problems.length ? <ul className="admin-import__rows" aria-label="Dòng cần xem lại">{plan.problems.map((problem) => <li className={`admin-import__row admin-import__row--${problem.skipped ? "error" : "unchanged"}`} key={`${problem.key}-${problem.skipped}`}>
      <div><strong>{shown(problem.source)}</strong><AdminStatusBadge tone={problem.skipped ? "error" : "warning"}>{problem.skipped ? "Bỏ qua" : "Cảnh báo"}</AdminStatusBadge></div>
      <ul className="admin-import__errors"><li>{problem.message}</li></ul>
    </li>)}</ul> : null}
    {plan.samples.length ? <ul className="admin-import__rows">{plan.samples.map((row) => <li className={`admin-import__row admin-import__row--${row.status}`} key={row.key}>
      <div><strong>{shown(row.source)}</strong><AdminStatusBadge tone={statusLabels[row.status].tone}>{statusLabels[row.status].label}</AdminStatusBadge></div>
      <ul className="admin-import__changes"><li><span>{row.before ? "Bản dịch hiện có" : "Bản dịch mới"}:</span> {row.before ? <>{shown(row.before)} → </> : null}{shown(row.after)}</li></ul>
    </li>)}</ul> : null}
    {plan.samples.length && changes > plan.samples.length ? <small className="admin-text-muted">Hiện {plan.samples.length} dòng đầu; tổng {numberFormatter.format(changes)} bản dịch sẽ được lưu.</small> : null}
  </section>;
}

function LocaleCard({ groups, locale, onRefresh, onRemove, onToggle, onVisibleChange, open, removing, total }: { groups: TranslationOverview["groups"]; locale: Locale; onRefresh: () => void; onRemove: () => void; onToggle: (open: boolean) => void; onVisibleChange: (visible: boolean) => void; open: boolean; removing: boolean; total: number }) {
  const { show } = useAdminToast();
  const { can } = useAdminPermissions();
  const canImport = can("settings.update");
  const [scopeChoice, setScopeChoice] = useState<TranslationExportScope>(locale.missing > 0 ? "missing" : "all");
  // Vùng đã bỏ chọn (mặc định không bỏ vùng nào = xuất mọi vùng) và có điền sẵn gợi ý hay không.
  const [skipped, setSkipped] = useState<string[]>([]);
  const [suggest, setSuggest] = useState(true);
  const [exporting, setExporting] = useState<"xlsx" | "csv" | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [overwrite, setOverwrite] = useState(false);
  const [plan, setPlan] = useState<TranslationImportPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const endpoint = `/api/v1/admin/translations/${locale.code}`;
  const complete = locale.missing === 0;
  // Ngôn ngữ chưa có bản dịch nào (kể cả bản dịch cũ không còn dùng) thì gỡ được mà không mất gì; đã có bản dịch thì giữ để không mất công dịch.
  const removable = locale.translated + locale.unused === 0;
  // Dịch đủ rồi (kể cả sau khi nhập xong) thì không còn gì để chọn "chỉ câu chưa dịch": tự về "tất cả".
  const scope: TranslationExportScope = complete ? "all" : scopeChoice;
  const ratio = total ? locale.translated / total : 0;
  const missingGroups = missingGroupsOf(groups, locale);
  const changes = plan ? plan.counts.create + plan.counts.update : 0;
  // Số câu của từng vùng theo phạm vi đang chọn (chưa dịch hoặc tất cả); vùng không còn câu nào để xuất thì khóa lại.
  const groupCount = (group: TranslationGroup) => scope === "missing" ? locale.missingByGroup[group.id] ?? 0 : group.total;
  const available = groups.filter((group) => groupCount(group) > 0);
  const chosen = available.filter((group) => !skipped.includes(group.id));
  const allChosen = chosen.length === available.length;
  const withSuggestions = suggest && locale.suggestible > 0;
  const query = new URLSearchParams({ scope });
  if (!allChosen) query.set("groups", chosen.map((group) => group.id).join(","));
  if (withSuggestions) query.set("suggest", "1");

  function fail(cause: unknown, fallback: string) {
    const message = cause instanceof Error ? cause.message : fallback;
    setError(message);
    show(message, "error");
  }

  async function download(format: "xlsx" | "csv") {
    if (exporting) return;
    setExporting(format); setError("");
    try {
      const response = await fetch(`${endpoint}?${new URLSearchParams({ format })}&${query}`);
      if (!response.ok) throw adminApiError(await readAdminJson(response), "Không tạo được file bản dịch.", response.status);
      const name = await saveResponseAsFile(response, `ban-dich-${locale.code}.${format}`);
      const rows = Number(response.headers.get("x-translation-rows"));
      const suggested = Number(response.headers.get("x-translation-suggested"));
      show(downloadMessage(name, rows, suggested), "success");
    } catch (cause) {
      fail(cause, "Không tạo được file bản dịch lúc này.");
    } finally {
      setExporting(null);
    }
  }

  async function applyResult(payload: unknown) {
    const result = translationImportResultSchema.safeParse((payload as { result?: unknown })?.result);
    if (!result.success) throw new Error("Phản hồi nhập bản dịch không hợp lệ. Vui lòng tải lại trang để kiểm tra.");
    show(`Đã thêm ${result.data.created}, cập nhật ${result.data.updated} bản dịch ${inSentence(locale.label)}.`, "success");
    setPlan(null); setFile(null);
    onRefresh();
  }

  // `target`/`replace` truyền thẳng khi vừa chọn file hoặc vừa đổi ô ghi đè (state chưa kịp cập nhật).
  async function send(mode: "preview" | "apply", target = file, replace = overwrite) {
    if (!target || busy) return;
    const body = new FormData();
    body.set("file", target);
    body.set("mode", mode);
    body.set("overwrite", replace ? "true" : "false");
    setBusy(true); setError("");
    try {
      const response = await fetch(endpoint, { method: "POST", body });
      const payload = await readAdminJson(response);
      if (!response.ok) throw adminApiError(payload, mode === "preview" ? "Không đọc được file." : "Không áp dụng được bản dịch.");
      if (mode === "preview") {
        const parsed = translationImportPlanSchema.safeParse((payload as { plan?: unknown })?.plan);
        if (!parsed.success) throw new Error("Phản hồi xem trước không hợp lệ. Vui lòng thử lại.");
        setPlan(parsed.data);
        return;
      }
      await applyResult(payload);
    } catch (cause) {
      // Lỗi hiện cả trong thẻ (để đọc lại khi thông báo nổi đã tắt) và dạng thông báo nổi, giống các màn lưu khác của CMS.
      fail(cause, "Không xử lý được file lúc này.");
      if (mode === "apply") setPlan(null);
    } finally {
      setBusy(false);
    }
  }

  // Chọn (hoặc kéo thả) file là kiểm tra luôn; chưa ghi gì cho tới khi bấm "Áp dụng". Xóa giá trị ô để chọn lại đúng file đó vẫn kiểm tra lại.
  function choose(event: FormEvent<HTMLInputElement>) {
    const next = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    setDragging(false);
    if (!next) return;
    setFile(next); setPlan(null); setError("");
    void send("preview", next);
  }

  function changeOverwrite(next: boolean) {
    setOverwrite(next);
    setPlan(null);
    void send("preview", file, next);
  }

  const scopes: ScopeOption[] = [
    { value: "missing", title: "Chỉ câu chưa dịch", count: locale.missing, disabled: complete },
    { value: "all", title: "Tất cả", count: total },
  ];

  return <details className="admin-post-editor__panel admin-translation" onToggle={(event) => onToggle(event.currentTarget.open)} open={open}>
    <LocaleSummary complete={complete} locale={locale} onVisibleChange={onVisibleChange} ratio={ratio} switchDisabled={!canImport || removing} total={total} />
    <div className="admin-post-editor__panel-body">
      {missingGroups.length || removable ? <LocaleFacts missingGroups={missingGroups} onRemove={onRemove} removable={removable} removing={removing} /> : null}

      <div className="admin-translation__columns">
        <ExportSection availableCount={available.length} chosenCount={chosen.length} exporting={exporting} groupCount={groupCount} groups={groups} locale={locale} onDownload={(format) => void download(format)} onScope={setScopeChoice} onSkipped={setSkipped} onSuggest={setSuggest} scope={scope} scopes={scopes} skipped={skipped} suggest={suggest} />
        <ImportSection busy={busy} canImport={canImport} changes={changes} dragging={dragging} file={file} onApply={() => void send("apply")} onChoose={choose} onDragging={setDragging} onOverwrite={changeOverwrite} onRecheck={() => void send("preview")} overwrite={overwrite} plan={plan} />
      </div>

      {error ? <AdminNotice tone="error">{error}</AdminNotice> : null}
      {plan ? <ImportPreview changes={changes} plan={plan} /> : null}
      {locale.unused ? <small className="admin-text-muted">{numberFormatter.format(locale.unused)} bản dịch không còn câu gốc tương ứng (câu gốc đã sửa hoặc xóa), không ảnh hưởng website.</small> : null}
    </div>
  </details>;
}
