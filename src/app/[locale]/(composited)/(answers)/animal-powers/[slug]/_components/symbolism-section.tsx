import type {ReactNode} from "react";
import Link from "@/app/[locale]/_components/link";
import type {LessonSymbolism} from "@/lib/lesson-symbolism";

/** "cat-symbolism" → "Cat symbolism": the animal as its article names it. */
const articleName = (article: string) => `${article[0].toUpperCase()}${article.slice(1).replace(/-/g, " ")}`;

/** What the animal symbolizes: to us, to people before us, and where to read all of it. English only, like the lessons. */
export default function SymbolismSection({data, article}: {data: LessonSymbolism; article: string | null}) {
    return (
        <section id="symbolism" className="max-w-3xl scroll-mt-24">
            <h2 className="part-title">{data.question}</h2>
            <p className="mt-3 text-lg leading-8 text-ink-200">{data.ours}</p>
            {data.beliefs || article ? (
                <dl className="mt-5 flex flex-col gap-4">
                    {data.beliefs ? (
                        <More label="What people have believed">
                            {data.believed ? <p className="text-ink-200">{data.believed}</p> : null}
                            <a href={data.beliefs.href} className="link">{data.beliefs.label}</a>
                        </More>
                    ) : null}
                    {article ? <More label="The long answer"><Link href={`/blog/${article}`} className="link">{articleName(article)}</Link></More> : null}
                </dl>
            ) : null}
        </section>
    );
}

function More({label, children}: {label: string; children: ReactNode}) {
    return (
        <div>
            <dt className="label">{label}</dt>
            <dd className="mt-1 text-lg leading-8">{children}</dd>
        </div>
    );
}
