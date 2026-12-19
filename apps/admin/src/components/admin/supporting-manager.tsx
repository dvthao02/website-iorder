"use client";

import { adminApiError, readAdminJson } from "@/lib/admin-api";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Inbox, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useTransition, type Dispatch, type SetStateAction, type FormEvent, type ReactNode } from "react";

import type {
  PartnerInput,
  PartnerListQuery,
  TestimonialInput,
} from "@iorder/shared/server/supporting/supporting.contract";
import { partnerInputSchema, testimonialInputSchema, supportingSaveResponseSchema } from "@iorder/shared/server/supporting/supporting.contract";

import { MediaPicker } from "./media-picker";
import { AdminBulkBar } from "./ui/admin-bulk-bar";
import { AdminBulkMenu, type AdminBulkMenuAction } from "./ui/admin-bulk-menu";
import { AdminButton } from "./ui/admin-button";
import { AdminCard } from "./ui/admin-card";
import { AdminDataTable, type AdminDataTableColumn } from "./ui/admin-data-table";
import { useAdminConfirm } from "./ui/admin-confirm-dialog";
import { AdminNotice, AdminStatusBadge, useAdminToast } from "./ui/admin-feedback";
import { AdminEmptyState } from "./ui/admin-empty-state";
import { AdminRowEditIcon } from "./ui/admin-row-title";
import { useAdminPermissions } from "./ui/admin-permissions";
import { useRowSelection } from "./ui/content-bulk-bar";
import { useBulkAction } from "./ui/use-bulk-action";
import { AdminFilterBar, type AdminFilterChip } from "./ui/admin-filter-bar";
import { AdminFilterTabs } from "./ui/admin-filter-tabs";
import { AdminListHeader } from "./ui/admin-list-header";
import { AdminListPage } from "./ui/admin-list-page";
import { AdminSearchField } from "./ui/admin-search-field";
import { DataTransferActions } from "./data-transfer-actions";
import { AdminSidePanel } from "./ui/admin-side-panel";
import { AdminPagination } from "./ui/admin-pagination";
import { requestNavigationFocus } from "./ui/navigation-focus";
import { useAdminClientReady } from "./ui/use-admin-client-ready";
import { AdminFormField } from "./ui/admin-form-field";
import { useAdminFormValidation, type AdminFormValidation } from "./ui/use-admin-form-validation";
import { useNavigationGuard } from "./ui/use-navigation-guard";
import { AdminCheckbox } from "./ui/admin-checkbox";

type Partner = PartnerInput & {
  id: string;
  version: number;
  logo: { url: string; altText: string | null } | null;
};

type Testimonial = TestimonialInput & {
  id: string;
  version: number;
  avatar: { url: string; altText: string | null } | null;
};

type SupportingField = keyof PartnerInput | keyof TestimonialInput;
type SupportingKind = "partners" | "testimonials";
type VisibilityFilter = "all" | "enabled" | "disabled";
type PartnerKindFilter = "all" | PartnerInput["kind"];

const blankPartner: PartnerInput = {
  logoMediaId: null,
  kind: "partner",
  name: "",
  description: null,
  websiteUrl: null,
  sortOrder: 0,
  isEnabled: true,
};

const blankTestimonial: TestimonialInput = {
  avatarMediaId: null,
  authorName: "",
  authorRole: null,
  company: null,
  quote: "",
  rating: null,
  sortOrder: 0,
  isEnabled: true,
};

function partnerValues(partner: Partner): PartnerInput {
  return {
    logoMediaId: partner.logoMediaId,
    kind: partner.kind,
    name: partner.name,
    description: partner.description,
    websiteUrl: partner.websiteUrl,
    sortOrder: partner.sortOrder,
    isEnabled: partner.isEnabled,
  };
}

function testimonialValues(testimonial: Testimonial): TestimonialInput {
  return {
    avatarMediaId: testimonial.avatarMediaId,
    authorName: testimonial.authorName,
    authorRole: testimonial.authorRole,
    company: testimonial.company,
    quote: testimonial.quote,
    rating: testimonial.rating,
    sortOrder: testimonial.sortOrder,
    isEnabled: testimonial.isEnabled,
  };
}

function equalValues(
  first: PartnerInput | TestimonialInput | null,
  second: PartnerInput | TestimonialInput | null,
) {
  return JSON.stringify(first) === JSON.stringify(second);
}

type Navigate = (patch: Partial<PartnerListQuery>, nextKind?: SupportingKind) => void;
type Pagination = { page: number; pageSize: number; total: number; totalPages: number };
type SupportingItem = Partner | Testimonial;

const kindNoun = (kind: SupportingKind) => kind === "partners" ? "mục" : "đánh giá";
const clearedFilters = { page: 1, query: "", partnerKind: "all", visibility: "all" } satisfies Partial<PartnerListQuery>;

// Đang lọc: có từ khóa, trạng thái khác "Tất cả" hoặc (ở tab đối tác) nhóm khác "Tất cả".
function hasActiveFilters(query: PartnerListQuery, initialKind: SupportingKind) {
  return Boolean(query.query.trim()) || query.visibility !== "all" || (initialKind === "partners" && query.partnerKind !== "all");
}

