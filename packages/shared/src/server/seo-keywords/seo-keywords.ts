// Từ khóa mục tiêu của iOrder (người vận hành chốt ngày 16/12/2026) và cách đề xuất từ khóa chính cho sản phẩm, thiết bị chưa có.
// Đề xuất chỉ dựa trên dữ liệu thật của mục (tên, nhóm, mô tả ngắn): khớp được cụm mục tiêu thì dùng cụm đó, không thì lấy tên sản phẩm (kèm model).
// Không bao giờ tự lưu: người vận hành duyệt ở CMS › Từ khóa SEO rồi mới ghi vào SEO của từng mục.

export type TargetKeywordGroup = { id: string; label: string; keywords: readonly string[] };

/** Bộ cụm mặc định. Người vận hành thêm/xóa cụm ở CMS › Từ khóa SEO (lưu ở site_settings, xem seo-target-keywords.ts); chưa lưu lần nào thì dùng bộ này. */
export const targetKeywordGroups: readonly TargetKeywordGroup[] = [
  { id: "software", label: "Phần mềm", keywords: ["phần mềm quản lý bán hàng", "phần mềm pos", "phần mềm quản lý cửa hàng", "phần mềm quản lý chuỗi cửa hàng", "phần mềm bán hàng iorder"] },
  { id: "fnb", label: "F&B", keywords: ["phần mềm quản lý nhà hàng", "phần mềm quản lý quán ăn", "phần mềm quản lý quán cà phê", "phần mềm gọi món tại bàn", "phần mềm quản lý bếp", "phần mềm tích hợp grabfood shopeefood", "phần mềm quản lý đơn giao đồ ăn"] },
  { id: "inventory", label: "Kho", keywords: ["phần mềm quản lý nhập xuất tồn", "quản lý kho nguyên liệu", "phần mềm kiểm kê hàng hóa", "quản lý giá vốn món ăn"] },
  { id: "equipment", label: "Thiết bị", keywords: ["máy pos bán hàng", "máy in hóa đơn", "máy quét mã vạch", "thiết bị bán hàng nhà hàng"] },
  { id: "ev", label: "Trạm sạc xe điện (ProEVC)", keywords: ["phần mềm quản lý trạm sạc xe điện", "phần mềm quản lý trụ sạc", "quản lý doanh thu trạm sạc", "hệ thống quản lý trạm sạc ocpp"] },
];

/** Chữ thường, bỏ dấu tiếng Việt và ký tự lạ, gộp khoảng trắng: dùng để so khớp, không dùng để hiển thị. */
export function keywordKey(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/[^a-z0-9]+/g, " ").trim();
}

