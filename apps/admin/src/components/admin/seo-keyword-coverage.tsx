"use client";

import { FilePlus2, KeyRound, Target, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import type { KeywordCandidate, KeywordTargetKind, KeywordUsage, TargetKeywordCoverage } from "@iorder/shared/server/seo-keywords/seo-keywords.service";
import { isLandingKind, keywordKey, landingScore } from "@iorder/shared/server/seo-keywords/seo-keywords";

import { requestAdminJson } from "../../lib/admin-api";
import { AdminButton } from "./ui/admin-button";
import { AdminCard } from "./ui/admin-card";
import { useAdminConfirm } from "./ui/admin-confirm-dialog";
import { AdminStatusBadge, useAdminToast } from "./ui/admin-feedback";
import { AdminFilterTabs } from "./ui/admin-filter-tabs";
import { useAdminPermissions } from "./ui/admin-permissions";

export const usageKindLabels: Record<KeywordTargetKind, string> = { news: "Tin tức", guide: "Hướng dẫn", page: "Trang", software: "Phần mềm", solution: "Giải pháp", equipment: "Thiết bị" };
export const usageHref = (usage: { kind: KeywordTargetKind; id: string }) => ({ news: "/admin/news/", guide: "/admin/guides/", page: "/admin/pages/", software: "/admin/products/", solution: "/admin/solutions/", equipment: "/admin/equipment/" })[usage.kind] + usage.id;
const updatePermission = (kind: KeywordTargetKind) => kind === "equipment" ? "equipment.update" as const : kind === "page" ? "pages.update" as const : kind === "news" || kind === "guide" ? "posts.update" as const : "offerings.update" as const;
const keyOf = (item: { kind: string; id: string }) => `${item.kind}:${item.id}`;

type View = "todo" | "all";
type ApplyResult = { id: string; ok: boolean; message?: string };
/** Sau khi gán/bỏ: báo cho màn cha để cập nhật danh sách đề xuất (mục vừa có từ khóa thì rời danh sách). */
export type CoverageChange = { kind: KeywordTargetKind; id: string; keyword: string | null };

// Gợi ý khi trang có ít nhất nửa số từ riêng của cụm; chọn sẵn khi cả cụm đứng liền nhau trong tên/đường dẫn (xem landingScore).
const suggestFrom = 0.5;
const preselectFrom = 0.9;

/** Trang chọn được, xếp theo độ phù hợp với cụm: nhóm "gợi ý" trước, phần còn lại theo loại rồi tên. */
function rankCandidates(keyword: string, candidates: KeywordCandidate[]) {
  const scored = candidates.map(item => ({ item, score: landingScore(keyword, item) })).sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name, "vi"));
  const suggested = scored.filter(entry => entry.score >= suggestFrom).map(entry => entry.item);
  const rest = scored.filter(entry => entry.score < suggestFrom).map(entry => entry.item).sort((a, b) => usageKindLabels[a.kind].localeCompare(usageKindLabels[b.kind], "vi") || a.name.localeCompare(b.name, "vi"));
  return { suggested, rest };
}

/**
 * Trang chọn sẵn cho từng cụm chưa có trang đích (khóa cụm → khóa trang). Chỉ chọn hộ khi chắc: trang loại trang/phần mềm/giải pháp
 * (không chọn hộ bài tin), chưa nhắm cụm nào khác (tránh bấm Gán là lấy mất trang của cụm khác), và mỗi trang chỉ chọn sẵn cho một cụm
 * (cụm khớp nhất; bằng điểm thì cụm đứng trước), vì một trang chỉ có một từ khóa chính.
 */
function pickPresets(coverage: TargetKeywordCoverage[], candidates: KeywordCandidate[], canAssign: (kind: KeywordTargetKind) => boolean) {
  const options: Array<{ keyword: string; key: string; score: number }> = [];
  for (const group of coverage) for (const item of group.keywords) {
    if (item.pages.length) continue;
    for (const candidate of candidates) {
      if (!isLandingKind(candidate.kind) || candidate.focusKeyword?.trim() || !canAssign(candidate.kind)) continue;
      const score = landingScore(item.keyword, candidate);
      if (score >= preselectFrom) options.push({ keyword: item.keyword, key: keyOf(candidate), score });
    }
  }
  options.sort((a, b) => b.score - a.score);
  const presets = new Map<string, string>();
  const used = new Set<string>();
  for (const option of options) {
    if (presets.has(option.keyword) || used.has(option.key)) continue;
    presets.set(option.keyword, option.key);
    used.add(option.key);
  }
  return presets;
}

