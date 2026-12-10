import { equipmentInputSchema, type EquipmentInput } from "@iorder/shared/server/equipment/equipment.contract";

type SpecificationGroups = EquipmentInput["specificationGroups"];
type SpecificationGroup = SpecificationGroups[number];

// Website hiện dòng có nhãn dạng "Thông tin N" như một câu tự do (chỉ phần nội dung, không có tên).
const freeTextLabel = /^Thông tin \d+$/;
const untitledGroup = "Thông số chung";

const hasText = (item: SpecificationGroup["items"][number]) => Boolean(item.label.trim() || item.value.trim());
const isKept = (group: SpecificationGroup) => Boolean(group.title.trim()) || group.items.some(hasText);

/**
 * Đổi thông số đang nhập dở trên form thành dữ liệu lưu được, người nhập không bao giờ bị báo lỗi vì thiếu ô:
 * dòng trống bị bỏ, dòng chỉ điền một ô thành một câu tự do, nhóm chưa đặt tên được đặt tên chung.
 */
export function specificationsForSave(groups: SpecificationGroups): SpecificationGroups {
  return groups.filter(isKept).map((group) => ({
    title: group.title.trim() || untitledGroup,
    items: group.items.filter(hasText).map((item, index) => {
      const label = item.label.trim();
      const value = item.value.trim();
      return label && value ? { label, value } : { label: `Thông tin ${index + 1}`, value: value || label };
    }),
  }));
}

// Chiều ngược lại: câu tự do hiện trên form với ô tên để trống, không lộ nhãn "Thông tin N".
export function specificationsForForm(groups: SpecificationGroups): SpecificationGroups {
  return groups.map((group) => ({ ...group, items: group.items.map((item) => freeTextLabel.test(item.label) ? { ...item, label: "" } : item) }));
}

// Trang xem trước và thông báo lỗi đánh số theo dữ liệu đã bỏ dòng trống; đổi về số của dòng tương ứng trên form.
export function specFieldInForm(groups: SpecificationGroups, field: string): string {
  const match = /^(spec|specGroup):(\d+)(?::(\d+))?$/.exec(field);
  if (!match) return field;
  const groupIndex = groups.flatMap((group, index) => isKept(group) ? [index] : [])[Number(match[2])];
  if (groupIndex === undefined) return field;
  const itemIndex = match[1] === "spec" ? groups[groupIndex].items.flatMap((item, index) => hasText(item) ? [index] : [])[Number(match[3])] : undefined;
  return itemIndex === undefined ? `specGroup:${groupIndex}` : `spec:${groupIndex}:${itemIndex}`;
}

// Bản gửi cho trang xem trước: chưa nhập tên, đường dẫn hay giờ đăng thì vẫn xem được, không đứng hình.
export function equipmentPreviewValues(form: EquipmentInput): EquipmentInput {
  return {
    ...form,
    name: form.name.trim() || "Tên thiết bị",
    slug: equipmentInputSchema.shape.slug.safeParse(form.slug).success ? form.slug : "xem-truoc",
    status: form.status === "scheduled" && !form.scheduledAt ? "draft" : form.status,
    specificationGroups: specificationsForSave(form.specificationGroups),
  };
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
  pageLayout: "Giao diện của một phần chưa hợp lệ. Kiểm tra mục Bố cục khối ở tab Bố cục trang.",
};

/**
 * Lỗi đầu tiên khiến Backend từ chối lưu, nói rõ ô nào. `field` là mã `data-field` của ô trên form thông tin thiết bị (nếu có)
 * để đưa con trỏ tới đúng chỗ. Kiểm tra bằng đúng schema Backend dùng; thông số truyền vào là bản đã qua `specificationsForSave`.
 */
export function equipmentSaveProblem(values: EquipmentInput): { message: string; field?: string } | null {
  const result = equipmentInputSchema.safeParse(JSON.parse(JSON.stringify(values)));
  if (result.success) return null;
  const [name, index, key, itemIndex] = result.error.issues[0].path.map(String);
  if (name === "specificationGroups") {
    if (index === undefined) return { message: "Thông số kỹ thuật tối đa 50 nhóm." };
    const group = `Thông số kỹ thuật, nhóm ${Number(index) + 1}`;
    if (key === "items" && itemIndex !== undefined) return { message: `${group}, dòng ${Number(itemIndex) + 1}: nội dung quá dài.`, field: `spec:${index}:${itemIndex}` };
    return { message: key === "title" ? `${group}: tên nhóm quá dài.` : `${group}: tối đa 100 dòng thông số.`, field: `specGroup:${index}` };
  }
  if (name === "blocks") return { message: `Thành phần thêm số ${Number(index) + 1} còn thiếu hoặc sai nội dung. Kiểm tra ở tab Bố cục trang.` };
  const field = name === "name" ? "title" : name === "groupId" ? "category" : name;
  return { message: fieldMessages[name] ?? "Dữ liệu thiết bị chưa hợp lệ. Tải lại trang rồi thử lại.", field };
}
