"use client";
import { ContentSeoEditor } from "./content-seo-editor";
import { PostLockBar } from "./post-lock-bar";
import { useAdminPermissions } from "./ui/admin-permissions";
import { AdminInput } from "./ui/admin-input";
import { requestAdminJson } from "@/lib/admin-api";
import { formatDisplayDateTime, formatLocalDateTime } from "@/lib/local-date-time";

import { type FormEvent, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Eye, FileText } from "lucide-react";
import { BuilderLivePreview } from "./builder-live-preview";
import { MediaPicker } from "./media-picker";
import { RevisionHistory } from "./revision-history";
import { PublishedPreviewLink } from "./published-preview-link";
import { AdminEditorActions } from "./ui/admin-editor-actions";
import { AdminEditorSection } from "./ui/admin-editor-section";
import { AdminEditorViewTabs, useEditorViews } from "./ui/admin-editor-views";
import { AdminHintedField } from "./ui/admin-help-tip";
import { useEditPathRequest } from "./ui/admin-detail-panel";
import { useUnsavedChanges } from "./ui/use-unsaved-changes";
import { AdminButton } from "./ui/admin-button";
import { AdminInlineCreate } from "./ui/admin-inline-create";
import { AdminNotice, AdminStatusBadge } from "./ui/admin-feedback";
import { useNavigationGuard } from "./ui/use-navigation-guard";
import { useRevisionRestore } from "./ui/use-revision-restore";
import { SeoAssistant } from "./ui/seo-assistant";
import { contentPlainText, seoChecks, seoPrepublishIssues, truncateAtWord } from "@iorder/shared/server/shared/seo";
import { richFirstParagraph } from "@iorder/shared/server/shared/rich-text";
import { toSlug } from "@/lib/slug";

import { postContentToRichDocument, type AdminPost, type PostContentDocument } from "@iorder/shared/server/posts/posts.contract";
import { RichTextEditor } from "./rich-text/rich-text-editor";
import { ContentStatusChoice, PrepublishHints, contentStatusBadge, contentSubmitLabel } from "./ui/content-status-choice";
import { AdminSlugField } from "./ui/admin-slug-field";

type Notice = { kind: "error" | "success"; message: string } | undefined;

const postNoun = "bài";
const statusBadge = contentStatusBadge;

const inputClassName = "admin-input";
const labelClassName = "admin-field";
const editorTabs = [["content", "Nội dung bài viết"], ["publish", "Xuất bản & SEO"]] as const;

function EditorSection({ children, description, title }: { children: ReactNode; description?: string; title: string }) {
  return <AdminEditorSection description={description} title={title}>{children}</AdminEditorSection>;
}

function nullableText(value: string) {
  const trimmed = value.trim();
  return trimmed || null;
}

function dateTimeInputValue(value: Date | null) {
  return formatLocalDateTime(value);
}

// Ô “Ngày đăng” chỉ nhận ngày đã công khai; lịch hẹn còn ở tương lai nằm ở ô “Thời điểm đăng”.
function publicDateInput(value: Date | null | undefined) {
  return value && new Date(value).getTime() <= Date.now() ? dateTimeInputValue(value) : "";
}

function dateTimeOrNull(value: string) {
  return value ? new Date(value).toISOString() : null;
}

/** Giá trị đã lưu của bài, hoặc giá trị mặc định khi bài mới (hay khi trường đó để trống). */
function savedValue<Key extends keyof AdminPost, Fallback>(post: AdminPost | undefined, key: Key, fallback: Fallback): NonNullable<AdminPost[Key]> | Fallback {
  return post?.[key] ?? fallback;
}

const emptyPostContent = () => ({ version: 2, doc: { type: "doc", content: [{ type: "paragraph" }] } }) as PostContentDocument;

function postToForm(post: AdminPost | undefined, defaultType: AdminPost["type"] = "news") {
  return {
    coverMediaId: savedValue(post, "coverMediaId", null),
    type: savedValue(post, "type", defaultType),
    status: savedValue(post, "status", "draft" as AdminPost["status"]),
    title: savedValue(post, "title", ""),
    slug: savedValue(post, "slug", ""),
    excerpt: savedValue(post, "excerpt", ""),
    // Luôn soạn ở định dạng v2; bài cũ (v1) được chuyển ngay khi mở.
    content: post ? { version: 2, doc: postContentToRichDocument(post.content) } as PostContentDocument : emptyPostContent(),
    seoTitle: savedValue(post, "seoTitle", ""),
    seoDescription: savedValue(post, "seoDescription", ""),
    canonicalUrl: savedValue(post, "canonicalUrl", ""),
    seo: savedValue(post, "seo", {} as NonNullable<AdminPost["seo"]>),
    promotionStartAt: dateTimeInputValue(savedValue(post, "promotionStartAt", null)),
    promotionEndAt: dateTimeInputValue(savedValue(post, "promotionEndAt", null)),
    ctaLabel: savedValue(post, "ctaLabel", ""),
    ctaUrl: savedValue(post, "ctaUrl", ""),
    badgeText: savedValue(post, "badgeText", ""),
    authorProfileId: savedValue(post, "authorProfileId", null),
    authorName: savedValue(post, "authorName", ""),
    authorTitle: savedValue(post, "authorTitle", ""),
    authorUrl: savedValue(post, "authorUrl", ""),
    scheduledAt: dateTimeInputValue(savedValue(post, "scheduledAt", null)),
    publishedAt: publicDateInput(post?.publishedAt),
    categoryIds: savedValue(post, "categoryIds", [] as string[]),
    tagIds: savedValue(post, "tagIds", [] as string[]),
  };
}