/**
 * Trang đích cho từ khóa mục tiêu (cuối màn Từ khóa SEO). Mỗi cụm nên có đúng một trang đích: trang đặt cụm đó làm từ khóa chính.
 * Người vận hành chọn trang đang hiện trên website rồi bấm Gán (CMS ghi từ khóa chính của trang đó, có lịch sử), hoặc bỏ trang thừa khi nhiều trang tranh nhau.
 * Trang đang nhắm cụm khác thì hỏi lại trước khi đổi. Không có trang phù hợp thì dẫn tới tạo bài/trang mới.
 */
export function SeoKeywordCoverage({ initialCoverage, initialCandidates, onChange }: { initialCoverage: TargetKeywordCoverage[]; initialCandidates: KeywordCandidate[]; onChange?: (change: CoverageChange, missingClusters: number) => void }) {
  const { can, canOpenPath } = useAdminPermissions();
  const { show: showToast } = useAdminToast();
  const { confirm } = useAdminConfirm();
  const [coverage, setCoverage] = useState(initialCoverage);
  const [candidates, setCandidates] = useState(initialCandidates);
  const [busy, setBusy] = useState<string | null>(null);
  const [view, setView] = useState<View>("todo");
  const needsWork = (item: { pages: KeywordUsage[] }) => item.pages.length !== 1;
  const total = coverage.reduce((sum, group) => sum + group.keywords.length, 0);
  const todo = coverage.reduce((sum, group) => sum + group.keywords.filter(needsWork).length, 0);
  const effectiveView: View = todo ? view : "all";

  function applyLocal(target: { kind: KeywordTargetKind; id: string; name: string; status: string }, keyword: string | null) {
    const key = keyword ? keywordKey(keyword) : null;
    const next = coverage.map(group => ({ ...group, keywords: group.keywords.map(item => {
      const others = item.pages.filter(page => keyOf(page) !== keyOf(target));
      return { ...item, pages: key && keywordKey(item.keyword) === key ? [...others, { kind: target.kind, id: target.id, name: target.name, status: target.status }] : others };
    }) }));
    setCoverage(next);
    setCandidates(current => current.map(item => keyOf(item) === keyOf(target) ? { ...item, focusKeyword: keyword } : item));
    onChange?.({ kind: target.kind, id: target.id, keyword }, next.reduce((sum, group) => sum + group.keywords.filter(item => !item.pages.length).length, 0));
  }

  async function save(target: { kind: KeywordTargetKind; id: string; name: string; status: string }, keyword: string | null, replace: boolean) {
    const busyKey = `${keyword ?? "-"}|${keyOf(target)}`;
    setBusy(busyKey);
    try {
      const body = await requestAdminJson("/api/v1/admin/seo-keywords", "POST", { items: [{ kind: target.kind, id: target.id, keyword, replace }] }, "Không lưu được trang đích.") as { results?: ApplyResult[] };
      const result = body.results?.[0];
      if (!result?.ok) { showToast(result?.message ?? "Không lưu được trang đích.", "error"); return; }
      applyLocal(target, keyword);
      showToast(keyword ? `Đã đặt “${target.name}” làm trang đích cho “${keyword}”.` : `Đã bỏ “${target.name}” khỏi cụm.`, "success");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Không kết nối được máy chủ.", "error");
    } finally { setBusy(null); }
  }

  async function assign(keyword: string, candidate: KeywordCandidate) {
    const previous = candidate.focusKeyword?.trim();
    if (previous && keywordKey(previous) !== keywordKey(keyword)) {
      const ok = await confirm({ title: "Đổi từ khóa chính của trang?", message: `“${candidate.name}” đang nhắm “${previous}”. Đặt làm trang đích cho “${keyword}” sẽ thay từ khóa chính đó (cụm cũ có thể mất trang đích).`, confirmLabel: "Đổi từ khóa" });
      if (!ok) return;
    }
    await save(candidate, keyword, Boolean(previous));
  }

  async function release(keyword: string, usage: KeywordUsage) {
    const ok = await confirm({ title: "Bỏ trang khỏi cụm?", message: `Bỏ từ khóa chính “${keyword}” của “${usage.name}”. Trang vẫn hiện trên website như cũ; chỉ thôi nhắm cụm này.`, confirmLabel: "Bỏ khỏi cụm", tone: "danger" });
    if (ok) await save(usage, null, true);
  }

  const canAssign = (kind: KeywordTargetKind) => can(updatePermission(kind));
  const presets = pickPresets(coverage, candidates, canAssign);
  const tabs = [{ value: "todo" as const, label: `Cần xử lý (${todo})` }, { value: "all" as const, label: `Tất cả cụm (${total})` }];
  return <AdminCard className="admin-keyword-coverage-card">
    <header>
      <div>
        <h2 id="trang-dich"><KeyRound aria-hidden="true" size={16} /> Trang đích cho từ khóa mục tiêu</h2>
        <p>Mỗi cụm nên có đúng một trang đích: trang Google nên đưa ra khi khách gõ cụm đó. Chọn trang ở cột phải rồi bấm <strong>Gán</strong>; CMS đặt cụm làm từ khóa chính của trang (có lịch sử sửa, nội dung trên website không đổi).</p>
      </div>
      <span className="admin-keyword-coverage-card__score"><strong>{total - todo}</strong>/{total} cụm đã ổn</span>
    </header>
    {todo ? <div className="admin-keyword-coverage-card__tabs"><AdminFilterTabs ariaLabel="Lọc cụm từ khóa" items={tabs} onValueChange={setView} value={effectiveView} /></div> : null}
    <div className="admin-keyword-coverage">{coverage.map(group => {
      const items = group.keywords.filter(item => effectiveView === "all" || needsWork(item));
      if (!items.length) return null;
      return <section key={group.group}>
        <h3>{group.label}<small>{group.keywords.filter(item => item.pages.length).length}/{group.keywords.length} cụm có trang đích</small></h3>
        <ul>{items.map(item => <CoverageRow busy={busy} candidates={candidates} canAssign={canAssign} canOpenPath={canOpenPath} item={item} key={item.keyword} onAssign={assign} onRelease={release} presetKey={presets.get(item.keyword) ?? null} />)}</ul>
      </section>;
    })}</div>
  </AdminCard>;
}

