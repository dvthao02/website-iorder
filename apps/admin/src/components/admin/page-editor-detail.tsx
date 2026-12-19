"use client";
import { ContentSeoEditor } from "./content-seo-editor";
import { staticPageHints, staticPageProfile } from "@iorder/shared/server/pages/static-page-layout";
import { BranchRegionEditor } from "./branch-region-editor";
import { CmsPageBuilder } from "./cms-page-builder";
import { adminApiError, readAdminJson } from "@/lib/admin-api";
import { formatLocalDateTime } from "@/lib/local-date-time";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent } from "react";

import { pageValidationMessage } from "@iorder/shared/server/pages/page-validation";
import { getFixedWebsitePage, pageInputSchema, isListingPageSlug, pagePermissionCodes, type AdminPage, type PageBlock } from "@iorder/shared/server/pages/pages.contract";
import { pageEditorContext, withEditorFrom, type EditorFrom } from "@/lib/editor-context";
import { listingContentSources } from "@/lib/listing-pages";

import { withoutEmptyGroupedListItems, withoutEmptyHeroSlides } from "./page-blocks-editor";
import { PublishedPreviewLink } from "./published-preview-link";
import { RevisionHistory } from "./revision-history";
import { AdminEditorActions } from "./ui/admin-editor-actions";
import { AdminInput } from "./ui/admin-input";
import { AdminEditorViewTabs, useEditorViews, type EditorView } from "./ui/admin-editor-views";
import { useUnsavedChanges } from "./ui/use-unsaved-changes";
import { AdminDetailPanel, useEditPathRequest } from "./ui/admin-detail-panel";
import { AdminNotice, AdminStatusBadge, useAdminToast } from "./ui/admin-feedback";
import { useNavigationGuard } from "./ui/use-navigation-guard";
import { useAdminConfirm } from "./ui/admin-confirm-dialog";
import { AdminButton } from "./ui/admin-button";
import { useAdminPermissions } from "./ui/admin-permissions";
import { createTransientDraftStore } from "./ui/transient-draft-store";
import { ContentStatusChoice, contentSavedMessage, contentStatusBadge, contentSubmitLabel } from "./ui/content-status-choice";
import { SeoAssistant } from "./ui/seo-assistant";
import { seoChecks, suggestPageSeoDescription } from "@iorder/shared/server/shared/seo";
import { toSlug } from "@/lib/slug";
import { branchAdminHref } from "@/lib/branch-admin";
import { branchOfPageSlug, branchPagePath, branchSiteConfig, findBranchSite, type BranchSiteId } from "@iorder/shared/server/shared/branch-site-paths";
import { AdminSlugField } from "./ui/admin-slug-field";

function toForm(page: AdminPage | undefined) { return { title: page?.title ?? "", slug: page?.slug ?? "", template: page?.template ?? "default", status: page?.status ?? "draft", seoTitle: page?.seoTitle ?? "", seoDescription: page?.seoDescription ?? "", canonicalUrl: page?.canonicalUrl ?? "", seo: page?.seo ?? {}, scheduledAt: formatLocalDateTime(page?.scheduledAt), blocks: page?.blocks ?? [] }; }
const pageDrafts = createTransientDraftStore<ReturnType<typeof toForm>>();

// from: mở từ màn chính của Sản phẩm hoặc một website nhánh (?from=): thanh vị trí và nút đóng quay về đúng tab đó.
// initialView: tab mở sẵn (SEO của nhánh mở thẳng tab Xuất bản & SEO của trang chủ nhánh).
// branch: trang mới tạo cho một website nhánh (vd. iOrder EV), đường dẫn tự sinh theo tên giữ tiền tố của nhánh (`ev-`) để trang nằm dưới /ev.
// home: trang mới là trang chủ của nhánh (đường dẫn bằng mã nhánh, vd. `ev` → /ev), điền sẵn tên và đường dẫn.
type PageForm = ReturnType<typeof toForm>;
type SetField = <K extends keyof PageForm>(key: K, value: PageForm[K]) => void;
type Branch = NonNullable<ReturnType<typeof branchOfPageSlug>>;

