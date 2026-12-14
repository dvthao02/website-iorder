import { redirect } from "next/navigation";

// Đường dẫn cũ của SEO iOrder EV.
export default function LegacyEvSeoPage() {
  redirect("/admin/branch-sites/ev/seo");
}
