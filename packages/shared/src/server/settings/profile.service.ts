import { profileInputSchema } from "./profile.contract";
import { findSiteProfile, saveSiteProfile } from "./profile.repository";
import { validateImageMedia } from "@iorder/shared/server/media/media.service";

function serialize(row: NonNullable<Awaited<ReturnType<typeof findSiteProfile>>>) {
  const { companyName, legalName, taxCode, hotline, supportEmail, salesEmail, address, workingHours, bankAccounts, logoMediaId } = row;
  return profileInputSchema.parse({ companyName, legalName, taxCode, hotline, supportEmail, salesEmail, address, workingHours, bankAccounts, logoMediaId });
}

export async function getSiteProfile() {
  const row = await findSiteProfile();
  return row ? serialize(row) : null;
}

// Giá trị và version đọc từ cùng một dòng để CMS không nhận dữ liệu cũ kèm version mới.
export async function getSiteProfileWithVersion() {
  const row = await findSiteProfile();
  return { profile: row ? serialize(row) : null, version: row?.version ?? 0 };
}

export async function updateSiteProfile(input: unknown, userId: string, expectedVersion?: number) {
  const values = profileInputSchema.parse(input);
  await validateImageMedia(values.logoMediaId, ["logoMediaId"]);
  for (const [index, account] of values.bankAccounts.entries()) {
    await validateImageMedia(account.logoMediaId, ["bankAccounts", index, "logoMediaId"]);
    await validateImageMedia(account.qrMediaId, ["bankAccounts", index, "qrMediaId"]);
  }
  const saved = await saveSiteProfile(values, userId, expectedVersion);
  return { profile: serialize(saved), version: saved.version };
}
