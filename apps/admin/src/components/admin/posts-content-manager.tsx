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

function dateTimeOrNull(value: string) {
  return value ? new Date(value).toISOString() : null;
}

function postToForm(post: AdminPost | undefined, defaultType: AdminPost["type"] = "news") {
  return {
    coverMediaId: post?.coverMediaId ?? null,
    type: post?.type ?? defaultType,
    status: post?.status ?? "draft",
    title: post?.title ?? "",
    slug: post?.slug ?? "",
    excerpt: post?.excerpt ?? "",
    // Luôn soạn ở định dạng v2; bài cũ (v1) được chuyển ngay khi mở.
    content: (post ? { version: 2, doc: postContentToRichDocument(post.content) } : { version: 2, doc: { type: "doc", content: [{ type: "paragraph" }] } }) as PostContentDocument,
    seoTitle: post?.seoTitle ?? "",
    seoDescription: post?.seoDescription ?? "",
    canonicalUrl: post?.canonicalUrl ?? "",
    seo: post?.seo ?? {},
    promotionStartAt: dateTimeInputValue(post?.promotionStartAt ?? null),
    promotionEndAt: dateTimeInputValue(post?.promotionEndAt ?? null),
    ctaLabel: post?.ctaLabel ?? "",
    ctaUrl: post?.ctaUrl ?? "",
    badgeText: post?.badgeText ?? "",
    authorProfileId: post?.authorProfileId ?? null,
    authorName: post?.authorName ?? "",
    authorTitle: post?.authorTitle ?? "",
    authorUrl: post?.authorUrl ?? "",
    scheduledAt: dateTimeInputValue(post?.scheduledAt ?? null),
    categoryIds: post?.categoryIds ?? [],
    tagIds: post?.tagIds ?? [],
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
  const publicPath = `${form.type === "guide" ? "/support/guides" : "/news"}/${form.slug || "duong-dan"}`;
  function changeTitle(title: string) {
    if (!canEdit || saving.current || restore.pending.current) return;
    setForm((current) => ({ ...current, title, ...(slugTouched ? {} : { slug: toSlug(title, 80) }) }));
  }
  const { can } = useAdminPermissions();
  const canPublish = can("posts.publish");
  const canLock = can("posts.lock");
  // Bài đã khóa: không ai sửa được (kể cả người có quyền sửa) cho tới khi người có quyền Khóa mở khóa.
  const locked = Boolean(post?.lockedAt);
  const canEdit = can(post ? "posts.update" : "posts.create") && !locked && (canPublish || !["published", "scheduled"].includes(post?.status ?? "draft"));
  const { isDirty, markSaved } = useUnsavedChanges(form);
  // Ngày giờ đang gõ dở có thể không hợp lệ: khi đó chưa có tài liệu để xem trước thay vì làm hỏng cả form.
  const previewDocument = useMemo(() => { try { return { kind: "post", values: formToPayload(form) }; } catch { return null; } }, [form]);
  useEffect(() => onDirtyChange?.(isDirty), [isDirty, onDirtyChange]);

  function update<Field extends keyof typeof form>(field: Field, value: (typeof form)[Field]) {
    if (saving.current || restore.pending.current) return;
    setForm((current) => ({ ...current, [field]: value }));
  }
  // Chuyên mục/thẻ vừa tạo ngay trong editor: hiện luôn trong danh sách mà không cần tải lại trang.
  const [createdTaxonomy, setCreatedTaxonomy] = useState<PostTaxonomy>({ categories: [], tags: [] });
  const categories = [...taxonomy.categories, ...createdTaxonomy.categories.filter((item) => !taxonomy.categories.some((existing) => existing.id === item.id))];
  const tags = [...taxonomy.tags, ...createdTaxonomy.tags.filter((item) => !taxonomy.tags.some((existing) => existing.id === item.id))];
  const [createdAuthors, setCreatedAuthors] = useState<NonNullable<PostTaxonomy["authors"]>>([]);
  const authors = [...(taxonomy.authors ?? []), ...createdAuthors.filter((item) => !taxonomy.authors?.some((existing) => existing.id === item.id))];
  // Tạo tác giả ngay trong màn soạn (chưa bật trang riêng) để không phải rời bài đang viết.
  async function createAuthor(name: string, slug: string) {
    const values = { name, slug, jobTitle: null, bio: null, avatarMediaId: null, profileUrl: null, isEnabled: false };
    const payload = await requestAdminJson("/api/v1/admin/authors", "POST", { id: null, values }, "Không thể tạo tác giả.");
    const id = payload && typeof payload === "object" && "id" in payload && typeof payload.id === "string" ? payload.id : null;
    if (!id) throw new Error("Phản hồi tạo tác giả không hợp lệ.");
    setCreatedAuthors((current) => [...current, { id, name, jobTitle: null, isEnabled: false }]);
    setForm((current) => ({ ...current, authorProfileId: id }));
  }
  async function createTaxonomy(kind: "categories" | "tags", name: string, slug: string) {
    const values = kind === "categories" ? { parentId: null, name, slug, description: null, sortOrder: 0 } : { name, slug };
    const payload = await requestAdminJson("/api/v1/admin/taxonomy", "POST", { kind, id: null, values }, kind === "categories" ? "Không thể tạo chuyên mục." : "Không thể tạo thẻ.");
    const id = payload && typeof payload === "object" && "id" in payload && typeof payload.id === "string" ? payload.id : null;
    if (!id) throw new Error("Phản hồi tạo phân loại không hợp lệ.");
    setCreatedTaxonomy((current) => ({ ...current, [kind]: [...current[kind], { id, name }] }));
    const field = kind === "categories" ? "categoryIds" : "tagIds";
    setForm((current) => ({ ...current, [field]: [...current[field], id] }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEdit || saving.current || uploading.current || restore.pending.current) return;
    saving.current = true;
    setIsSaving(true);

    try {
      const payload = formToPayload(form);
      const result = await requestJson(post ? `/api/v1/admin/posts/${post.id}` : "/api/v1/admin/posts", post ? "PATCH" : "POST", post ? { ...payload, expectedVersion: savedVersion } : payload);
      if (!result.post || (post && result.post.id !== post.id) || !Number.isSafeInteger(result.post.draftVersion) || result.post.draftVersion !== (savedVersion ?? 0) + 1) throw new Error("Phản hồi phiên bản bài viết không hợp lệ. Kiểm tra danh sách trước khi thử lại.");
      setSavedVersion(result.post.draftVersion);
      markSaved();
      onSaved(result.post, !post);
    } catch (error: unknown) {
      onError(error instanceof Error ? error.message : "Không thể lưu bài viết.");
    } finally {
      saving.current = false;
      setIsSaving(false);
    }
  }

  const seoInput = { title: form.title, seoTitle: form.seoTitle, seoDescription: form.seoDescription, excerpt: form.excerpt, slug: form.slug, hasCover: Boolean(form.coverMediaId), content: form.content, focusKeyword: form.seo?.focusKeyword, relatedKeywords: form.seo?.relatedKeywords };
  const checks = seoChecks(seoInput);
  const seoIssues = seoPrepublishIssues(seoInput);
  const seoPassed = checks.filter((check) => check.ok).length;
  const savedStatus = post?.status;
  const wordCount = contentPlainText(form.content).split(/\s+/).filter(Boolean).length;
  const firstParagraph = form.content.version === 2 ? richFirstParagraph(form.content.doc) : null;
  // Gợi ý (không chặn) trước khi đăng; bấm để tới đúng chỗ.
  const goingLive = form.status === "published" || form.status === "scheduled";
  const missing = [
    !form.coverMediaId ? { id: "post-cover", label: "Ảnh bìa" } : null,
    !form.excerpt.trim() ? { id: "post-excerpt", label: "Tóm tắt" } : null,
    !form.categoryIds.length ? { id: "post-categories", label: "Chuyên mục" } : null,
    wordCount < 150 ? { id: "post-content", label: `Nội dung dài hơn (hiện ${wordCount} từ)` } : null,
    seoIssues.length ? { id: "seo-assistant", label: `SEO trên Google (còn ${seoIssues.length} việc)` } : null,
  ].filter((item): item is { id: string; label: string } => item !== null);

  // Tab nội dung: viết bài, tóm tắt, ảnh bìa (kèm khung xem trực tiếp bên phải nếu bật). Tab còn lại: đăng bài, phân loại, SEO.
  return (
    <form className={livePreview && view === "content" ? "admin-post-editor admin-post-editor--split" : "admin-post-editor"} data-view={view} onInvalidCapture={onInvalid} onSubmit={submit} ref={formRef}>
      {post ? <PostLockBar canLock={canLock} dirty={isDirty} lockedAt={post.lockedAt} lockedByName={post.lockedByName} postId={post.id} /> : null}
      {!canEdit && !locked ? <div className="col-span-full"><AdminNotice tone="info">Bạn chỉ có quyền xem nội dung này. Nội dung đang hiển thị cần thêm quyền xuất bản để sửa.</AdminNotice></div> : null}
      {/* Hàng tab nằm ngoài vùng khóa để người chỉ được xem vẫn chuyển tab được. */}
      <AdminEditorViewTabs onChange={setView} tabs={editorTabs} view={view} />
      {/* Bài đã khóa: inert tắt hẳn focus, bấm chuột và Tab vào mọi ô (kể cả vùng soạn và liên kết trong nội dung); thanh khóa ở trên nằm ngoài vùng này nên vẫn mở khóa được. */}
      <fieldset disabled={processing || !canEdit} className="contents" inert={locked}>
      <div className="admin-post-editor__main">
        <div className="admin-post-editor__toolbar" data-editor-view="content">
          <AdminButton aria-pressed={livePreview} leadingIcon={<Eye aria-hidden="true" size={15} />} onClick={() => setLivePreview((value) => !value)} size="sm" title="Hiện khung website bên cạnh để xem bài trông thế nào khi đăng" variant="secondary">{livePreview ? "Ẩn xem trực tiếp" : "Xem trực tiếp"}</AdminButton>
        </div>
        <section className="admin-content-section admin-post-editor__writing" data-editor-view="content" id="post-content">
          <label className="admin-post-editor__title-field"><span className="sr-only">Tiêu đề</span><input className="admin-post-editor__title" onChange={(event) => changeTitle(event.target.value)} placeholder="Nhập tiêu đề bài viết…" required value={form.title} /></label>
          <AdminSlugField currentStatus={form.status} editing={editingSlug} fieldClassName={labelClassName} id="post-slug" inputClassName={inputClassName} onEditingChange={setEditingSlug} onValueChange={(slug) => { setSlugTouched(true); update("slug", slug); }} publicPath={publicPath} publishedLead="Bài đã xuất bản" savedStatus={savedStatus} sourceNoun="tiêu đề" sourceText={form.title} touched={slugTouched} value={form.slug} />
          <RichTextEditor disabled={processing || !canEdit} onChange={(richDoc) => update("content", { version: 2, doc: richDoc })} onImportTitle={(title) => { if (!form.title.trim()) changeTitle(title); }} placeholder="Viết nội dung bài… Dùng Tiêu đề H2/H3 để chia mục, website tự tạo mục lục." value={form.content.version === 2 ? form.content.doc : postContentToRichDocument(form.content)} />
        </section>
        <div className="contents" data-editor-view="content">
        <EditorSection description="1–2 câu giới thiệu. Hiện ở danh sách tin, khi chia sẻ Facebook/Zalo và làm đoạn mô tả trên Google." title="Tóm tắt"><div className="admin-seo__label"><span className={form.excerpt.trim().length > 200 ? "admin-seo__count admin-seo__count--over" : "admin-seo__count"}>{form.excerpt.trim().length}/200 ký tự</span>{firstParagraph ? <button className="admin-post-editor__link" onClick={() => update("excerpt", truncateAtWord(firstParagraph, 200))} type="button">Lấy từ đoạn đầu bài</button> : null}</div><label className={labelClassName}><span className="sr-only">Tóm tắt</span><textarea className={inputClassName} id="post-excerpt" onChange={(event) => update("excerpt", event.target.value)} placeholder="Ví dụ: Danh mục sản phẩm, bảng giá và tài khoản nhân viên là những phần nên chuẩn bị trước khi triển khai." rows={3} value={form.excerpt} /></label></EditorSection>
        <section className="admin-content-section" id="post-cover">
          <MediaPicker preview social hint="Hiện ở đầu bài, thẻ tin và khi chia sẻ Facebook/Zalo. Nên dùng ảnh ngang 1200×630." label="Ảnh bìa" onChange={value => update("coverMediaId", value)} onUploadingChange={handleUploadingChange} value={form.coverMediaId} />
        </section>
        <EditorSection description="Không bắt buộc. Có tên người viết thật giúp bài đáng tin hơn với người đọc và Google; để trống thì website không ghi tác giả riêng (tác giả là iOrder)." title="Tác giả">
          <AdminHintedField hint="Chọn từ danh sách tác giả. Tác giả có trang riêng (bật ở mục Tác giả) thì tên trên bài là liên kết tới trang liệt kê các bài của họ." label="Tác giả">
            <label className={labelClassName}>Tác giả<select className={inputClassName} id="post-author" onChange={(event) => update("authorProfileId", event.target.value || null)} value={form.authorProfileId ?? ""}>
              <option value="">Không chọn</option>
              {form.authorProfileId && !authors.some((author) => author.id === form.authorProfileId) ? <option value={form.authorProfileId}>Tác giả hiện tại</option> : null}
              {authors.map((author) => <option key={author.id} value={author.id}>{author.name}{author.jobTitle ? ` — ${author.jobTitle}` : ""}</option>)}
            </select></label>
          </AdminHintedField>
          <AdminInlineCreate disabled={processing || !canEdit} hint="Chức danh, ảnh và trang riêng bổ sung sau ở mục Tác giả." label="tác giả" onCreate={createAuthor} permission="posts.create" />
          <details className="admin-post-editor__panel" open={Boolean(!form.authorProfileId && (form.authorName || form.authorTitle || form.authorUrl))}>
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
        </EditorSection>
        <EditorSection description="Không bắt buộc. Nhãn nổi lên trên thẻ tin; nút hiện kèm nội dung để dẫn khách tới trang đăng ký hoặc liên hệ." title="Nhãn và nút kêu gọi hành động">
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
        </EditorSection>
        </div>
        <details className="admin-post-editor__panel" data-editor-view="publish" open>
          <summary><span><strong>Google &amp; chia sẻ mạng xã hội</strong><small>Để trống thì website tự lấy từ tiêu đề và tóm tắt.</small></span><AdminStatusBadge tone={seoPassed === checks.length ? "success" : "warning"}>SEO {seoPassed}/{checks.length} đạt</AdminStatusBadge></summary>
          <div className="admin-post-editor__panel-body">
            <SeoAssistant guideKind="post" content={form.content} excerpt={form.excerpt} focusKeyword={form.seo?.focusKeyword ?? ""} hasCover={Boolean(form.coverMediaId)} onFocusKeywordChange={focusKeyword => update("seo", { ...form.seo, focusKeyword: focusKeyword || undefined })} searchConsolePath={savedStatus === "published" && post ? `${post.type === "guide" ? "/support/guides" : "/news"}/${post.slug}` : undefined} relatedKeywords={form.seo?.relatedKeywords ?? []} onRelatedKeywordsChange={relatedKeywords => update("seo", { ...form.seo, relatedKeywords: relatedKeywords.length ? relatedKeywords : undefined })} onChange={(field, value) => update(field, value)} path={publicPath} seoDescription={form.seoDescription} seoTitle={form.seoTitle} slug={form.slug} title={form.title} />
            <ContentSeoEditor value={form.seo} onChange={seo => update("seo", seo)} title={form.seoTitle || form.title} description={form.seoDescription || form.excerpt} disabled={processing || !canEdit} onUploadingChange={handleUploadingChange}>
              <label className={labelClassName}>Địa chỉ chính thức của nội dung<input className={inputClassName} onChange={(event) => update("canonicalUrl", event.target.value)} placeholder="Chỉ điền khi nội dung này được sao chép từ một địa chỉ khác" type="url" value={form.canonicalUrl} /></label>
            </ContentSeoEditor>
          </div>
        </details>
        {post ? <details className="admin-post-editor__panel" data-editor-view="publish" onToggle={(event) => setHistoryOpen(event.currentTarget.open)}>
          <summary><span><strong>Lịch sử phiên bản</strong><small>Xem lại hoặc khôi phục bản đã lưu</small></span></summary>
          {historyOpen ? <div className="admin-post-editor__panel-body"><RevisionHistory target="posts" id={post.id} expectedVersion={savedVersion} disabled={isDirty || processing || locked} onRestorePendingChange={restore.onPendingChange} onRestored={restore.onRestored} /></div> : null}
        </details> : null}
      </div>

      <aside aria-label="Thiết lập bài viết" className="admin-post-editor__side" data-editor-view="publish">
        <section className="admin-content-section">
          <header className="admin-post-editor__card-head"><h3>Xuất bản</h3>{post ? <PublishedPreviewLink contentType={post.type} id={post.id} kind="post" slug={post.slug} status={post.status} /> : null}</header>
          {post && isDirty ? <p className="admin-help">Xem trước hiển thị bản đã lưu — lưu trước để thấy thay đổi mới.</p> : null}
          {post ? <p className="admin-post-editor__state"><AdminStatusBadge tone={statusBadge[post.status].tone}>{statusBadge[post.status].label}</AdminStatusBadge>{post.publishedAt ? <small className="admin-help">Đăng lúc {formatDisplayDateTime(post.publishedAt)}</small> : null}</p> : <p className="admin-help">Bài mới — chưa lưu.</p>}
          {/* Bản đã lưu (không gồm thay đổi đang gõ dở) dưới dạng Word để gửi duyệt/chỉnh ngoài CMS rồi nhập lại. */}
          {post ? <a className="admin-link admin-post-editor__word admin-file-tone--word" download href={`/api/v1/admin/posts/${post.id}/word`}><FileText aria-hidden="true" size={14} />Tải bản Word (.docx){isDirty ? " — bản đã lưu" : ""}</a> : null}
          <ContentStatusChoice canPublish={canPublish} noun={postNoun} onChange={(status) => update("status", status)} savedStatus={savedStatus} value={form.status} />
          {form.status === "scheduled" ? <label className={labelClassName}>Thời điểm đăng<AdminInput onChange={(event) => update("scheduledAt", event.target.value)} required type="datetime-local" value={form.scheduledAt} /></label> : null}
          {goingLive ? <PrepublishHints missing={missing} onJump={reveal} /> : null}
        </section>
        <section className="admin-content-section">
          <header><h3>Phân loại</h3></header>
          <label className={labelClassName}>Loại bài viết<select className={inputClassName} disabled={Boolean(contentType)} onChange={(event) => update("type", event.target.value as typeof form.type)} value={form.type}><option value="news">Tin tức</option><option value="promotion">Khuyến mãi</option><option value="case_study">Câu chuyện khách hàng</option><option value="announcement">Thông báo</option>{contentType === "guide" ? <option value="guide">Hướng dẫn</option> : null}</select></label>
          <fieldset className="admin-post-editor__group" id="post-categories"><legend>Chuyên mục</legend><TaxonomyChecklist emptyText="Chưa có chuyên mục." searchLabel="Tìm chuyên mục" items={categories} onChange={(ids) => update("categoryIds", ids)} selected={form.categoryIds} /><AdminInlineCreate disabled={processing || !canEdit} label="chuyên mục" onCreate={(name, slug) => createTaxonomy("categories", name, slug)} permission="taxonomy.create" /></fieldset>
          <fieldset className="admin-post-editor__group" id="post-tags"><legend>Thẻ</legend><TaxonomyChecklist emptyText="Chưa có thẻ nào." searchLabel="Tìm thẻ" items={tags} onChange={(ids) => update("tagIds", ids)} selected={form.tagIds} /><AdminInlineCreate disabled={processing || !canEdit} label="thẻ" onCreate={(name, slug) => createTaxonomy("tags", name, slug)} permission="taxonomy.create" /></fieldset>
        </section>
      </aside>

      <AdminEditorActions><p className={isDirty ? "admin-help admin-text-warning" : "admin-help"} role="status">{isDirty ? "Có thay đổi chưa lưu." : post ? `Đã lưu · ${statusBadge[post.status].label}` : "Bài mới chưa lưu."}</p><AdminButton disabled={isSaving || !canEdit} permission={post ? "posts.update" : "posts.create"} title="Phím tắt: Ctrl+S" type="submit">{isSaving ? "Đang lưu..." : contentSubmitLabel(form.status, savedStatus, postNoun)}</AdminButton></AdminEditorActions>
      </fieldset>
      {livePreview ? <div className="admin-post-editor__preview" data-editor-view="content"><BuilderLivePreview document={previewDocument} documentId={post?.id ?? null} onSelect={(index, item, field) => {
        // Chuyên mục, thẻ nằm ở tab Xuất bản & SEO: mở tab đó trước khi cuộn tới.
        const selector = field ? previewFieldTargets[field] : undefined;
        if (selector) revealElement(document.querySelector(selector));
        focusPostField(index, item, field);
      }} selectedIndex={null} /></div> : null}
    </form>
  );
}
