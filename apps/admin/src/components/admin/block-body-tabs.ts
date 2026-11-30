import type { PageBlock } from "@iorder/shared/server/pages/pages.contract";

import type { BuilderItemSelection } from "./ui/builder-item-model";

// Quy tắc chọn tab của bảng thuộc tính một thành phần (BlockBody trong page-blocks-editor.tsx), tách thành hàm thuần để đọc và kiểm thử riêng.

export type BlockTab = "content" | "media" | "appearance" | "itemLayout";

// Mục con có bố cục riêng: thẻ của lưới thẻ, số liệu nổi bật, câu hỏi, gói giá và nhóm của danh sách theo nhóm.
// Các mục khác (dòng trong nhóm, mục trượt…) dùng căn chữ mặc định của khối.
export function itemAlignSupported(block: PageBlock, path: string) {
  switch (block.type) {
    case "features": case "industries": case "ecosystem": case "process": case "stats": case "faq": return path === "items";
    case "pricing": return path === "plans";
    case "grouped_list": return path === "groups";
    default: return false;
  }
}

/** Đang sửa gì: thiết lập chung của khối, bố cục chung của phần đầu trang, hay một mục con (thẻ, số liệu…) và mục đó có tab bố cục riêng không. */
export function blockBodyMode(block: PageBlock, itemSelection: BuilderItemSelection | null | undefined) {
  const commonLayout = itemSelection?.path === "hero.layout";
  const commonSettings = itemSelection?.path === "component.settings";
  // Mục con (thẻ, số liệu…) có tab "Bố cục" riêng với căn chữ của chính mục đó; "Bố cục khối" chỉ dành cho thành phần cha.
  const editingItem = Boolean(itemSelection) && !commonLayout && !commonSettings;
  const alignable = editingItem && itemAlignSupported(block, itemSelection!.path);
  return { commonLayout, commonSettings, editingItem, alignable };
}

export type BlockBodyMode = ReturnType<typeof blockBodyMode>;

/** Tab đang hiện: bố cục chung và thiết lập chung ép theo chế độ; mục con theo tab riêng đã chọn; còn lại theo lựa chọn của người dùng. */
export function currentBlockTab(mode: BlockBodyMode, activeTab: BlockTab, itemTab: "content" | "itemLayout", itemSelection: BuilderItemSelection | null | undefined): BlockTab {
  if (mode.commonLayout) return "media";
  if (mode.commonSettings) return activeTab;
  if (mode.alignable && itemTab === "itemLayout") return "itemLayout";
  return itemSelection?.tab ?? activeTab;
}

/** Các tab hiện trên đầu bảng: bố cục chung chỉ có "Bố cục khối"; mục con có "Nội dung" (và "Bố cục mục" nếu có); khối thường có "Nội dung" + "Bố cục khối". */
export function blockBodyTabs(mode: BlockBodyMode, block: PageBlock, itemSelection: BuilderItemSelection | null | undefined): Array<[BlockTab, string]> {
  if (mode.commonLayout) return [["media", "Bố cục khối"]];
  if (itemSelection && !mode.commonSettings) return mode.alignable ? [["content", "Nội dung"], ["itemLayout", "Bố cục mục"]] : [["content", "Nội dung"]];
  if (block.type === "hero") return [["content", "Nội dung"], ["media", "Bố cục khối"]];
  return [["content", mode.commonSettings ? "Thông tin chung" : "Nội dung"], ["appearance", "Bố cục khối"]];
}
