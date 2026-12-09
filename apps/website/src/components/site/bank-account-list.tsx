import { Landmark } from "lucide-react";
import type { BankAccount } from "@iorder/shared/server/settings/profile.contract";
import { Card, gridColumns } from "@/components/ui";
import { getT } from "@/lib/messages";
import { BankCopyButton } from "./bank-copy-button";

// Thẻ tài khoản ngân hàng của công ty (nhập ở CMS › Cài đặt › Thông tin doanh nghiệp): số tài khoản to, dễ đọc, có nút sao chép.
export async function BankAccountList({ accounts }: { accounts: BankAccount[] }) {
  const t = await getT();
  return <div className={`grid gap-5 ${gridColumns(accounts.length)}`}>{accounts.map((account, index) => <Card className="feature-card m-0 flex flex-col gap-4" key={`${account.bankName}-${account.accountNumber}-${index}`}>
    <div className="flex items-center gap-3">
      <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-100 text-brand-700"><Landmark size={22} /></span>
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
  </Card>)}</div>;
}
