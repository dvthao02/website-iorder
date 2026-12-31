"use client";

import { Copy } from "lucide-react";

import { LandingSection } from "./landing-section";
import { AdminButton } from "./ui/admin-button";
import { useAdminToast } from "./ui/admin-feedback";

/** Đoạn mã mẫu để biểu mẫu trên landing gửi khách về CMS › Khách hàng tiềm năng (cùng tên miền nên không cần khóa hay CORS). */
export const landingLeadSnippet = (name: string) => `<form id="lead-form">
  <input name="name" placeholder="Họ tên" required>
  <input name="phone" type="tel" placeholder="Số điện thoại" required>
  <textarea name="message" placeholder="Nội dung cần tư vấn"></textarea>
  <input name="website" tabindex="-1" autocomplete="off" hidden>
  <button>Gửi</button>
  <p role="status"></p>
</form>
<script>
  const form = document.getElementById("lead-form");
  const status = form.querySelector("[role=status]");
  const token = fetch("/api/v1/leads").then((response) => response.json());
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = form.querySelector("button");
    button.disabled = true;
    try {
      const response = await fetch("/api/v1/leads", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...Object.fromEntries(new FormData(form)), ...(await token), need: ${JSON.stringify(`Liên hệ từ ${name}`).replaceAll("<", "\\u003c")} }),
      });
      const result = await response.json();
      status.textContent = response.ok ? result.message : result.error.message;
      if (response.ok) form.reset();
    } catch {
      status.textContent = "Chưa gửi được. Vui lòng thử lại.";
    }
    button.disabled = false;
  });
</script>`;

export function LandingLeadSnippet({ name }: { name: string }) {
  const { show } = useAdminToast();
  const code = landingLeadSnippet(name);
  async function copy() {
    try { await navigator.clipboard.writeText(code); show("Đã sao chép đoạn mã.", "success"); }
    catch { show("Trình duyệt không cho sao chép. Hãy bôi đen đoạn mã rồi sao chép.", "error"); }
  }
  return <LandingSection description="Đoạn mã biểu mẫu để khách gửi vào thẳng Khách hàng tiềm năng." id="landing-leads" title="Nhận khách liên hệ về CMS">
    <p>Dán đoạn mã này vào trang. Liên hệ gửi về ghi nhu cầu “Liên hệ từ {name}”.</p>
    <pre className="admin-landing-snippet" tabIndex={0}><code>{code}</code></pre>
    <div className="admin-landing-actions"><AdminButton leadingIcon={<Copy aria-hidden="true" size={16} />} onClick={() => void copy()} variant="secondary">Sao chép đoạn mã</AdminButton></div>
  </LandingSection>;
}
