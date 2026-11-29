import { maintenance } from "@iorder/shared/server/system/maintenance";
import { describeScriptError } from "./lib/script-error";

// Dọn "thùng rác" của CMS: nội dung đã xóa mềm (deleted_at) quá hạn và các dòng tạm đã hết hạn.
// Mặc định chỉ ĐẾM (dry-run); thêm --apply mới xóa thật. --days N đổi số ngày giữ lại (mặc định 30).
//   pnpm db:cleanup-content                 đếm những gì sẽ dọn
//   pnpm db:cleanup-content --apply         dọn thật
// Cùng logic với nút "Dọn ngay" ở CMS › Hệ thống › Tình trạng hệ thống (packages/shared/src/server/system/maintenance.service.ts).
// Xóa mềm giữ lại để khôi phục nhầm lẫn; quá hạn thì xóa hẳn (bản sửa đổi, khối, phân loại đi kèm tự xóa theo khóa ngoại CASCADE).
// Media không nằm ở đây: dùng pnpm db:cleanup-media (cần xóa cả tệp trong S3).
const apply = process.argv.includes("--apply");
const daysIndex = process.argv.indexOf("--days");
const days = daysIndex >= 0 ? Number(process.argv[daysIndex + 1]) : 30;
if (!Number.isInteger(days) || days < 1 || days > 3650) {
  console.error("--days phải là số nguyên từ 1 đến 3650.");
  process.exit(1);
}

async function main() {
  // Chỉ lần dọn thật (--apply) mới tính là một lần chạy; chạy đếm thử không ghi gì.
  const result = apply ? await maintenance.run("content-cleanup", null, { days }) : await maintenance.preview("content-cleanup", { days });
  console.log(`${apply ? "Đã dọn" : "Sẽ dọn (chưa xóa, thêm --apply để xóa)"} — nội dung xóa mềm quá ${days} ngày và dòng tạm hết hạn:`);
  if (!result.lines.length) console.log("  Không có gì để dọn.");
  for (const line of result.lines) console.log(`  ${line.label}: ${line.count}`);
}

void main().then(() => process.exit(0)).catch((error: unknown) => {
  console.error(`Không thể dọn nội dung đã xóa: ${describeScriptError(error, "cleanup-deleted-content")}`);
  process.exit(1);
});
