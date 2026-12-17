import type { MetadataRoute } from "next";
import { robotsRules } from "@iorder/shared/server/publishing/ai-crawlers";
import { getPublishingConfig } from "@/lib/backend";

export const revalidate = 0;

export default async function robots(): Promise<MetadataRoute.Robots> {
  const config = await getPublishingConfig();
  return { rules: robotsRules(config, ["/admin/", "/api/", "/cms-preview", "/stats/"]), sitemap: config.siteUrl ? new URL("/sitemap.xml", config.siteUrl).toString() : undefined };
}
