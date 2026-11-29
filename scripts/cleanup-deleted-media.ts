import { maintenance } from "@iorder/shared/server/system/maintenance";
import { describeScriptError } from "./lib/script-error";

// Dọn thùng rác media: xóa hẳn tệp đã xóa khỏi CMS quá 7 ngày (cả tệp trong kho lẫn dòng database), giữ lại tệp còn được dùng.
// Cùng logic với nút "Dọn ngay" ở CMS › Hệ thống › Tình trạng hệ thống (packages/shared/src/server/system/maintenance.service.ts).
// Lần chạy được ghi lại để màn Tình trạng hệ thống hiển thị (cả khi lỗi).
async function main() {
  const result = await maintenance.run("media-cleanup", null);
  console.log(result.summary);
}

void main().then(() => process.exit(0)).catch((error: unknown) => {
  console.error(`Không thể hoàn tất dọn media đã xóa: ${describeScriptError(error, "cleanup-deleted-media")}`);
  process.exit(1);
});
