import { defaultFooterConfig, footerConfigSchema } from "./footer-config.contract";
import { findFooterConfig, saveFooterConfig } from "./footer-config.repository";
import { parseStoredSetting } from "./stored-setting";

function parseFooterConfig(value: unknown) {
  return parseStoredSetting(footerConfigSchema, value ?? defaultFooterConfig, "footer_config", defaultFooterConfig) ?? defaultFooterConfig;
}

export async function getFooterConfig() {
  return parseFooterConfig((await findFooterConfig())?.value);
}

export async function getFooterConfigWithVersion() {
  const row = await findFooterConfig();
  return { config: parseFooterConfig(row?.value), version: row?.version ?? 0 };
}

export async function updateFooterConfig(input: unknown, userId: string, expectedVersion?: number) {
  const values = footerConfigSchema.parse(input);
  const saved = await saveFooterConfig(values, userId, expectedVersion);
  return { config: values, version: saved.version };
}
