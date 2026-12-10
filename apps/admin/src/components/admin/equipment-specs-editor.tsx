"use client";

import { Plus } from "lucide-react";
import { useRef, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";

import type { EquipmentInput } from "@iorder/shared/server/equipment/equipment.contract";

import { AdminButton } from "./ui/admin-button";
import { AdminListRowControls, moveListItem } from "./ui/admin-list-editor";

type SpecificationGroup = EquipmentInput["specificationGroups"][number];
type SpecificationItem = SpecificationGroup["items"][number];

const suggestedGroups = ["Cấu hình", "Màn hình", "Kết nối", "In ấn", "Nguồn điện", "Kích thước & trọng lượng"];
const maxGroups = 50;
const maxItems = 100;

// Thông số theo nhóm (ví dụ "Kết nối" → "Cổng USB: 2 cổng"); website hiện thành bảng theo từng nhóm.
// Không ô nào bắt buộc: dòng dở dang được xử lý khi lưu (xem specificationsForSave).
export function EquipmentSpecsEditor({ value, onChange }: { value: SpecificationGroup[]; onChange: (next: SpecificationGroup[]) => void }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const unusedSuggestions = suggestedGroups.filter((name) => !value.some((group) => group.title.trim().toLowerCase() === name.toLowerCase()));

  function focus(field: string, cell: "title" | "label" | "value") {
    rootRef.current?.querySelector<HTMLInputElement>(`[data-field="${field}"] input[data-cell="${cell}"]`)?.focus();
  }
  function setGroup(index: number, group: SpecificationGroup) {
    onChange(value.map((entry, entryIndex) => entryIndex === index ? group : entry));
  }
  function setItem(groupIndex: number, itemIndex: number, patch: Partial<SpecificationItem>) {
    const group = value[groupIndex];
    setGroup(groupIndex, { ...group, items: group.items.map((item, index) => index === itemIndex ? { ...item, ...patch } : item) });
  }
  function addRow(groupIndex: number, at = value[groupIndex].items.length) {
    const group = value[groupIndex];
    if (group.items.length >= maxItems) return;
    // Vẽ dòng mới ngay để con trỏ tới đó trước khi người dùng gõ chữ tiếp theo.
    flushSync(() => setGroup(groupIndex, { ...group, items: [...group.items.slice(0, at), { label: "", value: "" }, ...group.items.slice(at)] }));
    focus(`spec:${groupIndex}:${at}`, "label");
  }
  function removeRow(groupIndex: number, itemIndex: number) {
    const group = value[groupIndex];
    setGroup(groupIndex, { ...group, items: group.items.filter((_, index) => index !== itemIndex) });
  }
  function addGroup(title: string) {
    flushSync(() => onChange([...value, { title, items: [{ label: "", value: "" }] }]));
    // Chọn tên gợi ý thì nhập thông số luôn; "Nhóm khác" thì đặt tên trước.
    if (title) focus(`spec:${value.length}:0`, "label");
    else focus(`specGroup:${value.length}`, "title");
  }
  // Enter đi tiếp thay vì gửi cả form. Bỏ qua Enter dùng để chốt chữ của bộ gõ tiếng Việt.
  function onEnter(event: KeyboardEvent<HTMLInputElement>, next: () => void) {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    next();
  }

  return <div className="admin-specs" ref={rootRef}>
    {value.map((group, groupIndex) => <fieldset className="admin-spec-group" data-field={`specGroup:${groupIndex}`} key={groupIndex}>
      <legend className="sr-only">Nhóm thông số {groupIndex + 1}</legend>
      <div className="admin-spec-group__head">
        <input aria-label={`Tên nhóm thông số ${groupIndex + 1}`} className="admin-input admin-spec-group__title" data-cell="title" maxLength={180} onChange={(event) => setGroup(groupIndex, { ...group, title: event.target.value })} onKeyDown={(event) => onEnter(event, () => group.items.length ? focus(`spec:${groupIndex}:0`, "label") : addRow(groupIndex))} placeholder="Tên nhóm, ví dụ: Kết nối" value={group.title} />
        <AdminListRowControls index={groupIndex} label={`nhóm thông số ${groupIndex + 1}`} length={value.length} onMove={(delta) => onChange(moveListItem(value, groupIndex, delta))} onRemove={() => onChange(value.filter((_, index) => index !== groupIndex))} />
      </div>
      <div className="admin-spec-group__body">
        {group.items.length ? <>
          <div aria-hidden="true" className="admin-spec-columns"><span>Tên thông số</span><span>Giá trị</span></div>
          <ol className="admin-list-editor__rows">{group.items.map((item, itemIndex) => <li className="admin-list-editor__row admin-spec-row" data-field={`spec:${groupIndex}:${itemIndex}`} key={itemIndex}>
            <input aria-label={`Tên thông số ${itemIndex + 1} của nhóm ${groupIndex + 1}`} className="admin-input" data-cell="label" maxLength={180} onChange={(event) => setItem(groupIndex, itemIndex, { label: event.target.value })} onKeyDown={(event) => {
              if (event.key === "Backspace" && !item.label && !item.value) {
                event.preventDefault();
                removeRow(groupIndex, itemIndex);
                if (itemIndex) focus(`spec:${groupIndex}:${itemIndex - 1}`, "value");
                else focus(`specGroup:${groupIndex}`, "title");
                return;
              }
              onEnter(event, () => focus(`spec:${groupIndex}:${itemIndex}`, "value"));
            }} placeholder={item.value ? "Không có tên" : "Ví dụ: Cổng USB"} value={item.label} />
            <input aria-label={`Giá trị thông số ${itemIndex + 1} của nhóm ${groupIndex + 1}`} className="admin-input" data-cell="value" maxLength={2000} onChange={(event) => setItem(groupIndex, itemIndex, { value: event.target.value })} onKeyDown={(event) => onEnter(event, () => addRow(groupIndex, itemIndex + 1))} placeholder={item.label ? "Có thể để trống" : "Ví dụ: 4 cổng"} value={item.value} />
            <AdminListRowControls index={itemIndex} label={`thông số ${itemIndex + 1}`} length={group.items.length} onMove={(delta) => setGroup(groupIndex, { ...group, items: moveListItem(group.items, itemIndex, delta) })} onRemove={() => removeRow(groupIndex, itemIndex)} />
          </li>)}</ol>
        </> : null}
        <AdminButton className="admin-spec-add" disabled={group.items.length >= maxItems} leadingIcon={<Plus aria-hidden="true" size={15} />} onClick={() => addRow(groupIndex)} size="sm" variant="ghost">Thêm dòng</AdminButton>
      </div>
    </fieldset>)}
    {value.length < maxGroups ? <div className="admin-spec-new">
      <span className="admin-spec-new__label">{value.length ? "Thêm nhóm" : "Chọn một nhóm để bắt đầu"}</span>
      {unusedSuggestions.map((name) => <AdminButton className="admin-spec-chip" key={name} leadingIcon={<Plus aria-hidden="true" size={13} />} onClick={() => addGroup(name)} size="sm" variant="secondary">{name}</AdminButton>)}
      <AdminButton className="admin-spec-chip" leadingIcon={<Plus aria-hidden="true" size={13} />} onClick={() => addGroup("")} size="sm" variant="secondary">Nhóm khác</AdminButton>
    </div> : null}
    {value.length ? <p className="admin-help">Nhấn Enter để sang ô tiếp theo. Dòng chỉ điền một ô sẽ hiện thành một câu trên website, dòng bỏ trống tự bỏ khi lưu.</p> : null}
  </div>;
}
