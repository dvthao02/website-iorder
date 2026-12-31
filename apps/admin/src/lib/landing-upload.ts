import { landingCommonRoot, landingContentType, landingMaxFileBytes, landingMaxFiles, landingMaxTotalBytes, landingPathProblemText, readLandingPath } from "@iorder/shared/server/landing-sites/landing-sites.contract";

// Chuẩn bị mã nguồn landing ở trình duyệt trước khi tải lên: bỏ thư mục bao ngoài, lọc tệp không dùng, chia lượt vừa trần mỗi yêu cầu.

export type LandingUploadSource = { name: string; size: number; read: () => Promise<Uint8Array<ArrayBuffer>> };
export type LandingUploadFile = LandingUploadSource & { path: string };
export type LandingUploadPlan = { files: LandingUploadFile[]; skipped: Array<{ name: string; reason: string }>; totalBytes: number; error: string | null };

/** `folder`: đặt các tệp vào thư mục này ("images"); `stripRoot`: bỏ thư mục bao ngoài chung của gói .zip hoặc thư mục vừa chọn. */
export function planLandingUpload(sources: readonly LandingUploadSource[], { folder = "", stripRoot = true }: { folder?: string; stripRoot?: boolean } = {}): LandingUploadPlan {
  const skipped: LandingUploadPlan["skipped"] = [];
  const kept: Array<{ source: LandingUploadSource; path: string }> = [];
  for (const source of sources) {
    const read = readLandingPath(source.name);
    if ("path" in read) { kept.push({ source, path: read.path }); continue; }
    // `_next` nằm trong thư mục bao ngoài vẫn được xét lại sau khi bỏ thư mục đó ở dưới; tệp ẩn, tệp hệ thống thì bỏ lặng lẽ.
    if (read.problem !== "ignored") skipped.push({ name: source.name, reason: landingPathProblemText[read.problem] });
  }
  const root = stripRoot ? landingCommonRoot(kept.map((item) => item.path)) : "";
  const prefix = folder.trim().replaceAll("\\", "/").replace(/^\/+|\/+$/g, "");
  const files = new Map<string, LandingUploadFile>();
  for (const { source, path } of kept) {
    const read = readLandingPath(`${prefix ? `${prefix}/` : ""}${path.slice(root.length)}`);
    if (!("path" in read)) { skipped.push({ name: source.name, reason: landingPathProblemText[read.problem] }); continue; }
    if (source.size > landingMaxFileBytes) { skipped.push({ name: source.name, reason: "lớn hơn 8 MB; video dài nên đăng YouTube rồi nhúng vào trang" }); continue; }
    files.set(read.path, { ...source, path: read.path });
  }
  const list = [...files.values()].sort((a, b) => a.path.localeCompare(b.path));
  const totalBytes = list.reduce((sum, file) => sum + file.size, 0);
  const error = !list.length ? "Không có tệp nào dùng được. Hãy chọn mã nguồn tĩnh (HTML, CSS, JS, ảnh, phông chữ)."
    : list.length > landingMaxFiles ? `Có ${list.length.toLocaleString("vi-VN")} tệp, vượt giới hạn ${landingMaxFiles.toLocaleString("vi-VN")} tệp. Hãy tải bản đã build, không kèm mã nguồn gốc.`
      : totalBytes > landingMaxTotalBytes ? "Tổng dung lượng vượt 200 MB. Hãy nén ảnh hoặc chuyển video sang YouTube." : null;
  return { files: list, skipped, totalBytes, error };
}

const batchMaxFiles = 40;
/** Chia tệp thành từng lượt tải lên, mỗi lượt không quá 8 MB và 40 tệp. */
export function batchLandingFiles<File extends { size: number }>(files: readonly File[]): File[][] {
  const batches: File[][] = [];
  let bytes = 0;
  for (const file of files) {
    const current = batches.at(-1);
    if (!current || current.length >= batchMaxFiles || bytes + file.size > landingMaxFileBytes) { batches.push([file]); bytes = file.size; }
    else { current.push(file); bytes += file.size; }
  }
  return batches;
}

/** Thân yêu cầu cho một lượt tải lên (trường `files`, đúng thứ tự). */
export async function landingUploadForm(files: readonly LandingUploadFile[]): Promise<FormData> {
  const form = new FormData();
  for (const file of files) form.append("files", new Blob([await file.read()], { type: landingContentType(file.path) ?? "application/octet-stream" }), "tep");
  return form;
}
