/**
 * Trang đăng nhập của ứng dụng iOrder nằm ở app.iorder.vn, không thuộc website này.
 * Địa chỉ /login và /dang-nhap trên website (kết quả Google cũ, liên kết cũ) chuyển 301 sang đó để Google dần đổi kết quả sang trang app.
 * Đổi địa chỉ đích bằng biến môi trường APP_LOGIN_URL (chỉ nhận http/https); không đặt hoặc đặt sai thì dùng địa chỉ mặc định.
 */
export const defaultAppLoginUrl = "https://app.iorder.vn/login";

const appLoginPaths = /^\/(login|dang-nhap)\/?$/i;

function configuredAppLoginUrl(configured: string | undefined) {
  const value = configured?.trim();
  if (!value) return defaultAppLoginUrl;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : defaultAppLoginUrl;
  } catch {
    return defaultAppLoginUrl;
  }
}

/** Trả về địa chỉ đăng nhập của app nếu `pathname` là đường dẫn đăng nhập cũ của website, ngược lại trả về null. */
export function appLoginRedirect(pathname: string, configured: string | undefined = process.env.APP_LOGIN_URL): string | null {
  return appLoginPaths.test(pathname) ? configuredAppLoginUrl(configured) : null;
}