function formToPayload(form: ReturnType<typeof postToForm>) {
  return {
    coverMediaId: form.coverMediaId,
    type: form.type,
    status: form.status,
    title: form.title,
    slug: form.slug,
    excerpt: nullableText(form.excerpt),
    content: form.content,
    seoTitle: nullableText(form.seoTitle),
    seoDescription: nullableText(form.seoDescription),
    canonicalUrl: nullableText(form.canonicalUrl),
    seo: form.seo,
    promotionStartAt: dateTimeOrNull(form.promotionStartAt),
    promotionEndAt: dateTimeOrNull(form.promotionEndAt),
    ctaLabel: nullableText(form.ctaLabel),
    ctaUrl: nullableText(form.ctaUrl),
    badgeText: nullableText(form.badgeText),
    authorProfileId: form.authorProfileId,
    authorName: nullableText(form.authorName),
    authorTitle: nullableText(form.authorTitle),
    authorUrl: nullableText(form.authorUrl),
    scheduledAt: dateTimeOrNull(form.scheduledAt),
    categoryIds: form.categoryIds,
    tagIds: form.tagIds,
  };
}

async function requestJson(url: string, method: "PATCH" | "POST", body: unknown) {
  return await requestAdminJson(url, method, body, "Không thể lưu bài viết. Vui lòng thử lại.") as { post: AdminPost };
}

