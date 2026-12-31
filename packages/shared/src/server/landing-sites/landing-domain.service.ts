import { Resolver } from "node:dns/promises";
import https from "node:https";

import { guardedLookup } from "../shared/remote-file";
import { getLandingSite, LandingSiteError, saveLandingDomainCheck } from "./landing-sites.service";
import { landingMarker, landingMarkerPath, landingTunnelService, type LandingDomainCheck } from "./landing-sites.contract";

// Kiểm tra tên miền của landing: nameserver và bản ghi DNS đang có, rồi gọi thử https://<tên miền>/.well-known/iorder-landing xem có đúng máy chủ này trả lời không.
// Bước gọi thử mới là bằng chứng cuối cùng: khách đi qua Cloudflare Tunnel nên địa chỉ IP không nói lên đã vào đúng máy chủ hay chưa.

const missingCodes = new Set(["ENOTFOUND", "ENODATA"]);

async function lookup(read: () => Promise<string[]>): Promise<string[]> {
  try { return (await read()).sort(); }
  catch (error) { if (missingCodes.has(String((error as NodeJS.ErrnoException).code))) return []; throw error; }
}
const addressesOf = async (resolver: Resolver, host: string) => [...await lookup(() => resolver.resolve4(host)), ...await lookup(() => resolver.resolve6(host))];

const httpsProblems: Record<string, string> = {
  ENOTFOUND: "Tên miền chưa có bản ghi DNS.", ECONNREFUSED: "Máy chủ từ chối kết nối https (cổng 443 chưa mở).", ETIMEDOUT: "Máy chủ không trả lời qua https.", ECONNRESET: "Máy chủ ngắt kết nối https.",
  CERT_HAS_EXPIRED: "Chứng chỉ SSL đã hết hạn.", ERR_TLS_CERT_ALTNAME_INVALID: "Chứng chỉ SSL chưa có tên miền này. Chờ Cloudflare cấp xong rồi kiểm tra lại.", DEPTH_ZERO_SELF_SIGNED_CERT: "Chứng chỉ SSL tự ký, trình duyệt sẽ báo lỗi.", UNABLE_TO_VERIFY_LEAF_SIGNATURE: "Chứng chỉ SSL thiếu chứng chỉ trung gian.",
};
/** Bắt tay TLS bị từ chối (EPROTO hoặc ERR_SSL_… tùy bản Node): Cloudflare đã nhận tên miền nhưng chưa có chứng chỉ để trả. */
const httpsProblem = (code = "") => httpsProblems[code] ?? (code === "EPROTO" || code.startsWith("ERR_SSL_") ? "Tên miền chưa có chứng chỉ SSL. Cloudflare thường cấp trong 15 phút đến 24 giờ." : "Chưa kết nối được tới tên miền qua https.");

function requestMarker(domain: string, siteId: string): Promise<LandingDomainCheck["https"]> {
  return new Promise((resolve) => {
    const request = https.get({ host: domain, path: landingMarkerPath, agent: false, lookup: guardedLookup as never, timeout: 8_000, headers: { "User-Agent": "iOrder-CMS/1.0", Accept: "text/plain" } }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk: string) => { body += chunk; if (body.length > 4_096) response.destroy(); });
      response.on("close", () => {
        if (response.statusCode === 200 && body.trim() === landingMarker(siteId)) return resolve({ ok: true, message: "Tên miền đã mở đúng landing page này qua https." });
        resolve({ ok: false, message: `Tên miền mở được (mã ${response.statusCode ?? "?"}) nhưng chưa vào landing page này. Kiểm tra route ở Cloudflare Tunnel: Service URL là ${landingTunnelService}, HTTP Host Header để trống.` });
      });
    });
    request.on("timeout", () => request.destroy(Object.assign(new Error("timeout"), { code: "ETIMEDOUT" })));
    request.on("error", (error: NodeJS.ErrnoException) => resolve({ ok: false, message: httpsProblem(error.code) }));
  });
}

export async function checkLandingDomain(id: string): Promise<LandingDomainCheck> {
  const site = await getLandingSite(id);
  const { domain } = site;
  if (!domain) throw new LandingSiteError("Hãy nhập và lưu tên miền trước khi kiểm tra.");
  const resolver = new Resolver({ timeout: 2_500, tries: 2 });
  try {
    const [nameservers, apex, www] = await Promise.all([lookup(() => resolver.resolveNs(domain)), addressesOf(resolver, domain), addressesOf(resolver, `www.${domain}`)]);
    const secure = apex.length ? await requestMarker(domain, id) : { ok: false, message: "Chưa kiểm tra được vì tên miền chưa có bản ghi DNS." };
    const check: LandingDomainCheck = { checkedAt: new Date().toISOString(), ok: secure.ok, nameservers, records: [{ host: domain, addresses: apex }, { host: `www.${domain}`, addresses: www }], https: secure };
    await saveLandingDomainCheck(id, domain, check);
    return check;
  } catch (error) {
    // Máy chủ DNS không trả lời (mạng chặn, quá giờ) khác với "chưa có bản ghi": giữ nguyên trạng thái cũ và báo thử lại.
    if (error instanceof LandingSiteError || !(error as NodeJS.ErrnoException).code) throw error;
    throw new LandingSiteError("Máy chủ chưa tra được DNS lúc này. Vui lòng thử lại sau ít phút.");
  }
}