// Trang chủ mới của nhánh điền sẵn tên và đường dẫn; trang đã có lấy từ máy chủ. Bản nháp chưa lưu giữ theo khóa riêng từng trang.
function pageStart(page: AdminPage | undefined, home: boolean | undefined, newPageBranch: BranchSiteId | undefined, bfcacheId: unknown) {
  const homeOf = !page && home && newPageBranch ? findBranchSite(newPageBranch) : undefined;
  const draftKey = `${bfcacheId}:${page?.id ?? (homeOf ? `new-${homeOf.homeSlug}` : "new")}`;
  const serverForm = homeOf ? { ...toForm(undefined), title: homeOf.name, slug: homeOf.homeSlug } : toForm(page);
  return { homeOf, draftKey, serverForm };
}

// Trang hệ thống, trang danh sách hay trang tự tạo; thuộc website nào và địa chỉ trên website.
function pagePlace(page: AdminPage | undefined, slug: string, newPageBranch: BranchSiteId | undefined) {
  const fixedPage = page ? getFixedWebsitePage(page.slug) : undefined;
  const listingSlug = page && isListingPageSlug(page.slug) ? page.slug : undefined;
  const branch = page ? branchOfPageSlug(page.slug) : newPageBranch ? branchSiteConfig(newPageBranch) : undefined;
  return {
    fixedPage, listingSlug, branch,
    canComposePage: !fixedPage && !listingSlug,
    publicPath: fixedPage?.publicPath ?? branchPagePath(slug) ?? `/pages/${slug || "duong-dan"}`,
    slugPrefix: !page && branch ? branch.slugPrefix : "",
  };
}

// Bấm đầu trang / chân trang trên bản xem trước: báo đích sửa và đó là thành phần dùng chung (của website nhánh hoặc của website chính).
// Website nhánh: có quyền sửa cài đặt thì mở khung sửa ngay tại trang này (không chuyển màn); không có quyền thì chỉ dẫn tới màn riêng.
function previewRegionsFor(branch: Branch | undefined, canEditSettings: boolean, onEdit: (part: "header" | "footer") => void) {
  if (!branch) return { header: { actionLabel: "Sửa Header", href: "/admin/website/navigation?tab=header", scope: "Dùng chung cho mọi trang của website iOrder.vn" }, footer: { actionLabel: "Sửa Footer", href: "/admin/website/navigation?tab=footer", scope: "Dùng chung cho mọi trang của website iOrder.vn" } };
  const target = (part: "header" | "footer") => canEditSettings ? { onEdit: () => onEdit(part) } : { href: branchAdminHref(branch, "appearance") };
  const scope = `Dùng chung cho mọi trang của website ${branch.name}`;
  return { header: { actionLabel: `Sửa Header ${branch.shortName}`, ...target("header"), scope }, footer: { actionLabel: `Sửa Footer ${branch.shortName}`, ...target("footer"), scope } };
}

// Sửa được khi có quyền sửa trang (hoặc tạo trang mới); trang đang hiển thị hoặc hẹn giờ thì cần thêm quyền xuất bản.
function canEditPage(page: AdminPage | undefined, permissions: { can: (code: "pages.create") => boolean; canAny: (codes: ReturnType<typeof pagePermissionCodes>) => boolean }, canPublish: boolean) {
  const allowed = page ? permissions.canAny(pagePermissionCodes(page.slug, "update")) : permissions.can("pages.create");
  return allowed && (canPublish || !["published", "scheduled"].includes(page?.status ?? "draft"));
}

function titleSlug(title: string, slugPrefix: string) {
  return slugPrefix && title.trim() ? `${slugPrefix}${toSlug(title, 80 - slugPrefix.length)}` : toSlug(title, 80);
}

