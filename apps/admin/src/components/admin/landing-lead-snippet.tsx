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
<script type="module">
  // Gửi khách về CMS iOrder. GIỮ ĐÚNG THỨ TỰ: xin mã ngay khi mở trang, chờ mã đủ 2,3 giây rồi mới gửi.
  // Máy chủ từ chối mã vừa cấp chưa đủ 2 giây hoặc đã quá 3 giờ, nên đừng chuyển việc xin mã sang lúc bấm Gửi.
  const api = "/api/v1/leads";
  const form = document.getElementById("lead-form");
  const status = form.querySelector("[role=status]");
  let session;
  const renew = () => session = fetch(api, { cache: "no-store" }).then((response) => response.json()).then(({ token }) => ({ token, at: Date.now() })).catch(() => null);
  renew();

  async function send(fields) {
    const current = await session ?? await renew();
    if (!current) throw new Error("Chưa xin được mã.");
    await new Promise((resolve) => setTimeout(resolve, 2300 - (Date.now() - current.at)));
    const response = await fetch(api, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...fields, token: current.token, need: ${JSON.stringify(`Liên hệ từ ${name}`).replaceAll("<", "\\u003c")} }),
    });
    return { ok: response.ok, result: await response.json() };
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = form.querySelector("button");
    const fields = Object.fromEntries(new FormData(form));
    button.disabled = true;
    status.textContent = "Đang gửi…";
    try {
      let { ok, result } = await send(fields);
      // Mã hết hạn hoặc quá mới: xin mã khác rồi gửi lại đúng một lần.
      if (["LEAD_TOO_FAST", "LEAD_TOKEN_INVALID"].includes(result.error?.code)) {
        renew();
        ({ ok, result } = await send(fields));
      }
      status.textContent = ok ? result.message : result.error.message;
      if (ok) form.reset();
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
    <p>Dán đoạn mã này vào trang, hoặc đưa cho AI làm mẫu và dặn giữ nguyên thứ tự gửi. Liên hệ gửi về ghi nhu cầu “Liên hệ từ {name}”.</p>
    <pre className="admin-landing-snippet" tabIndex={0}><code>{code}</code></pre>
    <div className="admin-landing-actions"><AdminButton leadingIcon={<Copy aria-hidden="true" size={16} />} onClick={() => void copy()} variant="secondary">Sao chép đoạn mã</AdminButton></div>
  </LandingSection>;
}
