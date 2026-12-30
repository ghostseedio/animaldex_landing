"use client";

/**
 * The species page's entry into Ask AnimalDex.
 *
 * The web counterpart of `AnimalPowerAskEntrySection`: a server-rendered section
 * with the animal's own suggested questions, which hands off to the site-wide
 * conversation rather than holding one of its own. The section stays because it
 * is the page's anchor (`#ask`), the thing inline "Why?" links point at, and the
 * part a reader without JavaScript still sees.
 *
 * It used to render a four-layer one-shot answer inline. The layers survive here
 * as what the assistant covers, which is the useful thing to tell a no-JS reader
 * — the conversation itself now lives in the drawer, where it can stream, keep
 * context across follow-ups and draw.
 */

import {askAboutAnimal, SPECIES_ASK_EVENT} from "@/lib/ask-animaldex/events";
import {trackEvent} from "@/lib/analytics";
import {
    SPECIES_ASK_FUNNEL_EVENTS,
    SPECIES_ASK_LAYER_META,
    type SpeciesAskLayerKind,
    type SpeciesAskSuggestion
} from "@/lib/species-ask";

export {SPECIES_ASK_EVENT, askAboutAnimal};

/**
 * The question after a part of the field guide ("Why does the lion live in savannas?"), which opens the chat with it.
 *
 * Still an anchor to `#ask`, so it works before hydration and reads as a link to
 * a section rather than a button that might do nothing.
 */
export function AskWhyButton({question, slug}: {question: string; slug: string}) {
    return (
        <a
            href="#ask"
            data-ask-open=""
            className="link"
            onClick={() => {
                trackEvent(SPECIES_ASK_FUNNEL_EVENTS.whyClicked, {
                    species_slug: slug,
                    source: "ask_why"
                });
                askAboutAnimal(question);
            }}
        >
            {question}
        </a>
    );
}

type SpeciesAskAnimalDexProps = {
    slug: string;
    animalName: string;
    suggestions: SpeciesAskSuggestion[];
    labels: {
        title: string;
        description: string;
        placeholder: string;
        submit: string;
        noscript: string;
        layers: Record<SpeciesAskLayerKind, {title: string; caption: string}>;
    };
};

export default function SpeciesAskAnimalDex({
    slug,
    animalName,
    suggestions,
    labels
}: SpeciesAskAnimalDexProps) {
    const placeholder = labels.placeholder.replace("{animal}", animalName);

    const openConversation = (question: string | undefined, source: "form" | "chip") => {
        trackEvent(
            source === "chip" ? SPECIES_ASK_FUNNEL_EVENTS.chipClicked : SPECIES_ASK_FUNNEL_EVENTS.submitted,
            {species_slug: slug, source}
        );
        askAboutAnimal(question);
    };

    return (
        <section id="ask" className="max-w-[52rem] scroll-mt-24">
            <h2 className="part-title">
                {labels.title.replace("{animal}", animalName)}
            </h2>
            <p className="part-intro">{labels.description}</p>

            <noscript>
                <div className="box mt-4">
                    <p className="text-ink-200">{labels.noscript}</p>
                    <dl className="mt-3 flex flex-col gap-2">
                        {(Object.keys(labels.layers) as SpeciesAskLayerKind[]).map((kind) => {
                            const meta = labels.layers[kind] ?? SPECIES_ASK_LAYER_META[kind];
                            return (
                                <div key={kind}>
                                    <dt className="label-sm">
                                        {meta.title}
                                    </dt>
                                    <dd className="text-sm leading-6 text-ink-300">{meta.caption}</dd>
                                </div>
                            );
                        })}
                    </dl>
                </div>
            </noscript>

            {/* Composer-shaped, because that is what it opens. */}
            <button
                type="button"
                data-ask-open=""
                onClick={() => openConversation(undefined, "form")}
                className="field mt-5 flex items-center gap-3 !py-1.5 !pr-2 text-left"
            >
                {/* The accessible name starts with the visible words (WCAG 2.5.3), then says what the button does. */}
                <span className="flex-1 text-ink-400">{placeholder}<span className="sr-only">. {labels.submit.replace("{animal}", animalName)}</span></span>
                <span
                    aria-hidden="true"
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary-400 text-canvas-950"
                >
                    <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M10 16V5m0 0-4.5 4.5M10 5l4.5 4.5" />
                    </svg>
                </span>
            </button>

            <div className="mt-3 flex flex-wrap gap-2">
                {suggestions.map((suggestion) => (
                    <button
                        key={suggestion.prompt}
                        type="button"
                        data-ask-open=""
                        onClick={() => openConversation(suggestion.prompt, "chip")}
                        className="chip chip-link text-left"
                    >
                        {suggestion.label}
                    </button>
                ))}
            </div>
        </section>
    );
}
