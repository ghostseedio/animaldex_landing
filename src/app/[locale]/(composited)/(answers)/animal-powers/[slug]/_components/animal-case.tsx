import type {ReactNode} from "react";
import {SourceLinks} from "@/app/[locale]/(composited)/_components/sourced-blocks";
import {caseClue, caseLabel, caseSourceLinks, caseTally, caseTheory, type AnimalCase, type CaseBlock, type CaseCoincidence, type CasePicture} from "@/lib/animal-cases";

// An animal's full case on its lesson page: the answer first, then the clues with their sources, the ideas we tested against
// them, and what does not fit. Every word is in the page; of a long list the first two stand open and the rest is folded.

const OPEN_CLUES = 2;
const SHORT_LIST = 6;
/** The entries that stand open, and the ones in the fold. */
const halves = <T,>(entries: T[]): [open: T[], folded: T[]] =>
    entries.length > SHORT_LIST ? [entries.slice(0, OPEN_CLUES), entries.slice(OPEN_CLUES)] : [entries, []];
const READING = "max-w-[44rem] leading-7 text-ink-200";
/** Said once on the list: sixty clues that each carry their own classes would weigh more than their words. */
const CLUES = [
    "grid grid-cols-1 gap-x-12 gap-y-8 md:grid-cols-2 [&>li]:min-w-0 [&>li]:scroll-mt-24",
    "[&_h4]:text-lg [&_h4]:font-semibold [&_h4]:leading-7 [&_h4]:text-white",
    "[&_.what]:text-sm [&_.what]:leading-6 [&_.what]:text-ink-300 [&_.say]:mb-1 [&_.say]:mt-1.5 [&_.say]:leading-7 [&_.say]:text-ink-200"
].join(" ");

const NUMBERS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const inWords = (count: number) => NUMBERS[count] ?? String(count);

/** The picture stands between a clue's name and its text, whole and uncropped, with what it proves and who made it. */
function Picture({picture}: {picture: CasePicture}) {
    return (
        <figure className="my-3 max-w-[36rem] [grid-area:picture] md:my-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={picture.src} alt={picture.alt} width={picture.width} height={picture.height} loading="lazy" decoding="async" className="h-auto w-full rounded-lg bg-white/[0.04]" />
            <figcaption className="mt-2 text-sm leading-6 text-ink-200">
                {picture.caption}
                <span className="block text-xs leading-5 text-ink-400">
                    {picture.page ? <a href={picture.page} target="_blank" rel="noopener nofollow" className="underline underline-offset-2">{picture.credit}</a> : picture.credit}
                </span>
            </figcaption>
        </figure>
    );
}

/** One clue of a list. With a picture it takes the whole row on a computer, picture left and words right; on a phone the picture stands between name and text. */
function Clue({data, id, name, what, text, sources, picture}: {data: AnimalCase; id?: string; name: string; what: string; text: string; sources: string[]; picture?: CasePicture}) {
    const head = <><h4>{name}</h4><p className="what">{what}</p></>;
    const words = <><p className="say">{text}</p>{sources.length > 0 ? <SourceLinks sources={caseSourceLinks(data, sources)} /> : null}</>;
    if (!picture) return <li id={id}>{head}{words}</li>;
    return (
        <li id={id} className="grid grid-cols-1 [grid-template-areas:'name'_'picture'_'text'] md:col-span-2 md:grid-cols-2 md:grid-rows-[auto_1fr] md:gap-x-16 md:[grid-template-areas:'picture_name'_'picture_text']">
            <div className="[grid-area:name]">{head}</div>
            <Picture picture={picture} />
            <div className="[grid-area:text]">{words}</div>
        </li>
    );
}

function Clues({data, blocks}: {data: AnimalCase; blocks: CaseBlock[]}) {
    return (
        <ul className={CLUES}>
            {blocks.map((block) => <Clue key={block.id} data={data} id={`clue-${block.id}`} name={block.clue} what={caseLabel(block)} text={block.text} sources={block.sources} picture={block.picture} />)}
        </ul>
    );
}

function CoincidenceList({data, entries}: {data: AnimalCase; entries: CaseCoincidence[]}) {
    return (
        <ul className={CLUES}>
            {entries.map((entry) => <Clue key={entry.clue} data={data} name={entry.clue} what={entry.rating === "Reach" ? "A reach" : entry.rating} text={entry.text} sources={entry.sources} picture={entry.picture} />)}
        </ul>
    );
}

