/**
 * Ngày đăng: nội dung đã từng công khai thì giữ ngày đó qua mọi lần đổi trạng thái (nháp, lưu trữ,
 * đăng lại). Lịch còn ở tương lai chưa phải ngày công khai nên không được giữ.
 * Website lọc theo trạng thái (live-content.ts), nên nháp có ngày đăng vẫn không hiện.
 * `chosen` là ngày người vận hành chỉnh tay (đã kiểm không ở tương lai); hẹn giờ thì vẫn lấy giờ hẹn.
 */
export function publicationDate(
  values: { status: string; scheduledAt: Date | null },
  before: { status: string; publishedAt: Date | null } | undefined,
  now: Date,
  chosen?: Date,
) {
  if (values.status === "scheduled") return values.scheduledAt;
  if (chosen) return chosen;
  const kept = before?.publishedAt && before.publishedAt <= now ? before.publishedAt : null;
  return values.status === "published" ? kept ?? now : kept;
}
