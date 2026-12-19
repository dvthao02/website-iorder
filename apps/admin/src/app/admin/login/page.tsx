import type { Metadata } from "next";

import { cookies } from "next/headers";
import Image from "next/image";
import { redirect } from "next/navigation";

import { LoginIllustration } from "@/components/admin/login/login-illustration";
import { AdminToastProvider } from "@/components/admin/ui/admin-feedback";
import { administratorSessionCookieName, getCurrentAdministrator } from "@/lib/backend";

import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "Đăng nhập quản trị | iOrder",
  robots: { index: false, follow: false },
};

const thongBaoLoiDangNhap: Record<string, string> = {
  INVALID_CREDENTIALS: "Thông tin đăng nhập quản trị không chính xác.",
  INVALID_INPUT: "Vui lòng nhập tên đăng nhập và mật khẩu hợp lệ.",
  RATE_LIMITED: "Bạn đã thử đăng nhập quá nhiều lần. Vui lòng chờ ít phút rồi thử lại.",
  INTERNAL_ERROR: "Hệ thống đang gặp sự cố. Vui lòng thử lại sau.",
};

export default async function AdministratorLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const cookieStore = await cookies();
  // Đã đăng nhập (phiên còn hạn) mà mở lại /admin/login thì vào thẳng CMS thay vì hiện lại form.
  // Chỉ hỏi Backend khi có cookie phiên; phiên hết hạn hoặc Backend không trả lời thì vẫn hiện form đăng nhập.
  if (cookieStore.get(administratorSessionCookieName)?.value && await getCurrentAdministrator()) redirect("/admin");
  return (
    <AdminToastProvider>
      <main className="login-page">
        <section aria-labelledby="login-title" className="login-card">
          <div className="login-card__brand">
            <Image alt="iOrder" height={47} preload src="/brand/iorder-logo-dark.png" width={141} />
            <LoginIllustration />
          </div>
          <div className="login-card__body">
            <h1 id="login-title">Đăng nhập CMS</h1>
            <LoginForm initialError={error ? thongBaoLoiDangNhap[error] : undefined} />
          </div>
        </section>
      </main>
    </AdminToastProvider>
  );
}
