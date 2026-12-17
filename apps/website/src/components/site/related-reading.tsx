import { ArrowRight } from "lucide-react";

import { sectionFrame } from "@iorder/shared/server/pages/block-layout";
import { FrameSection, SectionHeading } from "@/components/ui";
import { getPublishedPostSummaries } from "@/lib/backend";
import { getT } from "@/lib/messages";
import { pickRelatedReading } from "@/lib/news";
import { PostRows } from "./post-collection";
import { SiteLink as Link } from "./site-link";

/**
 * "Đọc thêm" cuối trang sản phẩm, giải pháp và trang danh sách: bài viết, hướng dẫn liên quan tới chủ đề của trang (không đủ thì bài mới nhất),
 * kèm lối sang Tin tức và Hướng dẫn. Trang sản phẩm thường được Google đọc trước, nên đây là đường Google tìm tới bài viết mới.
 */
export async function RelatedReading({ topic, tone = "white" }: { topic: string; tone?: "white" | "tinted" }) {
  const [t, posts] = await Promise.all([getT(), getPublishedPostSummaries().catch(() => [])]);
  const { posts: picked, related } = pickRelatedReading(posts, topic, 4);
  if (!picked.length) return null;
  const title = t(related ? "reading.relatedTitle" : "reading.latestTitle");
  return <FrameSection frame={sectionFrame(undefined, { fallback: tone, darkAllowed: false, spacing: "md" })} label={title}>
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
      <SectionHeading align="left" className="mb-0" eyebrow={t("reading.eyebrow")} title={title} />
      <p className="m-0 flex flex-wrap gap-x-6 gap-y-2 font-semibold">
        <Link className="group inline-flex items-center gap-1 text-brand-700 hover:text-brand-600" href="/news">{t("reading.allNews")}<ArrowRight aria-hidden="true" className="transition group-hover:translate-x-0.5" size={16} /></Link>
        <Link className="group inline-flex items-center gap-1 text-brand-700 hover:text-brand-600" href="/support/guides">{t("reading.allGuides")}<ArrowRight aria-hidden="true" className="transition group-hover:translate-x-0.5" size={16} /></Link>
      </p>
    </div>
    <PostRows posts={picked} t={t} />
  </FrameSection>;
}