// Để trống mô tả SEO thì website tự lấy từ các khối chữ của trang (phần đầu trang, nội dung…); trợ lý SEO dùng đúng gợi ý đó.
// Trang không có tóm tắt/ảnh bìa/nội dung bài nên chỉ chấm tiêu đề, mô tả, đường dẫn (trang hệ thống không đổi đường dẫn) và từ khóa ở các phần đó.
function pageSeo(form: PageForm, fixed: boolean) {
  const autoDescription = suggestPageSeoDescription(form.blocks as PageBlock[]) ?? "";
  const checkIds = fixed ? ["title", "description", "kw_title", "kw_description"] : ["title", "description", "slug", "kw_title", "kw_description", "kw_slug"];
  const results = seoChecks({ title: form.title, seoTitle: form.seoTitle, seoDescription: form.seoDescription, excerpt: autoDescription, slug: form.slug, hasCover: false, focusKeyword: form.seo.focusKeyword }).filter(check => checkIds.includes(check.id));
  return { autoDescription, checkIds, results, passed: results.filter(check => check.ok).length };
}

/** Dữ liệu gửi lưu (và cho trang xem trước): bỏ dòng trống của khối, ô để trống thành null. */
function pageValues(form: PageForm) {
  return { ...form, blocks: withoutEmptyGroupedListItems(withoutEmptyHeroSlides(form.blocks as PageBlock[])), seoTitle: form.seoTitle || null, seoDescription: form.seoDescription || null, canonicalUrl: form.canonicalUrl || null, scheduledAt: form.scheduledAt || null };
}

const publishPanelFields = ["seoTitle", "seoDescription", "canonicalUrl", "seo", "status", "scheduledAt"];
const pageIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const leavesWebsite = (status: string) => status !== "published" && status !== "scheduled";

/** Kiểm tra phản hồi lưu trang: đúng mã trang và phiên bản tăng đúng một; sai thì ném lỗi dễ hiểu. */
function savedPageResult(payload: { page?: { id?: unknown; draftVersion?: unknown } }, page: AdminPage | undefined, savedVersion: number | undefined) {
  const savedId = payload.page?.id;
  if (typeof savedId !== "string" || !pageIdPattern.test(savedId) || (page && savedId !== page.id)) throw new Error("Phản hồi lưu trang không hợp lệ. Kiểm tra danh sách trước khi thử lại.");
  const nextVersion = payload.page?.draftVersion;
  if (!Number.isSafeInteger(nextVersion) || nextVersion !== (savedVersion ?? 0) + 1) throw new Error("Phiên bản phản hồi lưu trang không hợp lệ. Kiểm tra danh sách trước khi thử lại.");
  return { savedId, nextVersion: nextVersion as number };
}

// Gỡ trang hệ thống khỏi website làm URL cố định của nó trả 404 (trang chủ thì mất hẳn nội dung): cần hỏi lại trước khi lưu.
function unpublishQuestion(page: AdminPage | undefined, fixedPage: ReturnType<typeof getFixedWebsitePage>, status: string) {
  if (!fixedPage || !page || leavesWebsite(page.status) || !leavesWebsite(status)) return null;
  const home = page.slug === "home";
  return {
    title: home ? "Gỡ trang chủ khỏi website?" : `Gỡ trang “${page.title}” khỏi website?`,
    message: home ? "Khách vào website sẽ không còn thấy nội dung trang chủ cho tới khi bạn xuất bản lại." : `Đường dẫn ${fixedPage.publicPath} sẽ trả về lỗi 404 cho tới khi bạn xuất bản lại.`,
    confirmLabel: "Vẫn gỡ khỏi website", cancelLabel: "Giữ trên website", tone: "danger" as const,
  };
}

