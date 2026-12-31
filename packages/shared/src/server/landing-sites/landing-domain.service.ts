import { Resolver } from "node:dns/promises";
import https from "node:https";

import { getPublishingConfig } from "../settings/publishing.service";
import { guardedLookup } from "../shared/remote-file";
import { getLandingSite, LandingSiteError, saveLandingDomainCheck } from "./landing-sites.service";
import { landingMarker, landingMarkerPath, type LandingDomainCheck } from "./landing-sites.contract";

// Kiểm tra tên miền của landing: bản ghi DNS trỏ về đâu, rồi gọi thử https://<tên miền>/.well-known/iorder-landing xem có đúng máy chủ này trả lời không.
// Bước gọi thử mới là bằng chứng cuối cùng (có thể đi qua Cloudflare hay proxy khác nên địa chỉ IP không trùng vẫn đúng).

type Target = LandingDomainCheck["target"];
const missingCodes = new Set(["ENOTFOUND", "ENODATA"]);

async function lookup(read: () => Promise<string[]>): Promise<string[]> {
  try { return (await read()).sort(); }
  catch (error) { if (missingCodes.has(String((error as NodeJS.ErrnoException).code))) return []; throw error; }
}
const addressesOf = async (resolver: Resolver, host: string) => [...await lookup(() => resolver.resolve4(host)), ...await lookup(() => resolver.resolve6(host))];

/** Địa chỉ mà website iOrder đang dùng: landing trỏ về cùng nơi này. */
async function websiteTarget(resolver: Resolver): Promise<Target> {
  let host: string | null = null;
  try { const { siteUrl } = await getPublishingConfig(); host = siteUrl ? new URL(siteUrl).hostname : null; } catch { /* địa chỉ website chưa cấu hình đúng */ }
  if (!host?.includes(".")) return { host: null, addresses: [] };
  try { return { host, addresses: await addressesOf(resolver, host) }; } catch { return { host, addresses: [] }; }
}
const newResolver = () => new Resolver({ timeout: 2_500, tries: 2 });
export const getLandingTarget = () => websiteTarget(newResolver());

const httpsProblems: Record<string, string> = {
  ENOTFOUND: "Tên miền chưa có bản ghi DNS.", ECONNREFUSED: "Máy chủ từ chối kết nối https (cổng 443 chưa mở).", ETIMEDOUT: "Máy chủ không trả lời qua https.", ECONNRESET: "Máy chủ ngắt kết nối https.",
  CERT_HAS_EXPIRED: "Chứng chỉ SSL đã hết hạn.", ERR_TLS_CERT_ALTNAME_INVALID: "Chứng chỉ SSL chưa có tên miền này. Hãy cấp SSL cho tên miền trên máy chủ.", DEPTH_ZERO_SELF_SIGNED_CERT: "Chứng chỉ SSL tự ký, trình duyệt sẽ báo lỗi.", UNABLE_TO_VERIFY_LEAF_SIGNATURE: "Chứng chỉ SSL thiếu chứng chỉ trung gian.",
};

function requestMarker(domain: string, siteId: string): Promise<LandingDomainCheck["https"]> {
  return new Promise((resolve) => {
    const request = https.get({ host: domain, path: landingMarkerPath, agent: false, lookup: guardedLookup as never, timeout: 8_000, headers: { "User-Agent": "iOrder-CMS/1.0", Accept: "text/plain" } }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk: string) => { body += chunk; if (body.length > 4_096) response.destroy(); });
      response.on("close", () => {
        if (response.statusCode === 200 && body.trim() === landingMarker(siteId)) return resolve({ ok: true, message: "Tên miền đã mở đúng landing page này qua https." });
        resolve({ ok: false, message: `Tên miền mở được (mã ${response.statusCode ?? "?"}) nhưng không phải máy chủ website iOrder trả lời. Kiểm tra cấu hình máy chủ web/proxy: phải chuyển tiếp nguyên tên miền (Host) về website.` });
      });
    });
    request.on("timeout", () => request.destroy(Object.assign(new Error("timeout"), { code: "ETIMEDOUT" })));
    request.on("error", (error: NodeJS.ErrnoException) => resolve({ ok: false, message: httpsProblems[error.code ?? ""] ?? "Chưa kết nối được tới tên miền qua https." }));
  });
}

export async function checkLandingDomain(id: string): Promise<LandingDomainCheck> {
  const site = await getLandingSite(id);
  const { domain } = site;
  if (!domain) throw new LandingSiteError("Hãy nhập và lưu tên miền trước khi kiểm tra.");
  const resolver = newResolver();
  try {
    const [target, nameservers, apex, www] = await Promise.all([websiteTarget(resolver), lookup(() => resolver.resolveNs(domain)), addressesOf(resolver, domain), addressesOf(resolver, `www.${domain}`)]);
    const record = (host: string, addresses: string[]) => ({ host, addresses, matches: addresses.length > 0 && addresses.every((address) => target.addresses.includes(address)) });
    const secure = apex.length ? await requestMarker(domain, id) : { ok: false, message: "Chưa kiểm tra được vì tên miền chưa có bản ghi DNS." };
    const check: LandingDomainCheck = { checkedAt: new Date().toISOString(), ok: secure.ok, nameservers, records: [record(domain, apex), record(`www.${domain}`, www)], target, https: secure };
    await saveLandingDomainCheck(id, domain, check);
    return check;
  } catch (error) {
    // Máy chủ DNS không trả lời (mạng chặn, quá giờ) khác với "chưa có bản ghi": giữ nguyên trạng thái cũ và báo thử lại.
    if (error instanceof LandingSiteError || !(error as NodeJS.ErrnoException).code) throw error;
    throw new LandingSiteError("Máy chủ chưa tra được DNS lúc này. Vui lòng thử lại sau ít phút.");
  }
}
