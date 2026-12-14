import { redirect } from "next/navigation";

// Đường dẫn cũ: Chuyển hướng URL nằm ở Giao diện & điều hướng › tab Chuyển hướng URL.
export default function RedirectsAdminPage() {
  redirect("/admin/website/navigation?tab=redirects");
}