// Version vừa lưu được nhớ cục bộ vì props chỉ cập nhật sau khi router.refresh() xong;
// lấy giá trị lớn hơn để không gửi version cũ khi lưu liên tiếp hoặc ngay sau khi tạo mới.
function activeVersionOf(activeId: string | null, rows: SupportingItem[], savedVersions: Record<string, number>) {
  if (!activeId) return undefined;
  const propVersion = rows.find((item) => item.id === activeId)?.version;
  const localVersion = savedVersions[activeId];
  if (propVersion === undefined) return localVersion;
  return localVersion === undefined ? propVersion : Math.max(propVersion, localVersion);
}

function savedMessage(wasCreating: boolean, kind: SupportingKind) {
  if (!wasCreating) return "Đã lưu thay đổi.";
  return kind === "partners" ? "Đã thêm đối tác." : "Đã thêm đánh giá.";
}

function editorStatusText(processing: boolean, dirty: boolean, activeId: string | null) {
  if (processing) return "Đang xử lý nội dung…";
  if (dirty) return "Có thay đổi chưa lưu.";
  return activeId ? "Không có thay đổi chưa lưu." : "Nhập thông tin để tạo nội dung mới.";
}

function createLabel(kind: SupportingKind, partnerKindFilter: PartnerKindFilter) {
  if (kind === "testimonials") return "Thêm đánh giá";
  return partnerKindFilter === "customer" ? "Thêm khách hàng" : "Thêm đối tác";
}

function SupportingHeader({ kind, query, hasFilters, chosen, pagination, loading, createDisabled, onCreate }: { kind: SupportingKind; query: PartnerListQuery; hasFilters: boolean; chosen: SupportingItem[]; pagination: Pagination; loading: boolean; createDisabled: boolean; onCreate: () => void }) {
  const partnerKindFilter = query.partnerKind;
  const filtered = hasFilters ? { count: pagination.total, filter: { query: query.query, visibility: query.visibility, partnerKind: kind === "partners" ? partnerKindFilter : undefined } } : null;
  return <AdminListHeader actions={<><DataTransferActions dataset={kind} key={kind} label={kind === "testimonials" ? "Đánh giá" : "Đối tác & khách hàng"} module="supporting" scope={{ selectedIds: chosen.map((item) => item.id), total: pagination.total, filtered }} /><AdminButton hideWithoutPermission permission="supporting.create" disabled={createDisabled} leadingIcon={<Plus aria-hidden="true" size={16} />} onClick={onCreate}>{createLabel(kind, partnerKindFilter)}</AdminButton></>} description={loading ? "Đang tải danh sách…" : `${pagination.total} ${kindNoun(kind)}`} title="Đối tác & Đánh giá" />;
}

function SupportingFilterBar({ kind, query, search, onSearch, navigate, disabled }: { kind: SupportingKind; query: PartnerListQuery; search: string; onSearch: (value: string) => void; navigate: Navigate; disabled: boolean }) {
  const { visibility: filter, partnerKind: partnerKindFilter } = query;
  const chips: AdminFilterChip[] = [
    ...(query.query ? [{ key: "query", label: `Từ khóa: “${query.query}”`, onRemove: () => { onSearch(""); navigate({ page: 1, query: "" }); } }] : []),
    ...(kind === "partners" && partnerKindFilter !== "all" ? [{ key: "partnerKind", label: `Nhóm: ${partnerKindFilterLabel[partnerKindFilter]}`, onRemove: () => navigate({ page: 1, partnerKind: "all" }) }] : []),
    ...(filter !== "all" ? [{ key: "visibility", label: `Trạng thái: ${visibilityLabel[filter]}`, onRemove: () => navigate({ page: 1, visibility: "all" }) }] : []),
  ];
  return <AdminFilterBar onSubmit={(event) => { event.preventDefault(); navigate({ page: 1, query: search.trim() }); }} chips={chips} onClearAll={() => { onSearch(""); navigate(clearedFilters); }} search={<AdminSearchField disabled={disabled} label="Tìm kiếm" onChange={event => onSearch(event.target.value)} placeholder="Tên, doanh nghiệp hoặc nội dung" value={search} />}>

    {kind === "partners" ? <select aria-label="Nhóm đối tác" disabled={disabled} onChange={(event) => navigate({ page: 1, partnerKind: event.target.value as PartnerKindFilter })} value={partnerKindFilter}>
      {(["all", "partner", "customer"] as const).map((value) => <option key={value} value={value}>{value === "all" ? "Tất cả nhóm" : partnerKindFilterLabel[value]}</option>)}
    </select> : null}
    <select aria-label="Lọc trạng thái" disabled={disabled} onChange={(event) => navigate({ page: 1, visibility: event.target.value as VisibilityFilter })} value={filter}>
      {(["all", "enabled", "disabled"] as const).map((value) => <option key={value} value={value}>{value === "all" ? "Tất cả trạng thái" : visibilityLabel[value]}</option>)}
    </select>
  </AdminFilterBar>;
}

