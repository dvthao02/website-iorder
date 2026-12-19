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
import type { Translate } from "@/lib/translate";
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
type BankAccount = NonNullable<NonNullable<Profile>["bankAccounts"]>[number];
type FooterBank = BankAccount & { logo: Awaited<ReturnType<typeof getMediaById>>; qr: Awaited<ReturnType<typeof getMediaById>> };
type Social = (typeof socialOrder)[number];
type Store = (typeof storeOrder)[number];
type OtherLink = ExternalLinks["others"][number];
type FooterNavItem = NavigationItems[number];

// Email bán hàng và hỗ trợ: bỏ ô trống và bỏ trùng.
function footerEmails(profile: Profile) {
  return [profile?.salesEmail, profile?.supportEmail].filter((email, index, list): email is string => Boolean(email) && list.indexOf(email) === index);
}

function footerContacts(profile: Profile, t: Translate): ContactItem[] {
  const emails = footerEmails(profile);
  return [
    profile?.hotline ? { kind: "hotline" as const, icon: <Phone size={16} />, label: t("footer.hotline"), value: profile.hotline, href: tel(profile.hotline) } : null,
    emails[0] ? { kind: "sales" as const, icon: <Mail size={16} />, label: emails.length > 1 ? t("footer.sales") : t("footer.email"), value: emails[0], href: `mailto:${emails[0]}` } : null,
    emails[1] ? { kind: "support" as const, icon: <Mail size={16} />, label: t("footer.support"), value: emails[1], href: `mailto:${emails[1]}` } : null,
    profile?.workingHours ? { kind: "hours" as const, icon: <Clock size={16} />, label: t("footer.workingHours"), value: profile.workingHours, href: null } : null,
  ].filter((item) => item !== null);
}

// Chỉ nhận tài khoản đủ ngân hàng và số tài khoản; logo và mã QR là ảnh không bắt buộc (tải lỗi thì bỏ qua ảnh).
async function footerBanks(accounts: BankAccount[]): Promise<FooterBank[]> {
  return Promise.all(accounts
    .filter((account) => account.bankName.trim() && account.accountNumber.trim())
    .map(async (account) => ({ ...account, logo: account.logoMediaId ? await getMediaById(account.logoMediaId) : null, qr: account.qrMediaId ? await getMediaById(account.qrMediaId) : null })));
}

// Mạng xã hội, liên kết khác và kho ứng dụng: chỉ những mục bật trong cấu hình chân trang và đã có địa chỉ.
function footerLinks(config: FooterConfig, externalLinks: ExternalLinks | null) {
  return {
    socials: config.showSocials ? socialOrder.filter(([key]) => externalLinks?.[key]) : [],
    otherLinks: config.showSocials ? externalLinks?.others ?? [] : [],
    stores: config.showAppDownloads ? storeOrder.filter(([key]) => externalLinks?.[key]) : [],
  };
}

function footerIdentity(profile: Profile, config: FooterConfig, seoDescription: string | null) {
  const legalName = profile?.legalName?.trim() || null;
  const description = config.showDescription ? config.description?.trim() || seoDescription?.trim() || null : null;
  return {
    companyName: profile?.companyName ?? "iOrder",
    legalName,
    taxCode: profile?.taxCode?.trim() || null,
    // Mô tả ngắn hay được đặt trùng tên pháp lý (khác nhau chỉ ở hoa/thường): chỉ hiện một dòng.
    visibleDescription: description?.toLocaleLowerCase("vi") === legalName?.toLocaleLowerCase("vi") ? null : description,
  };
}

function CompanyBlock({ t, companyName, homeHref, logo, legalName, taxCode }: { t: Translate; companyName: string; homeHref: string; logo: Awaited<ReturnType<typeof getMediaById>>; legalName: string | null; taxCode: string | null }) {
  return <>
    <Link aria-label={t("header.homeLink", { brand: companyName })} className="site-footer__logo" href={homeHref}>{logo ? <Image alt={logo.altText ?? companyName} height={96} src={logo.url} width={240} /> : <strong>{companyName}</strong>}</Link>
    {legalName || taxCode ? <p className="site-footer__legal">{legalName ? <LegalName value={legalName} /> : null}{legalName && taxCode ? <br /> : null}{taxCode ? <span className="site-footer__tax">{t("footer.taxCode", { code: taxCode })}</span> : null}</p> : null}
  </>;
}

