"use client";

import { adminApiError, readAdminJson } from "@/lib/admin-api";
import { FolderTree, Plus, Tags, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent, type ReactNode } from "react";

import { AdminBulkBar } from "./ui/admin-bulk-bar";
import { AdminBulkMenu, type AdminBulkMenuAction } from "./ui/admin-bulk-menu";
import { AdminButton } from "./ui/admin-button";
import { AdminCard } from "./ui/admin-card";
import { AdminDataTable, type AdminDataTableColumn } from "./ui/admin-data-table";
import { AdminPagination } from "./ui/admin-pagination";
import { useClientPagination } from "./ui/use-client-pagination";
import { AdminEmptyState } from "./ui/admin-empty-state";
import { useAdminPermissions } from "./ui/admin-permissions";
import { AdminRowEditIcon } from "./ui/admin-row-title";
import { useRowSelection } from "./ui/content-bulk-bar";
import { useBulkAction } from "./ui/use-bulk-action";
import { AdminSidePanel } from "./ui/admin-side-panel";
import { useAdminConfirm } from "./ui/admin-confirm-dialog";
import { AdminNotice, useAdminToast } from "./ui/admin-feedback";
import { PostsSectionTabs } from "./posts-section-tabs";
import { postsSectionHref } from "./posts-section";
import { AdminListHeader } from "./ui/admin-list-header";
import { DataTransferActions } from "./data-transfer-actions";
import { AdminListPage } from "./ui/admin-list-page";
import { categoryInputSchema, tagInputSchema } from "@iorder/shared/server/taxonomy/taxonomy.contract";
import { toSlug } from "@/lib/slug";
import { useAdminClientReady } from "./ui/use-admin-client-ready";
import { AdminFormField } from "./ui/admin-form-field";
import { useAdminFormValidation } from "./ui/use-admin-form-validation";
import { useNavigationGuard } from "./ui/use-navigation-guard";

type Category = {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
  description: string | null;
  sortOrder: number;
  version: number;
};
type Tag = { id: string; name: string; slug: string; version: number };
type CategoryForm = Omit<Category, "id" | "version">;
type TagForm = Omit<Tag, "id" | "version">;
type TaxonomyKind = "categories" | "tags";

const blankCategory: CategoryForm = { parentId: null, name: "", slug: "", description: null, sortOrder: 0 };
const blankTag: TagForm = { name: "", slug: "" };

function descendantIds(categories: Category[], ancestorId: string) {
  const result = new Set([ancestorId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const category of categories) {
      if (category.parentId && result.has(category.parentId) && !result.has(category.id)) {
        result.add(category.id);
        changed = true;
      }
    }
  }
  return result;
}

function categoryDepth(categories: Category[], item: Category) {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const seen = new Set<string>();
  let parentId = item.parentId;
  let depth = 0;
  while (parentId && !seen.has(parentId)) {
    seen.add(parentId);
    depth += 1;
    parentId = byId.get(parentId)?.parentId ?? null;
  }
  return depth;
}

function equalValues(first: CategoryForm | TagForm | null, second: CategoryForm | TagForm | null) {
  return JSON.stringify(first) === JSON.stringify(second);
}

type TaxonomyField = "name" | "slug" | "parentId" | "description" | "sortOrder";
type TaxonomyValidation = ReturnType<typeof useAdminFormValidation<TaxonomyField>>;
type Pagination = ReturnType<typeof useClientPagination>["pagination"];
type RowSelection = ReturnType<typeof useRowSelection>;

/** Chữ hiển thị theo loại phân loại (chuyên mục hay thẻ). */
type KindText = {
  noun: string;
  label: string;
  heading: string;
  add: string;
  first: string;
  created: string;
  panel: string;
  paginationLabel: string;
  emptyTitle: string;
  emptyDescription: string;
  emptyIcon: ReactNode;
  nameMessage: string;
  slugMessage: string;
};

