import type { ResolvingMetadata } from "next";
import { BranchProductsPage, branchProductsMetadata, type BranchProductsSearchParams } from "@/components/site/branch/branch-products-page";

export const revalidate = 0;

type Props = { params: Promise<{ site: string }>; searchParams: BranchProductsSearchParams };

export async function generateMetadata({ params, searchParams }: Props, parent: ResolvingMetadata) { return branchProductsMetadata((await params).site, searchParams, parent); }
export default async function BranchProducts({ params, searchParams }: Props) { return <BranchProductsPage searchParams={searchParams} siteId={(await params).site} />; }
