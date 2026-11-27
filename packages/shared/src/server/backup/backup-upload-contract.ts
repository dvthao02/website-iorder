import { z } from "zod";

// Hằng số và lược đồ dùng chung cho tải bản sao lưu lên (CMS gửi từng mảnh, Backend ghép lại). Không import module Node để
// trình duyệt dùng được. Mảnh nhỏ hơn nhiều so với giới hạn 10 MB mà Next đệm cho mỗi request đi qua proxy.ts, nên không cần
// chỉnh proxyClientMaxBodySize và không phải đệm cả tệp trong bộ nhớ.
export const backupUploadChunkBytes = 4 * 1024 * 1024;
/** Tệp tải lên (.zip hoặc .dump) tối đa 1 GB; cũng là trần dung lượng giải nén của .zip. */
export const backupUploadMaxBytes = 1024 * 1024 * 1024;

export const backupUploadIdSchema = z.string().regex(/^[0-9a-f]{48}$/);
export const backupUploadPasswordSchema = z.string().min(1, "Hãy nhập mật khẩu của bạn.").max(256);
export const backupUploadStartSchema = z.object({
  password: backupUploadPasswordSchema,
  fileName: z.string().trim().min(1).max(255),
  size: z.number().int().positive().max(backupUploadMaxBytes),
});

/** Số mảnh cần gửi cho một tệp (tệp rỗng không gửi được). */
export function backupUploadChunkCount(size: number) {
  return Math.ceil(size / backupUploadChunkBytes);
}

/** Tệp chọn ở trình duyệt: chỉ gói .zip tải về từ CMS hoặc tệp .dump của pg_dump; kiểm lại nội dung ở Backend. */
export function backupUploadFileProblem(file: { name: string; size: number }): string | null {
  if (!/\.(zip|dump)$/i.test(file.name)) return "Chỉ nhận gói .zip tải về từ CMS hoặc tệp .dump.";
  if (file.size <= 0) return "Tệp rỗng.";
  if (file.size > backupUploadMaxBytes) return `Tệp lớn hơn ${backupUploadMaxBytes / 1024 / 1024 / 1024} GB. Hãy chép trực tiếp thư mục sao lưu vào máy chủ.`;
  return null;
}