function ContactList({ t, companyName, contacts }: { t: Translate; companyName: string; contacts: ContactItem[] }) {
  return <ul aria-label={t("footer.contactList", { company: companyName })} className="site-footer__contacts">{contacts.map(({ kind, icon, label, value, href }) => <li data-kind={kind} key={kind}>
    <span aria-hidden="true" className="site-footer__contact-icon">{icon}</span>
    <span className="site-footer__contact-label">{label}</span>
    {href ? <a className="site-footer__contact-value" href={href}>{value}</a> : <span className="site-footer__contact-value">{value}</span>}
  </li>)}</ul>;
}

function SocialList({ t, socials, otherLinks, externalLinks }: { t: Translate; socials: Social[]; otherLinks: OtherLink[]; externalLinks: ExternalLinks | null }) {
  return <ul aria-label={t("footer.socials")} className="site-footer__socials">{socials.map(([key, label, mark]) => <li key={key}><a aria-label={label} href={externalLinks![key]!} rel="noopener noreferrer" target="_blank" title={label}>{mark}</a></li>)}{otherLinks.map((link) => <li key={`${link.label}-${link.url}`}><a className="site-footer__social-text" href={link.url} rel="noopener noreferrer" target="_blank">{link.label}</a></li>)}</ul>;
}

function OfficesSection({ t, branches }: { t: Translate; branches: ReturnType<typeof addressLines> }) {
  return <section className="site-footer__info-group" data-group="offices">
    <h3 className="site-footer__sub-title">{t("footer.officeSystem")}</h3>
    <ul aria-label={t("footer.addresses")} className="site-footer__offices">{branches.map(({ branch, street }) => <li className="site-footer__office" key={`${branch ?? ""}${street}`}>
      {branch ? <strong className="site-footer__item-title">{branch}</strong> : null}
      <a className="site-footer__address" href={mapUrl(street)} rel="noopener noreferrer" target="_blank" title={t("footer.openMap")}>{street}</a>
    </li>)}</ul>
  </section>;
}

// Logo: ảnh tải lên ở CMS, không có thì logo có sẵn theo tên ngân hàng; không nhận ra thì chỉ hiện tên.
function BankLogo({ account }: { account: FooterBank }) {
  if (account.logo) return <Image alt="" className="site-footer__bank-logo" height={account.logo.height ?? 48} src={account.logo.url} width={account.logo.width ?? 160} />;
  const builtIn = builtInBankLogo(account.bankName);
  return builtIn ? <Image alt="" className="site-footer__bank-logo" height={48} src={builtIn} width={240} /> : null;
}

function BankCard({ t, account, sharedHolder }: { t: Translate; account: FooterBank; sharedHolder: boolean }) {
  return <li className="site-footer__bank">
    <div className="site-footer__bank-body">
      <BankLogo account={account} />
      <strong className="site-footer__item-title site-footer__bank-name" title={account.bankName}>{account.bankName}</strong>
      <span className="site-footer__bank-number"><b>{account.accountNumber}</b><BankCopyButton compact value={account.accountNumber} /></span>
      {account.branch ? <span className="site-footer__bank-meta">{account.branch}</span> : null}
      {sharedHolder ? null : <span className="site-footer__bank-meta">{t("footer.accountHolder")} {account.accountName}</span>}
    </div>
    {account.qr ? <a aria-label={t("bank.qrOpen", { bank: account.bankName })} className="site-footer__bank-qr" href={account.qr.url} rel="noopener noreferrer" target="_blank">
      <Image alt={t("bank.qrAlt", { bank: account.bankName, number: account.accountNumber })} height={112} src={account.qr.url} width={112} />
      <small>{t("bank.qrHint")}</small>
    </a> : null}
  </li>;
}

function PaymentSection({ t, banks }: { t: Translate; banks: FooterBank[] }) {
  // Mọi tài khoản cùng một chủ thì ghi “Chủ tài khoản” một lần ở đầu nhóm; khác chủ thì ghi trong từng thẻ.
  const holders = [...new Set(banks.map((account) => account.accountName.trim()).filter(Boolean))];
  return <section className="site-footer__info-group" data-group="payment">
    <h3 className="site-footer__sub-title">{t("footer.paymentInfo")}</h3>
    {holders.length === 1 ? <p className="site-footer__sub-note">{t("footer.accountHolder")} <strong>{holders[0]}</strong></p> : null}
    <ul aria-label={t("footer.bankAccounts")} className="site-footer__banks">{banks.map((account, index) => <BankCard account={account} key={`${account.bankName}-${account.accountNumber}-${index}`} sharedHolder={holders.length <= 1} t={t} />)}</ul>
  </section>;
}

