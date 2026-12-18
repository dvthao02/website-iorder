"use client";

import { useState } from "react";

import { GmailConnectionCard } from "./gmail-connection-card";
import { IntegrationSecretsPanel } from "./integration-secrets-panel";

/** Màn Gmail báo liên hệ: kết nối Gmail, và ngay dưới là mã khách Google (Client ID) mà kết nối cần. Lưu mã xong thì thẻ Gmail tải lại tình trạng. */
export function GmailSettings() {
  const [round, setRound] = useState(0);
  return <div className="admin-status-stack admin-status-stack--wide">
    <GmailConnectionCard key={round} />
    <IntegrationSecretsPanel onChanged={() => setRound((value) => value + 1)} tools={["gmail"]} />
  </div>;
}
