import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

// Mã dùng được đã được proxy (lib/smart-qr-proxy.ts) chuyển hướng; tới đây nghĩa là không mở được: trả 404 kèm lý do ở not-found.tsx.
export default function SmartQrPage(): never {
  notFound();
}
