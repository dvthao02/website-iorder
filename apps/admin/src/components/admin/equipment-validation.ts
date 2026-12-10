import { equipmentInputSchema, type EquipmentInput } from "@iorder/shared/server/equipment/equipment.contract";

type SpecificationGroups = EquipmentInput["specificationGroups"];

// Dòng thông số bỏ trống cả hai ô (bấm "Thêm" rồi không nhập) thì bỏ khi lưu, kể cả nhóm chưa đặt tên và không còn dòng nào.
export function dropBlankSpecifications(groups: SpecificationGroups): SpecificationGroups {
  return groups
    .map((group) => ({ ...group, items: group.items.filter((item) => item.label.trim() || item.value.trim()) }))
    .filter((group) => group.title.trim() || group.items.length);
}

const fieldMessages: Record<string, string> = {
  groupId: "Chọn nhóm thiết bị.",
  name: "Nhập tên thiết bị (tối đa 220 ký tự).",
  slug: "Đường dẫn chỉ gồm chữ thường không dấu, số và dấu gạch ngang.",
  modelCode: "Mã model tối đa 80 ký tự.",
  brand: "Thương hiệu tối đa 80 ký tự.",
  priceVnd: "Giá bán phải là số nguyên từ 0 trở lên.",
  warrantyMonths: "Bảo hành từ 0 đến 1200 tháng.",
  summary: "Mô tả ngắn quá dài.",
  scheduledAt: "Chọn thời điểm đăng cho thiết bị hẹn giờ.",
  sortOrder: "Thứ tự trong danh sách từ 0 đến 10000.",
  seoTitle: "Tiêu đề Google tối đa 70 ký tự (mục Google & chia sẻ mạng xã hội).",
  seoDescription: "Mô tả Google tối đa 180 ký tự (mục Google & chia sẻ mạng xã hội).",
  seo: "Kiểm tra lại mục Google & chia sẻ mạng xã hội.",
  canonicalUrl: "Địa chỉ chính thức phải là một địa chỉ web đầy đủ, bắt đầu bằng https://.",
  pageLayout: "Giao diện của một phần chưa hợp lệ. Kiểm tra tab Bố cục khối trong Bố cục & xem trước.",
};

/**
 * Lỗi đầu tiên khiến Backend từ chối lưu, nói rõ ô nào. `field` là mã `data-field` của ô trên form thông tin thiết bị (nếu có)
 * để đưa con trỏ tới đúng chỗ. Kiểm tra bằng đúng schema Backend dùng.
 */
export function equipmentSaveProblem(values: EquipmentInput): { message: string; field?: string } | null {
  const result = equipmentInputSchema.safeParse(JSON.parse(JSON.stringify(values)));
  if (result.success) return null;
  const [name, index, key, itemIndex, itemKey] = result.error.issues[0].path.map(String);
  if (name === "specificationGroups") {
    if (index === undefined) return { message: "Thông số kỹ thuật tối đa 50 nhóm." };
    const group = `Thông số kỹ thuật, nhóm ${Number(index) + 1}`;
    if (key === "items" && itemIndex !== undefined) return { message: `${group}, dòng ${Number(itemIndex) + 1}: ${itemKey === "label" ? "ô Tên thông số" : "ô Giá trị"} đang trống hoặc quá dài.`, field: `spec:${index}:${itemIndex}` };
    return { message: key === "title" ? `${group}: tên nhóm đang trống hoặc quá dài.` : `${group}: tối đa 100 dòng thông số.`, field: `specGroup:${index}` };
  }
  if (name === "blocks") return { message: `Thành phần thêm số ${Number(index) + 1} còn thiếu hoặc sai nội dung. Kiểm tra trong Bố cục & xem trước.` };
  const field = name === "name" ? "title" : name === "groupId" ? "category" : name;
  return { message: fieldMessages[name] ?? "Dữ liệu thiết bị chưa hợp lệ. Tải lại trang rồi thử lại.", field };
}
