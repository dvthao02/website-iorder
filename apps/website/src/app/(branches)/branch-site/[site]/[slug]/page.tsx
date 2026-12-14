import type { ResolvingMetadata } from "next";
import { BranchSubPage, branchSubPageMetadata } from "@/components/site/branch/branch-sub-page";

export const revalidate = 0;

type Props = { params: Promise<{ site: string; slug: string }> };

export async function generateMetadata({ params }: Props, parent: ResolvingMetadata) { const { site, slug } = await params; return branchSubPageMetadata(site, slug, parent); }
export default async function BranchSub({ params }: Props) { const { site, slug } = await params; return <BranchSubPage segment={slug} siteId={site} />; }