function TaxonomyChecklist({ emptyText, items, onChange, selected, searchLabel }: { emptyText: string; items: Array<{ id: string; name: string }>; onChange: (ids: string[]) => void; selected: string[]; searchLabel: string }) {
  const [filter, setFilter] = useState("");
  if (!items.length) return <p className="admin-help">{emptyText}</p>;
  const keyword = filter.trim().toLocaleLowerCase("vi");
  const shown = keyword ? items.filter((item) => selected.includes(item.id) || item.name.toLocaleLowerCase("vi").includes(keyword)) : items;
  return <>{items.length > 8 ? <input aria-label={searchLabel} className="admin-input admin-post-editor__filter" onChange={(event) => setFilter(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} placeholder={`${searchLabel}…`} type="search" value={filter} /> : null}<div className="admin-post-editor__checklist">{shown.length ? null : <p className="admin-help">Không tìm thấy.</p>}{shown.map((item) => <label className="admin-post-editor__check" key={item.id}><input checked={selected.includes(item.id)} onChange={(event) => onChange(event.target.checked ? [...selected, item.id] : selected.filter((id) => id !== item.id))} type="checkbox" />{item.name}</label>)}</div></>;
}

// Bấm vào tiêu đề, tóm tắt, ảnh bìa, nội dung, chuyên mục hoặc thẻ trong khung xem trước thì cuộn tới và sáng đúng ô cần sửa.
const previewFieldTargets: Record<string, string> = { title: ".admin-post-editor__title", excerpt: "#post-excerpt", cover: "#post-cover", content: "#post-content", categories: "#post-categories", tags: "#post-tags" };
function focusPostField(_index: number, _item?: string, field?: string) {
  const selector = field ? previewFieldTargets[field] : undefined;
  const target = selector ? document.querySelector<HTMLElement>(selector) : null;
  if (!target) return;
  target.scrollIntoView({ block: "center", behavior: "smooth" });
  const control = target.matches("input, textarea") ? target : target.querySelector<HTMLElement>("input:not([type=checkbox]):not([type=file]), textarea, [contenteditable='true']");
  control?.focus({ preventScroll: true });
  target.classList.remove("admin-field-flash");
  void target.offsetWidth;
  target.classList.add("admin-field-flash");
  window.setTimeout(() => target.classList.remove("admin-field-flash"), 1400);
}

export type PostTaxonomy = { categories: Array<{ id: string; name: string }>; tags: Array<{ id: string; name: string }>; /** Tác giả để chọn trong màn soạn bài (không có thì ô chọn trống). */ authors?: Array<{ id: string; name: string; jobTitle: string | null; isEnabled: boolean }> };
type Taxonomy = PostTaxonomy;
export function PostsContentManager({ initialPosts, taxonomy }: { initialPosts: AdminPost[]; taxonomy: Taxonomy }) {
  const searchParams = useSearchParams();
  const requestedPostId = searchParams.get("edit");
  const [posts, setPosts] = useState(initialPosts);
  const [activePostId, setActivePostId] = useState<string | undefined>(() => initialPosts.some(post => post.id === requestedPostId) ? requestedPostId ?? undefined : initialPosts[0]?.id);
  const [isCreating, setIsCreating] = useState(() => searchParams.get("create") === "1");
  const [notice, setNotice] = useState<Notice>();
  const activePost = posts.find((post) => post.id === activePostId);

  return (
    <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
      <aside className="admin-card">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2>Bài viết</h2>
          <AdminButton onClick={() => { setIsCreating(true); setActivePostId(undefined); }}>Thêm mới</AdminButton>
        </div>
        <div className="grid gap-2">
          {posts.map((post) => (
            <button className={`rounded-[var(--cms-radius-card)] px-3 py-3 text-left text-sm transition ${post.id === activePostId && !isCreating ? "bg-[var(--cms-primary-soft)] text-[var(--cms-primary)]" : "hover:bg-[var(--cms-hover)]"}`} key={post.id} onClick={() => { setActivePostId(post.id); setIsCreating(false); }} type="button">
              <span className="block font-medium">{post.title}</span>
              <span className="admin-field__hint block">{post.type} · {post.status} · v{post.draftVersion}</span>
            </button>
          ))}
        </div>
      </aside>

      <section className="admin-card">
        {notice ? <AdminNotice tone={notice.kind}>{notice.message}</AdminNotice> : null}
        {isCreating || activePost ? (
          <PostEditor
            key={activePost?.id ?? "new"}
            post={activePost}
            taxonomy={taxonomy}
            onError={(message) => setNotice({ kind: "error", message })}
            onSaved={(post, created) => {
              setPosts((current) => created ? [post, ...current] : current.map((item) => item.id === post.id ? post : item));
              setActivePostId(post.id);
              setIsCreating(false);
              setNotice({ kind: "success", message: created ? "Đã tạo bài viết và lưu revision đầu tiên." : "Đã lưu bài viết và tạo revision mới." });
            }}
          />
        ) : <p className="admin-text-muted">Chưa có bài viết nào. Chọn “Thêm mới” để bắt đầu.</p>}
      </section>
    </div>
  );
}

type PostForm = ReturnType<typeof postToForm>;
type PostUpdate = <Field extends keyof PostForm>(field: Field, value: PostForm[Field]) => void;
type Restore = ReturnType<typeof useRevisionRestore>;
type NamedItem = { id: string; name: string };
type Author = NonNullable<PostTaxonomy["authors"]>[number];
/** Những thứ các phần của màn soạn bài cùng cần: dữ liệu đang sửa, cách đổi và trạng thái khóa. */
type PostKit = { form: PostForm; update: PostUpdate; disabled: boolean; onUploadingChange: (pending: boolean) => void };

const postPath = (type: string, slug: string) => `${type === "guide" ? "/support/guides" : "/news"}/${slug}`;

// Quyền trên bài: sửa cần quyền tạo/sửa, bài chưa khóa, và bài đang hiển thị/hẹn giờ thì cần thêm quyền xuất bản.
// Bài đã khóa: không ai sửa được (kể cả người có quyền sửa) cho tới khi người có quyền Khóa mở khóa.
function postAccess(can: (code: "posts.publish" | "posts.lock" | "posts.update" | "posts.create") => boolean, post: AdminPost | undefined) {
  const canPublish = can("posts.publish");
  const locked = Boolean(post?.lockedAt);
  const canEdit = can(post ? "posts.update" : "posts.create") && !locked && (canPublish || !["published", "scheduled"].includes(post?.status ?? "draft"));
  return { canPublish, canLock: can("posts.lock"), locked, canEdit };
}

/** Danh sách có sẵn cộng mục vừa tạo trong màn soạn (bỏ mục đã có). */
function withCreated<T extends { id: string }>(existing: T[], created: T[]) {
  return [...existing, ...created.filter((item) => !existing.some((current) => current.id === item.id))];
}

/** Mã của bản ghi vừa tạo trong phản hồi; không có thì null. */
function createdId(payload: unknown) {
  return payload && typeof payload === "object" && "id" in payload && typeof payload.id === "string" ? payload.id : null;
}

/** Kiểm tra phản hồi lưu: đúng bài đang sửa và phiên bản tăng đúng một. */
function checkSavedPost(result: { post?: AdminPost }, post: AdminPost | undefined, savedVersion: number | undefined) {
  const saved = result.post;
  if (!saved || (post && saved.id !== post.id) || !Number.isSafeInteger(saved.draftVersion) || saved.draftVersion !== (savedVersion ?? 0) + 1) throw new Error("Phản hồi phiên bản bài viết không hợp lệ. Kiểm tra danh sách trước khi thử lại.");
  return saved;
}

function postSeo(form: PostForm) {
  const seoInput = { title: form.title, seoTitle: form.seoTitle, seoDescription: form.seoDescription, excerpt: form.excerpt, slug: form.slug, hasCover: Boolean(form.coverMediaId), content: form.content, focusKeyword: form.seo?.focusKeyword, relatedKeywords: form.seo?.relatedKeywords };
  const checks = seoChecks(seoInput);
  return { checks, issues: seoPrepublishIssues(seoInput), passed: checks.filter((check) => check.ok).length };
}

// Gợi ý (không chặn) trước khi đăng; bấm để tới đúng chỗ.
function postMissing(form: PostForm, seoIssueCount: number) {
  const wordCount = contentPlainText(form.content).split(/\s+/).filter(Boolean).length;
  return [
    !form.coverMediaId ? { id: "post-cover", label: "Ảnh bìa" } : null,
    !form.excerpt.trim() ? { id: "post-excerpt", label: "Tóm tắt" } : null,
    !form.categoryIds.length ? { id: "post-categories", label: "Chuyên mục" } : null,
    wordCount < 150 ? { id: "post-content", label: `Nội dung dài hơn (hiện ${wordCount} từ)` } : null,
    seoIssueCount ? { id: "seo-assistant", label: `SEO trên Google (còn ${seoIssueCount} việc)` } : null,
  ].filter((item): item is { id: string; label: string } => item !== null);
}

// Ngày giờ đang gõ dở có thể không hợp lệ: khi đó chưa có tài liệu để xem trước thay vì làm hỏng cả form.
function postPreviewDocument(form: PostForm) {
  try { return { kind: "post", values: formToPayload(form) }; } catch { return null; }
}

function postSaveText(isDirty: boolean, post: AdminPost | undefined) {
  if (isDirty) return "Có thay đổi chưa lưu.";
  return post ? `Đã lưu · ${statusBadge[post.status].label}` : "Bài mới chưa lưu.";
}

function PostSaveBar({ isDirty, isSaving, canEdit, post, status }: { isDirty: boolean; isSaving: boolean; canEdit: boolean; post?: AdminPost; status: PostForm["status"] }) {
  return <AdminEditorActions><p className={isDirty ? "admin-help admin-text-warning" : "admin-help"} role="status">{postSaveText(isDirty, post)}</p><AdminButton disabled={isSaving || !canEdit} permission={post ? "posts.update" : "posts.create"} title="Phím tắt: Ctrl+S" type="submit">{isSaving ? "Đang lưu..." : contentSubmitLabel(status, post?.status, postNoun)}</AdminButton></AdminEditorActions>;
}

// Tiêu đề, đường dẫn và nội dung bài (ô soạn). Bài cũ (v1) được chuyển sang tài liệu v2 để soạn.
function WritingSection({ kit, onTitle, slugField }: { kit: PostKit; onTitle: (title: string) => void; slugField: ReactNode }) {
  const { form, update, disabled } = kit;
  return <section className="admin-content-section admin-post-editor__writing" data-editor-view="content" id="post-content">
    <label className="admin-post-editor__title-field"><span className="sr-only">Tiêu đề</span><input className="admin-post-editor__title" onChange={(event) => onTitle(event.target.value)} placeholder="Nhập tiêu đề bài viết…" required value={form.title} /></label>
    {slugField}
    <RichTextEditor disabled={disabled} onChange={(richDoc) => update("content", { version: 2, doc: richDoc })} onImportTitle={(title) => { if (!form.title.trim()) onTitle(title); }} placeholder="Viết nội dung bài… Dùng Tiêu đề H2/H3 để chia mục, website tự tạo mục lục." value={form.content.version === 2 ? form.content.doc : postContentToRichDocument(form.content)} />
  </section>;
}

function ExcerptSection({ form, update }: { form: PostForm; update: PostUpdate }) {
  const firstParagraph = form.content.version === 2 ? richFirstParagraph(form.content.doc) : null;
  return <EditorSection description="1–2 câu giới thiệu. Hiện ở danh sách tin, khi chia sẻ Facebook/Zalo và làm đoạn mô tả trên Google." title="Tóm tắt"><div className="admin-seo__label"><span className={form.excerpt.trim().length > 200 ? "admin-seo__count admin-seo__count--over" : "admin-seo__count"}>{form.excerpt.trim().length}/200 ký tự</span>{firstParagraph ? <button className="admin-post-editor__link" onClick={() => update("excerpt", truncateAtWord(firstParagraph, 200))} type="button">Lấy từ đoạn đầu bài</button> : null}</div><label className={labelClassName}><span className="sr-only">Tóm tắt</span><textarea className={inputClassName} id="post-excerpt" onChange={(event) => update("excerpt", event.target.value)} placeholder="Ví dụ: Danh mục sản phẩm, bảng giá và tài khoản nhân viên là những phần nên chuẩn bị trước khi triển khai." rows={3} value={form.excerpt} /></label></EditorSection>;
}

function AuthorSection({ kit, authors, onCreate }: { kit: PostKit; authors: Author[]; onCreate: (name: string, slug: string) => Promise<void> }) {
  const { form, update, disabled } = kit;
  const guestOpen = Boolean(!form.authorProfileId && (form.authorName || form.authorTitle || form.authorUrl));
  return <EditorSection description="Không bắt buộc. Có tên người viết thật giúp bài đáng tin hơn với người đọc và Google; để trống thì website không ghi tác giả riêng (tác giả là iOrder)." title="Tác giả">
    <AdminHintedField hint="Chọn từ danh sách tác giả. Tác giả có trang riêng (bật ở mục Tác giả) thì tên trên bài là liên kết tới trang liệt kê các bài của họ." label="Tác giả">
      <label className={labelClassName}>Tác giả<select className={inputClassName} id="post-author" onChange={(event) => update("authorProfileId", event.target.value || null)} value={form.authorProfileId ?? ""}>
        <option value="">Không chọn</option>
        {form.authorProfileId && !authors.some((author) => author.id === form.authorProfileId) ? <option value={form.authorProfileId}>Tác giả hiện tại</option> : null}
        {authors.map((author) => <option key={author.id} value={author.id}>{author.name}{author.jobTitle ? ` — ${author.jobTitle}` : ""}</option>)}
      </select></label>
    </AdminHintedField>
    <AdminInlineCreate disabled={disabled} hint="Chức danh, ảnh và trang riêng bổ sung sau ở mục Tác giả." label="tác giả" onCreate={onCreate} permission="posts.create" />
    <details className="admin-post-editor__panel" open={guestOpen}>
      <summary><strong>Hoặc ghi tác giả khách (không có trang riêng)</strong></summary>
      <div className="admin-post-editor__panel-body">
        {form.authorProfileId ? <p className="admin-help">Đang chọn một tác giả ở trên nên các ô này không được dùng.</p> : null}
        <div className="admin-form-grid">
          <label className={labelClassName}>Tên tác giả<input className={inputClassName} maxLength={120} onChange={(event) => update("authorName", event.target.value)} placeholder="Ví dụ: Nguyễn Văn An" value={form.authorName} /></label>
          <label className={labelClassName}>Chức danh<input className={inputClassName} maxLength={120} onChange={(event) => update("authorTitle", event.target.value)} placeholder="Ví dụ: Chuyên viên triển khai iOrder" value={form.authorTitle} /></label>
        </div>
        <AdminHintedField hint="Trang cá nhân hoặc hồ sơ nghề nghiệp của tác giả (LinkedIn, Facebook…). Tên tác giả trên website sẽ là liên kết tới đây." label="Trang cá nhân của tác giả"><label className={labelClassName}>Trang cá nhân của tác giả (tùy chọn)<input className={inputClassName} maxLength={2000} onChange={(event) => update("authorUrl", event.target.value)} placeholder="https://…" type="url" value={form.authorUrl} /></label></AdminHintedField>
      </div>
    </details>
  </EditorSection>;
}

function CallToActionSection({ form, update }: { form: PostForm; update: PostUpdate }) {
  return <EditorSection description="Không bắt buộc. Nhãn nổi lên trên thẻ tin; nút hiện kèm nội dung để dẫn khách tới trang đăng ký hoặc liên hệ." title="Nhãn và nút kêu gọi hành động">
    <AdminHintedField hint="Chữ ngắn nổi trên thẻ tin ở trang danh sách." label="Nhãn nổi bật"><label className={labelClassName}>Nhãn nổi bật<input className={inputClassName} onChange={(event) => update("badgeText", event.target.value)} placeholder="Ví dụ: Mới" value={form.badgeText} /></label></AdminHintedField>
    <fieldset className="admin-block-group">
      <legend>Nút kêu gọi hành động</legend>
      <div className="admin-form-grid">
        <label className={labelClassName}>Chữ trên nút<input className={inputClassName} onChange={(event) => update("ctaLabel", event.target.value)} placeholder="Ví dụ: Đăng ký tư vấn" value={form.ctaLabel} /></label>
        <label className={labelClassName}>Nút dẫn tới<input className={inputClassName} onChange={(event) => update("ctaUrl", event.target.value)} placeholder="https://…" type="url" value={form.ctaUrl} /></label>
      </div>
    </fieldset>
    {form.type === "promotion" ? <fieldset className="admin-block-group">
      <legend>Thời gian khuyến mãi</legend>
      <div className="admin-form-grid">
        <label className={labelClassName}>Bắt đầu<AdminInput onChange={(event) => update("promotionStartAt", event.target.value)} type="datetime-local" value={form.promotionStartAt} /></label>
        <label className={labelClassName}>Kết thúc<AdminInput onChange={(event) => update("promotionEndAt", event.target.value)} type="datetime-local" value={form.promotionEndAt} /></label>
      </div>
    </fieldset> : null}
  </EditorSection>;
}

function SeoPanel({ kit, seo, post, publicPath }: { kit: PostKit; seo: ReturnType<typeof postSeo>; post?: AdminPost; publicPath: string }) {
  const { form, update, disabled, onUploadingChange } = kit;
  return <details className="admin-post-editor__panel" data-editor-view="publish" open>
    <summary><span><strong>Google &amp; chia sẻ mạng xã hội</strong><small>Để trống thì website tự lấy từ tiêu đề và tóm tắt.</small></span><AdminStatusBadge tone={seo.passed === seo.checks.length ? "success" : "warning"}>SEO {seo.passed}/{seo.checks.length} đạt</AdminStatusBadge></summary>
    <div className="admin-post-editor__panel-body">
      <SeoAssistant guideKind="post" content={form.content} excerpt={form.excerpt} focusKeyword={form.seo?.focusKeyword ?? ""} hasCover={Boolean(form.coverMediaId)} onFocusKeywordChange={focusKeyword => update("seo", { ...form.seo, focusKeyword: focusKeyword || undefined })} searchConsolePath={post?.status === "published" ? postPath(post.type, post.slug) : undefined} relatedKeywords={form.seo?.relatedKeywords ?? []} onRelatedKeywordsChange={relatedKeywords => update("seo", { ...form.seo, relatedKeywords: relatedKeywords.length ? relatedKeywords : undefined })} onChange={(field, value) => update(field, value)} path={publicPath} seoDescription={form.seoDescription} seoTitle={form.seoTitle} slug={form.slug} title={form.title} />
      <ContentSeoEditor value={form.seo} onChange={seo => update("seo", seo)} title={form.seoTitle || form.title} description={form.seoDescription || form.excerpt} disabled={disabled} onUploadingChange={onUploadingChange}>
        <label className={labelClassName}>Địa chỉ chính thức của nội dung<input className={inputClassName} onChange={(event) => update("canonicalUrl", event.target.value)} placeholder="Chỉ điền khi nội dung này được sao chép từ một địa chỉ khác" type="url" value={form.canonicalUrl} /></label>
      </ContentSeoEditor>
    </div>
  </details>;
}

function HistoryPanel({ post, open, onToggle, savedVersion, disabled, restore }: { post?: AdminPost; open: boolean; onToggle: (open: boolean) => void; savedVersion?: number; disabled: boolean; restore: Restore }) {
  if (!post) return null;
  return <details className="admin-post-editor__panel" data-editor-view="publish" onToggle={(event) => onToggle(event.currentTarget.open)}>
    <summary><span><strong>Lịch sử phiên bản</strong><small>Xem lại hoặc khôi phục bản đã lưu</small></span></summary>
    {open ? <div className="admin-post-editor__panel-body"><RevisionHistory target="posts" id={post.id} expectedVersion={savedVersion} disabled={disabled} onRestorePendingChange={restore.onPendingChange} onRestored={restore.onRestored} /></div> : null}
  </details>;
}

function SavedPostState({ post, isDirty }: { post?: AdminPost; isDirty: boolean }) {
  if (!post) return <p className="admin-help">Bài mới — chưa lưu.</p>;
  return <>
    <p className="admin-post-editor__state"><AdminStatusBadge tone={statusBadge[post.status].tone}>{statusBadge[post.status].label}</AdminStatusBadge>{post.publishedAt ? <small className="admin-help">{post.status === "published" || post.status === "scheduled" ? "Đăng lúc" : "Từng đăng lúc"} {formatDisplayDateTime(post.publishedAt)}</small> : null}</p>
    {/* Bản đã lưu (không gồm thay đổi đang gõ dở) dưới dạng Word để gửi duyệt/chỉnh ngoài CMS rồi nhập lại. */}
    <a className="admin-link admin-post-editor__word admin-file-tone--word" download href={`/api/v1/admin/posts/${post.id}/word`}><FileText aria-hidden="true" size={14} />Tải bản Word (.docx){isDirty ? " — bản đã lưu" : ""}</a>
  </>;
}

function PublishAside({ kit, post, isDirty, canPublish, contentType, missing, onJump, categories, tags, onCreateTaxonomy }: { kit: PostKit; post?: AdminPost; isDirty: boolean; canPublish: boolean; contentType?: AdminPost["type"]; missing: Array<{ id: string; label: string }>; onJump: (id: string) => void; categories: NamedItem[]; tags: NamedItem[]; onCreateTaxonomy: (kind: "categories" | "tags", name: string, slug: string) => Promise<void> }) {
  const { form, update, disabled } = kit;
  const goingLive = form.status === "published" || form.status === "scheduled";
  return <aside aria-label="Thiết lập bài viết" className="admin-post-editor__side" data-editor-view="publish">
    <section className="admin-content-section">
      <header className="admin-post-editor__card-head"><h3>Xuất bản</h3>{post ? <PublishedPreviewLink contentType={post.type} id={post.id} kind="post" slug={post.slug} status={post.status} /> : null}</header>
      {post && isDirty ? <p className="admin-help">Xem trước hiển thị bản đã lưu — lưu trước để thấy thay đổi mới.</p> : null}
      <SavedPostState isDirty={isDirty} post={post} />
      <ContentStatusChoice canPublish={canPublish} noun={postNoun} onChange={(status) => update("status", status)} savedStatus={post?.status} value={form.status} />
      {form.status === "scheduled" ? <label className={labelClassName}>Thời điểm đăng<AdminInput onChange={(event) => update("scheduledAt", event.target.value)} required type="datetime-local" value={form.scheduledAt} /></label> : null}
      {post && form.status !== "scheduled" && (post.publishedAt || form.status === "published") ? <label className={labelClassName}>Ngày đăng<AdminInput disabled={!canPublish} max={dateTimeInputValue(new Date())} onChange={(event) => update("publishedAt", event.target.value)} type="datetime-local" value={form.publishedAt} /><small className="admin-help">Hiện trên website và quyết định thứ tự trong danh sách. Để trống thì giữ ngày đang có.</small></label> : null}
      {goingLive ? <PrepublishHints missing={missing} onJump={onJump} /> : null}
    </section>
    <section className="admin-content-section">
      <header><h3>Phân loại</h3></header>
      <label className={labelClassName}>Loại bài viết<select className={inputClassName} disabled={Boolean(contentType)} onChange={(event) => update("type", event.target.value as typeof form.type)} value={form.type}><option value="news">Tin tức</option><option value="promotion">Khuyến mãi</option><option value="case_study">Câu chuyện khách hàng</option><option value="announcement">Thông báo</option>{contentType === "guide" ? <option value="guide">Hướng dẫn</option> : null}</select></label>
      <fieldset className="admin-post-editor__group" id="post-categories"><legend>Chuyên mục</legend><TaxonomyChecklist emptyText="Chưa có chuyên mục." searchLabel="Tìm chuyên mục" items={categories} onChange={(ids) => update("categoryIds", ids)} selected={form.categoryIds} /><AdminInlineCreate disabled={disabled} label="chuyên mục" onCreate={(name, slug) => onCreateTaxonomy("categories", name, slug)} permission="taxonomy.create" /></fieldset>
      <fieldset className="admin-post-editor__group" id="post-tags"><legend>Thẻ</legend><TaxonomyChecklist emptyText="Chưa có thẻ nào." searchLabel="Tìm thẻ" items={tags} onChange={(ids) => update("tagIds", ids)} selected={form.tagIds} /><AdminInlineCreate disabled={disabled} label="thẻ" onCreate={(name, slug) => onCreateTaxonomy("tags", name, slug)} permission="taxonomy.create" /></fieldset>
    </section>
  </aside>;
}

function LivePreviewPane({ open, document: previewDocument, postId, onReveal }: { open: boolean; document: ReturnType<typeof postPreviewDocument>; postId: string | null; onReveal: (element: Element | null) => void }) {
  if (!open) return null;
  return <div className="admin-post-editor__preview" data-editor-view="content"><BuilderLivePreview document={previewDocument} documentId={postId} onSelect={(index, item, field) => {
    // Chuyên mục, thẻ nằm ở tab Xuất bản & SEO: mở tab đó trước khi cuộn tới.
    const selector = field ? previewFieldTargets[field] : undefined;
    if (selector) onReveal(document.querySelector(selector));
    focusPostField(index, item, field);
  }} selectedIndex={null} /></div>;
}

export function PostEditor({ post, taxonomy, onSaved, onError, contentType, onDirtyChange }: {
  post: AdminPost | undefined;
  taxonomy: Taxonomy;
  onSaved: (post: AdminPost, created: boolean) => void;
  onError: (message: string) => void;
  contentType?: AdminPost["type"];
  onDirtyChange?: (isDirty: boolean) => void;
}) {
  const [form, setForm] = useState(() => postToForm(post, contentType));
  const [savedVersion, setSavedVersion] = useState(post?.draftVersion);
  const saving = useRef(false);
  const restore = useRevisionRestore();
  const uploading = useRef(false);
  const [isUploading, setIsUploading] = useState(false);
  const handleUploadingChange = useCallback((pending: boolean) => {
    uploading.current = pending;
    setIsUploading(pending);
  }, []);
  const [isSaving, setIsSaving] = useState(false);
  const processing = isSaving || isUploading || restore.restoring;
  useNavigationGuard(processing && !restore.completing, () => onError("Đang xử lý bài viết. Vui lòng chờ trước khi rời màn hình."));
  const [editingSlug, setEditingSlug] = useState(false);
  const { view, setView, reveal, revealElement, onInvalid } = useEditorViews();
  useEditPathRequest(() => { setView("content"); setEditingSlug(true); });
  const formRef = useRef<HTMLFormElement>(null);
  // Ctrl+S / ⌘+S lưu ngay, không phải cuộn xuống thanh lưu.
  useEffect(() => {
    function save(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") { event.preventDefault(); formRef.current?.requestSubmit(); }
    }
    window.addEventListener("keydown", save);
    return () => window.removeEventListener("keydown", save);
  }, []);
  const [historyOpen, setHistoryOpen] = useState(false);
  // Xem trực tiếp: khung website bên cạnh form, tự cập nhật sau khi ngừng gõ một lúc; bấm vào phần nào trên khung để nhảy tới ô sửa phần đó.
  const [livePreview, setLivePreview] = useState(false);
  // Bài mới: slug tự theo tiêu đề cho tới khi người dùng tự sửa slug. Bài đã có giữ slug (đổi slug làm hỏng liên kết).
  const [slugTouched, setSlugTouched] = useState(Boolean(post));
  const publicPath = postPath(form.type, form.slug || "duong-dan");
  function changeTitle(title: string) {
    if (!canEdit || saving.current || restore.pending.current) return;
    setForm((current) => ({ ...current, title, ...(slugTouched ? {} : { slug: toSlug(title, 80) }) }));
  }
  const { can } = useAdminPermissions();
  const { canPublish, canLock, locked, canEdit } = postAccess(can, post);
  const { isDirty, markSaved, getSavedValue } = useUnsavedChanges(form);
  const previewDocument = useMemo(() => postPreviewDocument(form), [form]);
  useEffect(() => onDirtyChange?.(isDirty), [isDirty, onDirtyChange]);

  function update<Field extends keyof typeof form>(field: Field, value: (typeof form)[Field]) {
    if (saving.current || restore.pending.current) return;
    setForm((current) => ({ ...current, [field]: value }));
  }
  // Chuyên mục/thẻ vừa tạo ngay trong editor: hiện luôn trong danh sách mà không cần tải lại trang.
  const [createdTaxonomy, setCreatedTaxonomy] = useState<PostTaxonomy>({ categories: [], tags: [] });
  const categories = withCreated(taxonomy.categories, createdTaxonomy.categories);
  const tags = withCreated(taxonomy.tags, createdTaxonomy.tags);
  const [createdAuthors, setCreatedAuthors] = useState<NonNullable<PostTaxonomy["authors"]>>([]);
  const authors = withCreated(taxonomy.authors ?? [], createdAuthors);
  // Tạo tác giả ngay trong màn soạn (chưa bật trang riêng) để không phải rời bài đang viết.
  async function createAuthor(name: string, slug: string) {
    const values = { name, slug, jobTitle: null, bio: null, avatarMediaId: null, profileUrl: null, isEnabled: false };
    const id = createdId(await requestAdminJson("/api/v1/admin/authors", "POST", { id: null, values }, "Không thể tạo tác giả."));
    if (!id) throw new Error("Phản hồi tạo tác giả không hợp lệ.");
    setCreatedAuthors((current) => [...current, { id, name, jobTitle: null, isEnabled: false }]);
    setForm((current) => ({ ...current, authorProfileId: id }));
  }
  async function createTaxonomy(kind: "categories" | "tags", name: string, slug: string) {
    const categoriesKind = kind === "categories";
    const values = categoriesKind ? { parentId: null, name, slug, description: null, sortOrder: 0 } : { name, slug };
    const id = createdId(await requestAdminJson("/api/v1/admin/taxonomy", "POST", { kind, id: null, values }, categoriesKind ? "Không thể tạo chuyên mục." : "Không thể tạo thẻ."));
    if (!id) throw new Error("Phản hồi tạo phân loại không hợp lệ.");
    setCreatedTaxonomy((current) => ({ ...current, [kind]: [...current[kind], { id, name }] }));
    const field = categoriesKind ? "categoryIds" : "tagIds";
    setForm((current) => ({ ...current, [field]: [...current[field], id] }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEdit || saving.current || uploading.current || restore.pending.current) return;
    saving.current = true;
    setIsSaving(true);

    try {
      const payload = formToPayload(form);
      // Chỉ gửi ngày đăng khi người dùng sửa ô đó, để không ghi đè ngày (kèm giây) đang lưu.
      const chosenDate = post && form.publishedAt !== getSavedValue().publishedAt ? dateTimeOrNull(form.publishedAt) : null;
      const result = await requestJson(post ? `/api/v1/admin/posts/${post.id}` : "/api/v1/admin/posts", post ? "PATCH" : "POST", post ? { ...payload, expectedVersion: savedVersion, ...(chosenDate ? { publishedAt: chosenDate } : {}) } : payload);
      const saved = checkSavedPost(result, post, savedVersion);
      setSavedVersion(saved.draftVersion);
      // Máy chủ có thể vừa đặt ngày (đăng lần đầu): hiện lại đúng ngày đã lưu.
      const next = { ...form, publishedAt: publicDateInput(saved.publishedAt) };
      setForm(next);
      markSaved(next);
      onSaved(saved, !post);
    } catch (error: unknown) {
      onError(error instanceof Error ? error.message : "Không thể lưu bài viết.");
    } finally {
      saving.current = false;
      setIsSaving(false);
    }
  }

  const seo = postSeo(form);
  const kit: PostKit = { form, update, disabled: processing || !canEdit, onUploadingChange: handleUploadingChange };

  // Tab nội dung: viết bài, tóm tắt, ảnh bìa (kèm khung xem trực tiếp bên phải nếu bật). Tab còn lại: đăng bài, phân loại, SEO.
  return (
    <form className={livePreview && view === "content" ? "admin-post-editor admin-post-editor--split" : "admin-post-editor"} data-view={view} onInvalidCapture={onInvalid} onSubmit={submit} ref={formRef}>
      {post ? <PostLockBar canLock={canLock} dirty={isDirty} lockedAt={post.lockedAt} lockedByName={post.lockedByName} postId={post.id} /> : null}
      {canEdit || locked ? null : <div className="col-span-full"><AdminNotice tone="info">Bạn chỉ có quyền xem nội dung này. Nội dung đang hiển thị cần thêm quyền xuất bản để sửa.</AdminNotice></div>}
      {/* Hàng tab nằm ngoài vùng khóa để người chỉ được xem vẫn chuyển tab được. */}
      <AdminEditorViewTabs onChange={setView} tabs={editorTabs} view={view} />
      {/* Bài đã khóa: inert tắt hẳn focus, bấm chuột và Tab vào mọi ô (kể cả vùng soạn và liên kết trong nội dung); thanh khóa ở trên nằm ngoài vùng này nên vẫn mở khóa được. */}
      <fieldset disabled={processing || !canEdit} className="contents" inert={locked}>
      <div className="admin-post-editor__main">
        <div className="admin-post-editor__toolbar" data-editor-view="content">
          <AdminButton aria-pressed={livePreview} leadingIcon={<Eye aria-hidden="true" size={15} />} onClick={() => setLivePreview((value) => !value)} size="sm" title="Hiện khung website bên cạnh để xem bài trông thế nào khi đăng" variant="secondary">{livePreview ? "Ẩn xem trực tiếp" : "Xem trực tiếp"}</AdminButton>
        </div>
        <WritingSection kit={kit} onTitle={changeTitle} slugField={<AdminSlugField currentStatus={form.status} editing={editingSlug} fieldClassName={labelClassName} id="post-slug" inputClassName={inputClassName} onEditingChange={setEditingSlug} onValueChange={(slug) => { setSlugTouched(true); update("slug", slug); }} publicPath={publicPath} publishedLead="Bài đã xuất bản" savedStatus={post?.status} sourceNoun="tiêu đề" sourceText={form.title} touched={slugTouched} value={form.slug} />} />
        <div className="contents" data-editor-view="content">
        <ExcerptSection form={form} update={update} />
        <section className="admin-content-section" id="post-cover">
          <MediaPicker preview social hint="Hiện ở đầu bài, thẻ tin và khi chia sẻ Facebook/Zalo. Nên dùng ảnh ngang 1200×630." label="Ảnh bìa" onChange={value => update("coverMediaId", value)} onUploadingChange={handleUploadingChange} value={form.coverMediaId} />
        </section>
        <AuthorSection authors={authors} kit={kit} onCreate={createAuthor} />
        <CallToActionSection form={form} update={update} />
        </div>
        <SeoPanel kit={kit} post={post} publicPath={publicPath} seo={seo} />
        <HistoryPanel disabled={isDirty || processing || locked} onToggle={setHistoryOpen} open={historyOpen} post={post} restore={restore} savedVersion={savedVersion} />
      </div>

      <PublishAside canPublish={canPublish} categories={categories} contentType={contentType} isDirty={isDirty} kit={kit} missing={postMissing(form, seo.issues.length)} onCreateTaxonomy={createTaxonomy} onJump={reveal} post={post} tags={tags} />

      <PostSaveBar canEdit={canEdit} isDirty={isDirty} isSaving={isSaving} post={post} status={form.status} />
      </fieldset>
      <LivePreviewPane document={previewDocument} onReveal={revealElement} open={livePreview} postId={post?.id ?? null} />
    </form>
  );
}