type RowProps = {
  item: TargetKeywordCoverage["keywords"][number]; candidates: KeywordCandidate[]; busy: string | null; presetKey: string | null;
  canAssign: (kind: KeywordTargetKind) => boolean; canOpenPath: (href: string) => boolean;
  onAssign: (keyword: string, candidate: KeywordCandidate) => Promise<void>; onRelease: (keyword: string, usage: KeywordUsage) => Promise<void>;
};

function CoverageRow({ item, candidates, busy, presetKey, canAssign, canOpenPath, onAssign, onRelease }: RowProps) {
  const current = new Set(item.pages.map(keyOf));
  const { suggested, rest } = rankCandidates(item.keyword, candidates.filter(candidate => !current.has(keyOf(candidate)) && canAssign(candidate.kind)));
  const [choice, setChoice] = useState<string>("");
  const [changing, setChanging] = useState(false);
  const { picked, preset } = pickedCandidate([...suggested, ...rest], choice, changing ? null : presetKey);
  const rowBusy = busy !== null && busy.startsWith(`${item.keyword}|`);
  const showPicker = item.pages.length === 0 || changing;
  const optionLabel = (candidate: KeywordCandidate) => `${candidate.name} · ${usageKindLabels[candidate.kind]}${candidate.focusKeyword ? ` (đang nhắm “${candidate.focusKeyword}”)` : ""}`;

  return <li className={item.pages.length === 1 ? "" : "is-todo"}>
    <span className="admin-keyword-coverage__keyword">{item.keyword}<CoverageState pages={item.pages.length} /></span>
    <span className="admin-keyword-coverage__pages">
      {item.pages.map(usage => <span className="admin-keyword-coverage__page" key={keyOf(usage)}>
        <Target aria-hidden="true" size={14} />
        {canOpenPath(usageHref(usage)) ? <Link className="admin-link" href={usageHref(usage)}>{usage.name}</Link> : <span>{usage.name}</span>}
        <small>{usageKindLabels[usage.kind]}{usage.status === "published" ? "" : " · chưa hiện trên website"}</small>
        {item.pages.length > 1 && canAssign(usage.kind) ? <button aria-label={`Bỏ ${usage.name} khỏi cụm ${item.keyword}`} className="admin-keyword-coverage__release" disabled={busy !== null} onClick={() => void onRelease(item.keyword, usage)} type="button"><X aria-hidden="true" size={14} />Bỏ</button> : null}
      </span>)}
      {item.pages.length === 1 && !changing && suggested.length + rest.length > 0 ? <button className="admin-keyword-coverage__change" disabled={busy !== null} onClick={() => setChanging(true)} type="button">Đổi trang</button> : null}
      {showPicker ? suggested.length + rest.length > 0 ? <span className="admin-keyword-coverage__picker">
        <select aria-label={`Chọn trang đích cho ${item.keyword}`} className="admin-input" disabled={busy !== null} onChange={event => setChoice(event.target.value)} value={picked ? keyOf(picked) : ""}>
          {preset ? null : <option value="">Chọn trang…</option>}
          {suggested.length ? <optgroup label="Phù hợp nhất">{suggested.map(candidate => <option key={keyOf(candidate)} value={keyOf(candidate)}>{optionLabel(candidate)}</option>)}</optgroup> : null}
          {rest.length ? <optgroup label="Trang khác đang hiện">{rest.map(candidate => <option key={keyOf(candidate)} value={keyOf(candidate)}>{optionLabel(candidate)}</option>)}</optgroup> : null}
        </select>
        <AdminButton disabled={!picked || busy !== null} onClick={() => { if (picked) void onAssign(item.keyword, picked).then(() => setChanging(false)); }} size="sm">{rowBusy ? "Đang gán…" : "Gán"}</AdminButton>
        {changing ? <AdminButton disabled={busy !== null} onClick={() => setChanging(false)} size="sm" variant="ghost">Hủy</AdminButton> : null}
      </span> : null : null}
      {item.pages.length === 0 && !suggested.length ? <NewContentHint canOpenPath={canOpenPath} /> : null}
    </span>
  </li>;
}

