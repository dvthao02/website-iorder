import type { ResolvingMetadata } from "next";
import { BranchProductPage, branchProductMetadata } from "@/components/site/branch/branch-product-page";

export const revalidate = 0;

type Props = { params: Promise<{ site: string; slug: string }> };

export async function generateMetadata({ params }: Props, parent: ResolvingMetadata) { const { site, slug } = await params; return branchProductMetadata(site, slug, parent); }
export default async function BranchProduct({ params }: Props) { const { site, slug } = await params; return <BranchProductPage siteId={site} slug={slug} />; }
