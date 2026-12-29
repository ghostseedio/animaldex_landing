import type {Metadata} from "next";
import {notFound, redirect} from "next/navigation";
import {getBlogIndexMetadata, renderBlogIndex} from "@/app/[locale]/(composited)/blog/_components/blog-index";
import {blogPagination, parsePageParam} from "@/data/hub-pagination";
import {getLocalePath} from "@/lib/site";

// /blog/page/<n>: the older posts, twelve at a time, made at the first request and kept like the front page.
export const revalidate = 86400;

export function generateStaticParams() {
    return [];
}

type BlogArchivePageProps = {
    params: {locale: string; page: string};
};

function resolvePage({locale, page: value}: BlogArchivePageProps["params"]) {
    const page = parsePageParam(value);
    if (!page) notFound();
    // The first page has one address, the blog's own.
    if (page === 1) redirect(getLocalePath(locale, blogPagination.pagePath(1)));
    return page;
}

export async function generateMetadata({params}: BlogArchivePageProps): Promise<Metadata> {
    return getBlogIndexMetadata(params.locale, resolvePage(params));
}

export default async function BlogArchivePage({params}: BlogArchivePageProps) {
    return renderBlogIndex(params.locale, resolvePage(params));
}
