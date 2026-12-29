import type {Metadata} from "next";
import {getBlogIndexMetadata, renderBlogIndex} from "@/app/[locale]/(composited)/blog/_components/blog-index";

export const revalidate = 86400;

// Not in the build, which has no key for the admin's posts: its copy showed none of the newest for a day, and Cloudflare
// kept it as long. The server makes the page at the first request.
export function generateStaticParams() {
    return [];
}

type BlogIndexPageProps = {
    params: {locale: string};
};

export function generateMetadata({params}: BlogIndexPageProps): Promise<Metadata> {
    return getBlogIndexMetadata(params.locale, 1);
}

export default async function BlogIndexPage({params}: BlogIndexPageProps) {
    return renderBlogIndex(params.locale, 1);
}