/** Tình trạng cụm dưới tên cụm: chưa có trang đích, hoặc nhiều trang tranh nhau. */
function CoverageState({ pages }: { pages: number }) {
  if (pages === 0) return <span className="admin-keyword-coverage__missing">Chưa có trang đích</span>;
  return pages > 1 ? <AdminStatusBadge tone="warning">{pages} trang tranh nhau: giữ một</AdminStatusBadge> : null;
}

/** Trang đang chọn ở ô: lựa chọn của người dùng, nếu chưa chọn thì trang chọn sẵn. `preset`: trang chọn sẵn (còn trong danh sách), khi đó ô không có dòng "Chọn trang…". */
function pickedCandidate(list: KeywordCandidate[], choice: string, presetKey: string | null) {
  const preset = presetKey ? list.find(candidate => keyOf(candidate) === presetKey) : undefined;
  return { preset, picked: choice ? list.find(candidate => keyOf(candidate) === choice) : preset };
}

/** Không trang nào có từ chung với cụm: gợi ý viết bài/tạo trang mới (chỉ hiện lối người dùng mở được). */
function NewContentHint({ canOpenPath }: { canOpenPath: (href: string) => boolean }) {
  const links = [{ href: "/admin/news/new", label: "Viết bài mới" }, { href: "/admin/pages/new", label: "Tạo trang mới" }].filter(link => canOpenPath(link.href));
  return <small className="admin-keyword-coverage__hint">Chưa có trang nào nói về cụm này.{links.map(link => <Link className="admin-link" href={link.href} key={link.href}><FilePlus2 aria-hidden="true" size={13} />{link.label}</Link>)}</small>;
}
