"use client";

import { LoaderCircle, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { backupUploadFileProblem } from "@iorder/shared/server/backup/backup-upload-contract";
import { AdminApiError } from "@/lib/admin-api";
import { formatBackupSize, formatBackupStamp } from "@/lib/backup-format";
import { uploadBackupFile, type BackupUploadStep } from "@/lib/backup-upload-client";
import { AdminButton } from "./ui/admin-button";
import { useAdminToast } from "./ui/admin-feedback";
import { AdminInput } from "./ui/admin-input";

const stepLabel: Record<BackupUploadStep, string> = { starting: "Đang xác nhận mật khẩu…", sending: "Đang tải lên", checking: "Đang kiểm tra bản sao lưu…" };

/**
 * Tải gói .zip (tải về từ màn này) hoặc tệp .dump của pg_dump lên máy chủ. Cần nhập mật khẩu của chính tài khoản đang đăng nhập;
 * bản tải lên chỉ vào danh sách "Bản sao lưu trên máy này", muốn dùng phải bấm Phục hồi như mọi bản khác.
 */
export function BackupUploadForm() {
  const router = useRouter();
  const { show } = useAdminToast();
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [progress, setProgress] = useState<{ step: BackupUploadStep; sent: number; total: number } | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const busy = progress !== null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!file || !password || busy) return;
    const problem = backupUploadFileProblem(file);
    if (problem) { show(problem, "error"); return; }
    setProgress({ step: "starting", sent: 0, total: file.size });
    try {
      const result = await uploadBackupFile(file, password, undefined, (step, sent, total) => setProgress({ step, sent, total }));
      show(`Đã nhận bản sao lưu lúc ${formatBackupStamp(result.stamp)}. Bấm "Phục hồi" ở danh sách để dùng bản này.`, "success");
      setFile(null);
      setPassword("");
      setInputKey((key) => key + 1);
      router.refresh();
    } catch (error) {
      show(error instanceof Error ? error.message : "Không kết nối được máy chủ.", "error");
      // Sai mật khẩu: giữ nguyên tệp đã chọn, xóa ô mật khẩu để nhập lại.
      if (error instanceof AdminApiError && (error.code === "INVALID_PASSWORD" || error.code === "RATE_LIMITED")) { setPassword(""); document.getElementById("backup-upload-password")?.focus(); }
    } finally {
      setProgress(null);
    }
  }

  return <form className="admin-backup__upload" onSubmit={(event) => void submit(event)}>
    <label htmlFor="backup-upload-file">Tệp bản sao lưu (.zip hoặc .dump)</label>
    <input accept=".zip,.dump,application/zip" className="admin-input" disabled={busy} id="backup-upload-file" key={inputKey} onChange={(event) => setFile(event.target.files?.[0] ?? null)} type="file" />
    <label htmlFor="backup-upload-password">Mật khẩu của bạn</label>
    <AdminInput autoComplete="current-password" disabled={busy} id="backup-upload-password" onChange={(event) => setPassword(event.target.value)} placeholder="Mật khẩu tài khoản đang đăng nhập" type="password" value={password} />
    {busy && progress ? <div aria-live="polite" className="admin-backup__upload-progress" role="status">
      <progress max={progress.total} value={progress.sent} />
      <span>{stepLabel[progress.step]}{progress.step === "sending" ? ` ${formatBackupSize(progress.sent)} / ${formatBackupSize(progress.total)}` : ""}</span>
    </div> : null}
    <div className="admin-backup__actions">
      <AdminButton disabled={busy || !file || !password} leadingIcon={busy ? <LoaderCircle aria-hidden="true" className="admin-content-actions__spinner" size={16} /> : <Upload aria-hidden="true" size={16} />} type="submit">{busy ? "Đang tải lên…" : "Tải lên"}</AdminButton>
    </div>
    <p className="admin-help">Chỉ nhận gói .zip tải về từ chính màn này (gồm tệp .dump và SHA256SUMS) hoặc tệp .dump của pg_dump -Fc; tối đa 1 GB. Máy chủ kiểm checksum và đọc thử mục lục trước khi đưa vào danh sách; chưa phục hồi gì cho tới khi bạn bấm Phục hồi.</p>
  </form>;
}