function viewHelp(listingSlug: string | undefined, canComposePage: boolean, slug: string, template: string) {
  if (listingSlug) return "Phần đầu trang luôn ở trên cùng. Danh sách bài viết, sản phẩm hoặc thiết bị được cập nhật tự động từ mục quản lý tương ứng.";
  return canComposePage ? "Chọn nhóm thành phần để xây trang theo từng phần, rồi kéo thả để sắp xếp thứ tự hiển thị." : staticPageHints[staticPageProfile(slug, template)];
}

function statusLine({ isUploading, busy, isDirty, message }: { isUploading: boolean; busy: boolean; isDirty: boolean; message: string }) {
  if (isUploading) return "Đang tải ảnh nội dung…";
  if (busy) return "Đang lưu trang…";
  return isDirty ? "Có thay đổi chưa lưu." : message || "Không có thay đổi chưa lưu.";
}

// Giữ trạng thái thì nút là "Lưu thay đổi"; đổi trạng thái thì nút nói rõ hành động (Xuất bản, Gửi duyệt…).
// Trang đang đăng thì luôn nói "Cập nhật trang đã đăng", để không ai tưởng bấm lưu chỉ là lưu nháp.
/** Đường dẫn và tên cho thanh vị trí: trang đang sửa, hoặc trang chủ nhánh đang tạo. */
function pageIdentity(page: AdminPage | undefined, homeOf: ReturnType<typeof findBranchSite>) {
  return { slug: page?.slug ?? homeOf?.homeSlug, title: page?.title ?? homeOf?.name };
}

function pageSubmit(page: AdminPage | undefined, status: PageForm["status"]) {
  const keepsHiddenStatus = Boolean(page && status === page.status && status !== "published");
  return { keepsHiddenStatus, submitText: keepsHiddenStatus ? "Lưu thay đổi" : contentSubmitLabel(status, page?.status, "trang") };
}

// Khung chi tiết: tên, mô tả địa chỉ, có cho sửa đường dẫn không và lỗi lưu gần nhất.
function detailPanelProps(page: AdminPage | undefined, fixed: boolean, publicPath: string, saveError: string) {
  return {
    canEditPath: Boolean(page) && !fixed,
    description: page ? `Địa chỉ trên website: ${publicPath}` : undefined,
    notice: saveError ? <AdminNotice tone="error">{saveError}</AdminNotice> : undefined,
    title: page?.title ?? "Tạo trang mới",
  };
}

function TitleSection({ hidden, form, editingSlug, onEditingSlug, onTitle, onSlug, publicPath, savedStatus, slugTouched }: { hidden: boolean; form: PageForm; editingSlug: boolean; onEditingSlug: (editing: boolean) => void; onTitle: (title: string) => void; onSlug: (slug: string) => void; publicPath: string; savedStatus?: AdminPage["status"]; slugTouched: boolean }) {
  if (hidden) return null;
  return <section className="admin-content-section admin-post-editor__writing" data-editor-view="content">
    <label className="admin-post-editor__title-field"><span className="sr-only">Tên trang</span><input className="admin-post-editor__title" maxLength={220} onChange={event => onTitle(event.target.value)} placeholder="Nhập tên trang…" required value={form.title} /></label>
    <AdminSlugField currentStatus={form.status} editing={editingSlug} id="page-slug" onEditingChange={onEditingSlug} onValueChange={onSlug} pathHint="Phần địa chỉ không dấu, ví dụ: " placeholder="gioi-thieu-san-pham" publicPath={publicPath} publishedLead="Trang đang hiển thị" savedStatus={savedStatus} sourceNoun="tên" sourceText={form.title} touched={slugTouched} value={form.slug} />
  </section>;
}

