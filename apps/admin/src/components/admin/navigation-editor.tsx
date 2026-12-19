"use client";

import { adminApiError, readAdminJson } from "@/lib/admin-api";
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, CornerDownRight, ExternalLink, Eye, EyeOff, GripVertical, IndentDecrease, IndentIncrease, ListPlus, Menu, MoreHorizontal, Pencil, Plus, RotateCcw, Save, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode, type SyntheticEvent } from "react";

import {
  parseSavedNavigationDocument,
  navigationSchema,
  type NavigationDocument,
  type NavigationItems,
  type NavigationLocation,
  type NavigationTarget,
} from "@iorder/shared/server/navigation/navigation.contract";

import { RevisionHistory } from "./revision-history";
import { NavigationItemDrawer } from "./navigation-item-drawer";
import { NavigationPreview } from "./navigation-preview";
import { changeState, depthOf, descendants, hiddenReason, indentItem, insertItem, itemProblem, moveBranch, moveSibling, outdentItem, setParent, siblingIndexes, type NavigationItem } from "./navigation-tree-ops";
import { AdminButton } from "./ui/admin-button";
import { useAdminConfirm } from "./ui/admin-confirm-dialog";
import { AdminEmptyState } from "./ui/admin-empty-state";
import { AdminStatusBadge, useAdminToast } from "./ui/admin-feedback";
import { AdminFilterTabs } from "./ui/admin-filter-tabs";
import { AdminHelpTip } from "./ui/admin-help-tip";
import { AdminCard } from "./ui/admin-card";
import { AdminListHeader } from "./ui/admin-list-header";
import { AdminEditorActions } from "./ui/admin-editor-actions";
import { useNavigationGuard } from "./ui/use-navigation-guard";
import { useRevisionRestore } from "./ui/use-revision-restore";
import { useDragReorder } from "./ui/use-drag-reorder";
import { AdminCheckbox } from "./ui/admin-checkbox";
import { branchOfMenuLocation } from "@iorder/shared/server/shared/branch-site-paths";

// Mỗi màn chỉ mở các vị trí của nó: website chính (đầu trang, nút tư vấn ở tab Header; menu chân trang ở tab Footer) và từng website nhánh
// (menu riêng ở tab Giao diện & điều hướng của nhánh, vd. iOrder EV). Không trộn menu của hai website trên cùng một màn.
const mainLocations: NavigationLocation[] = ["header", "header_cta", "footer"];
const mainLocationLabel: Record<string, string> = { header: "Menu đầu trang", header_cta: "Nút tư vấn", footer: "Menu chân trang" };
const mainLocationPlace: Record<string, string> = {
  header: "Thanh trên cùng của mọi trang. Mục có menu con mở bảng thả xuống.",
  header_cta: "Nút bên phải thanh trên cùng, tối đa 2 nút.",
  footer: "Cuối mọi trang. Mục cấp 1 là tên cột, menu con là liên kết trong cột.",
};
// Tên và mô tả vị trí menu của website nhánh tính theo danh sách nhánh đang biết (kể cả nhánh tạo ở CMS).
function locationLabel(location: NavigationLocation) {
  const branch = branchOfMenuLocation(location);
  if (!branch) return mainLocationLabel[location] ?? location;
  return `${branch.part === "header" ? "Menu đầu trang" : "Menu chân trang"} ${branch.site.shortName}`;
}
function locationPlace(location: NavigationLocation) {
  const branch = branchOfMenuLocation(location);
  if (!branch) return mainLocationPlace[location] ?? "";
  return branch.part === "header"
    ? `Thanh trên cùng của website ${branch.site.name} (${branch.site.path}). Nút nổi bật và liên kết về iOrder sửa ở phần Đầu trang phía trên.`
    : `Cuối các trang của website ${branch.site.name}. Mục cấp 1 là tên cột, menu con là liên kết trong cột.`;
}

