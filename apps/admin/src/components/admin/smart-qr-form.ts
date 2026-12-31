import { defaultSmartQrStyle, smartQrStyleSchema, type SmartQr, type SmartQrStyle } from "@iorder/shared/server/smart-qr/smart-qr.contract";

// Dữ liệu trên biểu mẫu Smart QR: ô số và ô màu giữ nguyên chữ đang gõ, chỉ đổi thành số khi xem trước hoặc lưu.

export type SmartQrForm = {
  name: string; slug: string; androidUrl: string; iosUrl: string; defaultUrl: string; isEnabled: boolean; logoMediaId: string | null;
  size: string; margin: string; foreground: string; background: string;
};

export function smartQrFormOf(code: SmartQr | undefined, defaultUrl = ""): SmartQrForm {
  const style = code?.style ?? defaultSmartQrStyle;
  return {
    name: code?.name ?? "", slug: code?.slug ?? "", androidUrl: code?.androidUrl ?? "", iosUrl: code?.iosUrl ?? "", defaultUrl: code?.defaultUrl ?? defaultUrl,
    isEnabled: code?.isEnabled ?? true, logoMediaId: code?.logoMediaId ?? null,
    size: String(style.size), margin: String(style.margin), foreground: style.foreground, background: style.background,
  };
}

// Ô trống phải là lỗi chứ không phải số 0.
const numberOf = (text: string) => text.trim() ? Number(text) : Number.NaN;
export const styleValues = (form: SmartQrForm) => ({ size: numberOf(form.size), margin: numberOf(form.margin), foreground: form.foreground, background: form.background });

/** Phần gửi lên máy chủ, chưa kiểm tra; slug chỉ gửi khi tạo mới. */
export const formValues = (form: SmartQrForm) => ({
  name: form.name, androidUrl: form.androidUrl, iosUrl: form.iosUrl, defaultUrl: form.defaultUrl, isEnabled: form.isEnabled, logoMediaId: form.logoMediaId, style: styleValues(form),
});

/** Kiểu dùng cho bản xem trước: ô đang gõ dở thì tạm lấy giá trị mặc định của riêng ô đó để hình không biến mất. */
export function previewStyle(form: SmartQrForm): SmartQrStyle {
  const values = styleValues(form);
  const pick = <Key extends keyof SmartQrStyle>(key: Key): SmartQrStyle[Key] => {
    const parsed = smartQrStyleSchema.shape[key].safeParse(values[key]);
    return (parsed.success ? parsed.data : defaultSmartQrStyle[key]) as SmartQrStyle[Key];
  };
  return { size: pick("size"), margin: pick("margin"), foreground: pick("foreground"), background: pick("background") };
}