// Thao tác hàng loạt: hiện/ẩn trên website và xóa (chỉ mục đang ẩn).
function SupportingBulkBar({ kind, chosen, can, runBulk, busy, onClear }: { kind: SupportingKind; chosen: SupportingItem[]; can: (code: "supporting.update" | "supporting.publish" | "supporting.delete") => boolean; runBulk: ReturnType<typeof useBulkAction>["run"]; busy: boolean; onClear: () => void }) {
  const hiddenChosen = chosen.filter((item) => !item.isEnabled);
  const shownChosen = chosen.filter((item) => item.isEnabled);
  const bulkNoun = kindNoun(kind);
  const visibilityDenied = can("supporting.update") && can("supporting.publish") ? undefined : "Cần quyền sửa và xuất bản.";
  const deleteDenied = !can("supporting.delete") ? "Cần quyền xóa." : hiddenChosen.length ? undefined : "Chỉ xóa được mục đang ẩn.";
  const setVisibility = (items: SupportingItem[], isEnabled: boolean) => () => void runBulk({
    items, verb: isEnabled ? "Hiện" : "Ẩn", noun: bulkNoun, onDone: onClear,
    confirmMessage: isEnabled ? undefined : "Các mục sẽ không còn hiện trên website; bật lại được bất cứ lúc nào.",
    request: (item) => ({ method: "POST", url: "/api/v1/admin/supporting", body: { kind, id: item.id, values: { ...supportingValues(kind, item), isEnabled }, expectedVersion: item.version } }),
  });
  const bulkActions: AdminBulkMenuAction[] = [
    { key: "show", label: "Hiện trên website", icon: <Eye aria-hidden="true" />, count: hiddenChosen.length, disabledReason: visibilityDenied, onSelect: setVisibility(hiddenChosen, true) },
    { key: "hide", label: "Ẩn khỏi website", icon: <EyeOff aria-hidden="true" />, count: shownChosen.length, disabledReason: visibilityDenied, onSelect: setVisibility(shownChosen, false) },
    { key: "delete", label: "Xóa", icon: <Trash2 aria-hidden="true" />, count: hiddenChosen.length, tone: "danger", disabledReason: deleteDenied, onSelect: () => void runBulk({ items: hiddenChosen, verb: "Xóa", noun: bulkNoun, confirmMessage: "Các mục đang ẩn sẽ bị xóa khỏi CMS. Thao tác không thể hoàn tác.", tone: "danger", onDone: onClear, request: (item) => ({ method: "DELETE", url: `/api/v1/admin/supporting?kind=${kind}&id=${item.id}` }) }) },
  ];
  return <AdminBulkBar count={chosen.length} onClear={onClear}><AdminBulkMenu actions={bulkActions} busy={busy} /></AdminBulkBar>;
}

function SupportingEmptyState({ kind, loading, hasFilters, disabled, createDisabled, onClearFilters, onCreate }: { kind: SupportingKind; loading: boolean; hasFilters: boolean; disabled: boolean; createDisabled: boolean; onClearFilters: () => void; onCreate: () => void }) {
  const action = hasFilters
    ? <AdminButton disabled={disabled} onClick={onClearFilters} variant="secondary">Xóa bộ lọc</AdminButton>
    : <AdminButton hideWithoutPermission permission="supporting.create" disabled={createDisabled} onClick={onCreate}>{kind === "testimonials" ? "Thêm đánh giá" : "Thêm đối tác"}</AdminButton>;
  const description = loading ? "Vui lòng chờ trong giây lát." : hasFilters ? "Thử từ khóa khác hoặc xóa bộ lọc để xem lại danh sách." : "Thêm nội dung đầu tiên để sử dụng trên website.";
  const title = loading ? "Đang tải danh sách…" : hasFilters ? "Không có nội dung khớp bộ lọc" : `Chưa có ${kind === "testimonials" ? "đánh giá" : "đối tác hoặc khách hàng"}`;
  return <AdminEmptyState action={action} icon={<Inbox aria-hidden="true" size={20} />} description={description} title={title} />;
}

function SupportingTable({ kind, partners, testimonials, selectedIds, onSelectionChange, onPartner, onTestimonial }: { kind: SupportingKind; partners: Partner[]; testimonials: Testimonial[]; selectedIds: string[]; onSelectionChange: (ids: string[]) => void; onPartner: (row: Partner) => void; onTestimonial: (row: Testimonial) => void }) {
  return kind === "partners"
    ? <AdminDataTable columns={partnerColumns} emptyMessage="Chưa có đối tác." getRowId={(item) => item.id} getRowLabel={(item) => item.name} onRowClick={onPartner} onSelectionChange={onSelectionChange} rows={partners} selectedIds={selectedIds} tableId="cms-partners" />
    : <AdminDataTable columns={testimonialColumns} emptyMessage="Chưa có đánh giá." getRowId={(item) => item.id} getRowLabel={(item) => item.authorName} onRowClick={onTestimonial} onSelectionChange={onSelectionChange} rows={testimonials} selectedIds={selectedIds} tableId="cms-testimonials" />;
}