function createKey() {
  return `menu-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`}`;
}

const normalize = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();

function sameItems(first: NavigationItems, second: NavigationItems) {
  return JSON.stringify(first) === JSON.stringify(second);
}

// Ẩn/hiện khung "Xem trước" nhớ theo trình duyệt (như kiểu xem của Thư viện media); bộ nhớ bị chặn thì nhớ trong phiên.
const previewKey = "iorder.cms.menu-preview";
const previewListeners = new Set<() => void>();
let memoryPreviewHidden = false;
function readPreviewHidden() {
  try { const saved = localStorage.getItem(previewKey); return saved === null ? memoryPreviewHidden : saved === "hidden"; } catch { return memoryPreviewHidden; }
}
function writePreviewHidden(hidden: boolean) {
  memoryPreviewHidden = hidden;
  try { localStorage.setItem(previewKey, hidden ? "hidden" : "shown"); } catch { /* chỉ nhớ trong phiên */ }
  previewListeners.forEach((listener) => listener());
}
function usePreviewHidden() {
  return useSyncExternalStore((listener) => { previewListeners.add(listener); return () => { previewListeners.delete(listener); }; }, readPreviewHidden, () => false);
}

/** Menu "⋯" của một dòng: đổi vị trí, đổi cấp (dùng được bằng bàn phím và màn cảm ứng, không cần kéo thả). */
function MoveMenu({ actions, label }: { label: string; actions: Array<{ label: string; icon: ReactNode; disabled: boolean; onSelect: () => void }> }) {
  const [position, setPosition] = useState<CSSProperties | null>(null);
  // Đặt cố định theo nút để không bị thẻ cắt; gần đáy màn hình thì mở lên trên.
  function place(event: SyntheticEvent<HTMLDetailsElement>) {
    const menu = event.currentTarget;
    const anchor = menu.querySelector("summary")?.getBoundingClientRect();
    if (!menu.open || !anchor) { setPosition(null); return; }
    const above = anchor.bottom + 220 > window.innerHeight;
    setPosition({ position: "fixed", top: above ? "auto" : anchor.bottom + 4, bottom: above ? window.innerHeight - anchor.top + 4 : "auto", left: Math.max(12, anchor.right - 230), right: "auto", width: 230, marginTop: 0 });
  }
  useEffect(() => {
    if (!position) return;
    const close = () => { for (const menu of document.querySelectorAll<HTMLDetailsElement>("details.admin-nav-move[open]")) menu.open = false; };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => { window.removeEventListener("scroll", close, true); window.removeEventListener("resize", close); };
  }, [position]);
  return <details className="admin-popover admin-bulk-menu admin-nav-move" onToggle={place}>
    <summary aria-label={`Di chuyển ${label}`} className="admin-nav-row__icon" title="Di chuyển"><MoreHorizontal aria-hidden="true" size={15} /></summary>
    <div className="admin-header-popover admin-bulk-menu__list" role="menu" style={position ?? undefined}>
      {actions.map((action) => <button className="admin-bulk-menu__item" disabled={action.disabled} key={action.label} onClick={(event) => { event.currentTarget.closest("details")?.removeAttribute("open"); action.onSelect(); }} role="menuitem" type="button">
        <span className="admin-bulk-menu__icon">{action.icon}</span><span>{action.label}</span>
      </button>)}
    </div>
  </details>;
}

type NavigationEditorProps = {
  menus: Record<NavigationLocation, NavigationDocument>;
  targets: NavigationTarget[];
  initialLocation?: NavigationLocation;
  /** Vị trí sửa trên màn này (mặc định menu của website chính); một vị trí thì không hiện thanh chọn. */
  locations?: NavigationLocation[];
  title?: string;
  /** 2 khi nằm trong một tab của màn khác (tiêu đề màn đã là h1). */
  headingLevel?: 1 | 2;
  /** Ẩn khung xem trước khi màn đã có bản xem trước riêng (tab Footer). */
  showPreview?: boolean;
  /** Lời giải thích khi menu trống (mặc định chung); website nhánh nêu rõ khách đang thấy gì. */
  emptyDescription?: string;
  /** Bảng menu gọn: tên mục kèm đường dẫn một dòng bên dưới | trạng thái | thao tác (bỏ cột đường dẫn và loại liên kết); website nhánh dùng. */
  compact?: boolean;
};

type QuickAddState = { open: boolean; query: string; picked: string[] };
type SetQuickAdd = (update: QuickAddState | ((current: QuickAddState) => QuickAddState)) => void;
type MenuDocuments = Record<NavigationLocation, NavigationDocument>;
type DragApi = ReturnType<typeof useDragReorder>;
const closedQuickAdd: QuickAddState = { open: false, query: "", picked: [] };

function startLocation(initialLocation: NavigationLocation | undefined, locations: NavigationLocation[]) {
  return initialLocation && locations.includes(initialLocation) ? initialLocation : locations[0];
}

function editorOptions(props: NavigationEditorProps) {
  return {
    locations: props.locations ?? mainLocations,
    title: props.title ?? "Menu",
    headingLevel: props.headingLevel ?? 1,
    showPreview: props.showPreview ?? true,
    emptyDescription: props.emptyDescription ?? "Menu này chưa có mục nào.",
    compact: props.compact ?? false,
  };
}

const quickValue = (target: { linkType: string; id: string }) => `${target.linkType}:${target.id}`;

// Thêm nhanh nhiều trang/nội dung có sẵn (kiểu WordPress) thành mục cấp 1, liên kết trực tiếp.
function availableTargets(items: NavigationItems, targets: NavigationTarget[], query: string) {
  const linkedIds = new Set(items.filter((item) => item.contentId).map((item) => `${item.linkType}:${item.contentId}`));
  return targets.filter((target) => !linkedIds.has(quickValue(target)) && (!query || normalize(`${target.label} ${target.url}`).includes(normalize(query))));
}

// Mục nằm trong nhánh đang thu gọn thì ẩn khỏi cây.
function hiddenKeysOf(items: NavigationItems, collapsed: ReadonlySet<string>) {
  const hiddenKeys = new Set<string>();
  for (const key of collapsed) for (const descendant of descendants(items, key)) if (descendant !== key) hiddenKeys.add(descendant);
  return hiddenKeys;
}

function menuStatusText(dirty: boolean, menuName: string, removedCount: number, version: number) {
  if (!dirty) return `Đã lưu · Phiên bản ${version}.`;
  return `Có thay đổi chưa lưu trong ${menuName}.${removedCount ? ` Đã xóa ${removedCount} mục.` : ""}`;
}

function MenuPreview({ activeLocation, busy, documents, onEdit, previewHidden }: { activeLocation: NavigationLocation; busy: boolean; documents: MenuDocuments; onEdit: (item: NavigationItem) => void; previewHidden: boolean }) {
  const activeBranch = branchOfMenuLocation(activeLocation);
  return <section className="admin-nav-preview">
    <div className="admin-nav-preview__head">
      <button aria-expanded={!previewHidden} className="admin-nav-preview__toggle" onClick={() => writePreviewHidden(!previewHidden)} type="button">{previewHidden ? <ChevronRight aria-hidden="true" size={16} /> : <ChevronDown aria-hidden="true" size={16} />}Xem trước trên website</button>
      <span className="admin-help">{locationPlace(activeLocation)}</span>
    </div>
    {previewHidden ? null : <div aria-label="Xem trước trên website" role="group">
      {/* Website nhánh xem trước bằng chính menu của nó (không có nút tư vấn của website chính). */}
      {activeBranch
        ? <NavigationPreview branchName={activeBranch.site.shortName} buttons={[]} disabled={busy} footer={documents[activeBranch.site.menus.footer].items} header={documents[activeBranch.site.menus.header].items} key={activeLocation} location={activeBranch.part} onEdit={onEdit} />
        : <NavigationPreview buttons={documents.header_cta.items} disabled={busy} footer={documents.footer.items} header={documents.header.items} key={activeLocation} location={activeLocation} onEdit={onEdit} />}
    </div>}
  </section>;
}

function QuickAddPanel({ available, busy, onAdd, quickAdd, setQuickAdd }: { available: NavigationTarget[]; busy: boolean; onAdd: () => void; quickAdd: QuickAddState; setQuickAdd: SetQuickAdd }) {
  const pickedCount = quickAdd.picked.length;
  return <div className="admin-nav-quick" role="group" aria-label="Thêm nhanh trang có sẵn">
    <div className="admin-nav-quick__head">
      <strong>Thêm nhanh trang có sẵn</strong>
      <button aria-label="Đóng thêm nhanh" className="admin-nav-quick__close" onClick={() => setQuickAdd(closedQuickAdd)} type="button"><X aria-hidden="true" size={16} /></button>
    </div>
    <input aria-label="Tìm trang có sẵn" className="admin-input" onChange={(event) => setQuickAdd((current) => ({ ...current, query: event.target.value }))} placeholder="Tìm theo tên hoặc đường dẫn…" type="search" value={quickAdd.query} />
    <ul className="admin-nav-quick__list">{available.length ? available.map((target) => {
      const value = quickValue(target);
      return <li key={value}><AdminCheckbox checked={quickAdd.picked.includes(value)} onChange={(event) => setQuickAdd((current) => ({ ...current, picked: event.target.checked ? [...current.picked, value] : current.picked.filter((entry) => entry !== value) }))}><span><strong>{target.label}</strong><small>{target.typeLabel} · {target.url}</small></span></AdminCheckbox></li>;
    }) : <li className="admin-help">Không còn trang nào chưa có trong menu.</li>}</ul>
    <AdminButton disabled={!pickedCount || busy} onClick={onAdd} size="sm">{pickedCount ? `Thêm ${pickedCount} mục vào menu` : "Chọn trang để thêm"}</AdminButton>
  </div>;
}

function rowStatus(item: NavigationItem, reason: string | null | undefined) {
  if (itemProblem(item)) return <AdminStatusBadge tone="error">Thiếu thông tin</AdminStatusBadge>;
  if (!item.isEnabled) return <AdminStatusBadge>Đang ẩn</AdminStatusBadge>;
  return reason ? <><AdminStatusBadge tone="warning">Không hiện</AdminStatusBadge><small>{reason}</small></> : <AdminStatusBadge tone="success">Đang hiện</AdminStatusBadge>;
}

type RowActions = { addItem: (parentKey: string) => void; expand: (key: string) => void; openItem: (item: NavigationItem) => void; removeItem: (key: string) => void; toggleCollapsed: (key: string) => void; toggleEnabled: (key: string) => void; updateItems: (next: NavigationItems) => void };
type NavRowProps = { actions: RowActions; activeLocation: NavigationLocation; busy: boolean; collapsed: boolean; drag: DragApi; editing: boolean; index: number; item: NavigationItem; items: NavigationItems; savedItems: NavigationItems; targets: NavigationTarget[]; typeLabel: string };

function rowMoves({ actions, busy, index, item, items }: NavRowProps) {
  const siblings = siblingIndexes(items, item.parentKey);
  const position = siblings.indexOf(index);
  return [
    { label: "Lên trên", icon: <ArrowUp aria-hidden="true" />, disabled: busy || position <= 0, onSelect: () => actions.updateItems(moveSibling(items, index, -1)) },
    { label: "Xuống dưới", icon: <ArrowDown aria-hidden="true" />, disabled: busy || position >= siblings.length - 1, onSelect: () => actions.updateItems(moveSibling(items, index, 1)) },
    { label: "Làm menu con của mục trên", icon: <IndentIncrease aria-hidden="true" />, disabled: busy || position <= 0, onSelect: () => { actions.updateItems(indentItem(items, index)); actions.expand(items[siblings[position - 1]].key); } },
    { label: "Đưa ra ngoài một cấp", icon: <IndentDecrease aria-hidden="true" />, disabled: busy || !item.parentKey, onSelect: () => actions.updateItems(outdentItem(items, index)) },
  ];
}

function NavRowName({ actions, busy, collapsed, drag, editing, index, item, items, savedItems }: NavRowProps) {
  const childCount = items.filter((entry) => entry.parentKey === item.key).length;
  const change = changeState(item, savedItems);
  return <span className="admin-nav-row__name" style={{ paddingLeft: `${Math.min(depthOf(items, item), 4) * 26}px` }}>
    <span aria-hidden="true" className="admin-drag-handle" {...drag.handleProps(index)}><GripVertical size={15} /></span>
    {childCount ? <button aria-expanded={!collapsed} aria-label={collapsed ? `Mở ${item.label}` : `Thu gọn ${item.label}`} className="admin-nav-row__icon" onClick={() => actions.toggleCollapsed(item.key)} type="button">{collapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}</button> : <span className="admin-nav-row__spacer" />}
    {item.parentKey ? <CornerDownRight aria-hidden="true" className="admin-nav-row__branch" size={14} /> : null}
    <button aria-current={editing ? "true" : undefined} className="admin-nav-row__main" disabled={busy} onClick={() => actions.openItem(item)} type="button">
      <strong>{item.label}</strong>
      <small>{item.url}</small>
    </button>
    {collapsed && childCount ? <span className="admin-nav-row__count">{childCount} menu con</span> : null}
    {change ? <span className="admin-nav-row__change">{change === "new" ? "Mới · chưa lưu" : "Đã sửa · chưa lưu"}</span> : null}
  </span>;
}

function NavRow(props: NavRowProps) {
  const { actions, activeLocation, busy, drag, editing, index, item, items, targets, typeLabel } = props;
  const reason = hiddenReason(items, item, activeLocation, targets);
  return <div className={["admin-sortable-row admin-nav-row", editing ? "admin-nav-row--active" : "", item.isEnabled ? "" : "admin-nav-row--off"].filter(Boolean).join(" ")} {...drag.itemProps(index)}>
    <NavRowName {...props} />
    <span className="admin-nav-row__url" title={item.url}><span>{item.url}</span>{item.target === "_blank" ? <ExternalLink aria-label="Mở tab mới" size={13} /> : null}</span>
    <span className="admin-nav-row__type-cell"><span className="admin-nav-row__type">{typeLabel}</span></span>
    <span className="admin-nav-row__status">{rowStatus(item, reason)}</span>
    <span className="admin-nav-row__actions">
      <button aria-label={`Sửa ${item.label}`} className="admin-nav-row__icon" disabled={busy} onClick={() => actions.openItem(item)} title="Sửa" type="button"><Pencil size={15} /></button>
      <button aria-label={item.isEnabled ? `Ẩn ${item.label}` : `Hiện ${item.label}`} className="admin-nav-row__icon" disabled={busy} onClick={() => actions.toggleEnabled(item.key)} title={item.isEnabled ? "Ẩn khỏi website" : "Hiện trên website"} type="button">{item.isEnabled ? <Eye size={15} /> : <EyeOff size={15} />}</button>
      <button aria-label={`Thêm menu con cho ${item.label}`} className="admin-nav-row__icon" disabled={busy} onClick={() => actions.addItem(item.key)} title="Thêm menu con" type="button"><Plus size={15} /></button>
      <button aria-label={`Xóa ${item.label}`} className="admin-nav-row__icon admin-nav-row__icon--danger" disabled={busy} onClick={() => actions.removeItem(item.key)} title="Xóa" type="button"><Trash2 size={15} /></button>
      <MoveMenu label={item.label} actions={rowMoves(props)} />
    </span>
  </div>;
}

function EditorHeading({ busy, count, headingLevel, menuName, onAdd, title }: { busy: boolean; count: number; headingLevel: 1 | 2; menuName: string; onAdd: () => void; title: string }) {
  // Nằm trong tab của màn khác (headingLevel 2): tiêu đề, số mục và nút ở đầu thẻ, không đưa lên thanh tiêu đề của màn.
  if (headingLevel === 2) return <header className="admin-nav-editor__head"><div><h2>{title}</h2><p>{`${count} mục trong ${menuName}`}</p></div><div className="admin-hub-list__header-actions"><><AdminButton disabled={busy} leadingIcon={<Plus aria-hidden="true" size={16} />} onClick={onAdd}>Thêm mục</AdminButton></></div></header>;
  return <AdminListHeader actions={<><AdminButton disabled={busy} leadingIcon={<Plus aria-hidden="true" size={16} />} onClick={onAdd}>Thêm mục</AdminButton></>} description={`${count} mục trong ${menuName}`} headingLevel={1} title={title} />;
}

function EditorStatus({ busy, dirty, onDiscard, onSave, otherDirty, status }: { busy: boolean; dirty: boolean; onDiscard: () => void; onSave: () => void; otherDirty: NavigationLocation[]; status: string }) {
  return <AdminEditorActions>
    <p className={dirty || otherDirty.length ? "admin-help admin-text-warning" : "admin-help"} role="status">{status}{otherDirty.length ? ` ${otherDirty.map((location) => locationLabel(location)).join(", ")} cũng có thay đổi chưa lưu.` : ""}</p>
    {dirty ? <AdminButton disabled={busy} onClick={onDiscard} variant="secondary"><RotateCcw aria-hidden="true" size={16} />Bỏ thay đổi</AdminButton> : null}
    <AdminButton disabled={busy || !dirty} onClick={onSave} permission="navigation.update"><Save aria-hidden="true" size={16} />{busy ? "Đang lưu…" : "Lưu thay đổi"}</AdminButton>
  </AdminEditorActions>;
}

export function NavigationEditor(props: NavigationEditorProps) {
  const { menus, targets, initialLocation } = props;
  const { locations, title, headingLevel, showPreview, emptyDescription, compact } = editorOptions(props);
  const previewHidden = usePreviewHidden();
  const { show: showToast } = useAdminToast();
  const { confirm } = useAdminConfirm();
  const [activeLocation, setActiveLocation] = useState<NavigationLocation>(startLocation(initialLocation, locations));
  const [documents, setDocuments] = useState(menus);
  const [savedDocuments, setSavedDocuments] = useState(menus);
  // Mục đang mở trong khung bên phải (thêm mới hoặc sửa); null = khung đóng.
  const [editing, setEditing] = useState<{ item: NavigationItem; isNew: boolean } | null>(null);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const [quickAdd, setQuickAdd] = useState<QuickAddState>(closedQuickAdd);
  const [isSaving, setBusy] = useState(false);
  const revisionRestore = useRevisionRestore();
  const busy = isSaving || revisionRestore.restoring;
  const saving = useRef(false);
  const locked = () => saving.current || revisionRestore.pending.current;

  const currentDocument = documents[activeLocation];
  const items = currentDocument.items;
  const savedItems = savedDocuments[activeLocation].items;
  // Chỉ hạ chữ đầu: giữ nguyên tên riêng như "iOrder EV".
  const menuName = locationLabel(activeLocation).replace(/^./u, (letter) => letter.toLocaleLowerCase("vi"));
  const dirty = !sameItems(items, savedItems);
  const hasUnsavedChanges = useMemo(
    () => locations.some((location) => !sameItems(documents[location].items, savedDocuments[location].items)),
    [documents, locations, savedDocuments],
  );
  const otherDirty = locations.filter((location) => location !== activeLocation && !sameItems(documents[location].items, savedDocuments[location].items));
  const removedCount = savedItems.filter((saved) => !items.some((item) => item.key === saved.key)).length;

  useNavigationGuard(!revisionRestore.completing && (hasUnsavedChanges || busy), () => {
    showToast(locked() ? "Đang xử lý menu. Vui lòng chờ trước khi rời trang." : "Bạn có thay đổi menu chưa lưu. Hãy lưu hoặc bỏ thay đổi trước khi rời trang.", "warning");
  });

  function updateItems(next: NavigationItems) {
    if (locked()) return;
    setDocuments((current) => ({
      ...current,
      [activeLocation]: { ...current[activeLocation], items: next },
    }));
  }

  function changeLocation(next: NavigationLocation) {
    if (locked() || next === activeLocation) return;
    setActiveLocation(next);
    setEditing(null);
    setQuickAdd(closedQuickAdd);
  }

  const expand = (key: string) => setCollapsed((current) => { const next = new Set(current); next.delete(key); return next; });
  const toggleCollapsed = (key: string) => setCollapsed((current) => { const next = new Set(current); if (next.has(key)) next.delete(key); else next.add(key); return next; });

  function openItem(item: NavigationItem) {
    if (!locked()) setEditing({ item, isNew: false });
  }

  function addItem(parentKey: string | null = null) {
    if (locked()) return;
    if (parentKey) expand(parentKey);
    const linkType = targets.some((target) => target.linkType === "page") ? "page" as const : "custom" as const;
    setEditing({ isNew: true, item: { key: createKey(), parentKey, label: "", url: "", linkType, contentId: null, target: "_self", isEnabled: true } });
  }

  function applyItem(entry: NavigationItem) {
    if (!editing) return;
    if (editing.isNew) updateItems(insertItem(items, entry));
    else updateItems(setParent(items.map((item) => item.key === entry.key ? { ...entry, parentKey: item.parentKey } : item), entry.key, entry.parentKey));
    if (entry.parentKey) expand(entry.parentKey);
    setEditing(null);
  }

  async function removeItem(key: string) {
    const target = items.find((item) => item.key === key);
    if (!target || locked()) return;
    const keys = descendants(items, key);
    const what = keys.size > 1 ? `Mục này cùng ${keys.size - 1} menu con` : "Mục này";
    if (!(await confirm({ title: `Xóa “${target.label}”?`, message: `${what} sẽ bị xóa khỏi ${menuName}. Website chỉ thay đổi sau khi bạn bấm Lưu thay đổi.`, confirmLabel: "Xóa", tone: "danger" }))) return;
    updateItems(items.filter((item) => !keys.has(item.key)));
    setEditing(null);
    showToast(`Đã xóa “${target.label}” khỏi danh sách. Bấm Lưu thay đổi để áp dụng hoặc Bỏ thay đổi để lấy lại.`, "warning");
  }

  function toggleEnabled(key: string) {
    updateItems(items.map((item) => item.key === key ? { ...item, isEnabled: !item.isEnabled } : item));
  }

  const available = availableTargets(items, targets, quickAdd.query);
  function addPicked() {
    const picked = targets.filter((target) => quickAdd.picked.includes(quickValue(target)));
    if (!picked.length || locked()) return;
    const entries: NavigationItems = picked.map((target) => ({ key: createKey(), parentKey: null, label: target.label.slice(0, 180), url: target.url, linkType: target.linkType, contentId: target.id, target: "_self", isEnabled: true }));
    updateItems([...items, ...entries]);
    setQuickAdd(closedQuickAdd);
    showToast(`Đã thêm ${entries.length} mục vào cuối menu. Kéo thả để sắp xếp rồi lưu thay đổi.`, "success");
  }

  function discardChanges() {
    if (locked()) return;
    const saved = savedDocuments[activeLocation];
    setDocuments((current) => ({ ...current, [activeLocation]: saved }));
    setEditing(null);
    showToast("Đã bỏ các thay đổi chưa lưu.", "info");
  }

  // Mục thiếu thông tin mở ngay trong khung sửa; dữ liệu không hợp lệ báo lỗi đầu tiên.
  function validItems() {
    const broken = items.find((item) => itemProblem(item));
    if (broken) {
      showToast(`Mục “${broken.label || "(chưa đặt tên)"}” chưa lưu được. ${itemProblem(broken)?.message ?? ""} Hãy sửa trong khung vừa mở.`, "error");
      setEditing({ item: broken, isNew: false });
      return null;
    }
    const parsed = navigationSchema.safeParse(items);
    if (!parsed.success) {
      showToast(parsed.error.issues[0]?.message ?? "Dữ liệu menu chưa hợp lệ.", "error");
      return null;
    }
    return parsed.data;
  }

  async function save() {
    if (locked() || !dirty) return;
    const data = validItems();
    if (!data) return;
    saving.current = true;
    setBusy(true);
    try {
      const response = await fetch("/api/v1/admin/navigation", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          location: activeLocation,
          version: savedDocuments[activeLocation].version,
          items: data,
          changeNote: "Cập nhật từ trình biên tập menu",
        }),
      });
      const payload = await readAdminJson(response);
      if (!response.ok) throw adminApiError(payload, "Không thể lưu menu.");
      const nextDocument = parseSavedNavigationDocument(payload.menu, savedDocuments[activeLocation]);
      if (!nextDocument) throw new Error("Phản hồi lưu menu không hợp lệ hoặc không khớp. Vui lòng tải lại để kiểm tra trước khi thử lại.");
      setDocuments((current) => ({ ...current, [activeLocation]: nextDocument }));
      setSavedDocuments((current) => ({ ...current, [activeLocation]: nextDocument }));
      showToast("Đã cập nhật menu và lưu một phiên bản mới.", "success");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Không kết nối được máy chủ.", "error");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  const insideItself = (from: number, target: number) => descendants(items, items[from].key).has(items[target].key);
  const drag = useDragReorder({
    canDrag: () => !busy,
    canDropOn: (from, target) => !insideItself(from, target),
    onDrop: (from, target, position) => updateItems(moveBranch(items, from, target, position)),
    canNest: (from, target) => activeLocation !== "header_cta" && !insideItself(from, target) && items[from].parentKey !== items[target].key,
    onNest: (from, target) => { updateItems(setParent(items, items[from].key, items[target].key)); expand(items[target].key); },
  });

  const parentKeys = items.filter((item) => items.some((entry) => entry.parentKey === item.key)).map((item) => item.key);
  const typeOf = (item: NavigationItem) => item.linkType === "custom" ? "Tự nhập" : targets.find((target) => target.id === item.contentId)?.typeLabel ?? "Nội dung";
  const hiddenKeys = hiddenKeysOf(items, collapsed);
  const rowActions: RowActions = { addItem, expand, openItem, removeItem: (key) => void removeItem(key), toggleCollapsed, toggleEnabled, updateItems };

  const tree = <div className="admin-nav-editor__tree">
    <div className="admin-nav-editor__tree-tools">
      <h2>Cấu trúc {menuName}</h2>
      <AdminHelpTip label="Hướng dẫn sắp xếp menu">Bấm tên mục để sửa. Giữ biểu tượng ⋮⋮ để kéo: thả ở mép trên hoặc mép dưới một dòng để đổi thứ tự, thả vào giữa dòng để làm menu con của dòng đó. Nút ⋯ cũng đổi được vị trí và cấp.</AdminHelpTip>
      <span className="admin-nav-editor__tree-actions">
        {parentKeys.length ? <AdminButton onClick={() => setCollapsed(collapsed.size ? new Set() : new Set(parentKeys))} size="sm" variant="ghost">{collapsed.size ? "Mở rộng tất cả" : "Thu gọn tất cả"}</AdminButton> : null}
        <AdminButton disabled={busy} onClick={() => setQuickAdd((current) => ({ ...current, open: !current.open }))} size="sm" variant="secondary"><ListPlus aria-hidden="true" size={15} />Thêm nhanh trang có sẵn</AdminButton>
      </span>
    </div>
    {quickAdd.open ? <QuickAddPanel available={available} busy={busy} onAdd={addPicked} quickAdd={quickAdd} setQuickAdd={setQuickAdd} /> : null}
    {items.length ? <div className="admin-nav-table">
      <div aria-hidden="true" className="admin-nav-table__head"><span>Tên menu</span><span className="admin-nav-row__url">Đường dẫn</span><span className="admin-nav-row__type-cell">Loại liên kết</span><span className="admin-nav-row__status">Trạng thái</span><span className="admin-nav-row__actions">Thao tác</span></div>
      {items.map((item, index) => hiddenKeys.has(item.key) ? null : <NavRow actions={rowActions} activeLocation={activeLocation} busy={busy} collapsed={collapsed.has(item.key)} drag={drag} editing={editing?.item.key === item.key} index={index} item={item} items={items} key={item.key} savedItems={savedItems} targets={targets} typeLabel={typeOf(item)} />)}
    </div> : <AdminEmptyState action={<span className="admin-empty-state__action--row"><AdminButton onClick={() => addItem()}>Thêm mục đầu tiên</AdminButton><AdminButton onClick={() => setQuickAdd((current) => ({ ...current, open: true }))} variant="secondary">Chọn từ trang có sẵn</AdminButton></span>} description={emptyDescription} icon={<Menu aria-hidden="true" size={18} />} title="Menu trống" />}
  </div>;

  // Lịch sử là của cả menu (không phải của một mục) nên nằm dưới cây.
  const history = currentDocument.id ? <details className="admin-nav-editor__history"><summary>Lịch sử phiên bản menu</summary><RevisionHistory disabled={dirty || busy} expectedVersion={currentDocument.version} id={currentDocument.id} target="navigation" onRestorePendingChange={revisionRestore.onPendingChange} onRestored={revisionRestore.onRestored} /></details> : null;

  return <AdminCard className={compact ? "admin-list-manager__card admin-nav-editor admin-nav-editor--compact" : "admin-list-manager__card admin-nav-editor"}>
    <EditorHeading busy={busy} count={items.length} headingLevel={headingLevel} menuName={menuName} onAdd={() => addItem()} title={title} />
    {locations.length > 1 ? <AdminFilterTabs ariaLabel="Vị trí menu" disabled={busy} items={locations.map((location) => ({ label: `${locationLabel(location)} (${documents[location].items.length})${sameItems(documents[location].items, savedDocuments[location].items) ? "" : " • chưa lưu"}`, value: location }))} onValueChange={changeLocation} value={activeLocation} /> : null}
    {showPreview ? <MenuPreview activeLocation={activeLocation} busy={busy} documents={documents} onEdit={openItem} previewHidden={previewHidden} /> : null}
    <div className="admin-nav-editor__body">{tree}{history}</div>
    {editing ? <NavigationItemDrawer initial={editing.item} isNew={editing.isNew} items={items} key={editing.item.key} menuName={locationLabel(activeLocation)} onClose={() => setEditing(null)} onRemove={() => void removeItem(editing.item.key)} onSave={applyItem} targets={targets} /> : null}
    <EditorStatus busy={busy} dirty={dirty} onDiscard={discardChanges} onSave={save} otherDirty={otherDirty} status={menuStatusText(dirty, menuName, removedCount, currentDocument.version)} />
  </AdminCard>;
}
