"use client";

import { Rocket } from "lucide-react";
import { useEffect, useState } from "react";

import { isLandingTextFile, landingMaxTextBytes, landingPathProblemText, readLandingPath, type LandingSiteDetail } from "@iorder/shared/server/landing-sites/landing-sites.contract";
import { adminApiError, readAdminJson } from "@/lib/admin-api";
import { saveLandingFiles } from "./landing-upload-panel";
import { AdminButton } from "./ui/admin-button";
import { useAdminConfirm } from "./ui/admin-confirm-dialog";
import { AdminNotice, useAdminToast } from "./ui/admin-feedback";
import { AdminFormField } from "./ui/admin-form-field";
import { AdminInput } from "./ui/admin-input";
import { useAdminPermissions } from "./ui/admin-permissions";
import { AdminSidePanel } from "./ui/admin-side-panel";
import { useNavigationGuard } from "./ui/use-navigation-guard";
import { landingApi, publishLanding, publishedMessage, useLandingAction } from "./use-landing-action";

/** Khung sửa một tệp chữ (HTML, CSS, JS…); `path` null là tạo tệp mới. Lưu rồi đưa lên mạng luôn, hoặc chỉ lưu nháp để xem trước. */
export function LandingFileEditor({ onClose, path, site }: { onClose: () => void; path: string | null; site: LandingSiteDetail }) {
  const { can } = useAdminPermissions();
  const { confirm } = useAdminConfirm();
  const { show } = useAdminToast();
  const { busy, run } = useLandingAction();
  const [name, setName] = useState(path ?? "");
  const [saved, setSaved] = useState(path === null ? "" : null as string | null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const dirty = saved !== null && (text !== saved || (path === null && name !== ""));
  useNavigationGuard(dirty);

  useEffect(() => {
    if (path === null) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(`${landingApi(site.id, "/files")}?path=${encodeURIComponent(path)}`, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw adminApiError(await readAdminJson(response), "Không mở được tệp.", response.status);
        const content = new TextDecoder("utf-8", { fatal: true }).decode(await response.arrayBuffer());
        setText(content);
        setSaved(content);
      } catch (cause) {
        if (controller.signal.aborted) return;
        setError(cause instanceof TypeError ? "Tệp không phải UTF-8 hoặc mất kết nối nên không sửa được ở đây. Hãy tải về, sửa rồi tải lên lại." : cause instanceof Error ? cause.message : "Không mở được tệp.");
      }
    })();
    return () => controller.abort();
  }, [path, site.id]);

  async function close() {
    if (busy) return;
    if (dirty && !await confirm({ title: "Bỏ thay đổi chưa lưu?", message: "Nội dung vừa sửa sẽ mất.", confirmLabel: "Bỏ thay đổi", tone: "danger" })) return;
    onClose();
  }

  async function save(goLive: boolean) {
    const read = readLandingPath(name);
    if (!("path" in read)) { show(`Tên tệp chưa dùng được: ${landingPathProblemText[read.problem]}.`, "error"); return; }
    if (!isLandingTextFile(read.path)) { show("Chỉ tạo được tệp chữ (.html, .css, .js, .json, .txt, .xml, .svg). Ảnh và phông chữ hãy tải lên.", "error"); return; }
    if (goLive && read.path !== "index.html" && !site.files.some((file) => file.path === "index.html")) { show("Chưa có index.html ở thư mục gốc nên chưa đưa lên mạng được. Hãy bấm Chỉ lưu nháp rồi thêm tệp này.", "error"); return; }
    if (path === null && site.files.some((file) => file.path === read.path)) { show(`Đã có tệp ${read.path}. Hãy mở tệp đó để sửa.`, "error"); return; }
    const bytes = new TextEncoder().encode(text);
    if (bytes.length > landingMaxTextBytes) { show("Tệp sửa trong CMS tối đa 1 MB. Tệp lớn hơn hãy tải lên.", "error"); return; }
    if (await run("save", async () => {
      const updated = await saveLandingFiles(site, [{ name: read.path, path: read.path, size: bytes.length, read: async () => bytes }], "merge");
      if (!goLive) return `Đã lưu ${read.path} vào bản nháp.`;
      await publishLanding(updated, `${path === null ? "Thêm" : "Sửa"} ${read.path}`);
      return publishedMessage(site);
    })) onClose();
  }

  return <AdminSidePanel className="admin-landing-editor" closeLabel="Đóng" footer={<>
    <AdminButton disabled={Boolean(busy) || !dirty} onClick={() => void save(false)} permission="settings.update" variant="secondary">Chỉ lưu nháp</AdminButton>
    <AdminButton disabled={Boolean(busy) || !dirty} leadingIcon={<Rocket aria-hidden="true" size={16} />} onClick={() => void save(true)} permission="settings.update">{busy ? "Đang lưu…" : "Lưu và đưa lên mạng"}</AdminButton>
  </>} isOpen label={path ?? "Tạo tệp mới"} onClose={close}>
    <div className="admin-landing-panel">
      <h2>{path ?? "Tạo tệp mới"}</h2>
      {path === null ? <AdminFormField hint="Kèm thư mục nếu cần, ví dụ gioi-thieu/index.html." id="landing-file-name" label="Tên tệp"><AdminInput id="landing-file-name" onChange={(event) => setName(event.target.value)} placeholder="index.html" value={name} /></AdminFormField> : null}
      {error ? <AdminNotice tone="error">{error}</AdminNotice> : saved === null ? <p>Đang mở tệp…</p>
        : <textarea aria-label="Nội dung tệp" autoCapitalize="off" autoComplete="off" className="admin-input admin-landing-code" onChange={(event) => setText(event.target.value)} readOnly={!can("settings.update")} spellCheck={false} value={text} wrap="off" />}
    </div>
  </AdminSidePanel>;
}
