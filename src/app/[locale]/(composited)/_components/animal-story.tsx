import {SourceLinks} from "@/app/[locale]/(composited)/_components/sourced-blocks";
import {STORY_LABELS, caseSourceLinks, type AnimalCase} from "@/lib/animal-cases";

/**
 * An animal's page as one story: what we wondered, what we found, what does not fit, and what we make of it. Each part has a
 * heading of its own, and the sources of its facts under it.
 */
export default function AnimalStory({data}: {data: AnimalCase}) {
    const sources = Object.entries(data.sources);

    return (
        <section id="case" className="flex max-w-[44rem] scroll-mt-24 flex-col gap-10">
            <div>
                <h2 className="part-title">{`The case of the ${data.name}`}</h2>
                {data.opening ? <p className="mt-3 text-lg leading-8 text-ink-100">{data.opening}</p> : null}
            </div>

            {data.story.map((part) => (
                <div key={part.key} id={`case-${part.key}`} className="scroll-mt-24">
                    {STORY_LABELS[part.key] ? <p className="label">{STORY_LABELS[part.key]}</p> : null}
                    <h3 className="part-title-sm mt-1">{part.title}</h3>
                    <div className="mb-2 mt-3 flex flex-col gap-4 leading-7 text-ink-200">
                        {part.paragraphs.map((text) => <p key={text}>{text}</p>)}
                    </div>
                    {part.sources.length > 0 ? <SourceLinks sources={caseSourceLinks(data, part.sources)} /> : null}
                </div>
            ))}

            <div id="case-lesson" className="box flex scroll-mt-24 flex-col gap-5">
                <div>
                    <h3 className="label">What we concluded</h3>
                    <p className="mt-1 text-xl font-semibold leading-8 text-white">{data.sentence}</p>
                </div>
                {data.darkSide ? (
                    <div>
                        <h3 className="label">Its dark side</h3>
                        <p className="mt-1 leading-7 text-ink-200">{data.darkSide}</p>
                    </div>
                ) : null}
                {data.plain ? (
                    <div>
                        <h3 className="label">In plain words</h3>
                        <p className="mt-1 text-lg leading-8 text-ink-100">{data.plain}</p>
                    </div>
                ) : null}
                {data.example ? (
                    <div>
                        <h3 className="label">For example</h3>
                        <p className="mt-1 text-lg leading-8 text-ink-100">{data.example}</p>
                    </div>
                ) : null}
                {data.motto ? <p className="text-xl font-semibold leading-8 text-white">{data.motto}</p> : null}
            </div>

            {sources.length > 0 ? (
                <details className="fold">
                    <summary><h3>{`The ${sources.length} main sources`}</h3></summary>
                    <ul className="flex flex-col gap-3">
                        {sources.map(([id, source]) => (
                            <li key={id}>
                                <a href={source.url} target="_blank" rel="noopener noreferrer" className="link [overflow-wrap:anywhere]">{source.title}</a>
                                <span className="block text-sm leading-6 text-ink-300">{[source.who, source.year].filter(Boolean).join(", ")}</span>
                            </li>
                        ))}
                    </ul>
                </details>
            ) : null}
        </section>
    );
}
