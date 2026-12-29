import type {ReactNode} from "react";
import {AskWhyButton} from "@/app/[locale]/(composited)/animals/[slug]/species-ask-animaldex";
import SpeciesText from "@/app/[locale]/(composited)/animals/[slug]/species-text";

/**
 * One piece of a section: a paragraph (with a label before it, or quieter), a list (with a heading), or something drawn.
 * Texts may hold marks for links to other animals (species-text-links).
 */
export type GuideBlock =
    | {p: string; label?: string; quiet?: boolean}
    | {list: string[]; title?: string}
    | {node: ReactNode};

export type UnderstandGuideSection = {
    id: string;
    navLabel: string;
    title: string;
    /** The plain question the section answers ("What does the lion eat?"), when people ask one. */
    question?: string;
    whyQuestion: string;
    blocks: GuideBlock[];
};

type SpeciesUnderstandGuideProps = {
    title: string;
    slug: string;
    eyebrow: string;
    description: string;
    whyLabel: string;
    sections: UnderstandGuideSection[];
};

/**
 * The look of every section, said once on the list around them: there are up to fourteen, and each used to repeat about
 * 850 bytes of classes.
 */
const SECTIONS_CLASS = [
    "flex flex-col",
    "[&>article]:scroll-mt-36 [&>article]:border-b [&>article]:border-line-300 [&>article]:py-9 md:[&>article]:py-12",
    "lg:[&>article]:grid lg:[&>article]:grid-cols-[15rem_minmax(0,1fr)] lg:[&>article]:gap-12",
    // The label column.
    "lg:[&>article>header]:sticky lg:[&>article>header]:top-36 lg:[&>article>header]:self-start",
    "[&>article>header>p]:font-mono [&>article>header>p]:text-xs [&>article>header>p]:tabular-nums [&>article>header>p]:text-ink-400",
    "[&>article>header>p>span]:ml-2.5 [&>article>header>p>span]:font-sans [&>article>header>p>span]:font-medium [&>article>header>p>span]:text-ink-300",
    "[&>article>header>h3]:mt-2 [&>article>header>h3]:font-display [&>article>header>h3]:text-2xl [&>article>header>h3]:font-bold [&>article>header>h3]:tracking-tight [&>article>header>h3]:text-white md:[&>article>header>h3]:text-[1.75rem] md:[&>article>header>h3]:leading-tight",
    // The text.
    "[&>article>div]:mt-5 lg:[&>article>div]:mt-0 [&>article>div]:flex [&>article>div]:max-w-[68ch] [&>article>div]:flex-col [&>article>div]:gap-4 [&>article>div]:text-[15px] [&>article>div]:leading-[1.75] [&>article>div]:text-ink-200 md:[&>article>div]:text-base",
    "[&>#overview>div]:gap-5 [&>#habitat>div]:gap-5",
    "[&_h4]:mb-3 [&_h4]:font-display [&_h4]:text-sm [&_h4]:font-bold [&_h4]:uppercase [&_h4]:tracking-[0.12em] [&_h4]:text-white",
    "[&_ul]:flex [&_ul]:list-disc [&_ul]:flex-col [&_ul]:gap-2.5 [&_ul]:pl-5 [&_li]:pl-1 [&_li]:marker:text-primary-400/70",
    "[&_:is(p,li)>a]:text-primary-200 [&_:is(p,li)>a]:underline [&_:is(p,li)>a]:underline-offset-4 [&_:is(p,li)>a:hover]:text-primary-100",
    "[&_b]:font-normal [&_b]:text-white",
    // The "Why?" link that closes each section.
    "[&_a[data-ask-open]]:mt-2 [&_a[data-ask-open]]:w-fit [&_a[data-ask-open]]:border-b [&_a[data-ask-open]]:border-primary-500/40 [&_a[data-ask-open]]:pb-0.5 [&_a[data-ask-open]]:text-sm [&_a[data-ask-open]]:font-semibold [&_a[data-ask-open]]:text-primary-200 [&_a[data-ask-open]]:transition-colors [&_a[data-ask-open]:hover]:border-primary-400 [&_a[data-ask-open]:hover]:text-white"
].join(" ");

const NAV_CLASS = [
    "flex min-w-max",
    "[&_a]:inline-flex [&_a]:border-b-2 [&_a]:border-transparent [&_a]:px-3.5 [&_a]:py-3.5 [&_a]:text-sm [&_a]:font-semibold [&_a]:text-ink-300 [&_a]:transition-colors md:[&_a]:px-4",
    "[&_a:hover]:border-primary-400/60 [&_a:hover]:text-white"
].join(" ");

function Block({block}: {block: GuideBlock}) {
    if ("node" in block) return <>{block.node}</>;
    if ("list" in block) {
        const list = <ul>{block.list.map((item, index) => <li key={index}><SpeciesText text={item} /></li>)}</ul>;
        return block.title ? <div><h4>{block.title}</h4>{list}</div> : list;
    }
    return (
        <p className={block.quiet ? "text-ink-300" : undefined}>
            {block.label ? <b>{block.label}: </b> : null}
            <SpeciesText text={block.p} />
        </p>
    );
}

/**
 * The field guide, as a ruled document rather than a stack of cards.
 *
 * Each section used to be an identical rounded panel holding full-width body text,
 * which gave a long read no hierarchy and a measure well past 120 characters. Here
 * the section label sits in its own column and the prose is capped near 68ch, so
 * the eye returns to a predictable left edge and the reader can see at a glance
 * which part of the guide they are in.
 *
 * Drawn through species-islands: the page hands it texts, not markup, so the frame
 * is in the HTML once and not a second time in React's copy.
 */
export default function SpeciesUnderstandGuide({
    title,
    slug,
    eyebrow,
    description,
    whyLabel,
    sections
}: SpeciesUnderstandGuideProps) {
    if (sections.length === 0) return null;

    return (
        <section id="understand" className="scroll-mt-28 flex flex-col">
            <header className="flex flex-col gap-3 pb-8">
                <span aria-hidden="true" className="h-[3px] w-10 rounded-full bg-gradient-to-r from-primary-400 to-primary-500/20" />
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary-200">{eyebrow}</p>
                <h2 className="font-display text-3xl font-bold tracking-tight text-white md:text-5xl">{title}</h2>
                <p className="max-w-[60ch] text-base leading-relaxed text-ink-200 md:text-lg">{description}</p>
            </header>

            <nav
                aria-label={eyebrow}
                className="sticky top-16 z-20 -mx-4 overflow-x-auto border-y border-line-300 bg-canvas-950/92 px-4 backdrop-blur md:top-20 md:mx-0 md:px-0"
            >
                <ul className={NAV_CLASS}>
                    {sections.map((section) => <li key={section.id}><a href={`#${section.id}`}>{section.navLabel}</a></li>)}
                </ul>
            </nav>

            <div className={SECTIONS_CLASS}>
                {sections.map((section, index) => (
                    <article key={section.id} id={section.id}>
                        <header>
                            <p>{String(index + 1).padStart(2, "0")}{section.question ? <span>{section.question}</span> : null}</p>
                            <h3>{section.title}</h3>
                        </header>
                        <div>
                            {section.blocks.map((block, blockIndex) => <Block key={blockIndex} block={block} />)}
                            <AskWhyButton slug={slug} question={section.whyQuestion} label={whyLabel} />
                        </div>
                    </article>
                ))}
            </div>
        </section>
    );
}