/** Chữ thường giữ dấu, bỏ dấu câu thừa, gộp khoảng trắng: dạng từ khóa lưu vào CMS. */
export function tidyKeyword(value: string) {
  return value.toLowerCase().replace(/[“”"'()[\]{}|•·,;:!?]+/g, " ").replace(/\s+-\s+/g, " ").replace(/\s+/g, " ").trim();
}

const words = (value: string) => new Set(keywordKey(value).split(" ").filter(Boolean));

/** Cụm mục tiêu mà mọi từ của nó đều có trong tên (hoặc tên + mô tả ngắn). Nhiều cụm khớp thì lấy cụm dài nhất, bằng nhau lấy cụm đứng trước. */
export function matchTargetKeyword(text: string, groups: readonly TargetKeywordGroup[] = targetKeywordGroups): { keyword: string; group: TargetKeywordGroup } | null {
  const have = words(text);
  let best: { keyword: string; group: TargetKeywordGroup; size: number } | null = null;
  for (const group of groups) {
    for (const keyword of group.keywords) {
      const need = [...words(keyword)];
      if (need.every(word => have.has(word)) && (!best || need.length > best.size)) best = { keyword, group, size: need.length };
    }
  }
  return best ? { keyword: best.keyword, group: best.group } : null;
}

/** Tên thiết bị thành từ khóa: bỏ chữ "model", phần quy cách đóng gói ("x 2000pcs/cuộn") và dấu câu; giữ hãng và mã máy. */
export function productNameKeyword(name: string) {
  return tidyKeyword(name
    .replace(/\bmodel\s*:?\s*/gi, " ")
    .replace(/\s+x\s+\d+\s*(pcs|cái|tờ|cuộn)?\/?\S*$/i, "")
    .replace(/(\w)\s+-\s+(\d)/g, "$1-$2"))
    .slice(0, 80).trim();
}

export type KeywordSuggestionInput = { kind: "equipment" | "software" | "solution"; name: string; summary?: string | null; groupName?: string | null };
/** Căn cứ của đề xuất: tên + model thiết bị, khớp cụm mục tiêu, hoặc chỉ theo tên. `cluster`: cụm mục tiêu liên quan (cụm chung của nhóm thiết bị, hoặc cụm khớp). */
export type KeywordSuggestionBasis = "model" | "target" | "name";
export type KeywordSuggestion = { keyword: string; reason: string; basis: KeywordSuggestionBasis; cluster: string | null };

export function suggestFocusKeyword(input: KeywordSuggestionInput, groups: readonly TargetKeywordGroup[] = targetKeywordGroups): KeywordSuggestion {
  if (input.kind === "equipment") {
    const keyword = productNameKeyword(input.name);
    const generic = matchTargetKeyword(`${input.groupName ?? ""} ${input.name}`, groups);
    return { keyword, basis: "model", cluster: generic?.keyword ?? null, reason: generic ? `Tên và model của thiết bị (khách tìm đúng máy). Cụm chung "${generic.keyword}" để cho trang danh sách thiết bị.` : "Tên và model của thiết bị (khách tìm đúng máy)." };
  }
  const byName = matchTargetKeyword(input.name, groups);
  if (byName) return { keyword: byName.keyword, basis: "target", cluster: byName.keyword, reason: `Khớp từ khóa mục tiêu nhóm ${byName.group.label} theo tên sản phẩm.` };
  return { keyword: tidyKeyword(input.name.replace(/\biorder( ev)?\b/gi, " ")).slice(0, 80), basis: "name", cluster: null, reason: "Theo tên sản phẩm (không khớp cụm mục tiêu nào)." };
}

/** Một trang có thể làm trang đích cho cụm từ khóa (đang hiện trên website). */
export type LandingCandidateInput = { name: string; path: string | null; kind: string };

/** Từ nối bỏ qua khi so cụm với tên trang. Chỉ "và": từ nối khác bỏ dấu trùng từ có nghĩa ("của"/"cửa", "cho"/"chợ", "thẻ"). */
const fillerWords = new Set(["va"]);

/**
 * Các từ (bỏ dấu, theo thứ tự) của một chuỗi, bỏ từ nối và hai cặp chung của mọi cụm "phần mềm", "quản lý".
 * Bỏ theo cặp chứ không theo từ lẻ: bỏ dấu thì "quán" (quán ăn) cũng thành "quan", bỏ lẻ "quan" sẽ làm mất nghĩa của cụm.
 */
function landingWords(value: string) {
  const list = keywordKey(value).split(" ").filter(word => word && !fillerWords.has(word));
  const result: string[] = [];
  for (let index = 0; index < list.length; index++) {
    const pair = `${list[index]} ${list[index + 1]}`;
    if (pair === "phan mem" || pair === "quan ly") { index++; continue; }
    result.push(list[index]);
  }
  return result;
}

/**
 * Điểm phù hợp của một trang với cụm từ khóa: tỉ lệ từ của cụm có trong tên + đường dẫn, cộng thưởng nhỏ cho trang danh sách/sản phẩm
 * (trang đích của cụm chung nên là trang tổng, không phải một bài tin). 0 = không chung từ nào đáng kể.
 * Đủ điểm (1) chỉ khi cả cụm đứng liền nhau đúng thứ tự trong tên/đường dẫn; đủ từ mà rời rạc ("hàng … cửa") chỉ được 0,7.
 */
export function landingScore(keyword: string, candidate: LandingCandidateInput) {
  const need = landingWords(keyword);
  if (!need.length) return 0;
  const haveList = landingWords(`${candidate.name} ${(candidate.path ?? "").replace(/[/-]+/g, " ")}`);
  const have = new Set(haveList);
  const hit = need.filter(word => have.has(word)).length;
  if (!hit) return 0;
  const phrase = ` ${haveList.join(" ")} `.includes(` ${need.join(" ")} `);
  const ratio = hit === need.length && !phrase ? 0.7 : hit / need.length;
  const bonus = isLandingKind(candidate.kind) ? 0.15 : 0;
  return ratio + bonus;
}

/** Loại trang hợp làm trang đích cho cụm chung (trang, phần mềm, giải pháp); bài tin, hướng dẫn, thiết bị chỉ để gợi ý. */
export function isLandingKind(kind: string) {
  return kind === "page" || kind === "software" || kind === "solution";
}