function EditorFooter({ activeId, form, processing, dirty, isUploading, busy, onRemove, onDiscard }: { activeId: string | null; form: PartnerInput | TestimonialInput; processing: boolean; dirty: boolean; isUploading: boolean; busy: boolean; onRemove: () => void; onDiscard: () => void }) {
  return <>
    <span className="admin-list-manager__footer-start">{activeId ? <AdminButton variant="danger" disabled={processing || dirty || form.isEnabled} hideWithoutPermission onClick={onRemove} permission="supporting.delete" title={form.isEnabled ? "Ẩn nội dung trước khi xóa" : "Xóa khỏi CMS"} type="button">Xóa</AdminButton> : null}</span>
    {dirty ? <AdminButton variant="secondary" disabled={processing} onClick={onDiscard} type="button">Bỏ thay đổi</AdminButton> : null}
    <AdminButton disabled={processing || !dirty} form="supporting-editor" permission={activeId ? "supporting.update" : "supporting.create"} type="submit">{isUploading ? "Đang tải ảnh…" : busy ? "Đang lưu…" : "Lưu thay đổi"}</AdminButton>
  </>;
}

function EditorFields({ kind, canEdit, saveError, summary, partnerForm, testimonialForm, validation, onPartner, onTestimonial, onUploadingChange }: { kind: SupportingKind; canEdit: boolean; saveError: string; summary: ReactNode; partnerForm: PartnerInput | null; testimonialForm: TestimonialInput | null; validation: AdminFormValidation<SupportingField>; onPartner: Dispatch<SetStateAction<PartnerInput | null>>; onTestimonial: Dispatch<SetStateAction<TestimonialInput | null>>; onUploadingChange: (pending: boolean) => void }) {
  return <>
    {canEdit ? null : <AdminNotice tone="info">Bạn đang xem nội dung. Cần quyền sửa để lưu thay đổi.</AdminNotice>}
    {summary}
    {saveError ? <AdminNotice tone="error">{saveError}</AdminNotice> : null}
    {kind === "partners" && partnerForm ? <PartnerForm validation={validation} form={partnerForm} onChange={onPartner} onUploadingChange={onUploadingChange} /> : null}
    {kind === "testimonials" && testimonialForm ? <TestimonialForm validation={validation} form={testimonialForm} onChange={onTestimonial} onUploadingChange={onUploadingChange} /> : null}
  </>;
}

