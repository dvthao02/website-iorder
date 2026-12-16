"use client";

import Link from "next/link";
import Script from "next/script";
import { useEffect, useState, useSyncExternalStore } from "react";
import { classifyLinkClick, isGaMeasurementId, trackEvent } from "@/lib/analytics-events";
import { useT } from "./messages-provider";

/** Lựa chọn của khách về cookie thống kê, lưu trong trình duyệt (không gửi về máy chủ). */
export const analyticsConsentKey = "iorder-analytics-consent";

type ConsentWindow = Window & { gtag?: (...args: unknown[]) => void };

/**
 * Google Analytics 4 theo Consent Mode v2: quảng cáo luôn tắt; thống kê (analytics_storage) mặc định tắt khi `consentRequired`,
 * chỉ bật sau khi khách bấm Đồng ý (lưu ở trình duyệt). Khi tắt, GA chỉ nhận tín hiệu không cookie, không định danh khách.
 */
export function GoogleAnalytics({ measurementId, consentRequired }: { measurementId: string; consentRequired: boolean }) {
  if (!isGaMeasurementId(measurementId)) return null;
  const init = `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;`
    + `gtag('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'${consentRequired ? "denied" : "granted"}',wait_for_update:500});`
    + `try{var c=localStorage.getItem('${analyticsConsentKey}');if(c==='granted'||c==='denied')gtag('consent','update',{analytics_storage:c});}catch(e){}`
    + `gtag('js',new Date());gtag('config','${measurementId}');`;
  return <>
    <Script id="ga4-init" strategy="afterInteractive">{init}</Script>
    <Script src={`https://www.googletagmanager.com/gtag/js?id=${measurementId}`} strategy="afterInteractive" />
  </>;
}

/** Bắt mọi cú bấm liên kết chuyển đổi (gọi điện, email, Zalo, Messenger, trang Liên hệ, bảng giá, đăng ký dùng thử) ở một chỗ. */
export function AnalyticsEvents({ trialUrl }: { trialUrl: string | null }) {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
      const href = anchor?.getAttribute("href");
      if (!href) return;
      const hit = classifyLinkClick(href, window.location.origin, trialUrl);
      if (hit) trackEvent(hit.name, hit.params);
    };
    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, [trialUrl]);
  return null;
}

const noSubscribe = () => () => undefined;
// Trình duyệt chặn lưu trữ: coi như đã trả lời để không hỏi mãi, giữ mặc định tắt.
const readConsentAnswered = () => { try { return Boolean(localStorage.getItem(analyticsConsentKey)); } catch { return true; } };

/** Thanh hỏi ý khách về cookie thống kê. Chỉ hiện khi đã bật GA4 và cấu hình đòi hỏi đồng ý; đã chọn thì không hỏi lại. */
export function AnalyticsConsent({ privacyHref }: { privacyHref: string }) {
  const t = useT();
  const [answered, setAnswered] = useState(false);
  // Máy chủ coi như đã trả lời (không vẽ thanh) để HTML ban đầu không nháy; trình duyệt đọc localStorage.
  const stored = useSyncExternalStore(noSubscribe, readConsentAnswered, () => true);
  if (answered || stored) return null;
  const choose = (value: "granted" | "denied") => {
    try { localStorage.setItem(analyticsConsentKey, value); } catch { /* bỏ qua */ }
    (window as ConsentWindow).gtag?.("consent", "update", { analytics_storage: value });
    setAnswered(true);
  };
  return <div aria-label={t("consent.title")} className="analytics-consent" role="region">
    <p className="analytics-consent__text">{t("consent.message")} <Link className="analytics-consent__link" href={privacyHref}>{t("consent.privacy")}</Link></p>
    <div className="analytics-consent__actions">
      <button className="analytics-consent__button" onClick={() => choose("denied")} type="button">{t("consent.decline")}</button>
      <button className="analytics-consent__button analytics-consent__button--primary" onClick={() => choose("granted")} type="button">{t("consent.accept")}</button>
    </div>
  </div>;
}
