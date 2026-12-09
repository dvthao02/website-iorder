import Image from "next/image";
import { Landmark } from "lucide-react";
import type { BankAccount } from "@iorder/shared/server/settings/profile.contract";
import { Card, gridColumns } from "@/components/ui";
import { getMediaById } from "@/lib/backend";
import { builtInBankLogo } from "@/lib/bank-logo";
import { getT } from "@/lib/messages";
import { BankCopyButton } from "./bank-copy-button";

// Thẻ tài khoản ngân hàng của công ty (nhập ở CMS › Cài đặt › Thông tin doanh nghiệp): số tài khoản to, dễ đọc, có nút sao chép;
// logo ngân hàng và mã QR nhận tiền hiện khi đã tải lên (tải ảnh lỗi thì bỏ qua ảnh).
export async function BankAccountList({ accounts }: { accounts: BankAccount[] }) {
  const t = await getT();
  const withMedia = await Promise.all(accounts.map(async (account) => ({ ...account, logo: account.logoMediaId ? await getMediaById(account.logoMediaId) : null, qr: account.qrMediaId ? await getMediaById(account.qrMediaId) : null })));
  return <div className={`grid gap-5 ${gridColumns(accounts.length)}`}>{withMedia.map((account, index) => <Card className="feature-card m-0 flex flex-col gap-4" key={`${account.bankName}-${account.accountNumber}-${index}`}>
    <div className="flex items-center gap-3">
      {account.logo
        ? <Image alt="" className="h-11 w-auto max-w-32 shrink-0 object-contain" height={account.logo.height ?? 44} src={account.logo.url} width={account.logo.width ?? 128} />
        : builtInBankLogo(account.bankName)
          // Logo có sẵn theo tên ngân hàng.
          ? <Image alt="" className="h-9 w-auto max-w-40 shrink-0 object-contain" height={48} src={builtInBankLogo(account.bankName)!} width={240} />
          : <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-100 text-brand-700"><Landmark size={22} /></span>}
      <h3 className="m-0 text-lg font-bold text-ink">{account.bankName}</h3>
    </div>
    <dl className="m-0 grid gap-3">
      <div>
        <dt className="text-small text-muted">{t("bank.accountNumber")}</dt>
        <dd className="m-0 mt-1 flex flex-wrap items-center justify-between gap-3">
          <span className="text-2xl font-bold tracking-wide text-ink tabular-nums">{account.accountNumber}</span>
          <BankCopyButton value={account.accountNumber} />
        </dd>
      </div>
      <div>
        <dt className="text-small text-muted">{t("bank.accountName")}</dt>
        <dd className="m-0 mt-1 text-body font-semibold text-ink">{account.accountName}</dd>
      </div>
      {account.branch ? <div>
        <dt className="text-small text-muted">{t("bank.branch")}</dt>
        <dd className="m-0 mt-1 text-body text-ink/80">{account.branch}</dd>
      </div> : null}
    </dl>
    {account.qr ? <a aria-label={t("bank.qrOpen", { bank: account.bankName })} className="mt-auto flex items-center gap-3 self-start text-small text-muted" href={account.qr.url} rel="noopener noreferrer" target="_blank">
      <Image alt={t("bank.qrAlt", { bank: account.bankName, number: account.accountNumber })} className="size-32 rounded-lg border border-line bg-white p-1.5 object-contain" height={128} src={account.qr.url} width={128} />
      {t("bank.qrHint")}
    </a> : null}
  </Card>)}</div>;
}