/** The rest of a list. The page around a fold is narrower than two columns of clues, so the fold gives up its own width. */
function Rest({title, children}: {title: string; children: ReactNode}) {
    return (
        <details className="fold">
            <summary>{title}</summary>
            <div className="!max-w-none pt-2">{children}</div>
        </details>
    );
}

function TellsUs({text}: {text: string | null}) {
    if (!text) return null;
    return (
        <div className="box max-w-[44rem]">
            <p className="label">What this tells us</p>
            <p className="mt-1 leading-7 text-ink-100">{text}</p>
        </div>
    );
}

/** `thin`: nothing was found but one honest line, and that line is the whole chapter. */
function Part({id, title, tellsUs, thin = false, children}: {id: string; title: string; tellsUs: string | null; thin?: boolean; children?: ReactNode}) {
    if (thin) return <div id={id} className="flex scroll-mt-24 flex-col gap-2"><h3 className="part-title-sm">{title}</h3><p className={READING}>{tellsUs}</p></div>;
    return (
        <div id={id} className="flex scroll-mt-24 flex-col gap-5">
            <h3 className="part-title-sm">{title}</h3>
            {children}
            <TellsUs text={tellsUs} />
        </div>
    );
}

/** What we make of it all: apart from the facts, in full, each entry with the sources its facts rest on. (It lay in the fold of "more old readings".) */
function Theory({data, blocks}: {data: AnimalCase; blocks: CaseBlock[]}) {
    if (blocks.length === 0) return null;
    return (
        <div id="case-theory" className="scroll-mt-24">
            <h3 className="label">Our theory</h3>
            <ul className="mt-2 grid max-w-[64rem] grid-cols-1 gap-x-12 gap-y-6 md:grid-cols-2">
                {blocks.map((block) => (
                    <li key={block.id} id={`clue-${block.id}`} className="min-w-0 scroll-mt-24">
                        <h4 className="text-xl font-semibold leading-8 text-white">{block.clue}</h4>
                        <p className="mb-1 mt-1 text-lg leading-8 text-ink-100">{block.text}</p>
                        {block.sources.length > 0 ? <SourceLinks sources={caseSourceLinks(data, block.sources)} /> : null}
                    </li>
                ))}
            </ul>
        </div>
    );
}

