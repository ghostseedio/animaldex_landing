import {remark} from "remark";
import html from "remark-html";
import LegalText from "@/app/legal/legal-text";
import BrandLockup from "@/components/brand/brand-lockup";
import {legalMarkdownForPage, withHeadingIds} from "@/lib/legal-markdown";

export type LegalPageProps = {
    content: string;
};

/** /legal/…: the page that the apps and the stores link to, without the site's bar. */
export default function LegalPage({content}: LegalPageProps) {
    const processedContent = remark()
        .use(html)
        .processSync(legalMarkdownForPage(content));
    // Section ids, so the apps' Community Guidelines link lands on its section.
    const contentHtml = withHeadingIds(processedContent.toString());

    return (
        <main className="min-h-screen w-full bg-canvas-950 text-ink-200">
            <div className="mx-auto w-full max-w-[88rem] px-4 pb-4 pt-6 md:px-8">
                <BrandLockup />
            </div>
            <LegalText html={contentHtml} />
        </main>
    );
}
