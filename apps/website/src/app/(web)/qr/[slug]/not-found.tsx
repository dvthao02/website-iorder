import { headers } from "next/headers";

import { SiteHeader } from "@/components/site/site-header";
import { SiteStatusMessage } from "@/components/site/site-status-message";
import { getT } from "@/lib/messages";
import { smartQrStateHeader } from "@/lib/smart-qr-proxy";

const texts = {
  not_found: { title: "qr.notFound.title", description: "qr.notFound.description" },
  disabled: { title: "qr.disabled.title", description: "qr.disabled.description" },
  unconfigured: { title: "qr.unconfigured.title", description: "qr.unconfigured.description" },
} as const;

export default async function SmartQrNotFound() {
  const [t, requestHeaders] = await Promise.all([getT(), headers()]);
  const state = requestHeaders.get(smartQrStateHeader);
  const text = texts[state === "disabled" || state === "unconfigured" ? state : "not_found"];
  return <><SiteHeader /><SiteStatusMessage description={t(text.description)} eyebrow={t("qr.eyebrow")} title={t(text.title)} /></>;
}
