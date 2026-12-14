import { redirect } from "next/navigation";

// Đường dẫn cũ của màn iOrder EV: chuyển sang màn chung của website nhánh (giữ ?tab=, ?location=).
export default async function LegacyEvSitePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = new URLSearchParams(Object.entries(await searchParams).flatMap(([key, value]) => value === undefined ? [] : (Array.isArray(value) ? value : [value]).map((entry) => [key, entry])));
  redirect(`/admin/branch-sites/ev${query.size ? `?${query}` : ""}`);
}
