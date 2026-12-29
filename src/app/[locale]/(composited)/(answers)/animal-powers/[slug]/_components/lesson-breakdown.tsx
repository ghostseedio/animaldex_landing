import Link from "@/app/[locale]/_components/link";
import {OwnReading, SourcedSection, SourcedTableSection, SourceLinks} from "@/app/[locale]/(composited)/_components/sourced-blocks";
import {beliefTable, featureTable, getLessonBreakdown, OWN_READING_SENTENCE} from "@/data/lesson-breakdowns";

// The full story behind a lesson, for the animals that have one written (@/data/lesson-breakdowns). Science, people's
// beliefs and our own reading stand under headings and columns that say which is which.

/** Nothing for an animal without one. English only, like its text. */
export default function LessonBreakdownSections({slug}: {slug: string}) {
    const data = getLessonBreakdown(slug);
    if (!data) return null;

    const life = [
        ["Too little", data.life.tooLittle],
        ["Balanced", data.life.balanced],
        ["Too much", data.life.tooMuch]
    ];

    return (
        <>
            <SourcedSection id="what-it-is-about" title={`What the ${data.name} is really about`}>
                <OwnReading>
                    <p className="text-lg leading-8 text-ink-100 md:text-xl md:leading-9">{data.about}</p>
                    <p>{OWN_READING_SENTENCE}</p>
                </OwnReading>
            </SourcedSection>

            <SourcedTableSection table={featureTable(data)} />

            {data.article ? (
                <SourcedSection id="what-people-have-believed" title="What people have believed">
                    <p className="max-w-3xl text-base leading-7 text-ink-200 md:text-lg md:leading-8">{data.article.summary}</p>
                    <p className="text-base font-semibold leading-7 md:text-lg">
                        <Link href={`/blog/${data.article.slug}#what-people-have-believed`} className="text-primary-200 underline underline-offset-2 hover:text-primary-100">
                            {data.article.linkText}
                        </Link>
                    </p>
                </SourcedSection>
            ) : (
                <>
                    <SourcedTableSection table={beliefTable(data)} />
                    <LessonAgreement slug={data.slug} />
                </>
            )}

            <SourcedSection id="in-your-own-life" title="In your own life">
                <dl className="max-w-3xl divide-y divide-white/[0.09] border-y border-white/[0.09]">
                    {life.map(([label, text]) => (
                        <div key={label} className="grid gap-1 py-4 md:grid-cols-[10rem_minmax(0,1fr)] md:gap-6">
                            <dt className="text-base font-semibold text-white md:text-lg">{label}</dt>
                            <dd className="text-base leading-7 text-ink-200 md:text-lg md:leading-8">{text}</dd>
                        </div>
                    ))}
                </dl>
                <p className="max-w-3xl text-lg font-semibold leading-8 text-white md:text-xl md:leading-9">{`Ask yourself: ${data.life.question}`}</p>
            </SourcedSection>
        </>
    );
}

/** Where the beliefs and the science meet: under the table of beliefs, on whichever page that table stands. */
export function LessonAgreement({slug}: {slug: string}) {
    const data = getLessonBreakdown(slug);
    if (!data) return null;

    return (
        <SourcedSection id="where-they-agree" title="Where they agree, and where they don't">
            <div className="flex max-w-3xl flex-col gap-5">
                {data.agreement.map((part, index) => (
                    <div key={index} className="flex flex-col gap-1">
                        <p className="text-base leading-7 text-ink-200 md:text-lg md:leading-8">{part.text}</p>
                        {part.sources ? <SourceLinks sources={part.sources} /> : null}
                    </div>
                ))}
            </div>
        </SourcedSection>
    );
}
