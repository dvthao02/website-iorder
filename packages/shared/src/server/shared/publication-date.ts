/**
 * Ngày đăng: nội dung đã từng công khai thì giữ ngày đó qua mọi lần đổi trạng thái (nháp, lưu trữ,
 * đăng lại). Lịch còn ở tương lai chưa phải ngày công khai nên không được giữ.
 * Website lọc theo trạng thái (live-content.ts), nên nháp có ngày đăng vẫn không hiện.
 */
export function publicationDate(
  values: { status: string; scheduledAt: Date | null },
  before: { status: string; publishedAt: Date | null } | undefined,
  now: Date,
) {
  if (values.status === "scheduled") return values.scheduledAt;
  const kept = before?.publishedAt && before.publishedAt <= now ? before.publishedAt : null;
  return values.status === "published" ? kept ?? now : kept;
}