export function SupportingManager({
  partners,
  testimonials,
  initialKind,
  initialQuery,
  pagination,
}: {
  partners: Partner[];
  testimonials: Testimonial[];
  initialKind: SupportingKind;
  initialQuery: PartnerListQuery;
  pagination: Pagination;
}) {
  const router = useRouter();
  const ready = useAdminClientReady();
  const { confirm } = useAdminConfirm();
  const { show: showToast } = useAdminToast();
  const [kind, setKind] = useState<SupportingKind>(initialKind);
  const filter = initialQuery.visibility;
  const hasFilters = hasActiveFilters(initialQuery, initialKind);
  const partnerKindFilter = initialQuery.partnerKind;
  const [search, setSearch] = useState(initialQuery.query);
  const [loading, startTransition] = useTransition();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [partnerForm, setPartnerForm] = useState<PartnerInput | null>(null);
  const [testimonialForm, setTestimonialForm] = useState<TestimonialInput | null>(null);
  const [initialValues, setInitialValues] = useState<PartnerInput | TestimonialInput | null>(null);
  const [busy, setBusy] = useState(false);
  const mutationPending = useRef(false);
  const [saveError, setSaveError] = useState("");
  const validation = useAdminFormValidation<SupportingField>("supporting", {
    name: { label: "Tên đối tác", message: "Nhập tên đối tác hoặc khách hàng từ 1 đến 180 ký tự." },
    kind: { label: "Loại", message: "Chọn loại đối tác hoặc khách hàng." },
    websiteUrl: { label: "Website", message: "Nhập URL đầy đủ, ví dụ https://ten-mien.vn, hoặc để trống." },
    description: { label: "Mô tả", message: "Mô tả không vượt quá 10.000 ký tự." },
    logoMediaId: { label: "Logo", message: "Chọn logo hợp lệ từ thư viện." },
    authorName: { label: "Họ tên khách hàng", message: "Nhập họ tên khách hàng từ 1 đến 180 ký tự." },
    authorRole: { label: "Chức danh", message: "Chức danh không vượt quá 180 ký tự." },
    company: { label: "Doanh nghiệp", message: "Tên doanh nghiệp không vượt quá 180 ký tự." },
    quote: { label: "Nhận xét", message: "Nhập nhận xét từ 1 đến 10.000 ký tự." },
    rating: { label: "Đánh giá", message: "Chọn số sao từ 1 đến 5 hoặc không hiển thị." },
    avatarMediaId: { label: "Ảnh đại diện", message: "Chọn ảnh hợp lệ từ thư viện." },
    sortOrder: { label: "Thứ tự hiển thị", message: "Nhập số nguyên từ 0 đến 10.000." },
    isEnabled: { label: "Hiển thị", message: "Chọn trạng thái hiển thị." },
  });
  const uploadPending = useRef(false);
  const [isUploading, setIsUploading] = useState(false);
  const handleUploadingChange = useCallback((pending: boolean) => {
    uploadPending.current = pending;
    setIsUploading(pending);
  }, []);
  const processing = busy || isUploading;

  const partnersTab = kind === "partners";
  const form = partnersTab ? partnerForm : testimonialForm;
  const dirty = !equalValues(form, initialValues);
  useNavigationGuard(dirty || processing, processing ? () => showToast("Đang xử lý nội dung. Vui lòng chờ trước khi rời trang.", "info") : undefined);
  const editorOpen = form !== null;
  // Chọn nhiều dòng: tự bỏ chọn khi đổi loại, bộ lọc, từ khóa hoặc trang.
  const { can } = useAdminPermissions();
  const canEdit = can(activeId ? "supporting.update" : "supporting.create");
  const selection = useRowSelection(`${kind}|${initialQuery.query}|${filter}|${partnerKindFilter}|${pagination.page}|${pagination.pageSize}`);
  const { busy: bulkBusy, run: runBulk } = useBulkAction();
  const rows: SupportingItem[] = partnersTab ? partners : testimonials;
  const chosen = rows.filter((item) => selection.selectedIds.includes(item.id));

  useEffect(() => {
    if (!editorOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [editorOpen]);

  function allowSelectionChange() {
    if (mutationPending.current || uploadPending.current || loading) {
      showToast("Đang xử lý nội dung. Vui lòng chờ trước khi đóng hoặc chuyển mục.", "info");
      return false;
    }
    if (!dirty) return true;
    showToast("Bạn có thay đổi chưa lưu. Hãy lưu hoặc chọn “Bỏ thay đổi” trước khi chuyển mục.", "warning");
    return false;
  }

  // Mở khung sửa cho một mục (hoặc mục mới): đặt biểu mẫu của loại đó, xóa biểu mẫu loại kia.
  function openEditor(nextKind: SupportingKind, id: string | null, values: PartnerInput | TestimonialInput) {
    validation.reset();
    setSaveError("");
    setKind(nextKind);
    setActiveId(id);
    setPartnerForm(nextKind === "partners" ? values as PartnerInput : null);
    setTestimonialForm(nextKind === "testimonials" ? values as TestimonialInput : null);
    setInitialValues(values);
  }

  function selectPartner(row?: Partner, defaultKind: PartnerInput["kind"] = "partner") {
    if (!allowSelectionChange()) return;
    openEditor("partners", row?.id ?? null, row ? partnerValues(row) : { ...blankPartner, kind: defaultKind });
  }

  function selectTestimonial(row?: Testimonial) {
    if (!allowSelectionChange()) return;
    openEditor("testimonials", row?.id ?? null, row ? testimonialValues(row) : { ...blankTestimonial });
  }

  function changeKind(nextKind: SupportingKind) {
    if (nextKind === kind || !allowSelectionChange()) return;
    navigate({ page: 1, partnerKind: "all" }, nextKind);
  }

  function navigate(patch: Partial<PartnerListQuery>, nextKind = kind) {
    if (!allowSelectionChange()) return;
    const next = { ...initialQuery, ...patch };
    const params = new URLSearchParams({ kind: nextKind, page: String(next.page), pageSize: String(next.pageSize), query: next.query, visibility: next.visibility });
    if (nextKind === "partners") params.set("partnerKind", next.partnerKind);
    if (nextKind !== kind) requestNavigationFocus(`/admin/partners?${params}`);
    startTransition(() => router.push(`/admin/partners?${params}`, { scroll: false }));
  }

  function discardChanges() {
    if (mutationPending.current || uploadPending.current || !initialValues) return;
    validation.reset();
    setSaveError("");
    if (kind === "partners") setPartnerForm(initialValues as PartnerInput);
    else setTestimonialForm(initialValues as TestimonialInput);
    showToast("Đã bỏ các thay đổi chưa lưu.", "info");
  }

  function clearEditor() {
    setActiveId(null);
    setPartnerForm(null);
    setTestimonialForm(null);
    setInitialValues(null);
  }

  function closeEditor() {
    if (!allowSelectionChange()) return;
    clearEditor();
  }

  function createCurrentKind() {
    if (kind === "testimonials") return selectTestimonial();
    return selectPartner(undefined, partnerKindFilter === "customer" ? "customer" : "partner");
  }

  function clearFilters() {
    setSearch("");
    navigate(clearedFilters);
  }

  const [savedVersions, setSavedVersions] = useState<Record<string, number>>({});
  const activeVersion = activeVersionOf(activeId, rows, savedVersions);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form || !canEdit || !dirty || mutationPending.current || uploadPending.current) return;
    setSaveError("");
    const submitted = (kind === "partners" ? partnerInputSchema : testimonialInputSchema).safeParse(form);
    if (!submitted.success) {
      validation.report(submitted.error.issues);
      return;
    }

    validation.reset();
    mutationPending.current = true;
    setBusy(true);
    try {
      const response = await fetch("/api/v1/admin/supporting", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind, id: activeId, values: submitted.data, ...(activeVersion !== undefined ? { expectedVersion: activeVersion } : {}) }),
      });
      const payload = await readAdminJson(response);
      if (!response.ok) {
        throw adminApiError(payload, "Không thể lưu nội dung hỗ trợ.");
      }
      const saved = supportingSaveResponseSchema.safeParse(payload);
      if (!saved.success || (activeId && saved.data.id !== activeId)) throw new Error("Phản hồi lưu nội dung không hợp lệ. Hãy kiểm tra danh sách trước khi thử lại.");

      const wasCreating = !activeId;
      const savedId = saved.data.id;
      setSavedVersions((current) => ({ ...current, [savedId]: activeVersion === undefined ? 0 : activeVersion + 1 }));
      setActiveId(savedId);
      if (kind === "partners") setPartnerForm(submitted.data as PartnerInput);
      else setTestimonialForm(submitted.data as TestimonialInput);
      setInitialValues(submitted.data);
      showToast(savedMessage(wasCreating, kind), "success");
      router.refresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Không thể kết nối máy chủ.";
      setSaveError(message);
      showToast(message, "error");
    } finally {
      mutationPending.current = false;
      setBusy(false);
    }
  }

  // Chỉ xóa được mục đã lưu, không có thay đổi dở và đang ẩn; trả về nhãn để hỏi lại, hoặc null khi chưa xóa được.
  function removableLabel() {
    if (!activeId || !form || dirty) {
      if (dirty) showToast("Hãy lưu hoặc bỏ thay đổi trước khi xóa.", "warning");
      return null;
    }
    if (form.isEnabled) {
      showToast("Hãy ẩn nội dung trước khi xóa khỏi CMS.", "warning");
      return null;
    }
    return kind === "partners" ? "nội dung đối tác/khách hàng" : "đánh giá";
  }

  async function removeCurrent() {
    if (mutationPending.current || uploadPending.current) return;
    const label = removableLabel();
    if (!label) return;
    if (!await confirm({ title: "Xác nhận xóa nội dung", message: `Xóa ${label} này khỏi CMS? Thao tác không thể hoàn tác.`, confirmLabel: "Xóa", tone: "danger" })) return;

    mutationPending.current = true;
    setBusy(true);
    try {
      const response = await fetch(`/api/v1/admin/supporting?kind=${kind}&id=${activeId}`, { method: "DELETE" });
      const payload = await readAdminJson(response);
      if (!response.ok) throw adminApiError(payload, `Không thể xóa ${label}.`);
      if (payload.deletedId !== activeId) throw new Error("Phản hồi xóa nội dung không hợp lệ. Hãy tải lại danh sách để kiểm tra.");
      clearEditor();
      showToast(`Đã xóa ${label} khỏi CMS.`, "success");
      router.refresh();
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Không kết nối được máy chủ.", "error");
    } finally {
      mutationPending.current = false;
      setBusy(false);
    }
  }

  const listDisabled = processing || loading;
  return (
    <AdminListPage>
      <AdminCard>
        <SupportingHeader chosen={chosen} createDisabled={listDisabled || !ready} hasFilters={hasFilters} kind={kind} loading={loading} onCreate={createCurrentKind} pagination={pagination} query={initialQuery} />
        <AdminFilterTabs<SupportingKind> restoreNavigationFocus ariaLabel="Loại nội dung" disabled={listDisabled} items={[{ label: "Đối tác & khách hàng", value: "partners" }, { label: "Đánh giá", value: "testimonials" }]} value={kind} onValueChange={changeKind} />
        <SupportingFilterBar disabled={listDisabled} kind={kind} navigate={navigate} onSearch={setSearch} query={initialQuery} search={search} />
        <SupportingBulkBar busy={bulkBusy} can={can} chosen={chosen} kind={kind} onClear={selection.clear} runBulk={runBulk} />
        <div aria-live="polite">
          {rows.length === 0
            ? <SupportingEmptyState createDisabled={listDisabled || !ready} disabled={listDisabled} hasFilters={hasFilters} kind={kind} loading={loading} onClearFilters={clearFilters} onCreate={createCurrentKind} />
            : <SupportingTable kind={kind} onPartner={selectPartner} onSelectionChange={selection.setSelectedIds} onTestimonial={selectTestimonial} partners={partners} selectedIds={selection.selectedIds} testimonials={testimonials} />}
        </div>
        <AdminPagination unit={partnersTab ? "đối tác" : "đánh giá"} disabled={listDisabled} label="Phân trang" onChange={(page) => navigate({ page })} onPageSizeChange={(pageSize) => navigate({ page: 1, pageSize })} page={pagination.page} pageSize={pagination.pageSize} total={pagination.total} totalPages={pagination.totalPages} />
      </AdminCard>

      {form ? (
        <AdminSidePanel
          isOpen={editorOpen}
          label={partnersTab ? "Biên tập đối tác" : "Biên tập đánh giá khách hàng"}
          onClose={closeEditor}
          footer={<EditorFooter activeId={activeId} busy={busy} dirty={dirty} form={form} isUploading={isUploading} onDiscard={discardChanges} onRemove={removeCurrent} processing={processing} />}
        >
          <form id="supporting-editor" noValidate onSubmit={save}>
            <header className="admin-list-manager__panel-header">
              <p>{activeId ? "Chỉnh sửa" : "Tạo mới"}</p>
              <h2 id="supporting-editor-title">{partnersTab ? "Đối tác" : "Đánh giá khách hàng"}</h2>
              <small className={dirty ? "admin-list-manager__dirty" : undefined}>{editorStatusText(processing, dirty, activeId)}</small>
            </header>
            <fieldset className="admin-list-manager__form" disabled={processing || !canEdit}>
              <EditorFields canEdit={canEdit} kind={kind} onPartner={setPartnerForm} onTestimonial={setTestimonialForm} onUploadingChange={handleUploadingChange} partnerForm={partnerForm} saveError={saveError} summary={validation.summary} testimonialForm={testimonialForm} validation={validation} />
            </fieldset>
          </form>
        </AdminSidePanel>
      ) : null}
    </AdminListPage>
  );
}

