import type { ResolvingMetadata } from "next";
import { BranchHomePage, branchHomeMetadata } from "@/components/site/branch/branch-home-page";

export const revalidate = 0;

type Props = { params: Promise<{ site: string }> };

export async function generateMetadata({ params }: Props, parent: ResolvingMetadata) { return branchHomeMetadata((await params).site, parent); }
export default async function BranchHome({ params }: Props) { return <BranchHomePage siteId={(await params).site} />; }
