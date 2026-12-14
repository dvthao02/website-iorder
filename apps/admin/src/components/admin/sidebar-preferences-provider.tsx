"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

import { requestAdminJson } from "@/lib/admin-api";

import { isDefaultSidebarPreferences, legacySidebarStorageKey, readSidebarPreferences, type SidebarGroup, type SidebarPreferences } from "./sidebar-preferences";
import { useAdminToast } from "./ui/admin-feedback";

const preferencesUrl = "/api/v1/admin/account/preferences";
const saveDelayMs = 600;

type SidebarPreferencesContextValue = { preferences: SidebarPreferences; save: (next: SidebarPreferences) => void };
const SidebarPreferencesContext = createContext<SidebarPreferencesContextValue | null>(null);

/**
 * Tùy chỉnh thanh bên của tài khoản: giá trị ban đầu do máy chủ đọc sẵn (không nháy giao diện mặc định), đổi thì áp ngay rồi lưu
 * lên tài khoản sau một nhịp ngắn (kéo thả, bấm liên tiếp chỉ gửi một lần). Đóng tab khi chưa kịp gửi thì gửi nốt bằng keepalive.
 * Lỗi lưu báo bằng toast; thanh bên vẫn giữ thay đổi trong phiên này.
 */
export function SidebarPreferencesProvider({ children, initial }: { children: ReactNode; initial: SidebarPreferences }) {
  const [preferences, setPreferences] = useState(initial);
  const { show: showToast } = useAdminToast();
  const pending = useRef<SidebarPreferences | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    const value = pending.current;
    if (!value) return;
    pending.current = null;
    try {
      await requestAdminJson(preferencesUrl, "PUT", { sidebar: value }, "Không lưu được tùy chỉnh thanh bên. Vui lòng thử lại.");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Không lưu được tùy chỉnh thanh bên. Vui lòng thử lại.", "error");
    }
  }, [showToast]);

  const save = useCallback((next: SidebarPreferences) => {
    setPreferences(next);
    pending.current = next;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { void flush(); }, saveDelayMs);
  }, [flush]);

  useEffect(() => {
    const sendNow = () => {
      const value = pending.current;
      if (!value) return;
      pending.current = null;
      void fetch(preferencesUrl, { method: "PUT", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ sidebar: value }) });
    };
    window.addEventListener("pagehide", sendNow);
    return () => { window.removeEventListener("pagehide", sendNow); sendNow(); };
  }, []);

  // Tùy chỉnh cũ lưu trong trình duyệt (trước khi lưu theo tài khoản): tài khoản chưa có tùy chỉnh thì chuyển lên một lần; sau đó xóa.
  useEffect(() => {
    let raw: string | null = null;
    try { raw = window.localStorage.getItem(legacySidebarStorageKey); window.localStorage.removeItem(legacySidebarStorageKey); } catch { return; }
    if (!raw || !isDefaultSidebarPreferences(initial)) return;
    let legacy: unknown;
    try { legacy = JSON.parse(raw); } catch { return; }
    const migrated = readSidebarPreferences({ sidebar: legacy });
    if (isDefaultSidebarPreferences(migrated)) return;
    // Lưu lên tài khoản trước rồi mới áp (người dùng chưa kịp chỉnh gì khác thì mới thay), để không ghi đè thay đổi mới hơn.
    requestAdminJson(preferencesUrl, "PUT", { sidebar: migrated }, "Không chuyển được tùy chỉnh thanh bên cũ lên tài khoản.")
      .then(() => setPreferences((current) => isDefaultSidebarPreferences(current) ? migrated : current))
      .catch(() => { /* bỏ qua: thanh bên mặc định vẫn dùng được, người dùng chỉnh lại được */ });
  }, [initial]);

  return <SidebarPreferencesContext.Provider value={{ preferences, save }}>{children}</SidebarPreferencesContext.Provider>;
}

export function useSidebarPreferences() {
  const value = useContext(SidebarPreferencesContext);
  if (!value) throw new Error("useSidebarPreferences phải được dùng bên trong SidebarPreferencesProvider.");
  return value;
}

/** Cây thanh bên người đang đăng nhập được thấy (theo quyền, chưa áp tùy chỉnh): khung CMS cung cấp cho màn tùy chỉnh. */
export const SidebarNavigationContext = createContext<SidebarGroup[]>([]);
export function useSidebarNavigation() {
  return useContext(SidebarNavigationContext);
}