const visibilityLabel = {
  all: "Tất cả",
  enabled: "Đang hiển thị",
  disabled: "Đang ẩn",
} satisfies Record<VisibilityFilter, string>;

const partnerKindFilterLabel = {
  all: "Tất cả",
  partner: "Đối tác",
  customer: "Khách hàng",
} satisfies Record<PartnerKindFilter, string>;

// Bảng như các màn danh sách khác (bấm dòng để sửa trong khung trượt); cột chỉnh được ở "Cài đặt bảng".
const partnerColumns: AdminDataTableColumn<Partner>[] = [
  { id: "name", label: "Tên", defaultWidth: 280, minWidth: 180, sortValue: (item) => item.name, cell: (item) => <NameCell imageUrl={item.logo?.url} name={item.name} /> },
  { id: "kind", label: "Loại", defaultWidth: 130, minWidth: 110, sortValue: (item) => item.kind, cell: (item) => <span className="admin-text-muted">{partnerKindFilterLabel[item.kind]}</span> },
  { id: "website", label: "Website", defaultWidth: 240, minWidth: 140, sortValue: (item) => item.websiteUrl ?? "", cell: (item) => item.websiteUrl ? <span className="admin-text-muted block truncate" title={item.websiteUrl}>{item.websiteUrl.replace(/^https?:\/\/(www\.)?/, "")}</span> : <span className="admin-text-muted">—</span> },
  { id: "sortOrder", label: "Thứ tự", defaultWidth: 100, minWidth: 100, align: "right", sortValue: (item) => item.sortOrder, cell: (item) => <span className="admin-text-muted">{item.sortOrder}</span> },
  { id: "status", label: "Trạng thái", defaultWidth: 130, minWidth: 110, sortValue: (item) => (item.isEnabled ? 0 : 1), cell: (item) => <StatusBadge enabled={item.isEnabled} /> },
  { id: "actions", label: "Thao tác", defaultWidth: 120, minWidth: 120, align: "right", cell: () => <AdminRowEditIcon /> },
];