/** `toldAbove`: the page's lesson is the case's own and has told its example and motto already. */
export default function AnimalCaseSections({data, toldAbove}: {data: AnimalCase; toldAbove: boolean}) {
    const {coincidences, ideas, neighbors} = data;
    const {theory, parts} = caseTheory(data);
    const sources = Object.entries(data.sources);
    const [coincidencesOpen, coincidencesFolded] = halves(coincidences.entries);
    const jumps = [
        ...(theory.length > 0 ? [["case-theory", "Our theory"]] : []),
        ...parts.map((part) => [`case-${part.key}`, part.title]),
        ...(coincidences.entries.length > 0 || coincidences.tellsUs ? [["case-coincidences", "Coincidences"]] : []),
        ...(ideas.entries.length > 0 ? [["case-ideas", "The ideas we tested"]] : []),
        ...(data.doesNotFit.length > 0 ? [["case-does-not-fit", "What does not fit"]] : [])
    ];

    return (
        <>
            <section id="case" className="flex scroll-mt-24 flex-col gap-8">
                <div>
                    <h2 className="part-title">{`The case of the ${data.name}`}</h2>
                    {data.opening ? <p className={`mt-3 ${READING}`}>{data.opening}</p> : null}
                </div>

                <div className="grid grid-cols-1 gap-x-12 gap-y-6 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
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
                </div>

                {data.strongestClues.length > 0 ? (
                    <div>
                        <h3 className="label">{`The ${inWords(data.strongestClues.length)} strongest clues`}</h3>
                        <ol className="mt-3 grid grid-cols-1 gap-x-10 gap-y-5 md:grid-cols-3">
                            {data.strongestClues.map(({clue, text}) => {
                                const block = caseClue(data, clue);
                                return (
                                    <li key={clue}>
                                        {block ? <a href={`#clue-${clue}`} className="link inline-block py-1 text-lg">{block.clue}</a> : null}
                                        <p className="leading-7 text-ink-200">{text}</p>
                                    </li>
                                );
                            })}
                        </ol>
                    </div>
                ) : null}

                <Theory data={data} blocks={theory} />

                {data.plain ? (
                    <div className="max-w-[44rem]">
                        <h3 className="label">In plain words</h3>
                        <p className="mt-1 text-lg leading-8 text-ink-100">{data.plain}</p>
                    </div>
                ) : null}

                {data.example && !toldAbove ? (
                    <div className="max-w-[44rem]">
                        <h3 className="label">For example</h3>
                        <p className="mt-1 text-lg leading-8 text-ink-100">{data.example}</p>
                    </div>
                ) : null}

                {data.motto && !toldAbove ? <p className="text-xl font-semibold leading-8 text-white">{data.motto}</p> : null}
            </section>

            <section id="case-evidence" className="flex scroll-mt-24 flex-col gap-10">
                <div>
                    <h2 className="part-title">The evidence</h2>
                    <p className="part-intro">A fact has a source you can open. A belief says who holds it, where and when. Our theory is what we make of it ourselves.</p>
                    <nav aria-label="Parts of the case" className="mt-4 flex flex-wrap gap-2">
                        {jumps.map(([id, title]) => <a key={id} href={`#${id}`} className="chip chip-link">{title}</a>)}
                    </nav>
                </div>

                {parts.map((part) => {
                    const [open, folded] = halves(part.blocks);
                    if (part.blocks.length === 0) return <Part key={part.key} id={`case-${part.key}`} title={part.title} tellsUs={part.tellsUs} thin />;
                    return (
                        <Part key={part.key} id={`case-${part.key}`} title={part.title} tellsUs={part.tellsUs}>
                            <Clues data={data} blocks={open} />
                            {folded.length > 0 ? <Rest title={`${folded.length} ${part.more}`}><Clues data={data} blocks={folded} /></Rest> : null}
                        </Part>
                    );
                })}

                {coincidences.entries.length > 0 ? (
                    <Part id="case-coincidences" title="Coincidences" tellsUs={coincidences.tellsUs}>
                        <p className={READING}>Numbers, names and parallels that made us look twice. They prove nothing. We say how far each one reaches: strong, fun or a reach.</p>
                        <CoincidenceList data={data} entries={coincidencesOpen} />
                        {coincidencesFolded.length > 0 ? <Rest title={`${coincidencesFolded.length} more coincidences`}><CoincidenceList data={data} entries={coincidencesFolded} /></Rest> : null}
                    </Part>
                ) : coincidences.tellsUs ? <Part id="case-coincidences" title="Coincidences" tellsUs={coincidences.tellsUs} thin /> : null}
            </section>

            {ideas.entries.length > 0 ? (
                <section id="case-ideas" className="flex scroll-mt-24 flex-col gap-5">
                    <div>
                        <h2 className="part-title">The ideas we tested</h2>
                        <p className="part-intro">
                            {ideas.entries[0].tests.length > 0
                                ? `We wrote down ${inWords(ideas.entries.length)} possible meanings and held each one against the same ${ideas.entries[0].tests.length} clues.`
                                : `We wrote down ${inWords(ideas.entries.length)} possible meanings. This is why each one lost or won.`}
                        </p>
                    </div>
                    {ideas.howItChanged ? <p className={READING}>{ideas.howItChanged}</p> : null}
                    {ideas.entries[0].tests.length === 0 ? (
                        <dl className="rows max-w-[52rem]">
                            {ideas.entries.map((idea) => (
                                <div key={idea.name} className="grid grid-cols-1 gap-1 py-4 md:grid-cols-[14rem_minmax(0,1fr)] md:gap-6">
                                    <dt className="font-semibold leading-7 text-white">
                                        {idea.name}
                                        {idea.verdict ? <span className="block text-sm font-normal leading-6 text-ink-300">{idea.verdict === "won" ? "Won" : "Lost"}</span> : null}
                                    </dt>
                                    <dd className="leading-7 text-ink-200">
                                        <p className="font-semibold text-ink-100">{idea.sentence}</p>
                                        {idea.outcome ? <p>{idea.outcome}</p> : null}
                                    </dd>
                                </div>
                            ))}
                        </dl>
                    ) : null}
                    <div className="max-w-[52rem]">
                        {ideas.entries.filter((idea) => idea.tests.length > 0).map((idea) => (
                            <details key={idea.name} className="fold">
                                <summary>
                                    <h3>
                                        {idea.name}
                                        <span className="block text-sm font-normal leading-6 text-ink-300">{caseTally(idea)}</span>
                                    </h3>
                                </summary>
                                <p className="font-semibold !text-ink-100">{idea.sentence}</p>
                                <ul className="flex list-disc flex-col gap-2 pl-5">
                                    {idea.tests.map((test) => <li key={test.clue}>{`${caseClue(data, test.clue)?.clue ?? test.clue}: ${test.verdict}. ${test.why}`}</li>)}
                                </ul>
                                {idea.outcome ? <p>{idea.outcome}</p> : null}
                            </details>
                        ))}
                    </div>
                </section>
            ) : null}

            {neighbors.entries.length > 0 ? (
                <section id="case-neighbors" className="flex scroll-mt-24 flex-col gap-5">
                    <div>
                        <h2 className="part-title">Would another animal fit as well?</h2>
                        <p className="part-intro">If one did, our answer would not be about this animal. So we held it against others.</p>
                    </div>
                    <dl className="rows max-w-[52rem]">
                        {neighbors.entries.map((other) => (
                            <div key={other.animal} className="grid grid-cols-1 gap-1 py-4 md:grid-cols-[14rem_minmax(0,1fr)] md:gap-6">
                                <dt className="font-semibold leading-7 text-white">
                                    {other.animal}
                                    <span className="block text-sm font-normal leading-6 text-ink-300">{other.fits === "no" ? "Does not fit" : other.fits === "partly" ? "Fits partly" : "Fits"}</span>
                                </dt>
                                <dd className="leading-7 text-ink-200">
                                    <p>{other.why}</p>
                                    {other.sources.length > 0 ? <SourceLinks sources={caseSourceLinks(data, other.sources)} /> : null}
                                </dd>
                            </div>
                        ))}
                    </dl>
                    <TellsUs text={neighbors.tellsUs} />
                </section>
            ) : null}

            {data.doesNotFit.length > 0 ? (
                <section id="case-does-not-fit" className="scroll-mt-24">
                    <h2 className="part-title">What does not fit</h2>
                    <ul className={`mt-4 flex list-disc flex-col gap-3 pl-5 ${READING}`}>
                        {data.doesNotFit.map((text) => <li key={text}>{text}</li>)}
                    </ul>
                </section>
            ) : null}

            <section aria-label="Notes to the case" className="max-w-[52rem]">
                {data.bestKnown.length > 0 ? (
                    <details className="fold">
                        <summary><h2>{`${data.bestKnown.length} best-known facts, each in three places`}</h2></summary>
                        <ul className="flex flex-col gap-3">
                            {data.bestKnown.map((entry) => (
                                <li key={entry.fact}>
                                    {entry.fact}
                                    <SourceLinks sources={caseSourceLinks(data, entry.sources)} />
                                </li>
                            ))}
                        </ul>
                    </details>
                ) : null}
                {data.notFound.length > 0 ? (
                    <details className="fold">
                        <summary><h2>What we looked for and did not find</h2></summary>
                        <ul className="flex list-disc flex-col gap-2 pl-5">{data.notFound.map((text) => <li key={text}>{text}</li>)}</ul>
                    </details>
                ) : null}
                <details className="fold">
                    <summary><h2>{`All ${sources.length} sources`}</h2></summary>
                    <ul className="flex flex-col gap-3">
                        {sources.map(([id, source]) => (
                            <li key={id}>
                                <a href={source.url} target="_blank" rel="noopener noreferrer" className="link [overflow-wrap:anywhere]">{source.title}</a>
                                <span className="block text-sm leading-6 text-ink-300">{[source.who, source.year].filter(Boolean).join(", ")}</span>
                            </li>
                        ))}
                    </ul>
                </details>
                {data.scope ? <p className="mt-5 max-w-[44rem] text-sm leading-6 text-ink-300">{data.scope}</p> : null}
            </section>
        </>
    );
}
