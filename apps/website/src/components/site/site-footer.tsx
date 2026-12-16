import Image from "next/image";
import { SiteLink as Link } from "@/components/site/site-link";
import { Fragment, type ReactNode } from "react";
import { Clock, Mail, Phone } from "lucide-react";
import type { NavigationItems } from "@iorder/shared/server/navigation/navigation.contract";
import type { ExternalLinks, FixedExternalLinks } from "@iorder/shared/server/settings/external-links.contract";
import { footerProfileBlocks, footerSubGroups, type FooterConfig, type FooterProfileBlock, type FooterSubGroup } from "@iorder/shared/server/settings/footer-config.contract";
import { getMediaById } from "@/lib/backend";
import { addressLines } from "@/lib/address-lines";
import { builtInBankLogo } from "@/lib/bank-logo";
import { getT } from "@/lib/messages";
import { descendantsOf } from "@/lib/navigation-tree";
import { AppleIcon, FacebookIcon, GooglePlayIcon, YouTubeIcon, ZaloIcon } from "./brand-icons";
import { BankCopyButton } from "./bank-copy-button";
import { FooterGroup } from "./footer-group";

type Profile = { companyName: string; legalName: string | null; taxCode?: string | null; hotline: string | null; supportEmail: string | null; salesEmail: string | null; address: string | null; workingHours: string | null; logoMediaId: string | null; bankAccounts?: Array<{ bankName: string; accountNumber: string; accountName: string; branch: string | null; logoMediaId?: string | null; qrMediaId?: string | null }> } | null;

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