const testimonialColumns: AdminDataTableColumn<Testimonial>[] = [
  { id: "author", label: "Người đánh giá", defaultWidth: 210, minWidth: 160, sortValue: (item) => item.authorName, cell: (item) => <NameCell imageUrl={item.avatar?.url} name={item.authorName} /> },
  { id: "company", label: "Công ty · chức vụ", defaultWidth: 200, minWidth: 140, sortValue: (item) => item.company ?? item.authorRole ?? "", cell: (item) => <span className="admin-text-muted block truncate">{[item.company, item.authorRole].filter(Boolean).join(" · ") || "—"}</span> },
  { id: "quote", label: "Nội dung", defaultWidth: 240, minWidth: 160, cell: (item) => <span className="admin-text-muted block truncate" title={item.quote}>{item.quote}</span> },
  { id: "rating", label: "Số sao", defaultWidth: 100, minWidth: 100, align: "right", sortValue: (item) => item.rating ?? 0, cell: (item) => <span className="admin-text-muted">{item.rating ? `${item.rating}/5` : "—"}</span> },
  { id: "sortOrder", label: "Thứ tự", defaultWidth: 100, minWidth: 100, align: "right", sortValue: (item) => item.sortOrder, cell: (item) => <span className="admin-text-muted">{item.sortOrder}</span> },
  { id: "status", label: "Trạng thái", defaultWidth: 130, minWidth: 110, sortValue: (item) => (item.isEnabled ? 0 : 1), cell: (item) => <StatusBadge enabled={item.isEnabled} /> },
  { id: "actions", label: "Thao tác", defaultWidth: 120, minWidth: 120, align: "right", cell: () => <AdminRowEditIcon /> },
];

// Giá trị gửi lại khi bật/tắt hàng loạt: giữ nguyên mọi trường, chỉ đổi "Hiển thị trên website".
function supportingValues(kind: SupportingKind, item: Partner | Testimonial): PartnerInput | TestimonialInput {
  if (kind === "partners") { const { logoMediaId, kind: partnerKind, name, description, websiteUrl, sortOrder, isEnabled } = item as Partner; return { logoMediaId, kind: partnerKind, name, description, websiteUrl, sortOrder, isEnabled }; }
  const { avatarMediaId, authorName, authorRole, company, quote, rating, sortOrder, isEnabled } = item as Testimonial;
  return { avatarMediaId, authorName, authorRole, company, quote, rating, sortOrder, isEnabled };
}


function StatusBadge({ enabled }: { enabled: boolean }) {
  return <AdminStatusBadge tone={enabled ? "success" : "neutral"}>{enabled ? "Hiển thị" : "Đang ẩn"}</AdminStatusBadge>;
}

function NameCell({ imageUrl, name }: { imageUrl: string | undefined; name: string }) {
  return <span className="admin-row-title">
    <span className="admin-row-title__thumb">{imageUrl ? <Image alt="" className="object-contain" fill sizes="40px" src={imageUrl} /> : <span aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>}</span>
    <span className="admin-row-title__text">{name}</span>
  </span>;
}