function AppsSection({ t, stores, externalLinks }: { t: Translate; stores: Store[]; externalLinks: ExternalLinks | null }) {
  return <section className="site-footer__info-group" data-group="apps">
    <h3 className="site-footer__sub-title">{t("footer.downloadApp")}</h3>
    <ul aria-label={t("footer.apps")} className="site-footer__stores">{stores.map(([key, caption, name, mark]) => <li key={key}><a aria-label={`${caption} ${name}`} href={externalLinks![key]!} rel="noopener noreferrer" target="_blank">{mark}<span><small>{caption}</small>{name}</span></a></li>)}</ul>
  </section>;
}

const newTabRel = (target: string | null | undefined) => target === "_blank" ? "noopener noreferrer" : undefined;

function MenuColumn({ group, items }: { group: FooterNavItem; items: NavigationItems }) {
  const heading = group.url && group.url !== "#"
    ? <Link className="site-footer__heading" href={group.url} rel={newTabRel(group.target)} target={group.target}>{group.label}</Link>
    : <p className="site-footer__heading">{group.label}</p>;
  return <nav aria-label={group.label} className="site-footer__column">
    <FooterGroup heading={heading} label={group.label}>
      <ul>{descendantsOf(items, group.key).map((item) => <li key={item.key}><Link href={item.url} rel={newTabRel(item.target)} target={item.target}>{item.label}</Link></li>)}</ul>
    </FooterGroup>
  </nav>;
}

function FooterMain({ profile, groups, items }: { profile: ReactNode; groups: NavigationItems; items: NavigationItems }) {
  if (!profile && !groups.length) return null;
  return <div className={`site-footer__main${profile ? "" : " site-footer__main--no-profile"}${groups.length ? "" : " site-footer__main--no-menus"}`}>
    {profile}
    {/* data-count: số nhóm menu, để CSS xếp mọi nhóm trên một hàng khi đủ chỗ (xem .site-footer__menus trong globals.css). */}
    {groups.length ? <div className="site-footer__menus" data-count={Math.min(groups.length, 7)}><div className="site-footer__menu-list">{groups.map((group) => <MenuColumn group={group} items={items} key={group.key} />)}</div></div> : null}
  </div>;
}

function Copyright({ t, config }: { t: Translate; config: FooterConfig }) {
  if (!config.showCopyright) return null;
  return <p className="site-footer__copyright" data-testid="site-footer-copyright">© {new Date().getFullYear()} {config.copyrightName}{config.developerName ? <> · {t("footer.developedBy")} {config.developerUrl ? <a className="site-footer__developer" href={config.developerUrl} rel="noopener noreferrer" target="_blank">{config.developerName}</a> : <span>{config.developerName}</span>}</> : null}</p>;
}

function Certification({ t, config }: { t: Translate; config: FooterConfig }) {
  if (!config.showDmca) return null;
  return <p className="site-footer__certification">{t("footer.copyrightProtectedBy")} {config.dmcaUrl ? <a className="site-footer__dmca" href={config.dmcaUrl} rel="noopener noreferrer" target="_blank" title={t("footer.dmcaTitle")}>{config.dmcaLabel}</a> : <span>{config.dmcaLabel}</span>}</p>;
}

type FooterProps = { profile: Profile; navigation: NavigationItems; externalLinks: ExternalLinks | null; config: FooterConfig; seoDescription: string | null; homeHref?: string; extra?: ReactNode };

// Mọi dữ liệu của chân trang, đã lọc theo cấu hình (mục tắt hoặc chưa có dữ liệu thì rỗng).
async function footerData({ profile, navigation, externalLinks, config, seoDescription }: FooterProps, t: Translate) {
  const items = config.showNavigation ? navigation.filter((item) => item.isEnabled) : [];
  return {
    logo: config.showCompanyInfo && profile?.logoMediaId ? await getMediaById(profile.logoMediaId) : null,
    items,
    groups: items.filter((item) => item.parentKey === null),
    ...footerLinks(config, externalLinks),
    contacts: config.showContact ? footerContacts(profile, t) : [],
    // Địa chỉ có thể nhiều dòng (mỗi dòng một văn phòng/chi nhánh).
    branches: config.showAddresses ? addressLines(profile?.address) : [],
    banks: await footerBanks(config.showBankAccounts ? profile?.bankAccounts ?? [] : []),
    ...footerIdentity(profile, config, seoDescription),
  };
}
type FooterData = Awaited<ReturnType<typeof footerData>>;

function hasProfile(config: FooterConfig, data: FooterData) {
  return config.showCompanyInfo || Boolean(data.visibleDescription) || data.contacts.length > 0 || data.socials.length > 0 || data.otherLinks.length > 0;
}

