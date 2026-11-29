// Hình minh họa cho khung thương hiệu của trang đăng nhập thường (cửa sổ CMS rút gọn: thanh điều hướng, ba ô số liệu, biểu đồ, hai thẻ nổi).
// Chỉ để trang trí nên không có chữ; màu lấy từ currentColor và độ mờ của màu trắng, nhờ vậy hợp với mọi bảng màu CMS (kể cả giao diện tối).
export function LoginIllustration() {
  return (
    <svg aria-hidden="true" className="login-art" fill="none" focusable="false" viewBox="0 0 360 232">
      <g fill="#fff">
        <rect fillOpacity="0.12" height="168" rx="14" stroke="#fff" strokeOpacity="0.28" width="262" x="30" y="32" />
        <circle cx="48" cy="49" fillOpacity="0.55" r="3.5" />
        <circle cx="60" cy="49" fillOpacity="0.4" r="3.5" />
        <circle cx="72" cy="49" fillOpacity="0.28" r="3.5" />
        <rect fillOpacity="0.1" height="120" rx="8" width="54" x="42" y="68" />
        <rect fillOpacity="0.6" height="6" rx="3" width="36" x="50" y="80" />
        <rect fillOpacity="0.32" height="6" rx="3" width="28" x="50" y="97" />
        <rect fillOpacity="0.32" height="6" rx="3" width="34" x="50" y="114" />
        <rect fillOpacity="0.32" height="6" rx="3" width="24" x="50" y="131" />
        <rect fillOpacity="0.17" height="36" rx="8" width="54" x="106" y="68" />
        <rect fillOpacity="0.17" height="36" rx="8" width="54" x="166" y="68" />
        <rect fillOpacity="0.17" height="36" rx="8" width="54" x="226" y="68" />
        <rect fillOpacity="0.5" height="5" rx="2.5" width="22" x="114" y="77" />
        <rect fillOpacity="0.5" height="5" rx="2.5" width="22" x="174" y="77" />
        <rect fillOpacity="0.5" height="5" rx="2.5" width="22" x="234" y="77" />
        <rect fillOpacity="0.9" height="9" rx="3" width="32" x="114" y="87" />
        <rect fillOpacity="0.9" height="9" rx="3" width="26" x="174" y="87" />
        <rect fillOpacity="0.9" height="9" rx="3" width="30" x="234" y="87" />
        <rect fillOpacity="0.12" height="78" rx="8" width="174" x="106" y="110" />
        <rect fillOpacity="0.5" height="22" rx="3" width="13" x="118" y="162" />
        <rect fillOpacity="0.5" height="32" rx="3" width="13" x="137" y="152" />
        <rect fillOpacity="0.5" height="18" rx="3" width="13" x="156" y="166" />
        <rect fillOpacity="0.5" height="40" rx="3" width="13" x="175" y="144" />
        <rect fillOpacity="0.5" height="28" rx="3" width="13" x="194" y="156" />
        <rect fillOpacity="0.5" height="46" rx="3" width="13" x="213" y="138" />
        <rect fillOpacity="0.5" height="36" rx="3" width="13" x="232" y="148" />
        <rect fillOpacity="0.5" height="52" rx="3" width="13" x="251" y="132" />
      </g>
      <path d="M118 150 L143 140 L162 152 L181 126 L200 136 L219 118 L238 128 L257 112" stroke="#fff" strokeLinecap="round" strokeLinejoin="round" strokeOpacity="0.95" strokeWidth="2.5" />
      <circle cx="257" cy="112" fill="#fff" r="4.5" />
      <g className="login-art__float login-art__float--a">
        <rect fill="#fff" height="46" rx="12" width="104" x="244" y="12" />
        <circle cx="266" cy="35" fill="#34d399" r="11" />
        <path d="M260.5 35.2 L264.6 39.2 L271.6 31.4" stroke="#fff" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.4" />
        <rect className="login-art__ink" height="6" rx="3" width="46" x="284" y="28" />
        <rect className="login-art__ink login-art__ink--soft" height="5" rx="2.5" width="32" x="284" y="40" />
      </g>
      <g className="login-art__float login-art__float--b">
        <rect fill="#fff" height="46" rx="12" width="112" x="8" y="172" />
        <circle className="login-art__ink login-art__ink--soft" cx="31" cy="195" r="12" />
        <circle className="login-art__ink" cx="31" cy="191" r="4.5" />
        <path className="login-art__ink" d="M22.5 203 C24 197 38 197 39.5 203 Z" />
        <rect className="login-art__ink" height="6" rx="3" width="50" x="52" y="187" />
        <rect className="login-art__ink login-art__ink--soft" height="5" rx="2.5" width="36" x="52" y="199" />
      </g>
    </svg>
  );
}
