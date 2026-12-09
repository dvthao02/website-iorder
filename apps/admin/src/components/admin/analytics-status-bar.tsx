import { formatClock, formatDateTime } from "@/lib/analytics-format";

import { AdminStatusBadge, type AdminFeedbackTone } from "./ui/admin-feedback";
import { AdminHelpTip } from "./ui/admin-help-tip";

export type AnalyticsSourceStatus = { label: string; tone: AdminFeedbackTone; detail?: string };

/** Giải thích các thuật ngữ: hai nguồn số liệu đo khác nhau nên không bao giờ cộng gộp hay so thẳng với nhau. */
function Definitions() {
  return <AdminHelpTip label="Giải thích các thuật ngữ thống kê">
    <strong>Umami (đo bằng mã trên website, không cookie)</strong>
    <ul className="admin-analytics-definitions">
      <li><b>Người truy cập / phiên</b>: số người khác nhau, đếm theo phiên; một người dùng hai thiết bị có thể tính hai lần.</li>
      <li><b>Lượt truy cập</b>: mỗi lần mở website; hai lần cách nhau trên 30 phút là hai lượt.</li>
      <li><b>Lượt xem trang</b>: tổng số trang được mở.</li>
    </ul>
    <strong>Nhật ký IP (website tự ghi, giữ có thời hạn)</strong>
    <ul className="admin-analytics-definitions">
      <li><b>IP khác nhau</b>: đếm theo địa chỉ IP; nhiều người chung mạng chỉ là một IP, một người đổi mạng thành nhiều IP.</li>
    </ul>
    <p>Hai nguồn đo bằng hai cách nên số không khớp nhau là bình thường; trang này không cộng gộp chúng.</p>
  </AdminHelpTip>;
}

/** Tên ngắn của nguồn cho chấm trạng thái (phần trước dấu hai chấm; "Theo dõi IP nội bộ" rút thành "IP nội bộ"). */
const shortName = (label: string) => label.split(":")[0].replace("Theo dõi IP nội bộ", "IP nội bộ");

/**
 * Trạng thái nguồn số liệu gọn một dòng: chấm xanh + tên nguồn + giờ lấy số liệu, kèm giải thích thuật ngữ. Nguồn lỗi hoặc chưa cấu hình vẫn hiện nguyên nhãn đầy đủ.
 * Chi tiết (số liệu giữ tối đa 60 giây, giờ Việt Nam) nằm ở chú thích khi rê chuột.
 */
export function AnalyticsStatusBar({ sources, asOf, internalLastSeen }: { sources: AnalyticsSourceStatus[]; /** Thời điểm lấy số liệu Umami (ISO). */ asOf?: string; /** Lượt ghi IP mới nhất (ISO); chỉ tab Nhật ký IP có. */ internalLastSeen?: string | null }) {
  const asOfNote = asOf ? `Cập nhật lúc ${formatClock(asOf)} (giờ Việt Nam; số liệu giữ tối đa 60 giây)` : undefined;
  const lastSeenNote = internalLastSeen !== undefined ? (internalLastSeen ? `Bản ghi IP mới nhất: ${formatDateTime(internalLastSeen)}` : "Chưa có bản ghi IP nào") : undefined;
  return <div className="admin-analytics-status" role="status">
    {sources.map((source) => source.tone === "success"
      ? <span className="admin-analytics-status__item admin-analytics-status__live" key={source.label} title={[source.label, source.detail].filter(Boolean).join(" · ")}><i aria-hidden="true" />{shortName(source.label)}{source.detail ? <span className="admin-analytics-status__detail">{source.detail}</span> : null}</span>
      : <span className="admin-analytics-status__item" key={source.label}><AdminStatusBadge tone={source.tone}>{source.label}</AdminStatusBadge>{source.detail ? <span>{source.detail}</span> : null}</span>)}
    {asOf ? <time className="admin-analytics-status__item" dateTime={asOf} title={asOfNote}>{formatClock(asOf)}</time> : null}
    {lastSeenNote ? <span className="admin-analytics-status__item" title={lastSeenNote}>{internalLastSeen ? `Ghi mới nhất ${formatDateTime(internalLastSeen)}` : lastSeenNote}</span> : null}
    <Definitions />
  </div>;
}
