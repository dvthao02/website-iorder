"use client";

import Image from "next/image";
import { LanguageSwitcher, type LanguageOption } from "@/components/site/language-switcher";
import { useT } from "@/components/site/messages-provider";
import { SiteLink as Link } from "@/components/site/site-link";
import type { SiteLocale } from "@iorder/shared/server/translations/locales";
import { usePathname } from "next/navigation";
import { ArrowLeft, ChevronDown, Menu, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FocusEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";

// image: ảnh của mục con. Mục cha có mục con kèm ảnh thì mở bảng ảnh trải ngang (menu Sản phẩm của website iOrder EV) thay cho danh sách chữ.
export type HeaderLink = { key: string; label: string; url: string; target: "_self" | "_blank"; children: HeaderLink[]; image?: { url: string; alt: string } | null };

const external = (link: HeaderLink) => link.target === "_blank" ? { target: "_blank", rel: "noopener noreferrer" } : {};
function matches(pathname: string, home: string, url: string) {
  const path = url.split("#")[0].split("?")[0];
  if (!path.startsWith("/")) return false;
  // Trang chủ (của website chính hoặc của website nhánh đang xem, vd. /ev) chỉ sáng khi đang ở đúng trang chủ, không sáng ở mọi trang con.
  return path === "/" || path === home ? pathname === path : pathname === path || pathname.startsWith(`${path}/`);
}
const isActive = (pathname: string, home: string, link: HeaderLink): boolean => matches(pathname, home, link.url) || link.children.some((child) => isActive(pathname, home, child));

// Bảng thả xuống: chỉ các mục con (mục cha đã là liên kết trên menu ngang, bấm vào là sang trang tổng hợp), dạng danh sách
// chữ gọn; nhiều mục (>4) chia 2 cột.
function DropdownPanel({ home, link, pathname }: { home: string; link: HeaderLink; pathname: string }) {
  return <div className={link.children.length > 4 ? "site-nav__dropdown site-nav__dropdown--wide" : "site-nav__dropdown"}>
    <ul className="site-nav__dropdown-list">{link.children.map((child) => <li key={child.key}>
      <Link aria-current={matches(pathname, home, child.url) ? "page" : undefined} className="site-nav__dropdown-link" href={child.url} {...external(child)}>{child.label}</Link>
    </li>)}</ul>
  </div>;
}

// Bảng ảnh trải ngang dưới đầu trang: mỗi mục con một ô ảnh (ảnh nằm gọn, nền trong suốt) và tên bên dưới, gạch chân mảnh;
// rê chuột thì tên và gạch chân chuyển xanh, ảnh nhích lên. Ảnh chỉ để minh họa (alt rỗng) vì tên mục nằm ngay dưới.
function MegaPanel({ home, link, pathname }: { home: string; link: HeaderLink; pathname: string }) {
  return <div className="site-nav__mega">
    <ul className="site-nav__mega-list">{link.children.map((child) => <li key={child.key}>
      <Link aria-current={matches(pathname, home, child.url) ? "page" : undefined} className="site-nav__mega-link" href={child.url} {...external(child)}>
        <span className="site-nav__mega-media">{child.image ? <Image alt="" className="site-nav__mega-image" height={300} sizes="168px" src={child.image.url} width={336} /> : null}</span>
        <span className="site-nav__mega-label">{child.label}</span>
      </Link>
    </li>)}</ul>
  </div>;
}

// Logo hiển thị cao 44px (38px trên điện thoại): khai báo kích thước theo đúng tỉ lệ ảnh gốc để Next chỉ sinh bản ảnh vừa đủ (không phải bản 640px cho logo rộng ~140px) và trình duyệt giữ chỗ đúng, không giật bố cục khi ảnh về.
function logoSize(logo: { width?: number | null; height?: number | null } | null, logoHeight = 44) {
  const ratio = logo?.width && logo?.height ? logo.width / logo.height : 2.5;
  return { logoHeight, logoWidth: Math.max(1, Math.round(logoHeight * ratio)) };
}

type HeaderBarProps = Parameters<typeof SiteHeaderBar>[0];
type Translate = ReturnType<typeof useT>;

// Logo: website nhánh có ô logo iOrder đứng trước thương hiệu của nhánh; chưa có ảnh logo thì hiện chữ.
function HeaderBrand({ brand, homeHref, logo, parentBrand, t }: Required<Pick<HeaderBarProps, "brand" | "homeHref" | "logo" | "parentBrand">> & { t: Translate }) {
  const { logoHeight, logoWidth } = logoSize(logo);
  const parentLogo = logoSize(parentBrand?.logo ?? null, 28);
  return <>
    {parentBrand ? <><Link aria-label={parentBrand.label} className="site-header__parent" href={parentBrand.href}>{parentBrand.logo ? <Image alt="" height={parentLogo.logoHeight} loading="eager" src={parentBrand.logo.url} width={parentLogo.logoWidth} /> : <span aria-hidden="true">iOrder</span>}</Link><span aria-hidden="true" className="site-header__divider" /></> : null}
    <Link aria-label={t("header.homeLink", { brand })} className="brand" href={homeHref}>
      {logo ? <Image alt={logo.alt} className="h-[2.75rem] w-auto max-sm:h-[2.375rem]" height={logoHeight} preload src={logo.url} width={logoWidth} /> : parentBrand ? <span className="brand__word">{brand.replace(/^i?order\s+/i, "") || brand}</span> : <><span aria-hidden="true" className="brand__mark">i</span>{brand}</>}
    </Link>
  </>;
}

type MobileMenuProps = Required<Pick<HeaderBarProps, "actions" | "backLink" | "links">> & {
  expanded: string | null;
  home: string;
  mobileOpen: boolean;
  pathname: string;
  setExpanded: (update: (current: string | null) => string | null) => void;
  t: Translate;
};

// Bảng menu điện thoại: mục có con gập/mở từng mục, cuối bảng là liên kết quay về và các nút hành động.
function MobileMenu({ actions, backLink, expanded, home, links, mobileOpen, pathname, setExpanded, t }: MobileMenuProps) {
  return <div className={mobileOpen ? "site-mobile-menu site-mobile-menu--open" : "site-mobile-menu"} hidden={!mobileOpen} id="site-mobile-menu">
    <nav aria-label={t("header.mobileNavigation")}>
      <ul className="site-mobile-menu__list">{links.map((link) => <li key={link.key}>
        {link.children.length ? <>
          <div className="site-mobile-menu__row">
            <Link aria-current={matches(pathname, home, link.url) ? "page" : undefined} className={isActive(pathname, home, link) ? "site-mobile-menu__link site-mobile-menu__link--active" : "site-mobile-menu__link"} href={link.url} {...external(link)}>{link.label}</Link>
            <button aria-controls={`site-mobile-sub-${link.key}`} aria-expanded={expanded === link.key} aria-label={t(expanded === link.key ? "header.closeSubmenu" : "header.openSubmenu", { label: link.label })} className="site-mobile-menu__toggle" onClick={() => setExpanded((current) => current === link.key ? null : link.key)} type="button"><ChevronDown aria-hidden="true" className={expanded === link.key ? "rotate-180 transition" : "transition"} size={18} /></button>
          </div>
          {expanded === link.key ? <ul className="site-mobile-menu__children" id={`site-mobile-sub-${link.key}`}>{link.children.map((child) => <li key={child.key}><Link aria-current={matches(pathname, home, child.url) ? "page" : undefined} className="site-mobile-menu__child" href={child.url} {...external(child)}>{child.label}</Link></li>)}</ul> : null}
        </> : <Link className={isActive(pathname, home, link) ? "site-mobile-menu__link site-mobile-menu__link--active" : "site-mobile-menu__link"} href={link.url} {...external(link)}>{link.label}</Link>}
      </li>)}</ul>
      {backLink ? <Link className="site-mobile-menu__back" href={backLink.url}><ArrowLeft aria-hidden="true" size={16} />{backLink.label}</Link> : null}
      {actions.length ? <div className="site-mobile-menu__actions">{actions.map((action, index) => <Link className={`button ${index === actions.length - 1 ? "button--primary" : "button--secondary"}`} href={action.url} key={action.key} {...external(action)}>{action.label}</Link>)}</div> : null}
    </nav>
  </div>;
}


// Đầu trang: dính trên cùng, có bóng khi cuộn. Máy tính: menu ngang, mục có con mở bảng thả xuống
// (nhiều mục thì chia 2 cột). Điện thoại: nút ☰ mở bảng menu toàn chiều ngang, mục có con gập/mở.
// homeHref: trang chủ mà logo dẫn tới (website nhánh là trang chủ nhánh, vd. /ev); backLink: liên kết quay về website iOrder, chỉ website con có.
// variant "branch": kiểu đầu trang của website nhánh (nền trắng cố định, menu dồn phải, mục đang xem là khối màu cao hết đầu trang);
// tools: nút thêm đứng trước chọn ngôn ngữ (ô tìm sản phẩm của website EV).
export function SiteHeaderBar({ actions, backLink = null, brand, homeHref = "/", languages, links, logo, parentBrand = null, tools = null, variant = "main" }: { actions: HeaderLink[]; backLink?: { label: string; url: string } | null; brand: string; homeHref?: string; languages: { current: SiteLocale; options: LanguageOption[] } | null; links: HeaderLink[]; logo: { url: string; alt: string; width?: number | null; height?: number | null } | null; parentBrand?: { href: string; label: string; logo: { url: string; width?: number | null; height?: number | null } | null } | null; tools?: ReactNode; variant?: "main" | "branch" }) {
  const pathname = usePathname();
  const home = homeHref;
  const t = useT();
  const [scrolled, setScrolled] = useState(false);
  // Menu điện thoại gắn với đường dẫn lúc mở: chuyển trang là tự đóng.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const mobileOpen = openOn === pathname;
  const [expanded, setExpanded] = useState<string | null>(null);

  // Thanh trượt dưới mục menu: nằm dưới mục của trang đang xem, trượt sang mục đang rê chuột/focus, rời menu thì quay về.
  // Lần hiện đầu tiên (đang ẩn) đặt thẳng vào chỗ, không trượt từ mép trái.
  const navRef = useRef<HTMLElement>(null);
  const [bar, setBar] = useState<{ left: number; width: number; visible: boolean; instant: boolean }>({ left: 0, width: 0, visible: false, instant: true });
  const activeIndex = links.findIndex((link) => isActive(pathname, home, link));
  const moveBar = useCallback((index: number) => {
    const nav = navRef.current;
    // Đo đúng phần chữ (.site-nav__label), không tính mũi tên của mục có bảng thả xuống.
    const label = index >= 0 ? nav?.querySelectorAll<HTMLElement>(".site-nav__list > li > .site-nav__link > .site-nav__label")[index] : undefined;
    if (!nav || !label) { setBar((current) => ({ ...current, visible: false, instant: true })); return; }
    const navBox = nav.getBoundingClientRect(), box = label.getBoundingClientRect();
    setBar((current) => ({ left: box.left - navBox.left, width: box.width, visible: true, instant: !current.visible }));
  }, []);
  useEffect(() => {
    const reset = () => moveBar(activeIndex);
    reset();
    // Font web tải xong làm đổi bề rộng chữ: đo lại.
    void document.fonts?.ready.then(reset);
    window.addEventListener("resize", reset);
    return () => window.removeEventListener("resize", reset);
  }, [activeIndex, moveBar]);
  const leaveNav = (event: FocusEvent<HTMLUListElement>) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) moveBar(activeIndex); };

  // Bảng thả xuống: chỉ một bảng mở tại một thời điểm (trước đây mở theo :hover HOẶC :focus-within nên bấm một mục rồi rê
  // sang mục khác thì hai bảng chồng lên nhau). Rê chuột/Tab vào mục cha thì mở, rời ra đóng sau một nhịp ngắn (để kịp đưa
  // chuột xuống bảng), Esc đóng và trả focus về mục cha; chuyển trang là tự đóng (gắn với đường dẫn lúc mở).
  const [dropdown, setDropdown] = useState<{ key: string; path: string } | null>(null);
  const openKey = dropdown?.path === pathname ? dropdown.key : null;
  const closeTimer = useRef<number | undefined>(undefined);
  const openDropdown = (key: string) => { window.clearTimeout(closeTimer.current); setDropdown({ key, path: pathname }); };
  const closeDropdownSoon = (key: string) => { window.clearTimeout(closeTimer.current); closeTimer.current = window.setTimeout(() => setDropdown((current) => current?.key === key ? null : current), 140); };
  useEffect(() => () => window.clearTimeout(closeTimer.current), []);
  const closeOnEscape = (event: ReactKeyboardEvent<HTMLLIElement>) => {
    if (event.key !== "Escape") return;
    setDropdown(null);
    event.currentTarget.querySelector<HTMLElement>(".site-nav__link")?.focus();
  };
  const leaveBranch = (key: string) => (event: FocusEvent<HTMLLIElement>) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropdown((current) => current?.key === key ? null : current); };

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  // Khi mở menu điện thoại: khóa cuộn nền, Esc để đóng.
  useEffect(() => {
    if (!mobileOpen) return;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpenOn(null); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = ""; window.removeEventListener("keydown", onKey); };
  }, [mobileOpen]);

  // Nút ☰: mở/đóng bảng menu điện thoại, luôn gập các mục con khi bấm.
  const toggleMenu = () => { setExpanded(null); setOpenOn(mobileOpen ? null : pathname); };

  // Bảng menu điện thoại nằm ngoài <header>: header có backdrop-filter nên phần tử fixed bên trong sẽ bị định vị theo header.
  // "Bỏ qua tới nội dung chính": phần tử đầu tiên khi bấm Tab, chỉ hiện khi được focus (người dùng bàn phím, trình đọc màn hình).
  return <><a className="skip-link" href="#noi-dung">{t("header.skipToContent")}</a><header data-builder-region="header" className={`site-header${variant === "branch" ? " site-header--ev" : ""}${scrolled || mobileOpen ? " site-header--scrolled" : ""}`}>
    <div className="site-header__inner">
      {/* Website nhánh: ô logo iOrder dẫn về website chính, đứng trước thương hiệu của nhánh và ngăn bằng một vạch. Chưa có logo riêng thì nhánh chỉ hiện tên không lặp chữ iOrder (iOrder EV → EV), không kèm ô chữ i vì logo iOrder đã đứng ngay bên cạnh. */}
      <HeaderBrand brand={brand} homeHref={homeHref} logo={logo} parentBrand={parentBrand} t={t} />

      <nav aria-label={t("header.mainNavigation")} className="site-nav" ref={navRef}>
        <ul className="site-nav__list" onBlur={leaveNav} onMouseLeave={() => moveBar(activeIndex)}>{links.map((link, index) => {
          const active = isActive(pathname, home, link);
          const hover = { onFocus: () => moveBar(index), onMouseEnter: () => moveBar(index) };
          if (!link.children.length) return <li className="site-nav__item" key={link.key} {...hover}><Link aria-current={matches(pathname, home, link.url) ? "page" : undefined} className={active ? "site-nav__link site-nav__link--active" : "site-nav__link"} href={link.url} {...external(link)}><span className="site-nav__label">{link.label}</span></Link></li>;
          const open = openKey === link.key;
          const mega = link.children.some((child) => child.image);
          return <li className={mega ? "site-nav__item site-nav__item--branch site-nav__item--mega" : "site-nav__item site-nav__item--branch"} data-open={open} key={link.key} onBlur={leaveBranch(link.key)} onFocus={() => { moveBar(index); openDropdown(link.key); }} onKeyDown={closeOnEscape} onMouseEnter={() => { moveBar(index); openDropdown(link.key); }} onMouseLeave={() => closeDropdownSoon(link.key)}>
            <Link aria-expanded={open} aria-haspopup="true" className={active ? "site-nav__link site-nav__link--active" : "site-nav__link"} href={link.url} {...external(link)}><span className="site-nav__label">{link.label}</span><ChevronDown aria-hidden="true" className="site-nav__caret" size={16} /></Link>
            {mega ? <MegaPanel home={home} link={link} pathname={pathname} /> : <DropdownPanel home={home} link={link} pathname={pathname} />}
          </li>;
        })}</ul>
        <span aria-hidden="true" className="site-nav__bar" data-instant={bar.instant} data-visible={bar.visible} style={{ width: bar.width, transform: `translateX(${bar.left}px)` }} />
      </nav>

      <div className="site-header__actions">
        {backLink && !parentBrand ? <Link className="site-header__back" href={backLink.url}><ArrowLeft aria-hidden="true" size={16} />{backLink.label}</Link> : null}
        {tools}
        {languages ? <LanguageSwitcher current={languages.current} options={languages.options} pathname={pathname} /> : null}
        {actions.map((action, index) => <Link className={index === actions.length - 1 ? "header-cta header-cta--primary" : "header-cta header-cta--secondary"} href={action.url} key={action.key} {...external(action)}>{action.label}</Link>)}
        <button aria-controls="site-mobile-menu" aria-expanded={mobileOpen} aria-label={mobileOpen ? t("header.closeMenu") : t("header.openMenu")} className="site-menu-toggle" onClick={toggleMenu} type="button">{mobileOpen ? <X aria-hidden="true" size={22} /> : <Menu aria-hidden="true" size={22} />}</button>
      </div>
    </div>
  </header>

    <MobileMenu actions={actions} backLink={backLink} expanded={expanded} home={home} links={links} mobileOpen={mobileOpen} pathname={pathname} setExpanded={setExpanded} t={t} />
  </>;
}