const kindTexts: Record<TaxonomyKind, KindText> = {
  categories: {
    noun: "chuyên mục",
    label: "Chuyên mục",
    heading: "Chuyên mục",
    add: "Thêm chuyên mục",
    first: "Tạo chuyên mục đầu tiên",
    created: "Đã tạo chuyên mục.",
    panel: "Biên tập chuyên mục",
    paginationLabel: "Phân trang chuyên mục",
    emptyTitle: "Chưa có chuyên mục",
    emptyDescription: "Chuyên mục dùng cho điều hướng và trang danh sách bài viết.",
    emptyIcon: <FolderTree aria-hidden="true" size={20} />,
    nameMessage: "Nhập tên chuyên mục từ 1 đến 160 ký tự.",
    slugMessage: "Đường dẫn tối đa 180 ký tự, chỉ gồm chữ không dấu viết thường, số và dấu gạch ngang giữa các từ.",
  },
  tags: {
    noun: "thẻ",
    label: "Thẻ",
    heading: "Thẻ bài viết",
    add: "Thêm thẻ",
    first: "Tạo thẻ đầu tiên",
    created: "Đã tạo thẻ.",
    panel: "Biên tập thẻ",
    paginationLabel: "Phân trang thẻ",
    emptyTitle: "Chưa có thẻ",
    emptyDescription: "Thẻ giúp liên kết các bài viết có chủ đề liên quan.",
    emptyIcon: <Tags aria-hidden="true" size={20} />,
    nameMessage: "Nhập tên thẻ từ 1 đến 120 ký tự.",
    slugMessage: "Đường dẫn tối đa 140 ký tự, chỉ gồm chữ không dấu viết thường, số và dấu gạch ngang giữa các từ.",
  },
};

function taxonomyFields(text: KindText) {
  return {
    name: { label: "Tên", message: text.nameMessage },
    slug: { label: "Đường dẫn", message: text.slugMessage },
    parentId: { label: "Chuyên mục cha", message: "Chọn chuyên mục cha hợp lệ hoặc để ở cấp cao." },
    description: { label: "Mô tả", message: "Mô tả không vượt quá 10.000 ký tự." },
    sortOrder: { label: "Thứ tự hiển thị", message: "Nhập số nguyên từ 0 đến 1.000.000." },
  };
}

// Version vừa lưu được nhớ cục bộ vì props chỉ cập nhật sau khi router.refresh() xong;
// lấy giá trị lớn hơn để không gửi version cũ khi lưu liên tiếp hoặc ngay sau khi tạo mới.
function activeVersionOf(activeId: string | null, items: Array<{ id: string; version: number }>, savedVersions: Record<string, number>) {
  if (!activeId) return undefined;
  const propVersion = items.find((item) => item.id === activeId)?.version;
  const localVersion = savedVersions[activeId];
  if (propVersion === undefined) return localVersion;
  return localVersion === undefined ? propVersion : Math.max(propVersion, localVersion);
}

function categoryColumnsFor(categories: Category[]): AdminDataTableColumn<Category>[] {
  return [
    { id: "name", label: "Tên", defaultWidth: 320, minWidth: 180, cell: (item) => <span className="block truncate" style={{ paddingLeft: `${Math.min(categoryDepth(categories, item), 3) * 16}px` }}>{item.name}</span> },
    { id: "slug", label: "Đường dẫn", defaultWidth: 260, minWidth: 140, sortValue: (item) => item.slug, cell: (item) => <span className="admin-text-muted block truncate">/{item.slug}</span> },
    { id: "sortOrder", label: "Thứ tự", defaultWidth: 100, minWidth: 100, align: "right", sortValue: (item) => item.sortOrder, cell: (item) => <span className="admin-text-muted">{item.sortOrder}</span> },
    { id: "actions", label: "Thao tác", defaultWidth: 120, minWidth: 120, align: "right", cell: () => <AdminRowEditIcon /> },
  ];
}

const tagColumns: AdminDataTableColumn<Tag>[] = [
  { id: "name", label: "Tên", defaultWidth: 320, minWidth: 180, sortValue: (item) => item.name, cell: (item) => <span className="block truncate">{item.name}</span> },
  { id: "slug", label: "Đường dẫn", defaultWidth: 260, minWidth: 140, sortValue: (item) => item.slug, cell: (item) => <span className="admin-text-muted block truncate">/{item.slug}</span> },
  { id: "actions", label: "Thao tác", defaultWidth: 120, minWidth: 120, align: "right", cell: () => <AdminRowEditIcon /> },
];

function editorStatusText(busy: boolean, dirty: boolean, activeId: string | null) {
  if (busy) return "Đang xử lý phân loại…";
  if (dirty) return "Có thay đổi chưa lưu.";
  return activeId ? "Không có thay đổi chưa lưu." : "Nhập thông tin để tạo phân loại mới.";
}

