"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const endpoint = "/api/v1/visits";

type ClientHints = { getHighEntropyValues: (hints: string[]) => Promise<{ model?: string; platformVersion?: string }> };

// Chrome, Edge, Cốc Cốc, Samsung Internet giấu tên máy trong user agent nhưng trả lời khi hỏi qua client hints. Safari và Firefox không có API này.
async function deviceHints() {
  try {
    const hints = (navigator as Navigator & { userAgentData?: ClientHints }).userAgentData;
    const { model, platformVersion } = (await hints?.getHighEntropyValues(["model", "platformVersion"])) ?? {};
    return { ...(model ? { model: model.slice(0, 60) } : {}), ...(platformVersion ? { osVersion: platformVersion.slice(0, 20) } : {}) };
  } catch {
    return {};
  }
}

function send(body: string) {
  try {
    const queued = navigator.sendBeacon?.(endpoint, new Blob([body], { type: "application/json" }));
    if (!queued) void fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true }).catch(() => undefined);
  } catch {
    // Số liệu phụ: lỗi gửi không được ảnh hưởng trang.
  }
}

// Báo cho Backend biết có người vừa mở một trang để ghi lượt truy cập kèm địa chỉ IP (CMS › Thống kê truy cập › Địa chỉ IP truy cập).
// IP do Backend đọc từ header chứ không do trình duyệt gửi. Chỉ gửi đường dẫn (không có chuỗi truy vấn) và trang trước đó ở lần mở đầu tiên.
// Bot không chạy JavaScript nên không đi qua đây; Backend còn lọc thêm theo user agent. Không dùng cookie, không lưu gì ở trình duyệt.
export function VisitBeacon() {
  const pathname = usePathname();
  const opened = useRef(false);
  useEffect(() => {
    const firstOpen = !opened.current;
    opened.current = true;
    if (!pathname || pathname.startsWith("/cms-preview")) return;
    const visit = { path: pathname, host: window.location.hostname, ...(firstOpen && document.referrer ? { referrer: document.referrer.slice(0, 500) } : {}) };
    void deviceHints().then((device) => send(JSON.stringify({ ...visit, ...device })));
  }, [pathname]);
  return null;
}
