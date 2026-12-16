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
export function PageEditorDetail({ page, branch: newPageBranch, home = false, initialView, from, section }: { page?: AdminPage; branch?: BranchSiteId; home?: boolean; initialView?: EditorView; from?: EditorFrom; section?: "settings" }) {
  const router = useRouter();
  const homeOf = !page && home && newPageBranch ? findBranchSite(newPageBranch) : undefined;
  const draftKey = `${router.bfcacheId}:${page?.id ?? (homeOf ? `new-${homeOf.homeSlug}` : "new")}`;
  const serverForm = homeOf ? { ...toForm(undefined), title: homeOf.name, slug: homeOf.homeSlug } : toForm(page);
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
  const fixedPage = page ? getFixedWebsitePage(page.slug) : undefined;
  const listingSlug = page && isListingPageSlug(page.slug) ? page.slug : undefined;
  const canComposePage = !fixedPage && !listingSlug;
  const publicPath = fixedPage?.publicPath ?? branchPagePath(form.slug) ?? `/pages/${form.slug || "duong-dan"}`;
  const { can, canAny } = useAdminPermissions();
  // Trang danh sách thuộc module của nó; Trang chủ mở từ sidebar; trang khác nằm trong "Trang website".
  const branch = page ? branchOfPageSlug(page.slug) : newPageBranch ? branchSiteConfig(newPageBranch) : undefined;
  const slugPrefix = !page && branch ? branch.slugPrefix : "";
  // Bấm đầu trang / chân trang trên bản xem trước: báo đích sửa và đó là thành phần dùng chung (của website nhánh hoặc của website chính).
  // Website nhánh: có quyền sửa cài đặt thì mở khung sửa ngay tại trang này (không chuyển màn); không có quyền thì chỉ dẫn tới màn riêng.
  const [regionEdit, setRegionEdit] = useState<"header" | "footer" | null>(null);
  const [previewRefresh, setPreviewRefresh] = useState(0);
  const regionTarget = (part: "header" | "footer") => branch && can("settings.update") ? { onEdit: () => setRegionEdit(part) } : { href: branch ? branchAdminHref(branch, "appearance") : "" };
  const previewRegions = branch
    ? { header: { actionLabel: `Sửa Header ${branch.shortName}`, ...regionTarget("header"), scope: `Dùng chung cho mọi trang của website ${branch.name}` }, footer: { actionLabel: `Sửa Footer ${branch.shortName}`, ...regionTarget("footer"), scope: `Dùng chung cho mọi trang của website ${branch.name}` } }
    : { header: { actionLabel: "Sửa Header", href: "/admin/website/navigation?tab=header", scope: "Dùng chung cho mọi trang của website iOrder.vn" }, footer: { actionLabel: "Sửa Footer", href: "/admin/website/navigation?tab=footer", scope: "Dùng chung cho mọi trang của website iOrder.vn" } };
  const { crumbs, back: backHref } = pageEditorContext({ from, slug: page?.slug ?? (homeOf ? homeOf.homeSlug : undefined), title: page?.title ?? homeOf?.name, listingSlug, branch, section });
  const set = <K extends keyof typeof form>(key: K, value: typeof form[K]) => { if (canEdit) setForm(current => ({ ...current, [key]: value })); };
  const canPublish = canAny(pagePermissionCodes(page?.slug, "publish"));
  const canEdit = (page ? canAny(pagePermissionCodes(page.slug, "update")) : can("pages.create")) && (canPublish || !["published", "scheduled"].includes(page?.status ?? "draft"));
  const [editingSlug, setEditingSlug] = useState(false);
  const { view, setView, onInvalid } = useEditorViews(initialView);
  useEditPathRequest(() => { setView("content"); setEditingSlug(true); });
  const [historyOpen, setHistoryOpen] = useState(false);
  // Trang mới: slug tự theo tiêu đề cho tới khi người dùng tự sửa. Trang đã có giữ slug (đổi slug làm hỏng liên kết).
  const [slugTouched, setSlugTouched] = useState(Boolean(page || homeOf));
  const changeTitle = (title: string) => { if (canEdit) setForm(current => ({ ...current, title, ...(slugTouched || fixedPage ? {} : { slug: slugPrefix && title.trim() ? `${slugPrefix}${toSlug(title, 80 - slugPrefix.length)}` : toSlug(title, 80) }) })); };
  // Để trống mô tả SEO thì website tự lấy từ các khối chữ của trang (phần đầu trang, nội dung…); trợ lý SEO dùng đúng gợi ý đó.
  // Chỉ kiểm tra tiêu đề, mô tả và đường dẫn (Trang không có tóm tắt, ảnh bìa hay số từ).
  const autoDescription = suggestPageSeoDescription(form.blocks as PageBlock[]) ?? "";
  // Trang không có tóm tắt/ảnh bìa/nội dung bài nên chỉ chấm tiêu đề, mô tả, đường dẫn (trang hệ thống không đổi đường dẫn) và từ khóa ở các phần đó.
  const seoCheckIds = fixedPage ? ["title", "description", "kw_title", "kw_description"] : ["title", "description", "slug", "kw_title", "kw_description", "kw_slug"];
  const seoResults = seoChecks({ title: form.title, seoTitle: form.seoTitle, seoDescription: form.seoDescription, excerpt: autoDescription, slug: form.slug, hasCover: false, focusKeyword: form.seo.focusKeyword }).filter(check => seoCheckIds.includes(check.id));
  const seoPassed = seoResults.filter(check => check.ok).length;
  // Giữ trạng thái thì nút là "Lưu thay đổi"; đổi trạng thái thì nút nói rõ hành động (Xuất bản, Gửi duyệt…).
  // Trang đang đăng thì luôn nói "Cập nhật trang đã đăng", để không ai tưởng bấm lưu chỉ là lưu nháp.
  const keepsHiddenStatus = Boolean(page && form.status === page.status && form.status !== "published");
  const submitText = keepsHiddenStatus ? "Lưu thay đổi" : contentSubmitLabel(form.status, page?.status, "trang");
  const formRef = useRef<HTMLFormElement>(null);
  // Ctrl+S / ⌘+S lưu ngay, không phải cuộn xuống thanh lưu.
  useEffect(() => {
    function save(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") { event.preventDefault(); formRef.current?.requestSubmit(); }
    }
    window.addEventListener("keydown", save);
    return () => window.removeEventListener("keydown", save);
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canEdit || saving.current || uploading.current || restoring.current || !isDirty) return;
    // Gỡ trang hệ thống khỏi website làm URL cố định của nó trả 404 (trang chủ thì mất hẳn nội dung): hỏi lại trước khi lưu.
    const leavesWebsite = (status: string) => status !== "published" && status !== "scheduled";
    if (fixedPage && page && !leavesWebsite(page.status) && leavesWebsite(form.status)) {
      saving.current = true;
      const accepted = await confirm({
        title: page.slug === "home" ? "Gỡ trang chủ khỏi website?" : `Gỡ trang “${page.title}” khỏi website?`,
        message: page.slug === "home" ? "Khách vào website sẽ không còn thấy nội dung trang chủ cho tới khi bạn xuất bản lại." : `Đường dẫn ${fixedPage.publicPath} sẽ trả về lỗi 404 cho tới khi bạn xuất bản lại.`,
        confirmLabel: "Vẫn gỡ khỏi website", cancelLabel: "Giữ trên website", tone: "danger",
      });
      saving.current = false;
      if (!accepted) return;
    }
    saving.current = true;
    setBusy(true); setMessage(""); setSaveError("");
    try {
      const values = { ...form, blocks: withoutEmptyGroupedListItems(withoutEmptyHeroSlides(form.blocks as PageBlock[])), seoTitle: form.seoTitle || null, seoDescription: form.seoDescription || null, canonicalUrl: form.canonicalUrl || null, scheduledAt: form.scheduledAt || null };
      const validated = pageInputSchema.safeParse(values);
      if (!validated.success) {
        const blockIssue = validated.error.issues.find(issue => issue.path[0] === "blocks" && typeof issue.path[1] === "number");
        if (blockIssue) setOpenBlock(blockIssue.path[1] as number);
        setView(["seoTitle", "seoDescription", "canonicalUrl", "seo", "status", "scheduledAt"].includes(String(validated.error.issues[0]?.path[0])) ? "publish" : "content");
        throw new Error(pageValidationMessage(validated.error.issues));
      }
      const response = await fetch("/api/v1/admin/pages", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: page?.id ?? null, expectedVersion: savedVersion, values: validated.data }) });
      const payload = await readAdminJson(response);
      if (!response.ok) throw adminApiError(payload, "Không thể lưu trang.");
      const savedId = payload.page?.id;
      if (typeof savedId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(savedId) || (page && savedId !== page.id)) {
        throw new Error("Phản hồi lưu trang không hợp lệ. Kiểm tra danh sách trước khi thử lại.");
      }
      const nextVersion = payload.page?.draftVersion;
      if (!Number.isSafeInteger(nextVersion) || nextVersion !== (savedVersion ?? 0) + 1) throw new Error("Phiên bản phản hồi lưu trang không hợp lệ. Kiểm tra danh sách trước khi thử lại.");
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

  return <AdminDetailPanel backHref={backHref} canEditPath={Boolean(page) && !fixedPage} crumbs={crumbs} description={page ? `Địa chỉ trên website: ${publicPath}` : undefined} hasUnsavedChanges={isDirty} notice={saveError ? <AdminNotice tone="error">{saveError}</AdminNotice> : undefined} title={page?.title ?? "Tạo trang mới"}>
    <form id="page-editor" className="admin-post-editor admin-page-editor" data-view={view} onInvalidCapture={onInvalid} onSubmit={submit} ref={formRef}>
      {!canEdit ? <div className="col-span-full"><AdminNotice tone="info">Bạn chỉ có quyền xem nội dung này. Nội dung đang hiển thị cần thêm quyền xuất bản để sửa.</AdminNotice></div> : null}
      <fieldset className="contents" disabled={processing}>
      <AdminEditorViewTabs help={listingSlug ? "Phần đầu trang luôn ở trên cùng. Danh sách bài viết, sản phẩm hoặc thiết bị được cập nhật tự động từ mục quản lý tương ứng." : canComposePage ? "Chọn nhóm thành phần để xây trang theo từng phần, rồi kéo thả để sắp xếp thứ tự hiển thị." : staticPageHints[staticPageProfile(page?.slug ?? "", form.template)]} onChange={setView} view={view} />
      <aside aria-label="Thiết lập trang" className="admin-post-editor__side" data-editor-view="publish">
        <section className="admin-content-section">
          <header className="admin-post-editor__card-head"><h3>Xuất bản</h3>{page ? <AdminStatusBadge tone={contentStatusBadge[page.status].tone}>{contentStatusBadge[page.status].label}</AdminStatusBadge> : <span className="admin-help">Trang mới — chưa lưu.</span>}{page ? <PublishedPreviewLink id={page.id} kind="page" slug={page.slug} status={page.status} /> : null}</header>
          {page && isDirty ? <p className="admin-help">Xem trước hiển thị bản đã lưu — lưu trước để thấy thay đổi mới.</p> : null}
          <ContentStatusChoice canPublish={canPublish} noun="trang" onChange={status => set("status", status)} savedStatus={page?.status} value={form.status} />
          {canComposePage ? <p className="admin-help">Đăng xong, nhớ thêm trang vào Menu để khách tìm thấy.</p> : null}
          {form.status === "scheduled" ? <label className="admin-field">Thời điểm đăng<AdminInput onChange={event => set("scheduledAt", event.target.value)} required type="datetime-local" value={form.scheduledAt} /></label> : null}
        </section>
      </aside>
      <div className="admin-post-editor__main">
        {/* Mở từ Sản phẩm, Tin tức…: nói ngay đây là trang nào trên website và danh sách bên trong sửa ở đâu. */}
        {listingSlug ? <div data-editor-view="content"><AdminNotice tone="info">Đây là trang khách xem tại <strong>{publicPath}</strong>. Ở đây sửa phần đầu trang và các khối trên trang; danh sách bên trong sửa ở {listingContentSources[listingSlug].map((source, index) => <Fragment key={source.href}>{index ? " và " : ""}<Link className="admin-link" href={source.href}>{source.label}</Link></Fragment>)}.</AdminNotice></div> : null}
        {/* Trang hệ thống: tên và đường dẫn cố định, header đã hiển thị nên không lặp lại card này. */}
        {fixedPage ? null : <section className="admin-content-section admin-post-editor__writing" data-editor-view="content">
          <label className="admin-post-editor__title-field"><span className="sr-only">Tên trang</span><input className="admin-post-editor__title" maxLength={220} onChange={event => changeTitle(event.target.value)} placeholder="Nhập tên trang…" required value={form.title} /></label>
          <AdminSlugField currentStatus={form.status} editing={editingSlug} id="page-slug" onEditingChange={setEditingSlug} onValueChange={(slug) => { setSlugTouched(true); set("slug", slug); }} pathHint="Phần địa chỉ không dấu, ví dụ: " placeholder="gioi-thieu-san-pham" publicPath={publicPath} publishedLead="Trang đang hiển thị" savedStatus={page?.status} sourceNoun="tên" sourceText={form.title} touched={slugTouched} value={form.slug} />
        </section>}
        <section className="admin-content-section" data-editor-view="content">
          <CmsPageBuilder previewRefresh={previewRefresh} regions={previewRegions} readOnly={!canEdit} documentId={page?.id ?? null} document={{ kind: "page", values: { ...form, blocks: withoutEmptyGroupedListItems(withoutEmptyHeroSlides(form.blocks as PageBlock[])), seoTitle: form.seoTitle || null, seoDescription: form.seoDescription || null, canonicalUrl: form.canonicalUrl || null, scheduledAt: form.scheduledAt || null } }} blocks={form.blocks as PageBlock[]} disabled={processing} listing={Boolean(listingSlug)} onChange={blocks => set("blocks", blocks)} onOpenIndexChange={setOpenBlock} onUploadingChange={handleUploadingChange} openIndex={openBlock} showGroupPicker={canComposePage} />
        </section>
        <details className="admin-post-editor__panel" data-editor-view="publish" open>
          <summary><span><strong>Google &amp; chia sẻ mạng xã hội</strong><small>Tiêu đề và mô tả khi trang hiện trên Google, Facebook, Zalo.</small></span><AdminStatusBadge tone={seoPassed === seoResults.length ? "success" : "warning"}>SEO {seoPassed}/{seoResults.length} đạt</AdminStatusBadge></summary>
          <div className="admin-post-editor__panel-body">
            <SeoAssistant guideKind="page" checkIds={seoCheckIds} excerpt={autoDescription} focusKeyword={form.seo.focusKeyword ?? ""} hasCover={false} suggestKeyword={!fixedPage} onFocusKeywordChange={focusKeyword => set("seo", { ...form.seo, focusKeyword: focusKeyword || undefined })} onChange={(field, value) => set(field, value)} path={publicPath} seoDescription={form.seoDescription} seoTitle={form.seoTitle} slug={form.slug} title={form.title} />
            <ContentSeoEditor value={form.seo} onChange={seo => set("seo", seo)} title={form.seoTitle || form.title} description={form.seoDescription || ""} disabled={processing || !canEdit} onUploadingChange={handleUploadingChange}>
              <label className="admin-field">Địa chỉ chính thức của nội dung<input className="admin-input" onChange={event => set("canonicalUrl", event.target.value)} placeholder="Chỉ điền khi nội dung này được sao chép từ một địa chỉ khác" type="url" value={form.canonicalUrl} /></label>
            </ContentSeoEditor>
          </div>
        </details>
        {page && can("pages.view") ? <details className="admin-post-editor__panel" data-editor-view="publish" onToggle={event => setHistoryOpen(event.currentTarget.open)}>
          <summary><span><strong>Lịch sử phiên bản</strong><small>Xem lại hoặc khôi phục bản đã lưu</small></span></summary>
          {historyOpen ? <div className="admin-post-editor__panel-body"><RevisionHistory target="pages" id={page.id} expectedVersion={savedVersion} disabled={processing || isDirty} onRestorePendingChange={handleRestorePendingChange} onRestored={() => router.refresh()} /></div> : null}
        </details> : null}
      </div>

      </fieldset>
      <AdminEditorActions><p className={isDirty ? "admin-text-warning" : undefined} role="status">{isUploading ? "Đang tải ảnh nội dung…" : busy ? "Đang lưu trang…" : isDirty ? "Có thay đổi chưa lưu." : message || "Không có thay đổi chưa lưu."}</p>{isDirty ? <AdminButton disabled={processing} variant="secondary" onClick={() => {
        if (saving.current || uploading.current || restoring.current) return;
        setForm(getSavedValue());
        setMessage("");
        setSaveError("");
      }}>Bỏ thay đổi</AdminButton> : null}<AdminButton disabled={processing || !isDirty || !canEdit} permission={page ? pagePermissionCodes(page.slug, "update") : "pages.create"} title="Phím tắt: Ctrl+S" type="submit">{busy ? "Đang lưu…" : submitText}</AdminButton></AdminEditorActions>
    </form>
    {/* Khung sửa nhanh Header/Footer của nhánh: đặt ngoài <form> trang để sự kiện gửi biểu mẫu của nó không lan sang lưu trang. */}
    {regionEdit && branch ? <BranchRegionEditor onClose={() => setRegionEdit(null)} onSaved={() => { setRegionEdit(null); setPreviewRefresh((value) => value + 1); }} part={regionEdit} siteId={branch.id} /> : null}
  </AdminDetailPanel>;
}