function TaxonomyList({ kind, text, categories, tags, categoryRows, tagRows, pagination, selection, createDisabled, onSelectCategory, onSelectTag, onCreate }: {
  kind: TaxonomyKind;
  text: KindText;
  categories: Category[];
  tags: Tag[];
  categoryRows: Category[];
  tagRows: Tag[];
  pagination: Pagination;
  selection: RowSelection;
  createDisabled: boolean;
  onSelectCategory: (item: Category) => void;
  onSelectTag: (item: Tag) => void;
  onCreate: () => void;
}) {
  const total = kind === "categories" ? categories.length : tags.length;
  const categoryTable = categories.length ? <AdminDataTable columns={categoryColumnsFor(categories)} emptyMessage="Chưa có chuyên mục." getRowId={(item) => item.id} getRowLabel={(item) => item.name} onRowClick={onSelectCategory} onSelectionChange={selection.setSelectedIds} rows={categoryRows} selectedIds={selection.selectedIds} tableId="cms-categories" /> : null;
  const tagTable = tags.length ? <AdminDataTable columns={tagColumns} emptyMessage="Chưa có thẻ." getRowId={(item) => item.id} getRowLabel={(item) => item.name} onRowClick={onSelectTag} onSelectionChange={selection.setSelectedIds} rows={tagRows} selectedIds={selection.selectedIds} tableId="cms-tags" /> : null;
  return (
    <>
      {kind === "categories" ? categoryTable : tagTable}
      {total > 0 ? <AdminPagination label={text.paginationLabel} unit={text.noun} {...pagination} /> : null}
      {total === 0 ? (
        <AdminEmptyState
          action={<AdminButton hideWithoutPermission permission="taxonomy.create" disabled={createDisabled} onClick={onCreate}>{text.first}</AdminButton>}
          description={text.emptyDescription}
          icon={text.emptyIcon}
          title={text.emptyTitle}
        />
      ) : null}
    </>
  );
}

function EditorFooter({ activeId, busy, dirty, noun, onDiscard, onRemove }: { activeId: string | null; busy: boolean; dirty: boolean; noun: string; onDiscard: () => void; onRemove: () => void }) {
  return (
    <>
      <span className="admin-list-manager__footer-start">{activeId ? <AdminButton disabled={busy} hideWithoutPermission onClick={onRemove} permission="taxonomy.delete" variant="danger">Xóa {noun}</AdminButton> : null}</span>
      {dirty ? <AdminButton disabled={busy} onClick={onDiscard} variant="secondary">Bỏ thay đổi</AdminButton> : null}
      <AdminButton disabled={busy || !dirty} form="taxonomy-editor" permission={activeId ? "taxonomy.update" : "taxonomy.create"} type="submit">{busy ? "Đang lưu…" : "Lưu phân loại"}</AdminButton>
    </>
  );
}

/** Khi tạo mới và người dùng chưa tự sửa đường dẫn, đường dẫn đi theo tên. */
function nameChange(name: string, autoSlug: boolean) {
  return { name, ...(autoSlug ? { slug: toSlug(name) } : {}) };
}

function CategoryFields({ form, setForm, autoSlug, onSlugTouched, validation, categories, invalidParentIds }: {
  form: CategoryForm;
  setForm: (form: CategoryForm) => void;
  autoSlug: boolean;
  onSlugTouched: () => void;
  validation: TaxonomyValidation;
  categories: Category[];
  invalidParentIds: Set<string>;
}) {
  return (
    <>
      <AdminFormField id="taxonomy-name" label="Tên chuyên mục" error={validation.message("name")}><input {...validation.props("name")} onChange={(event) => setForm({ ...form, ...nameChange(event.target.value, autoSlug) })} required value={form.name} /></AdminFormField>
      <div className="admin-form-grid">
        <AdminFormField id="taxonomy-slug" label="Đường dẫn" error={validation.message("slug")}><input {...validation.props("slug")} onChange={(event) => { onSlugTouched(); setForm({ ...form, slug: event.target.value }); }} pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="tin-cong-nghe" required value={form.slug} /></AdminFormField>
        <AdminFormField id="taxonomy-sortOrder" label="Thứ tự hiển thị" error={validation.message("sortOrder")}><input {...validation.props("sortOrder")} min={0} onChange={(event) => setForm({ ...form, sortOrder: Math.max(0, Number(event.target.value) || 0) })} type="number" value={form.sortOrder} /></AdminFormField>
      </div>
      <AdminFormField id="taxonomy-parentId" label="Chuyên mục cha" error={validation.message("parentId")}><select {...validation.props("parentId")} onChange={(event) => setForm({ ...form, parentId: event.target.value || null })} value={form.parentId ?? ""}><option value="">Không có — chuyên mục cấp cao</option>{categories.filter((item) => !invalidParentIds.has(item.id)).map((item) => <option key={item.id} value={item.id}>{"— ".repeat(categoryDepth(categories, item))}{item.name}</option>)}</select></AdminFormField>
      <AdminFormField id="taxonomy-description" label="Mô tả" error={validation.message("description")}><textarea {...validation.props("description")} onChange={(event) => setForm({ ...form, description: event.target.value || null })} rows={5} value={form.description ?? ""} /></AdminFormField>
    </>
  );
}

