import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

// Đường dẫn cũ: menu website chính nằm ở Giao diện & điều hướng (tab Header: đầu trang, nút tư vấn; tab Footer: menu chân trang).
export default async function MenuPage({ searchParams }: { searchParams: Promise<{ location?: string | string[] }> }) {
  const raw = (await searchParams).location;
  const location = Array.isArray(raw) ? raw[0] : raw;
  if (location === "footer") redirect("/admin/website/navigation?tab=footer#footer-menu");
  redirect(location === "header_cta" ? "/admin/website/navigation?location=header_cta" : "/admin/website/navigation");
}
