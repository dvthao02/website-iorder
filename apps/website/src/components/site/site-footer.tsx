import Image from "next/image";
import { SiteLink as Link } from "@/components/site/site-link";
import type { CSSProperties, ReactNode } from "react";
import { Clock, Landmark, Mail, MapPin, Phone } from "lucide-react";
import type { NavigationItems } from "@iorder/shared/server/navigation/navigation.contract";
import type { ExternalLinks, FixedExternalLinks } from "@iorder/shared/server/settings/external-links.contract";
import type { FooterConfig } from "@iorder/shared/server/settings/footer-config.contract";
import { getMediaById } from "@/lib/backend";
import { addressLines } from "@/lib/address-lines";
import { getT } from "@/lib/messages";
import { descendantsOf } from "@/lib/navigation-tree";
import { AppleIcon, FacebookIcon, GooglePlayIcon, YouTubeIcon, ZaloIcon } from "./brand-icons";
import { BankCopyButton } from "./bank-copy-button";
import { FooterGroup } from "./footer-group";

type Profile = { companyName: string; legalName: string | null; hotline: string | null; supportEmail: string | null; salesEmail: string | null; address: string | null; workingHours: string | null; logoMediaId: string | null; bankAccounts?: Array<{ bankName: string; accountNumber: string; accountName: string; branch: string | null }> } | null;