function TagFields({ form, setForm, autoSlug, onSlugTouched, validation }: { form: TagForm; setForm: (form: TagForm) => void; autoSlug: boolean; onSlugTouched: () => void; validation: TaxonomyValidation }) {
  return (
    <>
      <AdminFormField id="taxonomy-name" label="Tên thẻ" error={validation.message("name")}><input {...validation.props("name")} onChange={(event) => setForm({ ...form, ...nameChange(event.target.value, autoSlug) })} required value={form.name} /></AdminFormField>
      <AdminFormField id="taxonomy-slug" label="Đường dẫn" error={validation.message("slug")}><input {...validation.props("slug")} onChange={(event) => { onSlugTouched(); setForm({ ...form, slug: event.target.value }); }} pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="quan-ly-ban-hang" required value={form.slug} /></AdminFormField>
    </>
  );
}

function TaxonomyEditorForm({ text, activeId, busy, dirty, canEdit, saveError, validation, children, onSubmit }: {
  text: KindText;
  activeId: string | null;
  busy: boolean;
  dirty: boolean;
  canEdit: boolean;
  saveError: string;
  validation: TaxonomyValidation;
  children: ReactNode;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <form id="taxonomy-editor" noValidate onSubmit={onSubmit}>
      <header className="admin-list-manager__panel-header">
        <p>{activeId ? "Chỉnh sửa" : "Tạo mới"}</p>
        <h2>{text.heading}</h2>
        <small className={dirty ? "admin-list-manager__dirty" : undefined}>{editorStatusText(busy, dirty, activeId)}</small>
      </header>

      <fieldset className="admin-list-manager__form" disabled={busy || !canEdit}>
      {!canEdit ? <AdminNotice tone="info">Bạn đang xem nội dung. Cần quyền sửa để lưu thay đổi.</AdminNotice> : null}
      {validation.summary}
      {saveError ? <AdminNotice tone="error">{saveError}</AdminNotice> : null}
      {children}
      </fieldset>
    </form>
  );
}

