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
        <div className="editorial-grid mt-10 md:mt-14">
            <div className="span-wide flex min-w-0 flex-col gap-10">
                <SourcedTableSection table={beliefTable(data)} />
                <LessonAgreement slug={data.slug} />
                <p className="text-base leading-7">
                    <Link href={`/animal-powers/${data.slug}`} className="font-semibold text-primary-200 underline underline-offset-2 hover:text-primary-100">
                        {`The ${data.name}'s lesson, and the body and behaviour behind it`}
                    </Link>
                </p>
            </div>
        </div>
    );
}