const tel = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;
// Địa chỉ mở bằng Google Maps (tìm theo chính chữ địa chỉ trong Cài đặt), không lưu thêm dữ liệu.
const mapUrl = (address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;

// Mạng xã hội: logo đúng màu thương hiệu trong ô vuông viền mảnh.
const socialOrder: Array<[keyof FixedExternalLinks, string, ReactNode]> = [["facebook", "Facebook", <FacebookIcon key="facebook" size={24} />], ["zalo", "Zalo", <ZaloIcon key="zalo" size={24} />], ["youtube", "YouTube", <YouTubeIcon key="youtube" size={24} />]];
// Kho ứng dụng: nút nền đen kiểu huy hiệu (dòng nhỏ + tên kho).
const storeOrder: Array<[keyof FixedExternalLinks, string, string, ReactNode]> = [["appStore", "Download on the", "App Store", <AppleIcon key="apple" size={22} />], ["googlePlay", "GET IT ON", "Google Play", <GooglePlayIcon key="play" size={20} />]];
// Đăng nhập ứng dụng và Đăng ký dùng thử đã có ở header (luôn hiện khi cuộn) nên chân trang không lặp lại.

// Tên pháp lý in hoa (CÔNG TY TNHH …): phần loại hình viết thường cho dễ đọc, tên riêng giữ in hoa và in đậm.
function LegalName({ value }: { value: string }) {
  const match = /^(CÔNG TY (?:TNHH|CỔ PHẦN|CP)(?: [A-ZÀ-Ỹ]+ THÀNH VIÊN)?)\s+(.+)$/u.exec(value);
  if (!match) return <>{value}</>;
  const kind = match[1].toLocaleLowerCase("vi").replace(/^công ty/, "Công ty").replace(/tnhh/, "TNHH");
  return <>{kind} <strong>{match[2]}</strong></>;
}

type ContactItem = { kind: "hotline" | "sales" | "support" | "hours"; icon: ReactNode; label: string; value: string; href: string | null };

// Chân trang ba vùng (cùng khung và token với header):
// 1) vùng chính: cột thông tin công ty (logo, tên pháp lý, mô tả, hotline/email/giờ làm việc và mạng xã hội — từ Cài đặt) rộng hơn,
//    cạnh các cột menu chân trang từ CMS (từ 768px là cột thường, dưới 768px là accordion — footer-group.tsx);
// 2) vùng phụ: địa chỉ từng chi nhánh (Địa chỉ trong Cài đặt, mỗi dòng một nơi, bấm mở bản đồ) và nút tải ứng dụng;
// 3) dải cuối: bản quyền và chứng nhận DMCA.
export async function SiteFooter({ profile, navigation, externalLinks, config, seoDescription }: { profile: Profile; navigation: NavigationItems; externalLinks: ExternalLinks | null; config: FooterConfig; seoDescription: string | null }) {
  const t = await getT();
  const logo = config.showCompanyInfo && profile?.logoMediaId ? await getMediaById(profile.logoMediaId) : null;
  const items = config.showNavigation ? navigation.filter((item) => item.isEnabled) : [];
  const groups = items.filter((item) => item.parentKey === null);
  const socials = config.showSocials ? socialOrder.filter(([key]) => externalLinks?.[key]) : [];
  const otherLinks = config.showSocials ? externalLinks?.others ?? [] : [];
  const stores = config.showAppDownloads ? storeOrder.filter(([key]) => externalLinks?.[key]) : [];
  const emails = [profile?.salesEmail, profile?.supportEmail].filter((email, index, list): email is string => Boolean(email) && list.indexOf(email) === index);
  const contacts: ContactItem[] = config.showContact ? [
    profile?.hotline ? { kind: "hotline" as const, icon: <Phone size={16} />, label: t("footer.hotline"), value: profile.hotline, href: tel(profile.hotline) } : null,
    emails[0] ? { kind: "sales" as const, icon: <Mail size={16} />, label: emails.length > 1 ? t("footer.sales") : t("footer.email"), value: emails[0], href: `mailto:${emails[0]}` } : null,
    emails[1] ? { kind: "support" as const, icon: <Mail size={16} />, label: t("footer.support"), value: emails[1], href: `mailto:${emails[1]}` } : null,
    profile?.workingHours ? { kind: "hours" as const, icon: <Clock size={16} />, label: t("footer.workingHours"), value: profile.workingHours, href: null } : null,
  ].filter((item) => item !== null) : [];
  // Địa chỉ có thể nhiều dòng (mỗi dòng một văn phòng/chi nhánh).
  const branches = config.showAddresses ? addressLines(profile?.address) : [];
  const banks = config.showBankAccounts ? profile?.bankAccounts ?? [] : [];
  const companyName = profile?.companyName ?? "iOrder";
  const legalName = profile?.legalName?.trim() || null;
  const description = config.showDescription ? config.description?.trim() || seoDescription?.trim() || null : null;
  // Mô tả ngắn hay được đặt trùng tên pháp lý (khác nhau chỉ ở hoa/thường): chỉ hiện một dòng.
  const visibleDescription = description?.toLocaleLowerCase("vi") === legalName?.toLocaleLowerCase("vi") ? null : description;
  const showProfile = config.showCompanyInfo || Boolean(visibleDescription) || contacts.length > 0 || socials.length > 0 || otherLinks.length > 0;
  const showBottom = config.showCopyright || config.showDmca;
  if (!showProfile && !groups.length && !branches.length && !banks.length && !stores.length && !showBottom) return null;
  const mainClassName = `site-footer__main${showProfile && !groups.length ? " site-footer__main--profile-only" : ""}${!showProfile ? " site-footer__main--menus-only" : ""}`;

  return <footer className="site-footer">
    <div className="site-footer__frame">
      {showProfile || groups.length ? <div className={mainClassName} style={{ "--footer-columns": Math.max(groups.length, 1) } as CSSProperties}>
        {showProfile ? <section aria-label={t("footer.about", { company: companyName })} className="site-footer__profile">
          {config.showCompanyInfo ? <Link aria-label={t("header.homeLink", { brand: companyName })} className="site-footer__logo" href="/">{logo ? <Image alt={logo.altText ?? companyName} height={96} src={logo.url} width={240} /> : <strong>{companyName}</strong>}</Link> : null}
          {config.showCompanyInfo && legalName ? <p className="site-footer__legal"><LegalName value={legalName} /></p> : null}
          {visibleDescription ? <p className="site-footer__tagline">{visibleDescription}</p> : null}
          {contacts.length ? <ul aria-label={t("footer.contactList", { company: companyName })} className="site-footer__contacts">{contacts.map(({ kind, icon, label, value, href }) => <li data-kind={kind} key={kind}>
            <span aria-hidden="true" className="site-footer__contact-icon">{icon}</span>
            <span className="site-footer__contact-label">{label}</span>
            {href ? <a className="site-footer__contact-value" href={href}>{value}</a> : <span className="site-footer__contact-value">{value}</span>}
          </li>)}</ul> : null}
          {socials.length || otherLinks.length ? <ul aria-label={t("footer.socials")} className="site-footer__socials">{socials.map(([key, label, mark]) => <li key={key}><a aria-label={label} href={externalLinks![key]!} rel="noopener noreferrer" target="_blank" title={label}>{mark}</a></li>)}{otherLinks.map((link) => <li key={`${link.label}-${link.url}`}><a className="site-footer__social-text" href={link.url} rel="noopener noreferrer" target="_blank">{link.label}</a></li>)}</ul> : null}
        </section> : null}
        {groups.map((group) => {
          const heading = group.url && group.url !== "#"
            ? <Link className="site-footer__heading" href={group.url} rel={group.target === "_blank" ? "noopener noreferrer" : undefined} target={group.target}>{group.label}</Link>
            : <p className="site-footer__heading">{group.label}</p>;
          return <nav aria-label={group.label} className="site-footer__column" key={group.key}>
            <FooterGroup heading={heading} label={group.label}>
              <ul>{descendantsOf(items, group.key).map((item) => <li key={item.key}><Link href={item.url} rel={item.target === "_blank" ? "noopener noreferrer" : undefined} target={item.target}>{item.label}</Link></li>)}</ul>
            </FooterGroup>
          </nav>;
        })}
      </div> : null}

      {branches.length || banks.length || stores.length ? <div className="site-footer__sub">
        {branches.map(({ branch, street }) => <section className="site-footer__sub-column" key={`${branch ?? ""}${street}`}>
          <h3 className="site-footer__sub-title">{branch ?? t("footer.addresses")}</h3>
          <a className="site-footer__address" href={mapUrl(street)} rel="noopener noreferrer" target="_blank" title={t("footer.openMap")}><MapPin aria-hidden="true" size={16} /><span>{street}</span></a>
        </section>)}
        {banks.map((account, index) => <section aria-label={`${t("footer.bankAccounts")} ${account.bankName}`} className="site-footer__sub-column site-footer__bank" key={`${account.bankName}-${account.accountNumber}-${index}`}>
          <h3 className="site-footer__sub-title">{account.bankName}</h3>
          <p className="site-footer__bank-number"><Landmark aria-hidden="true" size={16} /><span>{account.accountNumber}</span><BankCopyButton value={account.accountNumber} /></p>
          <p className="site-footer__bank-holder">{account.accountName}{account.branch ? <> · {account.branch}</> : null}</p>
        </section>)}
        {stores.length ? <section className="site-footer__sub-column">
          <h3 className="site-footer__sub-title">{t("footer.downloadApp")}</h3>
          <ul aria-label={t("footer.apps")} className="site-footer__stores">{stores.map(([key, caption, name, mark]) => <li key={key}><a aria-label={`${caption} ${name}`} href={externalLinks![key]!} rel="noopener noreferrer" target="_blank">{mark}<span><small>{caption}</small>{name}</span></a></li>)}</ul>
        </section> : null}
      </div> : null}

      {showBottom ? <div className="site-footer__bottom">
        {config.showCopyright ? <p className="site-footer__copyright" data-testid="site-footer-copyright">© {new Date().getFullYear()} {config.copyrightName}{config.developerName ? <> · {t("footer.developedBy")} {config.developerUrl ? <a className="site-footer__developer" href={config.developerUrl} rel="noopener noreferrer" target="_blank">{config.developerName}</a> : <span>{config.developerName}</span>}</> : null}</p> : null}
        {config.showDmca ? <p className="site-footer__certification">{t("footer.copyrightProtectedBy")} {config.dmcaUrl ? <a className="site-footer__dmca" href={config.dmcaUrl} rel="noopener noreferrer" target="_blank" title={t("footer.dmcaTitle")}>{config.dmcaLabel}</a> : <span>{config.dmcaLabel}</span>}</p> : null}
      </div> : null}
    </div>
  </footer>;
}