function HistoryPanel({ page, visible, open, onToggle, savedVersion, disabled, onRestorePendingChange, onRestored }: { page?: AdminPage; visible: boolean; open: boolean; onToggle: (open: boolean) => void; savedVersion?: number; disabled: boolean; onRestorePendingChange: (pending: boolean) => void; onRestored: () => void }) {
  if (!page || !visible) return null;
  return <details className="admin-post-editor__panel" data-editor-view="publish" onToggle={event => onToggle(event.currentTarget.open)}>
    <summary><span><strong>Lịch sử phiên bản</strong><small>Xem lại hoặc khôi phục bản đã lưu</small></span></summary>
    {open ? <div className="admin-post-editor__panel-body"><RevisionHistory target="pages" id={page.id} expectedVersion={savedVersion} disabled={disabled} onRestorePendingChange={onRestorePendingChange} onRestored={onRestored} /></div> : null}
  </details>;
}

function ActionsBar({ state, canEdit, processing, permission, submitText, onDiscard }: { state: { isUploading: boolean; busy: boolean; isDirty: boolean; message: string }; canEdit: boolean; processing: boolean; permission: Parameters<typeof AdminButton>[0]["permission"]; submitText: string; onDiscard: () => void }) {
  const { isDirty, busy } = state;
  return <AdminEditorActions><p className={isDirty ? "admin-text-warning" : undefined} role="status">{statusLine(state)}</p>{isDirty ? <AdminButton disabled={processing} variant="secondary" onClick={onDiscard}>Bỏ thay đổi</AdminButton> : null}<AdminButton disabled={processing || !isDirty || !canEdit} permission={permission} title="Phím tắt: Ctrl+S" type="submit">{busy ? "Đang lưu…" : submitText}</AdminButton></AdminEditorActions>;
}

function PublishAside({ page, isDirty, canPublish, canComposePage, form, set }: { page?: AdminPage; isDirty: boolean; canPublish: boolean; canComposePage: boolean; form: PageForm; set: SetField }) {
  return <aside aria-label="Thiết lập trang" className="admin-post-editor__side" data-editor-view="publish">
    <section className="admin-content-section">
      <header className="admin-post-editor__card-head"><h3>Xuất bản</h3>{page ? <AdminStatusBadge tone={contentStatusBadge[page.status].tone}>{contentStatusBadge[page.status].label}</AdminStatusBadge> : <span className="admin-help">Trang mới — chưa lưu.</span>}{page ? <PublishedPreviewLink id={page.id} kind="page" slug={page.slug} status={page.status} /> : null}</header>
      {page && isDirty ? <p className="admin-help">Xem trước hiển thị bản đã lưu — lưu trước để thấy thay đổi mới.</p> : null}
      <ContentStatusChoice canPublish={canPublish} noun="trang" onChange={status => set("status", status)} savedStatus={page?.status} value={form.status} />
      {canComposePage ? <p className="admin-help">Đăng xong, nhớ thêm trang vào Menu để khách tìm thấy.</p> : null}
      {form.status === "scheduled" ? <label className="admin-field">Thời điểm đăng<AdminInput onChange={event => set("scheduledAt", event.target.value)} required type="datetime-local" value={form.scheduledAt} /></label> : null}
    </section>
  </aside>;
}

// Mở từ Sản phẩm, Tin tức…: nói ngay đây là trang nào trên website và danh sách bên trong sửa ở đâu.
function ListingNotice({ listingSlug, publicPath }: { listingSlug?: keyof typeof listingContentSources; publicPath: string }) {
  if (!listingSlug) return null;
  return <div data-editor-view="content"><AdminNotice tone="info">Đây là trang khách xem tại <strong>{publicPath}</strong>. Ở đây sửa phần đầu trang và các khối trên trang; danh sách bên trong sửa ở {listingContentSources[listingSlug].map((source, index) => <Fragment key={source.href}>{index ? " và " : ""}<Link className="admin-link" href={source.href}>{source.label}</Link></Fragment>)}.</AdminNotice></div>;
}

