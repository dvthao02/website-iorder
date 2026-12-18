import { z } from "zod";

import { keywordKey, tidyKeyword, type TargetKeywordGroup } from "./seo-keywords";

// Danh sách cụm từ khóa mục tiêu người vận hành sửa được (CMS › Từ khóa SEO › Trang đích). Dùng chung cho Backend (kiểm khi ghi) và CMS (kiểm trước khi gửi).

export const targetKeywordMaxLength = 80;
export const targetGroupLabelMaxLength = 60;
export const targetKeywordsPerGroupMax = 60;
export const targetGroupsMax = 20;

const keywordSchema = z.string().trim().min(2, "Cụm từ khóa cần ít nhất 2 ký tự.").max(targetKeywordMaxLength, `Cụm từ khóa tối đa ${targetKeywordMaxLength} ký tự.`);

/** Giá trị lưu ở site_settings: các nhóm theo thứ tự hiển thị, mỗi nhóm các cụm theo thứ tự thêm. */
export const targetKeywordGroupsSchema = z.array(z.object({
  id: z.string().regex(/^[a-z0-9-]{1,40}$/),
  label: z.string().trim().min(1).max(targetGroupLabelMaxLength),
  keywords: z.array(keywordSchema).max(targetKeywordsPerGroupMax),
}).strict()).max(targetGroupsMax);

/** Thêm một cụm: vào nhóm có sẵn (`group`) hoặc nhóm mới (`newGroupLabel`, khi `group` là null). */
export const addTargetKeywordRequestSchema = z.object({
  keyword: keywordSchema,
  group: z.string().regex(/^[a-z0-9-]{1,40}$/).nullable(),
  newGroupLabel: z.string().trim().max(targetGroupLabelMaxLength, `Tên nhóm tối đa ${targetGroupLabelMaxLength} ký tự.`).optional(),
  expectedVersion: z.number().int().nonnegative(),
}).strict().refine(value => value.group !== null || Boolean(value.newGroupLabel?.trim()), { message: "Chọn nhóm hoặc nhập tên nhóm mới.", path: ["newGroupLabel"] });
export type AddTargetKeywordRequest = z.infer<typeof addTargetKeywordRequestSchema>;

export class TargetKeywordError extends Error {
  constructor(message: string, readonly code: "DUPLICATE" | "NOT_FOUND" | "LIMIT") { super(message); }
}

/** Mã nhóm từ tên nhóm (bỏ dấu, gạch nối), không trùng mã đã có. */
function groupIdFor(label: string, taken: Set<string>) {
  const base = keywordKey(label).replace(/ /g, "-").slice(0, 34) || "nhom";
  let id = base;
  for (let index = 2; taken.has(id); index++) id = `${base}-${index}`;
  return id;
}

/** Thêm cụm vào danh sách (không ghi gì): chuẩn hóa chữ, chặn trùng (so không dấu) ở mọi nhóm, tạo nhóm mới nếu cần. */
export function withTargetKeyword(groups: readonly TargetKeywordGroup[], request: Pick<AddTargetKeywordRequest, "keyword" | "group" | "newGroupLabel">): TargetKeywordGroup[] {
  const keyword = tidyKeyword(request.keyword);
  if (keyword.length < 2) throw new TargetKeywordError("Cụm từ khóa cần ít nhất 2 ký tự.", "LIMIT");
  const key = keywordKey(keyword);
  const owner = groups.find(group => group.keywords.some(item => keywordKey(item) === key));
  if (owner) throw new TargetKeywordError(`Cụm “${keyword}” đã có trong nhóm ${owner.label}.`, "DUPLICATE");
  if (request.group !== null) {
    const target = groups.find(group => group.id === request.group);
    if (!target) throw new TargetKeywordError("Nhóm đã chọn không còn trong danh sách. Tải lại trang rồi thử lại.", "NOT_FOUND");
    if (target.keywords.length >= targetKeywordsPerGroupMax) throw new TargetKeywordError(`Nhóm ${target.label} đã đủ ${targetKeywordsPerGroupMax} cụm.`, "LIMIT");
    return groups.map(group => group.id === target.id ? { ...group, keywords: [...group.keywords, keyword] } : group);
  }
  const label = (request.newGroupLabel ?? "").trim();
  const sameLabel = groups.find(group => keywordKey(group.label) === keywordKey(label));
  if (sameLabel) return withTargetKeyword(groups, { keyword, group: sameLabel.id });
  if (groups.length >= targetGroupsMax) throw new TargetKeywordError(`Đã đủ ${targetGroupsMax} nhóm: thêm cụm vào nhóm có sẵn.`, "LIMIT");
  return [...groups, { id: groupIdFor(label, new Set(groups.map(group => group.id))), label, keywords: [keyword] }];
}

/** Bỏ một cụm khỏi danh sách (không ghi gì); nhóm hết cụm thì bỏ luôn nhóm. */
export function withoutTargetKeyword(groups: readonly TargetKeywordGroup[], keyword: string): TargetKeywordGroup[] {
  const key = keywordKey(keyword);
  if (!groups.some(group => group.keywords.some(item => keywordKey(item) === key))) throw new TargetKeywordError(`Cụm “${keyword}” không còn trong danh sách.`, "NOT_FOUND");
  return groups.map(group => ({ ...group, keywords: group.keywords.filter(item => keywordKey(item) !== key) })).filter(group => group.keywords.length);
}
