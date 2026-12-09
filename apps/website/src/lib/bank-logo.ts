// Logo ngân hàng có sẵn (public/banks/<mã>.webp: bộ logo VietQR đã cắt sát lề, nền trong suốt, cao khoảng 110–160px) nhận theo tên ngân hàng người vận hành nhập ở CMS,
// dùng khi tài khoản chưa tải logo riêng. Tên được so không dấu, không phân biệt hoa thường, theo cả tên giao dịch và tên đầy đủ;
// mục cụ thể đứng trước mục chung (Shinhan trước SHB, Sài Gòn Công Thương trước Công Thương, Đông Nam Á trước Nam Á…).
const banks: Array<[code: string, names: string[]]> = [
  ["cake", ["cake"]],
  ["timo", ["timo"]],
  ["shbvn", ["shinhan"]],
  ["sgicb", ["saigonbank", "sai gon cong thuong"]],
  ["icb", ["vietinbank", "cong thuong"]],
  ["vcb", ["vietcombank", "ngoai thuong"]],
  ["bidv", ["bidv", "dau tu va phat trien"]],
  ["vba", ["agribank", "nong nghiep va phat trien nong thon"]],
  ["ocb", ["ocb", "phuong dong"]],
  ["mbv", ["mbv", "oceanbank", "viet nam hien dai"]],
  ["mb", ["mbbank", "mb bank", "mb", "quan doi"]],
  ["tcb", ["techcombank", "ky thuong"]],
  ["acb", ["acb", "a chau"]],
  ["pgb", ["pgbank", "pg bank", "thinh vuong va phat trien"]],
  ["vpb", ["vpbank", "thinh vuong"]],
  ["tpb", ["tpbank", "tien phong"]],
  ["stb", ["sacombank", "sai gon thuong tin"]],
  ["hdb", ["hdbank", "phat trien thanh pho ho chi minh", "phat trien tp ho chi minh"]],
  ["vccb", ["vietcapital bank", "vietcapitalbank", "ban viet"]],
  ["vib", ["vib", "quoc te viet nam"]],
  ["shb", ["shb", "sai gon ha noi"]],
  ["eib", ["eximbank", "xuat nhap khau"]],
  ["msb", ["msb", "maritime bank", "hang hai"]],
  ["bab", ["bacabank", "bac a"]],
  ["pvcb", ["pvcombank", "dai chung"]],
  ["ncb", ["ncb", "quoc dan"]],
  ["abb", ["abbank", "an binh"]],
  ["vab", ["vietabank", "viet a"]],
  ["seab", ["seabank", "dong nam a"]],
  ["nab", ["namabank", "nam a"]],
  ["vietbank", ["vietbank", "viet nam thuong tin"]],
  ["bvb", ["baovietbank", "bao viet"]],
  ["lpb", ["lpbank", "lienvietpostbank", "loc phat", "buu dien lien viet"]],
  ["klb", ["kienlongbank", "kien long"]],
  ["coopbank", ["coopbank", "hop tac xa"]],
  ["ivb", ["indovina"]],
  ["scb", ["scb"]],
];

const normalize = (value: string) => ` ${value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;

/** Đường dẫn logo có sẵn cho tên ngân hàng, hoặc null khi không nhận ra. */
export function builtInBankLogo(bankName: string): string | null {
  const name = normalize(bankName);
  const match = banks.find(([, names]) => names.some((candidate) => name.includes(` ${candidate} `)));
  return match ? `/banks/${match[0]}.webp` : null;
}