function PartnerForm({ form, onChange, onUploadingChange, validation }: { form: PartnerInput; onChange: Dispatch<SetStateAction<PartnerInput | null>>; onUploadingChange: (pending: boolean) => void; validation: AdminFormValidation<SupportingField> }) {
  return (
    <div className="grid gap-4">
      <div className="admin-form-grid">
        <AdminFormField id="supporting-kind" label="Loại" error={validation.message("kind")}>
          <select {...validation.props("kind")} value={form.kind} onChange={(event) => onChange({ ...form, kind: event.target.value as PartnerInput["kind"] })}>
            <option value="partner">Đối tác</option>
            <option value="customer">Khách hàng</option>
          </select>
        </AdminFormField>
        <AdminFormField id="supporting-sortOrder" label="Thứ tự hiển thị" error={validation.message("sortOrder")}>
          <input {...validation.props("sortOrder")} min={0} onChange={(event) => onChange({ ...form, sortOrder: Math.max(0, Number(event.target.value) || 0) })} type="number" value={form.sortOrder} />
        </AdminFormField>
      </div>
      <AdminFormField id="supporting-name" label="Tên đối tác" error={validation.message("name")}><input {...validation.props("name")} onChange={(event) => onChange({ ...form, name: event.target.value })} required value={form.name} /></AdminFormField>
      <AdminFormField id="supporting-websiteUrl" label="Website" error={validation.message("websiteUrl")}><input {...validation.props("websiteUrl")} onChange={(event) => onChange({ ...form, websiteUrl: event.target.value || null })} placeholder="https://…" type="url" value={form.websiteUrl || ""} /></AdminFormField>
      <AdminFormField id="supporting-description" label="Mô tả" error={validation.message("description")}><textarea {...validation.props("description")} onChange={(event) => onChange({ ...form, description: event.target.value || null })} rows={4} value={form.description || ""} /></AdminFormField>
      <Toggle checked={form.isEnabled} label="Hiển thị trên website" onChange={(isEnabled) => onChange({ ...form, isEnabled })} />
      <div {...validation.props("logoMediaId")} tabIndex={-1}><MediaPicker label="Logo" onChange={(logoMediaId) => onChange((current) => current ? { ...current, logoMediaId } : current)} onUploadingChange={onUploadingChange} value={form.logoMediaId} />{validation.message("logoMediaId")}</div>
    </div>
  );
}

function TestimonialForm({ form, onChange, onUploadingChange, validation }: { form: TestimonialInput; onChange: Dispatch<SetStateAction<TestimonialInput | null>>; onUploadingChange: (pending: boolean) => void; validation: AdminFormValidation<SupportingField> }) {
  return (
    <div className="grid gap-4">
      <AdminFormField id="supporting-authorName" label="Họ tên khách hàng" error={validation.message("authorName")}><input {...validation.props("authorName")} onChange={(event) => onChange({ ...form, authorName: event.target.value })} required value={form.authorName} /></AdminFormField>
      <div className="admin-form-grid">
        <AdminFormField id="supporting-authorRole" label="Chức danh" error={validation.message("authorRole")}><input {...validation.props("authorRole")} onChange={(event) => onChange({ ...form, authorRole: event.target.value || null })} value={form.authorRole || ""} /></AdminFormField>
        <AdminFormField id="supporting-company" label="Doanh nghiệp" error={validation.message("company")}><input {...validation.props("company")} onChange={(event) => onChange({ ...form, company: event.target.value || null })} value={form.company || ""} /></AdminFormField>
      </div>
      <AdminFormField id="supporting-quote" label="Nhận xét" error={validation.message("quote")}><textarea {...validation.props("quote")} onChange={(event) => onChange({ ...form, quote: event.target.value })} required rows={5} value={form.quote} /></AdminFormField>
      <div className="admin-form-grid">
        <AdminFormField id="supporting-rating" label="Đánh giá" error={validation.message("rating")}>
          <select {...validation.props("rating")} onChange={(event) => onChange({ ...form, rating: event.target.value ? Number(event.target.value) : null })} value={form.rating || ""}>
            <option value="">Không hiển thị</option>
            {[1, 2, 3, 4, 5].map((value) => <option key={value} value={value}>{value}/5</option>)}
          </select>
        </AdminFormField>
        <AdminFormField id="supporting-sortOrder" label="Thứ tự hiển thị" error={validation.message("sortOrder")}><input {...validation.props("sortOrder")} min={0} onChange={(event) => onChange({ ...form, sortOrder: Math.max(0, Number(event.target.value) || 0) })} type="number" value={form.sortOrder} /></AdminFormField>
      </div>
      <Toggle checked={form.isEnabled} label="Hiển thị trên website" onChange={(isEnabled) => onChange({ ...form, isEnabled })} />
      <div {...validation.props("avatarMediaId")} tabIndex={-1}><MediaPicker social label="Ảnh đại diện" onChange={(avatarMediaId) => onChange((current) => current ? { ...current, avatarMediaId } : current)} onUploadingChange={onUploadingChange} value={form.avatarMediaId} />{validation.message("avatarMediaId")}</div>
    </div>
  );
}


function Toggle({ checked, label, onChange }: { checked: boolean; label: string; onChange: (value: boolean) => void }) {
  return (
    <AdminCheckbox checked={checked} onChange={(event) => onChange(event.target.checked)}>{label}</AdminCheckbox>
  );
}
