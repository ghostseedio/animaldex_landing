"use client";

/**
 * The cards of an animal's chat (`ask-animaldex/cards.ts`): the next steps under a reply, the card a tap puts in the thread,
 * and the quiz answered inside its card. Saved public data only: no tap here asks a model.
 */
import {useEffect, useState} from "react";
import Image from "next/image";
import Link from "@/app/[locale]/_components/link";
import {NO_CARDS, type CardDeck, type ChatCard, type NextSteps} from "@/lib/ask-animaldex/cards";
import {trackEvent} from "@/lib/analytics";

/** The animal's cards, asked for once. None while they are on their way, or where they cannot be had: the chat is then as before. */
export function useCardDeck(slug: string | null, path: string): CardDeck {
    const [known, setKnown] = useState<{key: string; deck: CardDeck} | null>(null);
    const key = slug ? `${slug} ${path}` : "";
    useEffect(() => {
        if (!slug) return undefined;
        let cancelled = false;
        void fetch(`/api/ask/cards?slug=${encodeURIComponent(slug)}&path=${encodeURIComponent(path)}`, {headers: {Accept: "application/json"}})
            .then((response) => (response.ok ? response.json() as Promise<CardDeck> : null))
            .then((deck) => {
                if (!cancelled && deck && Array.isArray(deck.cards)) setKnown({key: `${slug} ${path}`, deck});
            })
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, [slug, path]);
    return known && known.key === key ? known.deck : NO_CARDS;
}

const BUTTON = "rounded-control border px-3 py-2 text-left text-[13px] font-semibold leading-4 transition-colors active:opacity-70 disabled:opacity-40";
const PLAIN = `${BUTTON} border-white/12 bg-white/[0.06] text-ink-100 hover:border-primary-300/40 hover:text-white`;
const FILLED = `${BUTTON} border-primary-400 bg-primary-400 text-canvas-950 hover:bg-primary-300`;

/** Three next steps and the way to all others ("See all topics"). The first is the recommended one; a signed-in chat's own offer takes that place (`offer`). */
export function CardSteps({steps, offer, disabled, onPick}: {
    steps: NextSteps;
    offer?: {label: string; onTap: () => void} | null;
    disabled: boolean;
    onPick: (card: ChatCard) => void;
}) {
    const [open, setOpen] = useState(false);
    const buttons = offer ? steps.buttons.slice(0, 2) : steps.buttons;
    const left = offer ? steps.buttons.slice(2) : [];
    const more = left.length > 0 ? [["Also", left] as [string, ChatCard[]], ...steps.more] : steps.more;
    const pick = (card: ChatCard) => {
        setOpen(false);
        // (The kind alone, never the person's words; where analytics is off, nothing: `trackEvent`.)
        trackEvent("chat_card_tapped", {kind: card.kind, surface: "web"});
        onPick(card);
    };
    return (
        <div className="flex w-full flex-col gap-2" data-testid="card-steps">
            <div className="flex flex-wrap gap-2">
                {offer ? <button type="button" disabled={disabled} onClick={offer.onTap} className={FILLED}>{offer.label}</button> : null}
                {buttons.map((card, index) => (
                    <button key={card.id} type="button" disabled={disabled} onClick={() => pick(card)} className={index === 0 && !offer ? FILLED : PLAIN} data-card={card.kind}>
                        {card.label}
                    </button>
                ))}
                {more.length > 0 ? (
                    <button type="button" aria-expanded={open} onClick={() => {
                        if (!open) trackEvent("chat_card_tapped", {kind: "more", surface: "web"});
                        setOpen(!open);
                    }} className={PLAIN} data-card="more">See all topics</button>
                ) : null}
            </div>
            {open ? (
                <div className="flex flex-col gap-2.5 rounded-control border border-white/10 p-3" data-testid="card-more">
                    {more.map(([title, cards]) => (
                        <div key={title} className="flex flex-col gap-1.5">
                            <p className="text-[11px] font-bold uppercase leading-4 tracking-wide text-ink-400">{title}</p>
                            <div className="flex flex-wrap gap-1.5">
                                {cards.map((card) => (
                                    <button key={card.id} type="button" disabled={disabled} onClick={() => pick(card)} className={PLAIN}>
                                        {card.short ?? card.label}
                                    </button>
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
            ) : null}
        </div>
    );
}

function Quiz({slug, questions}: {slug: string; questions: NonNullable<ChatCard["quiz"]>}) {
    const [at, setAt] = useState(0);
    const [chosen, setChosen] = useState<number | null>(null);
    const [result, setResult] = useState<{correct: boolean; explain?: string} | null>(null);
    const question = questions[at];
    const answer = (choice: number) => {
        setChosen(choice);
        setResult(null);
        void fetch("/api/ask/cards", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({slug, question: at, choice})})
            .then((response) => (response.ok ? response.json() as Promise<{correct: boolean; explain?: string}> : null))
            .then((read) => {
                if (read) setResult(read);
                else setChosen(null);
            })
            .catch(() => setChosen(null));
    };
    return (
        <div className="flex flex-col gap-2">
            <p className="text-[14px] leading-5 text-white">{question.prompt}</p>
            {question.choices.map((choice, index) => (
                <button key={choice} type="button" disabled={result?.correct === true} onClick={() => answer(index)}
                    className={`${PLAIN} ${chosen === index && result ? result.correct ? "!border-primary-400 !bg-primary-400 !text-canvas-950 disabled:!opacity-100" : "!border-amber-400/70" : ""}`}>
                    {choice}
                </button>
            ))}
            {result ? (
                <p role="status" className="text-[13px] leading-5 text-ink-200">
                    {result.correct ? ["Right.", result.explain].filter(Boolean).join(" ") : "Not this one. Try another."}
                </p>
            ) : null}
            {result?.correct && at + 1 < questions.length ? (
                <button type="button" onClick={() => {
                    setAt(at + 1);
                    setChosen(null);
                    setResult(null);
                }} className={`${PLAIN} self-start`}>Next question</button>
            ) : null}
        </div>
    );
}

/** One card, flat in the thread: what kind of thing, its title, a picture if it has one, its words and its sources. */
export function ChatCardView({card, slug, appHref, appLabel}: {card: ChatCard; slug: string | null; appHref: string; appLabel: string}) {
    return (
        <div className="flex w-full max-w-[26rem] flex-col gap-2 rounded-control border border-white/10 bg-white/[0.04] p-3" data-testid="chat-card" data-kind={card.kind}>
            <p className="text-[11px] font-bold uppercase leading-4 tracking-wide text-primary-300">{card.eyebrow}</p>
            <p className="text-[15px] font-semibold leading-5 text-white">{card.title}</p>
            {card.picture ? (
                <figure className="flex flex-col gap-1">
                    <Image src={card.picture.src} alt={card.picture.alt} width={card.picture.width} height={card.picture.height} sizes="400px" className="h-auto w-full rounded-tag" />
                    <figcaption className="text-[11px] leading-4 text-ink-400">
                        {card.picture.caption}{" "}
                        {card.picture.page ? <a href={card.picture.page} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{card.picture.credit}</a> : card.picture.credit}
                    </figcaption>
                </figure>
            ) : null}
            {card.quoted
                ? <blockquote className="border-l-2 border-primary-300/50 pl-2.5 text-[14px] leading-6 text-ink-100">{card.text.map((one) => <p key={one}>{one}</p>)}</blockquote>
                : card.text.map((one) => <p key={one} className="text-[14px] leading-6 text-ink-100">{one}</p>)}
            {card.quiz && slug ? <Quiz slug={slug} questions={card.quiz} /> : null}
            {card.note ? <p className="text-[11px] leading-4 text-ink-400">{card.note}</p> : null}
            {card.sources.length > 0 ? (
                <p className="text-[11px] leading-4 text-ink-400">
                    {card.sources.map((source, index) => (
                        <span key={source.url}>{index > 0 ? " · " : ""}<a href={source.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-ink-200">{source.name}</a></span>
                    ))}
                </p>
            ) : null}
            {card.app ? <Link href={appHref} className={`${PLAIN} self-start`}>{appLabel}</Link> : null}
            {card.pageHref ? <Link href={card.pageHref} className="self-start text-[12px] font-semibold text-primary-200 underline underline-offset-2">Read it on the page</Link> : null}
        </div>
    );
}