export function TaxonomyManager({ categories, initialKind = "categories", tags }: { categories: Category[]; initialKind?: TaxonomyKind; tags: Tag[] }) {
  const router = useRouter();
  const ready = useAdminClientReady();
  const { confirm } = useAdminConfirm();
  const { show: showToast } = useAdminToast();
  const [kind, setKind] = useState<TaxonomyKind>(initialKind);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [categoryForm, setCategoryForm] = useState<CategoryForm | null>(null);
  const [tagForm, setTagForm] = useState<TagForm | null>(null);
  const [initialValues, setInitialValues] = useState<CategoryForm | TagForm | null>(null);
  const [busy, setBusy] = useState(false);
  const mutationPending = useRef(false);
  const [saveError, setSaveError] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const text = kindTexts[kind];
  const validation = useAdminFormValidation("taxonomy", taxonomyFields(text));

  const isCategories = kind === "categories";
  const form = isCategories ? categoryForm : tagForm;
  const items: Array<Category | Tag> = isCategories ? categories : tags;
  const [savedVersions, setSavedVersions] = useState<Record<string, number>>({});
  const activeVersion = activeVersionOf(activeId, items, savedVersions);
  const dirty = !equalValues(form, initialValues);
  useNavigationGuard(dirty || busy, busy ? () => showToast("Đang xử lý phân loại. Vui lòng chờ trước khi rời trang.", "info") : undefined);
  const invalidParentIds = activeId && isCategories ? descendantIds(categories, activeId) : new Set<string>();
  // Phân trang trong trình duyệt (cả danh sách đã nạp sẵn); đổi tab thì về trang 1.
  const pagedCategories = useClientPagination(categories, "categories");
  const pagedTags = useClientPagination(tags, "tags");
  const paged = isCategories ? pagedCategories : pagedTags;
  // Chọn nhiều dòng (bỏ chọn khi đổi tab/trang): xuất Excel các mục đã chọn, xóa hàng loạt.
  const { can } = useAdminPermissions();
  const canEdit = can(activeId ? "taxonomy.update" : "taxonomy.create");
  const selection = useRowSelection(`${kind}|${paged.pagination.page}`);
  const { busy: bulkBusy, run: runBulk } = useBulkAction();
  const chosen = (paged.rows as Array<Category | Tag>).filter((item) => selection.selectedIds.includes(item.id));
  const bulkActions: AdminBulkMenuAction[] = [
    { key: "delete", label: "Xóa", icon: <Trash2 aria-hidden="true" />, count: chosen.length, tone: "danger", disabledReason: can("taxonomy.delete") ? undefined : "Cần quyền xóa phân loại.", onSelect: () => void runBulk({ items: chosen, verb: "Xóa", noun: text.noun, confirmMessage: "Các mục đã chọn sẽ bị xóa khỏi CMS. Thao tác không thể hoàn tác.", tone: "danger", onDone: selection.clear, request: (item) => ({ method: "DELETE", url: `/api/v1/admin/taxonomy?kind=${kind}&id=${item.id}` }) }) },
  ];
  const createDisabled = busy || !ready;
  const autoSlug = !activeId && !slugTouched;

  function allowSelectionChange() {
    if (mutationPending.current) {
      showToast("Đang xử lý phân loại. Vui lòng chờ trước khi chuyển mục.", "info");
      return false;
    }
    if (!dirty) return true;
    showToast("Bạn có thay đổi chưa lưu. Hãy lưu hoặc bỏ thay đổi trước khi chuyển mục.", "warning");
    return false;
  }

  function clearEditor() {
    setActiveId(null);
    setCategoryForm(null);
    setTagForm(null);
    setInitialValues(null);
  }

  function openEditor(nextKind: TaxonomyKind, id: string | null, values: CategoryForm | TagForm) {
    validation.reset();
    setSaveError("");
    setSlugTouched(Boolean(id));
    setKind(nextKind);
    setActiveId(id);
    setCategoryForm(nextKind === "categories" ? values as CategoryForm : null);
    setTagForm(nextKind === "tags" ? values as TagForm : null);
    setInitialValues(values);
  }

  function selectCategory(item?: Category) {
    if (!allowSelectionChange()) return;
    const values: CategoryForm = item
      ? { parentId: item.parentId, name: item.name, slug: item.slug, description: item.description, sortOrder: item.sortOrder }
      : { ...blankCategory };
    openEditor("categories", item?.id ?? null, values);
  }

  function selectTag(item?: Tag) {
    if (!allowSelectionChange()) return;
    const values: TagForm = item ? { name: item.name, slug: item.slug } : { ...blankTag };
    openEditor("tags", item?.id ?? null, values);
  }

  function startNew() {
    if (isCategories) selectCategory();
    else selectTag();
  }

  function changeKind(nextKind: TaxonomyKind) {
    if (nextKind === kind || !allowSelectionChange()) return;
    window.history.replaceState(null, "", postsSectionHref(nextKind));
    setKind(nextKind);
    clearEditor();
  }

  function closeEditor() {
    if (!allowSelectionChange()) return;
    clearEditor();
  }

  function setForm(values: CategoryForm | TagForm) {
    if (isCategories) setCategoryForm(values as CategoryForm);
    else setTagForm(values as TagForm);
  }

  function discardChanges() {
    if (mutationPending.current || !initialValues) return;
    validation.reset();
    setSaveError("");
    setSlugTouched(Boolean(activeId));
    setForm(initialValues);
    showToast("Đã bỏ các thay đổi chưa lưu.", "info");
  }

  function failMutation(error: unknown) {
    const message = error instanceof Error ? error.message : "Không kết nối được máy chủ.";
    setSaveError(message);
    showToast(message, "error");
  }

  async function runMutation(work: () => Promise<void>) {
    mutationPending.current = true;
    setBusy(true);
    try {
      await work();
    } catch (error) {
      failMutation(error);
    } finally {
      mutationPending.current = false;
      setBusy(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form || !canEdit || !dirty || mutationPending.current) return;

    setSaveError("");
    const parsed = (isCategories ? categoryInputSchema : tagInputSchema).safeParse(form);
    if (!parsed.success) { validation.report(parsed.error.issues); return; }
    validation.reset();
    await runMutation(async () => {
      const response = await fetch("/api/v1/admin/taxonomy", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind, id: activeId, values: parsed.data, ...(activeVersion !== undefined ? { expectedVersion: activeVersion } : {}) }),
      });
      const body = await readAdminJson(response);
      if (!response.ok) throw adminApiError(body, "Không thể lưu phân loại.");
      if (typeof body.id !== "string" || !body.id || (activeId && body.id !== activeId)) throw new Error("Phản hồi lưu phân loại không hợp lệ. Hãy kiểm tra lại dữ liệu trước khi thử lại.");

      const savedId: string = body.id;
      setSavedVersions((current) => ({ ...current, [savedId]: activeVersion === undefined ? 0 : activeVersion + 1 }));
      setActiveId(savedId);
      setForm(parsed.data);
      setInitialValues(parsed.data);
      showToast(activeId ? "Đã lưu thay đổi." : text.created, "success");
      router.refresh();
    });
  }

  async function removeCurrent() {
    if (mutationPending.current) return;
    if (!activeId || dirty) {
      if (dirty) showToast("Hãy lưu hoặc bỏ thay đổi trước khi xóa.", "warning");
      return;
    }
    const label = text.noun;
    if (!await confirm({ title: "Xác nhận xóa phân loại", message: `Xóa ${label} này khỏi CMS? Thao tác không thể hoàn tác.`, confirmLabel: "Xóa", tone: "danger" })) return;

    await runMutation(async () => {
      const response = await fetch(`/api/v1/admin/taxonomy?kind=${kind}&id=${activeId}`, { method: "DELETE" });
      const body = await readAdminJson(response);
      if (!response.ok) throw adminApiError(body, `Không thể xóa ${label}.`);
      if (body.deletedId !== activeId) throw new Error("Phản hồi xóa phân loại không hợp lệ. Hãy tải lại danh sách để kiểm tra.");
      clearEditor();
      showToast(`Đã xóa ${label} khỏi CMS.`, "success");
      router.refresh();
    });
  }

  return (
    <AdminListPage>
      <AdminCard>
          <AdminListHeader actions={<><DataTransferActions dataset={kind} key={kind} label={text.label} module="taxonomy" scope={{ selectedIds: chosen.map((item) => item.id), total: items.length }} /><AdminButton hideWithoutPermission permission="taxonomy.create" disabled={createDisabled} leadingIcon={<Plus aria-hidden="true" size={16} />} onClick={startNew}>{text.add}</AdminButton></>} description={`${categories.length} chuyên mục · ${tags.length} thẻ`} title="Chuyên mục & Thẻ" />
          <PostsSectionTabs active={kind} disabled={busy} localTabs={["categories", "tags"]} onLocalSelect={(tab) => changeKind(tab as TaxonomyKind)} />

        <AdminBulkBar count={chosen.length} onClear={selection.clear}><AdminBulkMenu actions={bulkActions} busy={bulkBusy} /></AdminBulkBar>
        <TaxonomyList categories={categories} categoryRows={pagedCategories.rows} createDisabled={createDisabled} kind={kind} onCreate={startNew} onSelectCategory={selectCategory} onSelectTag={selectTag} pagination={paged.pagination} selection={selection} tagRows={pagedTags.rows} tags={tags} text={text} />
      </AdminCard>

      <AdminSidePanel
        footer={form ? <EditorFooter activeId={activeId} busy={busy} dirty={dirty} noun={text.noun} onDiscard={discardChanges} onRemove={removeCurrent} /> : null}
        isOpen={form !== null}
        label={text.panel}
        onClose={closeEditor}
      >
        {form ? (
          <TaxonomyEditorForm activeId={activeId} busy={busy} canEdit={canEdit} dirty={dirty} onSubmit={save} saveError={saveError} text={text} validation={validation}>
            {isCategories && categoryForm ? <CategoryFields autoSlug={autoSlug} categories={categories} form={categoryForm} invalidParentIds={invalidParentIds} onSlugTouched={() => setSlugTouched(true)} setForm={setCategoryForm} validation={validation} /> : null}
            {kind === "tags" && tagForm ? <TagFields autoSlug={autoSlug} form={tagForm} onSlugTouched={() => setSlugTouched(true)} setForm={setTagForm} validation={validation} /> : null}
          </TaxonomyEditorForm>
        ) : null}
      </AdminSidePanel>
    </AdminListPage>
  );
}
