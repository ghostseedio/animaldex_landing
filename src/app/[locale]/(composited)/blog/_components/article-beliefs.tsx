import Link from "@/app/[locale]/_components/link";
import {LessonAgreement} from "@/app/[locale]/(composited)/(answers)/animal-powers/[slug]/_components/lesson-breakdown";
import {SourcedTableSection} from "@/app/[locale]/(composited)/_components/sourced-blocks";
import {beliefTable, getArticleBreakdown} from "@/data/lesson-breakdowns";

/**
 * The sourced table of beliefs about an animal, above the text of its symbolism article, whether that article is in the
 * repository or in the database. Nothing for any other article. English only, like its text.
 */
export default function ArticleBeliefs({slug, locale}: {slug: string; locale: string}) {
    const data = locale === "en" ? getArticleBreakdown(slug) : null;
    if (!data) return null;

    return (
        <div className="mb-14 flex min-w-0 flex-col gap-12 md:mb-[4.5rem]">
            <SourcedTableSection table={beliefTable(data)} />
            <LessonAgreement slug={data.slug} />
            <p>
                <Link href={`/animal-powers/${data.slug}`} className="link">
                    {`The ${data.name}'s lesson, and the body and behavior behind it`}
                </Link>
            </p>
        </div>
    );
}