// Khối cột giới thiệu: thứ tự do CMS đặt (`profileOrder`); khối không có dữ liệu thì không hiện.
function profileBlocksFor(data: FooterData, config: FooterConfig, externalLinks: ExternalLinks | null, homeHref: string, t: Translate): Record<FooterProfileBlock, ReactNode> {
  const { companyName, contacts, socials, otherLinks } = data;
  return {
    company: config.showCompanyInfo ? <CompanyBlock companyName={companyName} homeHref={homeHref} legalName={data.legalName} logo={data.logo} t={t} taxCode={data.taxCode} /> : null,
    description: data.visibleDescription ? <p className="site-footer__tagline">{data.visibleDescription}</p> : null,
    contact: contacts.length ? <ContactList companyName={companyName} contacts={contacts} t={t} /> : null,
    socials: socials.length || otherLinks.length ? <SocialList externalLinks={externalLinks} otherLinks={otherLinks} socials={socials} t={t} /> : null,
  };
}

// Dải thông tin: Văn phòng, Thanh toán, Ứng dụng theo thứ tự CMS đặt (`subOrder`); nhóm không có dữ liệu thì không hiện.
function infoSectionsFor(data: FooterData, externalLinks: ExternalLinks | null, t: Translate): Record<FooterSubGroup, ReactNode> {
  return {
    offices: data.branches.length ? <OfficesSection branches={data.branches} t={t} /> : null,
    payment: data.banks.length ? <PaymentSection banks={data.banks} t={t} /> : null,
    apps: data.stores.length ? <AppsSection externalLinks={externalLinks} stores={data.stores} t={t} /> : null,
  };
}

function InfoStrip({ order, sections }: { order: FooterSubGroup[]; sections: Record<FooterSubGroup, ReactNode> }) {
  if (!order.length) return null;
  return <div className="site-footer__info" data-count={order.length}>
    {order.map((key) => <Fragment key={key}>{sections[key]}</Fragment>)}
  </div>;
}

function FooterBottom({ t, config, extra }: { t: Translate; config: FooterConfig; extra: ReactNode }) {
  return <div className="site-footer__bottom">
    <Copyright config={config} t={t} />
    {extra}
    <Certification config={config} t={t} />
  </div>;
}

// Chân trang (cùng khung và token với header), ba tầng:
// 1) hàng chính: cột giới thiệu (logo, tên pháp lý, mô tả, hotline/email/giờ làm việc, mạng xã hội — thứ tự khối do CMS đặt)
//    cạnh các cột menu chân trang từ CMS (từ 768px là cột thường, dưới 768px là accordion — footer-group.tsx);
// 2) dải thông tin: Hệ thống văn phòng (mỗi dòng địa chỉ trong Cài đặt một nơi, bấm mở bản đồ), Thông tin thanh toán (thẻ tài khoản
//    có logo ngân hàng, nút sao chép và mã QR nhận tiền nếu đã tải lên) và Tải ứng dụng, theo thứ tự CMS đặt; nhóm chỉ hiện khi bật và có dữ liệu;
// 3) dải cuối: bản quyền và chứng nhận DMCA.
// Website iOrder EV dùng lại chân trang này với dữ liệu riêng (ev-site-footer.tsx): logo dẫn về `homeHref`, thêm liên kết `extra` (về iOrder) ở dòng cuối.
export async function SiteFooter(props: FooterProps) {
  const { externalLinks, config, homeHref = "/", extra = null } = props;
  const t = await getT();
  const data = await footerData(props, t);
  const showProfile = hasProfile(config, data);
  const showBottom = config.showCopyright || config.showDmca || Boolean(extra);
  const profileBlocks = profileBlocksFor(data, config, externalLinks, homeHref, t);
  const infoSections = infoSectionsFor(data, externalLinks, t);
  const infoOrder = (config.subOrder ?? footerSubGroups).filter((key) => infoSections[key]);
  if (!showProfile && !data.groups.length && !infoOrder.length && !showBottom) return null;

  const profileSection = showProfile ? <section aria-label={t("footer.about", { company: data.companyName })} className="site-footer__profile">
    {(config.profileOrder ?? footerProfileBlocks).map((key) => <Fragment key={key}>{profileBlocks[key]}</Fragment>)}
  </section> : null;
  return <footer className="site-footer" data-builder-region="footer">
    <div className="site-footer__frame">
      <FooterMain groups={data.groups} items={data.items} profile={profileSection} />

      <InfoStrip order={infoOrder} sections={infoSections} />

      {showBottom ? <FooterBottom config={config} extra={extra} t={t} /> : null}
    </div>
  </footer>;
}
