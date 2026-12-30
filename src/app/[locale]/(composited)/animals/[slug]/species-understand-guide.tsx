import type {ReactNode} from "react";
import {AskWhyButton} from "@/app/[locale]/(composited)/animals/[slug]/species-ask-animaldex";
import SpeciesText from "@/app/[locale]/(composited)/animals/[slug]/species-text";

/**
 * One piece of a section: a paragraph (with a label before it, or quieter), a list, or something drawn.
 * Texts may hold marks for links to other animals (species-text-links).
 */
export type GuideBlock =
    | {p: string; label?: string; quiet?: boolean}
    | {list: string[]}
    | {node: ReactNode};

export type UnderstandGuideSection = {
    id: string;
    /** What people ask about it ("What does the lion eat?"), or its name. */
    title: string;
    whyQuestion: string;
    blocks: GuideBlock[];
};

type SpeciesUnderstandGuideProps = {
    slug: string;
    /** What the animal is about in a few sentences, and the button that reads them aloud. */
    story: ReactNode;
    /** The map of its native range. */
    map: ReactNode;
    sections: UnderstandGuideSection[];
};

/** The look of every section, said once on the list around them. */
const SECTIONS_CLASS = [
    "border-t border-white/10 lg:order-first",
    "[&_ul]:flex [&_ul]:list-disc [&_ul]:flex-col [&_ul]:gap-1.5 [&_ul]:pl-5 [&_li]:marker:text-ink-400",
    "[&_p+p]:mt-3 [&_:is(p,li)>a]:text-primary-200 [&_:is(p,li)>a]:underline [&_:is(p,li)>a]:underline-offset-4",
    "[&_b]:font-semibold [&_b]:text-ink-100"
].join(" ");

function Block({block}: {block: GuideBlock}) {
    if ("node" in block) return <>{block.node}</>;
    if ("list" in block) return <ul>{block.list.map((item, index) => <li key={index}><SpeciesText text={item} /></li>)}</ul>;
    return (
        <p className={block.quiet ? "text-ink-300" : undefined}>
            {block.label ? <b>{block.label}: </b> : null}
            <SpeciesText text={block.p} />
        </p>
    );
}

/**
 * The field guide: a list of what people ask about the animal, each with its answer behind it. The answers are in the
 * page from the start (the browser's own fold-out), for find-in-page, search engines and AI readers. The first one is
 * open, so that a reader sees how the others work.
 *
 * Drawn through species-islands: the page hands it texts, not markup, so the frame
 * is in the HTML once and not a second time in React's copy.
 */
export default function SpeciesUnderstandGuide({slug, story, map, sections}: SpeciesUnderstandGuideProps) {
    return (
        <>
            {story}
            <div className={`mt-6 grid gap-8 ${map ? "lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-16" : "max-w-[52rem]"}`}>
                {map}
                <div className={SECTIONS_CLASS}>
                    {sections.map((section, index) => (
                        // A link that names a section opens it by itself: the id stands inside the fold.
                        <details key={section.id} className="fold" open={index === 0} suppressHydrationWarning>
                            <summary><h3>{section.title}</h3></summary>
                            <div id={section.id} className="scroll-mt-36">
                                {section.blocks.map((block, blockIndex) => <Block key={blockIndex} block={block} />)}
                                <p className="mt-3"><AskWhyButton slug={slug} question={section.whyQuestion} /></p>
                            </div>
                        </details>
                    ))}
                </div>
            </div>
        </>
    );
}