function SeoPanel({ form, set, seo, fixed, publicPath, disabled, onUploadingChange }: { form: PageForm; set: SetField; seo: ReturnType<typeof pageSeo>; fixed: boolean; publicPath: string; disabled: boolean; onUploadingChange: (pending: boolean) => void }) {
  return <details className="admin-post-editor__panel" data-editor-view="publish" open>
    <summary><span><strong>Google &amp; chia sẻ mạng xã hội</strong><small>Tiêu đề và mô tả khi trang hiện trên Google, Facebook, Zalo.</small></span><AdminStatusBadge tone={seo.passed === seo.results.length ? "success" : "warning"}>SEO {seo.passed}/{seo.results.length} đạt</AdminStatusBadge></summary>
    <div className="admin-post-editor__panel-body">
      <SeoAssistant guideKind="page" checkIds={seo.checkIds} excerpt={seo.autoDescription} focusKeyword={form.seo.focusKeyword ?? ""} hasCover={false} suggestKeyword={!fixed} onFocusKeywordChange={focusKeyword => set("seo", { ...form.seo, focusKeyword: focusKeyword || undefined })} onChange={(field, value) => set(field, value)} path={publicPath} seoDescription={form.seoDescription} seoTitle={form.seoTitle} slug={form.slug} title={form.title} />
      <ContentSeoEditor value={form.seo} onChange={seo => set("seo", seo)} title={form.seoTitle || form.title} description={form.seoDescription || ""} disabled={disabled} onUploadingChange={onUploadingChange}>
        <label className="admin-field">Địa chỉ chính thức của nội dung<input className="admin-input" onChange={event => set("canonicalUrl", event.target.value)} placeholder="Chỉ điền khi nội dung này được sao chép từ một địa chỉ khác" type="url" value={form.canonicalUrl} /></label>
      </ContentSeoEditor>
    </div>
  </details>;
}

