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
  // Mục con (thẻ, số liệu…) có tab "Căn chỉnh" riêng cho chính mục đó; "Bố cục" và "Giao diện" chỉ dành cho thành phần cha.
  const editingItem = Boolean(itemSelection) && !commonLayout && !commonSettings;
  const alignable = editingItem && itemAlignSupported(block, itemSelection!.path);
  return { commonLayout, commonSettings, editingItem, alignable };
}

export type BlockBodyMode = ReturnType<typeof blockBodyMode>;

/** Tab đang hiện: bố cục chung và thiết lập chung ép theo chế độ; mục con theo tab riêng đã chọn; còn lại theo lựa chọn của người dùng. */
export function currentBlockTab(mode: BlockBodyMode, activeTab: BlockTab, itemTab: "content" | "itemLayout", itemSelection: BuilderItemSelection | null | undefined): BlockTab {
  if (mode.commonLayout) return activeTab === "appearance" ? "appearance" : "media";
  if (mode.commonSettings) return activeTab;
  if (mode.alignable && itemTab === "itemLayout") return "itemLayout";
  return itemSelection?.tab ?? activeTab;
}

// Khối có nhiều kiểu bố cục để chọn; khớp với những gì BlockLayoutFields hiện.
export function hasBlockLayout(block: PageBlock) {
  switch (block.type) {
    case "hero": case "media_text": case "features": case "industries": case "ecosystem": return true;
    // Danh sách nội dung: bài viết (lưới/nổi bật/hàng), thiết bị và phần mềm/giải pháp (lưới/catalogue/trình chiếu); tài liệu, hướng dẫn chỉ một kiểu.
    case "collection_list": return block.data.source === "posts" || block.data.source === "equipment" || block.data.source === "software" || block.data.source === "solution";
    default: return false;
  }
}

/**
 * Các tab hiện trên đầu bảng, mỗi tab một việc: "Nội dung" để nhập, "Bố cục" để chọn kiểu trình bày (chỉ khối có nhiều kiểu),
 * "Giao diện" để chỉnh nền và khoảng cách. Phần đầu trang đang chọn cả khối thì nội dung nằm trong từng mục ở danh sách bên trái.
 */
export function blockBodyTabs(mode: BlockBodyMode, block: PageBlock, itemSelection: BuilderItemSelection | null | undefined): Array<[BlockTab, string]> {
  if (mode.commonLayout) return [["media", "Bố cục"], ["appearance", "Giao diện"]];
  if (itemSelection && !mode.commonSettings) return mode.alignable ? [["content", "Nội dung"], ["itemLayout", "Căn chỉnh"]] : [["content", "Nội dung"]];
  return [["content", "Nội dung"], ...(hasBlockLayout(block) ? [["media", "Bố cục"] as [BlockTab, string]] : []), ["appearance", "Giao diện"]];
}