// Chân trang (cùng khung và token với header), ba tầng:
// 1) hàng chính: cột giới thiệu (logo, tên pháp lý, mô tả, hotline/email/giờ làm việc, mạng xã hội — thứ tự khối do CMS đặt)
//    cạnh các cột menu chân trang từ CMS (từ 768px là cột thường, dưới 768px là accordion — footer-group.tsx);
// 2) dải thông tin: Hệ thống văn phòng (mỗi dòng địa chỉ trong Cài đặt một nơi, bấm mở bản đồ), Thông tin thanh toán (thẻ tài khoản
//    có logo ngân hàng, nút sao chép và mã QR nhận tiền nếu đã tải lên) và Tải ứng dụng, theo thứ tự CMS đặt; nhóm chỉ hiện khi bật và có dữ liệu;
// 3) dải cuối: bản quyền và chứng nhận DMCA.
// Website iOrder EV dùng lại chân trang này với dữ liệu riêng (ev-site-footer.tsx): logo dẫn về `homeHref`, thêm liên kết `extra` (về iOrder) ở dòng cuối.
export async function SiteFooter({ profile, navigation, externalLinks, config, seoDescription, homeHref = "/", extra = null }: { profile: Profile; navigation: NavigationItems; externalLinks: ExternalLinks | null; config: FooterConfig; seoDescription: string | null; homeHref?: string; extra?: ReactNode }) {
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
  // Chỉ nhận tài khoản đủ ngân hàng và số tài khoản; logo và mã QR là ảnh không bắt buộc (tải lỗi thì bỏ qua ảnh).
  const banks = await Promise.all((config.showBankAccounts ? profile?.bankAccounts ?? [] : [])
    .filter((account) => account.bankName.trim() && account.accountNumber.trim())
    .map(async (account) => ({ ...account, logo: account.logoMediaId ? await getMediaById(account.logoMediaId) : null, qr: account.qrMediaId ? await getMediaById(account.qrMediaId) : null })));
  // Mọi tài khoản cùng một chủ thì ghi “Chủ tài khoản” một lần ở đầu nhóm; khác chủ thì ghi trong từng thẻ.
  const holders = [...new Set(banks.map((account) => account.accountName.trim()).filter(Boolean))];
  const companyName = profile?.companyName ?? "iOrder";
  const legalName = profile?.legalName?.trim() || null;
  const taxCode = profile?.taxCode?.trim() || null;
  const description = config.showDescription ? config.description?.trim() || seoDescription?.trim() || null : null;
  // Mô tả ngắn hay được đặt trùng tên pháp lý (khác nhau chỉ ở hoa/thường): chỉ hiện một dòng.
  const visibleDescription = description?.toLocaleLowerCase("vi") === legalName?.toLocaleLowerCase("vi") ? null : description;
  const showProfile = config.showCompanyInfo || Boolean(visibleDescription) || contacts.length > 0 || socials.length > 0 || otherLinks.length > 0;
  const showBottom = config.showCopyright || config.showDmca || Boolean(extra);

  // Khối cột giới thiệu: thứ tự do CMS đặt (`profileOrder`); khối không có dữ liệu thì không hiện.
  const profileBlocks: Record<FooterProfileBlock, ReactNode> = {
    company: config.showCompanyInfo ? <>
      <Link aria-label={t("header.homeLink", { brand: companyName })} className="site-footer__logo" href={homeHref}>{logo ? <Image alt={logo.altText ?? companyName} height={96} src={logo.url} width={240} /> : <strong>{companyName}</strong>}</Link>
      {legalName || taxCode ? <p className="site-footer__legal">{legalName ? <LegalName value={legalName} /> : null}{legalName && taxCode ? <br /> : null}{taxCode ? <span className="site-footer__tax">{t("footer.taxCode", { code: taxCode })}</span> : null}</p> : null}
    </> : null,
    description: visibleDescription ? <p className="site-footer__tagline">{visibleDescription}</p> : null,
    contact: contacts.length ? <ul aria-label={t("footer.contactList", { company: companyName })} className="site-footer__contacts">{contacts.map(({ kind, icon, label, value, href }) => <li data-kind={kind} key={kind}>
      <span aria-hidden="true" className="site-footer__contact-icon">{icon}</span>
      <span className="site-footer__contact-label">{label}</span>
      {href ? <a className="site-footer__contact-value" href={href}>{value}</a> : <span className="site-footer__contact-value">{value}</span>}
    </li>)}</ul> : null,
    socials: socials.length || otherLinks.length ? <ul aria-label={t("footer.socials")} className="site-footer__socials">{socials.map(([key, label, mark]) => <li key={key}><a aria-label={label} href={externalLinks![key]!} rel="noopener noreferrer" target="_blank" title={label}>{mark}</a></li>)}{otherLinks.map((link) => <li key={`${link.label}-${link.url}`}><a className="site-footer__social-text" href={link.url} rel="noopener noreferrer" target="_blank">{link.label}</a></li>)}</ul> : null,
  };

  // Dải thông tin: Văn phòng, Thanh toán, Ứng dụng theo thứ tự CMS đặt (`subOrder`); nhóm không có dữ liệu thì không hiện.
  const infoSections: Record<FooterSubGroup, ReactNode> = {
    offices: branches.length ? <section className="site-footer__info-group" data-group="offices">
      <h3 className="site-footer__sub-title">{t("footer.officeSystem")}</h3>
      <ul aria-label={t("footer.addresses")} className="site-footer__offices">{branches.map(({ branch, street }) => <li className="site-footer__office" key={`${branch ?? ""}${street}`}>
        {branch ? <strong className="site-footer__item-title">{branch}</strong> : null}
        <a className="site-footer__address" href={mapUrl(street)} rel="noopener noreferrer" target="_blank" title={t("footer.openMap")}>{street}</a>
      </li>)}</ul>
    </section> : null,
    payment: banks.length ? <section className="site-footer__info-group" data-group="payment">
      <h3 className="site-footer__sub-title">{t("footer.paymentInfo")}</h3>
      {holders.length === 1 ? <p className="site-footer__sub-note">{t("footer.accountHolder")} <strong>{holders[0]}</strong></p> : null}
      <ul aria-label={t("footer.bankAccounts")} className="site-footer__banks">{banks.map((account, index) => {
        // Logo: ảnh tải lên ở CMS, không có thì logo có sẵn theo tên ngân hàng; không nhận ra thì chỉ hiện tên.
        const builtIn = account.logo ? null : builtInBankLogo(account.bankName);
        return <li className="site-footer__bank" key={`${account.bankName}-${account.accountNumber}-${index}`}>
        <div className="site-footer__bank-body">
          {account.logo ? <Image alt="" className="site-footer__bank-logo" height={account.logo.height ?? 48} src={account.logo.url} width={account.logo.width ?? 160} /> : builtIn ? <Image alt="" className="site-footer__bank-logo" height={48} src={builtIn} width={240} /> : null}
          <strong className="site-footer__item-title site-footer__bank-name" title={account.bankName}>{account.bankName}</strong>
          <span className="site-footer__bank-number"><b>{account.accountNumber}</b><BankCopyButton compact value={account.accountNumber} /></span>
          {account.branch ? <span className="site-footer__bank-meta">{account.branch}</span> : null}
          {holders.length > 1 ? <span className="site-footer__bank-meta">{t("footer.accountHolder")} {account.accountName}</span> : null}
        </div>
        {account.qr ? <a aria-label={t("bank.qrOpen", { bank: account.bankName })} className="site-footer__bank-qr" href={account.qr.url} rel="noopener noreferrer" target="_blank">
          <Image alt={t("bank.qrAlt", { bank: account.bankName, number: account.accountNumber })} height={112} src={account.qr.url} width={112} />
          <small>{t("bank.qrHint")}</small>
        </a> : null}
      </li>;
      })}</ul>
    </section> : null,
    apps: stores.length ? <section className="site-footer__info-group" data-group="apps">
      <h3 className="site-footer__sub-title">{t("footer.downloadApp")}</h3>
      <ul aria-label={t("footer.apps")} className="site-footer__stores">{stores.map(([key, caption, name, mark]) => <li key={key}><a aria-label={`${caption} ${name}`} href={externalLinks![key]!} rel="noopener noreferrer" target="_blank">{mark}<span><small>{caption}</small>{name}</span></a></li>)}</ul>
    </section> : null,
  };
  const infoOrder = (config.subOrder ?? footerSubGroups).filter((key) => infoSections[key]);
  if (!showProfile && !groups.length && !infoOrder.length && !showBottom) return null;

  return <footer className="site-footer" data-builder-region="footer">
    <div className="site-footer__frame">
      {showProfile || groups.length ? <div className={`site-footer__main${showProfile ? "" : " site-footer__main--no-profile"}${groups.length ? "" : " site-footer__main--no-menus"}`}>
        {showProfile ? <section aria-label={t("footer.about", { company: companyName })} className="site-footer__profile">
          {(config.profileOrder ?? footerProfileBlocks).map((key) => <Fragment key={key}>{profileBlocks[key]}</Fragment>)}
        </section> : null}
        {/* data-count: số nhóm menu, để CSS xếp mọi nhóm trên một hàng khi đủ chỗ (xem .site-footer__menus trong globals.css). */}
        {groups.length ? <div className="site-footer__menus" data-count={Math.min(groups.length, 7)}><div className="site-footer__menu-list">{groups.map((group) => {
          const heading = group.url && group.url !== "#"
            ? <Link className="site-footer__heading" href={group.url} rel={group.target === "_blank" ? "noopener noreferrer" : undefined} target={group.target}>{group.label}</Link>
            : <p className="site-footer__heading">{group.label}</p>;
          return <nav aria-label={group.label} className="site-footer__column" key={group.key}>
            <FooterGroup heading={heading} label={group.label}>
              <ul>{descendantsOf(items, group.key).map((item) => <li key={item.key}><Link href={item.url} rel={item.target === "_blank" ? "noopener noreferrer" : undefined} target={item.target}>{item.label}</Link></li>)}</ul>
            </FooterGroup>
          </nav>;
        })}</div></div> : null}
      </div> : null}

      {infoOrder.length ? <div className="site-footer__info" data-count={infoOrder.length}>
        {infoOrder.map((key) => <Fragment key={key}>{infoSections[key]}</Fragment>)}
      </div> : null}

      {showBottom ? <div className="site-footer__bottom">
        {config.showCopyright ? <p className="site-footer__copyright" data-testid="site-footer-copyright">© {new Date().getFullYear()} {config.copyrightName}{config.developerName ? <> · {t("footer.developedBy")} {config.developerUrl ? <a className="site-footer__developer" href={config.developerUrl} rel="noopener noreferrer" target="_blank">{config.developerName}</a> : <span>{config.developerName}</span>}</> : null}</p> : null}
        {extra}
        {config.showDmca ? <p className="site-footer__certification">{t("footer.copyrightProtectedBy")} {config.dmcaUrl ? <a className="site-footer__dmca" href={config.dmcaUrl} rel="noopener noreferrer" target="_blank" title={t("footer.dmcaTitle")}>{config.dmcaLabel}</a> : <span>{config.dmcaLabel}</span>}</p> : null}
      </div> : null}
    </div>
  </footer>;
}