export function PageEditorDetail({ page, branch: newPageBranch, home, initialView, from, section }: { page?: AdminPage; branch?: BranchSiteId; home?: boolean; initialView?: EditorView; from?: EditorFrom; section?: "settings" }) {
  const router = useRouter();
  const { homeOf, draftKey, serverForm } = pageStart(page, home, newPageBranch, router.bfcacheId);
  const serverBaseline = JSON.stringify(serverForm);
  const [form, setForm] = useState(() => pageDrafts.read(draftKey, serverBaseline) ?? serverForm);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const restoring = useRef(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const handleRestorePendingChange = useCallback((pending: boolean) => {
    restoring.current = pending;
    setIsRestoring(pending);
  }, []);
  const [savedVersion, setSavedVersion] = useState(page?.draftVersion);
  const uploading = useRef(false);
  const [isUploading, setIsUploading] = useState(false);
  const handleUploadingChange = useCallback((pending: boolean) => {
    uploading.current = pending;
    setIsUploading(pending);
  }, []);
  const processing = busy || isUploading || isRestoring;
  const [message, setMessage] = useState("");
  const [saveError, setSaveError] = useState("");
  // Thành phần đang mở (null = đang xem danh sách): giữ ở đây để lỗi khi lưu mở đúng thành phần.
  const [openBlock, setOpenBlock] = useState<number | null>(null);
  const { isDirty, markSaved, getSavedValue } = useUnsavedChanges(form, serverForm);
  useEffect(() => {
    if (isDirty) pageDrafts.write(draftKey, serverBaseline, form);
    else pageDrafts.remove(draftKey);
  }, [draftKey, serverBaseline, form, isDirty]);
  const { show: showToast } = useAdminToast();
  const { confirm } = useAdminConfirm();
  useNavigationGuard(processing, () => showToast("Đang xử lý trang. Vui lòng chờ trước khi rời màn hình.", "info"));
  // Trang danh sách thuộc module của nó; Trang chủ mở từ sidebar; trang khác nằm trong "Trang website".
  const { fixedPage, listingSlug, branch, canComposePage, publicPath, slugPrefix } = pagePlace(page, form.slug, newPageBranch);
  const { can, canAny } = useAdminPermissions();
  const [regionEdit, setRegionEdit] = useState<"header" | "footer" | null>(null);
  const [previewRefresh, setPreviewRefresh] = useState(0);
  const previewRegions = previewRegionsFor(branch, can("settings.update"), setRegionEdit);
  const { crumbs, back: backHref } = pageEditorContext({ from, ...pageIdentity(page, homeOf), listingSlug, branch, section });
  const set = <K extends keyof typeof form>(key: K, value: typeof form[K]) => { if (canEdit) setForm(current => ({ ...current, [key]: value })); };
  const canPublish = canAny(pagePermissionCodes(page?.slug, "publish"));
  const canEdit = canEditPage(page, { can, canAny }, canPublish);
  const [editingSlug, setEditingSlug] = useState(false);
  const { view, setView, onInvalid } = useEditorViews(initialView);
  useEditPathRequest(() => { setView("content"); setEditingSlug(true); });
  const [historyOpen, setHistoryOpen] = useState(false);
  // Trang mới: slug tự theo tiêu đề cho tới khi người dùng tự sửa. Trang đã có giữ slug (đổi slug làm hỏng liên kết).
  const [slugTouched, setSlugTouched] = useState(Boolean(page || homeOf));
  const changeTitle = (title: string) => { if (canEdit) setForm(current => ({ ...current, title, ...(slugTouched || fixedPage ? {} : { slug: titleSlug(title, slugPrefix) }) })); };
  const seo = pageSeo(form, Boolean(fixedPage));
  const { keepsHiddenStatus, submitText } = pageSubmit(page, form.status);
  const formRef = useRef<HTMLFormElement>(null);
  // Ctrl+S / ⌘+S lưu ngay, không phải cuộn xuống thanh lưu.
  useEffect(() => {
    function save(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") { event.preventDefault(); formRef.current?.requestSubmit(); }
    }
    window.addEventListener("keydown", save);
    return () => window.removeEventListener("keydown", save);
  }, []);

  const blocked = () => saving.current || uploading.current || restoring.current;

  // Hỏi lại khi lưu sẽ gỡ trang hệ thống khỏi website; trả về false khi người dùng giữ trang.
  async function confirmUnpublish() {
    const question = unpublishQuestion(page, fixedPage, form.status);
    if (!question) return true;
    saving.current = true;
    const accepted = await confirm(question);
    saving.current = false;
    return accepted;
  }

  // Dữ liệu sai: mở đúng thành phần và đúng tab chứa lỗi rồi ném lỗi để báo.
  function validPageValues() {
    const validated = pageInputSchema.safeParse(pageValues(form));
    if (validated.success) return validated.data;
    const blockIssue = validated.error.issues.find(issue => issue.path[0] === "blocks" && typeof issue.path[1] === "number");
    if (blockIssue) setOpenBlock(blockIssue.path[1] as number);
    setView(publishPanelFields.includes(String(validated.error.issues[0]?.path[0])) ? "publish" : "content");
    throw new Error(pageValidationMessage(validated.error.issues));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canEdit || blocked() || !isDirty) return;
    if (!await confirmUnpublish()) return;
    saving.current = true;
    setBusy(true); setMessage(""); setSaveError("");
    try {
      const values = validPageValues();
      const response = await fetch("/api/v1/admin/pages", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: page?.id ?? null, expectedVersion: savedVersion, values }) });
      const payload = await readAdminJson(response);
      if (!response.ok) throw adminApiError(payload, "Không thể lưu trang.");
      const { savedId, nextVersion } = savedPageResult(payload, page, savedVersion);
      setSavedVersion(nextVersion);
      markSaved();
      const savedNotice = keepsHiddenStatus && form.status !== "draft" ? "Đã lưu thay đổi." : contentSavedMessage(form.status, page?.status, "trang");
      setMessage(savedNotice);
      showToast(savedNotice, "success");
      if (!page) router.replace(from ? withEditorFrom(`/admin/pages/${savedId}`, from) : `/admin/pages/${savedId}`);
      router.refresh();
    } catch (error) { const notice = error instanceof Error ? error.message : "Không thể lưu trang lúc này."; setSaveError(notice); showToast(notice, "error"); }
    finally { saving.current = false; setBusy(false); }
  }

  function discard() {
    if (blocked()) return;
    setForm(getSavedValue());
    setMessage("");
    setSaveError("");
  }

  return <AdminDetailPanel backHref={backHref} crumbs={crumbs} hasUnsavedChanges={isDirty} {...detailPanelProps(page, Boolean(fixedPage), publicPath, saveError)}>
    <form id="page-editor" className="admin-post-editor admin-page-editor" data-view={view} onInvalidCapture={onInvalid} onSubmit={submit} ref={formRef}>
      {canEdit ? null : <div className="col-span-full"><AdminNotice tone="info">Bạn chỉ có quyền xem nội dung này. Nội dung đang hiển thị cần thêm quyền xuất bản để sửa.</AdminNotice></div>}
      <fieldset className="contents" disabled={processing}>
      <AdminEditorViewTabs help={viewHelp(listingSlug, canComposePage, page?.slug ?? "", form.template)} onChange={setView} view={view} />
      <PublishAside canComposePage={canComposePage} canPublish={canPublish} form={form} isDirty={isDirty} page={page} set={set} />
      <div className="admin-post-editor__main">
        <ListingNotice listingSlug={listingSlug} publicPath={publicPath} />
        {/* Trang hệ thống: tên và đường dẫn cố định, header đã hiển thị nên không lặp lại card này. */}
        <TitleSection editingSlug={editingSlug} form={form} hidden={Boolean(fixedPage)} onEditingSlug={setEditingSlug} onSlug={(slug) => { setSlugTouched(true); set("slug", slug); }} onTitle={changeTitle} publicPath={publicPath} savedStatus={page?.status} slugTouched={slugTouched} />
        <section className="admin-content-section" data-editor-view="content">
          <CmsPageBuilder previewRefresh={previewRefresh} regions={previewRegions} readOnly={!canEdit} documentId={page?.id ?? null} document={{ kind: "page", values: pageValues(form) }} blocks={form.blocks as PageBlock[]} disabled={processing} listing={Boolean(listingSlug)} onChange={blocks => set("blocks", blocks)} onOpenIndexChange={setOpenBlock} onUploadingChange={handleUploadingChange} openIndex={openBlock} showGroupPicker={canComposePage} />
        </section>
        <SeoPanel disabled={processing || !canEdit} fixed={Boolean(fixedPage)} form={form} onUploadingChange={handleUploadingChange} publicPath={publicPath} seo={seo} set={set} />
        <HistoryPanel disabled={processing || isDirty} onRestorePendingChange={handleRestorePendingChange} onRestored={() => router.refresh()} onToggle={setHistoryOpen} open={historyOpen} page={page} savedVersion={savedVersion} visible={can("pages.view")} />
      </div>

      </fieldset>
      <ActionsBar canEdit={canEdit} onDiscard={discard} permission={page ? pagePermissionCodes(page.slug, "update") : "pages.create"} processing={processing} state={{ isUploading, busy, isDirty, message }} submitText={submitText} />
    </form>
    {/* Khung sửa nhanh Header/Footer của nhánh: đặt ngoài <form> trang để sự kiện gửi biểu mẫu của nó không lan sang lưu trang. */}
    {regionEdit && branch ? <BranchRegionEditor onClose={() => setRegionEdit(null)} onSaved={() => { setRegionEdit(null); setPreviewRefresh((value) => value + 1); }} part={regionEdit} siteId={branch.id} /> : null}
  </AdminDetailPanel>;
}
