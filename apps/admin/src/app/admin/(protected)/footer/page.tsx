import { redirect } from "next/navigation";

// Đường dẫn cũ: chân trang website chính nằm ở Giao diện & điều hướng › tab Footer.
export default function FooterSettingsPage() {
  redirect("/admin/website/navigation?tab=footer");
}
