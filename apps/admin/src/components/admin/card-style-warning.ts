import type { PageBlock } from "@iorder/shared/server/pages/pages.contract";

type CardBlock = Extract<PageBlock, { type: "features" | "industries" | "ecosystem" | "process" }>;
export type CardStyle = NonNullable<CardBlock["data"]["cardStyle"]>;

// Cảnh báo khi số thẻ (hoặc thẻ thiếu ảnh) chưa hợp với kiểu thẻ đã chọn: website vẫn vẽ được nhưng sẽ rơi về kiểu khác hoặc kém đẹp.
export function cardStyleWarning(style: CardStyle, items: CardBlock["data"]["items"]) {
  const count = items.length;
  switch (style) {
    case "network": return count < 2 ? `Kiểu này cần từ 2 thẻ (đang có ${count}); website sẽ vẽ như lưới thường cho tới khi đủ.` : null;
    case "slider": return count < 4 ? `Kiểu này tự trượt khi có nhiều hơn số ảnh hiện cùng lúc: nên có từ 4 thẻ (đang có ${count}).` : null;
    case "mosaic": return count < 2 || count > 8 ? `Kiểu này đẹp nhất với 2–8 thẻ (đang có ${count}).` : null;
    case "orbit": return count < 3 || count > 6 ? `Kiểu này đẹp nhất với 3–6 thẻ (đang có ${count}).` : null;
    case "document_slider": return count < 4 ? `Kiểu này tự trượt khi có nhiều hơn 3 tờ: nên có từ 4 giấy tờ (đang có ${count}).` : items.some(item => !item.mediaId) ? "Thẻ chưa chọn ảnh sẽ hiện tờ giấy trống và không bấm xem được; chọn ảnh bản chụp giấy tờ cho từng thẻ." : null;
    case "document": return items.some(item => !item.mediaId) ? "Thẻ chưa chọn ảnh sẽ hiện khung trống và không bấm xem được; chọn ảnh bản chụp giấy tờ cho từng thẻ." : null;
    case "bento": return count !== 5 ? `Kiểu này cần đúng 5 thẻ (đang có ${count}); website sẽ vẽ như “Thẻ ảnh” cho tới khi đủ 5.` : null;
    default: return null;
  }
}
