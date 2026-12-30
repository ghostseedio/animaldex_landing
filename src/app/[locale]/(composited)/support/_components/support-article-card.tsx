import Link from "@/app/[locale]/_components/link";
import {getSupportArticleById, getSupportArticlePath} from "@/lib/support-articles";

export default function SupportArticleCard({
    articleId,
    readLabel = "Read article"
}: {
    articleId: string;
    readLabel?: string;
}) {
    const article = getSupportArticleById(articleId);
    if (!article) {
        return (
            <div className="box text-sm text-white/60">
                Help article unavailable
            </div>
        );
    }

    return (
        <Link
            href={getSupportArticlePath(article)}
            className="box block border border-primary-200/20 transition-colors hover:border-primary-200/40"
        >
            <p className="label-sm">Help article</p>
            <p className="mt-2 font-display text-lg font-bold leading-snug text-white">{article.title}</p>
            <p className="mt-2 text-sm leading-relaxed text-ink-300">{article.summary}</p>
            <p className="label mt-3">{readLabel}</p>
        </Link>
    );
}
