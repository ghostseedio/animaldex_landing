"use client";

/**
 * Luna's Circle (lane WEB-CARDS, FLOWS 2.6, DECISIONS-UX U15/U16): who the animal is close to and who it is wary of, as
 * edge-to-edge bands (no inset cards): Friends, Rivals, Wary of, Owes a favour, and a soft Missed band that a friend's
 * death moves into for 14 real days (never pushed, never in the return stack, no tap). Faces are the species' icon art,
 * never AI art. A relation is a SHAPE and a WORD (a heart, a diamond, a claw) with closeness pips and no numbers. An
 * owner label shows only when the server sends it (the founder-name rule); animals never say a username. Every word
 * is the server's (CONTRACT-CARDS §6.2); the client adds only the relative "met" time and its own states.
 *
 * Chat chunk only: opened from the Bond screen's Circle band and the chat's circle link card, never imported by the Ark page.
 */

import React from "react";
import {ArkIcon, type ArkIconName} from "@/components/ark/ark-card-icons";
import ArkCardFace from "@/components/ark/ark-card-face";
import {arkMomentAgo} from "@/lib/ark-moments";
import {ARK_CARD_WORDS_EN, fillCardWords, type ArkCardWords} from "@/lib/ark-cards/words";
import type {ArkCardAction, ArkCircleBand, ArkCircleCard, ArkCircleEntry, ArkCircleLinkCard, ArkCircleOther, ArkStrength} from "@/lib/ark-cards/types";

type LinkLike = React.ComponentType<{href: string; className?: string; children: React.ReactNode; "aria-label"?: string}>;

function Anchor({href, className, children, ...rest}: {href: string; className?: string; children: React.ReactNode; "aria-label"?: string}) {
    return <a href={href} className={className} {...rest}>{children}</a>;
}

const GLYPH_ICON: Record<NonNullable<ArkStrength["glyph"]>, ArkIconName> = {heart: "heart", diamond: "rival", claw: "feared"};
const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2";

/** The shape that goes with a strength: the server's glyph, else by its key (the link card's faces carry none): a heart for a friend, a diamond for a rival, a claw for a feared one. */
export function strengthIcon(strength: Pick<ArkStrength, "glyph" | "key"> | null): ArkIconName {
    if (!strength) return "heart";
    if (strength.glyph) return GLYPH_ICON[strength.glyph];
    if (strength.key.startsWith("rival")) return "rival";
    if (strength.key === "feared") return "feared";
    return "heart";
}

/** Closeness pips: shape and count, never a number on screen; the label says it for a screen reader. */
export function Pips({strength, words}: {strength: ArkStrength; words: ArkCardWords}) {
    if (strength.pips === null || strength.of === null) return null;
    const filled = Math.max(0, Math.min(strength.of, strength.pips));
    return (
        <span role="img" aria-label={fillCardWords(words.circle.strength, {n: filled, of: strength.of})} className="inline-flex items-center gap-[3px]" data-testid="circle-pips" data-n={filled}>
            {Array.from({length: strength.of}, (_, index) => (
                <span key={index} aria-hidden="true" className={`block h-[7px] w-[7px] rounded-full border border-current ${index < filled ? "bg-current" : ""}`} />
            ))}
        </span>
    );
}

/** The faces' own art. */
function Face({other, size}: {other: Pick<ArkCircleOther, "iconUrl">; size: number}) {
    return <ArkCardFace url={other.iconUrl} size={size} />;
}

/** "/ark?focus=<id>": that animal's Ark card (an `open_animal` action). */
export function circleAnimalHref(action: ArkCardAction | undefined): string | null {
    return action?.type === "open_animal" && action.animalId ? `/ark?focus=${encodeURIComponent(action.animalId)}` : null;
}

export function ArkFaceRow({entry, band, words, locale, now, link: LinkTag = Anchor}: {entry: ArkCircleEntry; band: ArkCircleBand["key"]; words: ArkCardWords; locale: string; now: number; link?: LinkLike}) {
    const Icon = ArkIcon[strengthIcon(entry.strength)];
    const missed = band === "missed";
    const met = arkMomentAgo(entry.since, locale, now);
    const href = circleAnimalHref(entry.actions[0]);
    const body = (
        <>
            <Face other={entry.other} size={38} />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex flex-wrap items-baseline gap-x-1.5 text-[13px] leading-[18px]">
                    <span className={`font-semibold ${missed ? "text-ink-300" : "text-white"}`}>{entry.other.name}</span>
                    {entry.other.ownerLabel ? <span className="text-ink-400" data-testid="circle-owner">{entry.other.ownerLabel}</span> : null}
                </span>
                {entry.strength ? (
                    <span className="flex items-center gap-2 text-[11px] font-bold leading-4 text-primary-400">
                        <span aria-hidden="true"><Icon size={14} /></span>
                        <span>{entry.strength.label}</span>
                        <Pips strength={entry.strength} words={words} />
                        {met ? <span className="font-medium text-ink-400">· {met}</span> : null}
                    </span>
                ) : met ? <span className="text-[11px] leading-4 text-ink-400">{met}</span> : null}
                {entry.lines.map((line) => <span key={line} className="text-[12px] leading-[17px] text-ink-300">{line}</span>)}
            </span>
        </>
    );
    const className = `flex items-start gap-3 px-4 py-2.5 ${FOCUS}`;
    return (
        <li className="border-b border-[color:var(--ask-hairline)]" data-testid="circle-face" data-band={band}>
            {href ? (
                <LinkTag href={href} className={className} aria-label={entry.a11y}>{body}</LinkTag>
            ) : (
                <div className={className} role="group" aria-label={entry.a11y}>{body}</div>
            )}
        </li>
    );
}

export type CircleLoad = "loading" | "ok" | "error";

/** The full Circle: the bands, or the empty / loading / offline / error state; "Saved copy" when it is the device's. */
export function ArkCircleBands({
    card,
    words = ARK_CARD_WORDS_EN,
    animalName,
    locale = "en",
    now = Date.now(),
    load = "ok",
    saved = false,
    onRetry,
    onTalk,
    link
}: {
    card: ArkCircleCard | null;
    words?: ArkCardWords;
    animalName: string;
    locale?: string;
    now?: number;
    load?: CircleLoad;
    /** The data is the device's last copy (offline). */
    saved?: boolean;
    onRetry?: () => void;
    /** The `talk` action: focuses the composer. Null: no button. */
    onTalk?: ((label: string) => void) | null;
    link?: LinkLike;
}) {
    if (load === "loading" && !card) {
        return (
            <div role="status" aria-live="polite" aria-label={words.circle.loading} className="flex flex-col" data-testid="circle-loading">
                {[0, 1, 2].map((index) => (
                    <div key={index} aria-hidden="true" className="flex items-center gap-3 border-b border-[color:var(--ask-hairline)] px-4 py-3">
                        <span className="h-[38px] w-[38px] rounded-full bg-white/[0.08] motion-safe:animate-pulse" />
                        <span className="flex flex-1 flex-col gap-1.5"><span className="h-3 w-1/3 rounded bg-white/[0.08] motion-safe:animate-pulse" /><span className="h-2.5 w-2/3 rounded bg-white/[0.06] motion-safe:animate-pulse" /></span>
                    </div>
                ))}
            </div>
        );
    }
    if (!card) {
        return (
            <div className="flex flex-col items-start gap-2 px-4 py-4" data-testid="circle-error">
                <p role="status" className="m-0 text-[13px] leading-5 text-ink-300">{fillCardWords(words.circle.error, {name: animalName})}</p>
                {onRetry ? <button type="button" onClick={onRetry} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[color:var(--ask-hairline)] px-3.5 text-[12px] font-semibold text-ink-200"><ArkIcon.retry size={12} />{words.circle.tryAgain}</button> : null}
            </div>
        );
    }
    const talk = card.actions.find((action) => action.type === "talk");
    return (
        <div className="flex flex-col" data-testid="circle">
            {saved ? <p role="status" className="m-0 px-4 py-1.5 text-[11px] font-semibold leading-4 text-ink-400" data-testid="circle-saved">{words.circle.saved}</p> : null}
            {card.bands.length === 0 ? (
                <p className="m-0 px-4 py-4 text-[13px] leading-5 text-ink-200" data-testid="circle-empty">{card.emptyText ?? ""}</p>
            ) : card.bands.map((band) => (
                <section key={band.key} aria-label={`${band.label} (${band.count})`} data-testid={`circle-band-${band.key}`}>
                    <h3 className="m-0 bg-white/[0.04] px-4 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-ink-300">{band.label} ({band.count})</h3>
                    <ul className="m-0 list-none p-0">
                        {band.entries.map((entry, index) => <ArkFaceRow key={`${entry.other.animalId ?? entry.other.name}-${index}`} entry={entry} band={band.key} words={words} locale={locale} now={now} link={link} />)}
                    </ul>
                </section>
            ))}
            {talk && onTalk ? (
                <div className="flex flex-wrap items-center gap-3 px-4 py-3" data-testid="circle-next">
                    <button type="button" onClick={() => onTalk(talk.label)} className="inline-flex min-h-[44px] items-center text-[13px] font-semibold text-ink-200 underline underline-offset-2">{talk.label}</button>
                </div>
            ) : null}
        </div>
    );
}

/** The chat's circle link (the `circle_link` card): the top faces in a row and "See Luna's circle ›". */
export function ArkCircleLink({card, onOpen}: {
    card: ArkCircleLinkCard;
    /** Opens the full Circle (on the web: the Bond screen's Circle band, in place). Null: the Circle is off, no link. */
    onOpen: (() => void) | null;
}) {
    const open = card.actions.find((action) => action.type === "open_circle");
    return (
        <section role="group" aria-label={card.a11y} className="flex w-full flex-col gap-2.5" style={{borderRadius: "var(--r-inline)", backgroundColor: "var(--ask-panel)", boxShadow: "inset 0 0 0 1px var(--ask-hairline)", padding: 14}} data-testid="circle-card">
            <p className="m-0 text-[13px] font-semibold leading-5 text-white">{card.title}</p>
            {card.faces.length ? (
                <ul className="m-0 flex list-none flex-wrap gap-x-5 gap-y-2 p-0">
                    {card.faces.map((face) => {
                        const Icon = ArkIcon[strengthIcon(face.strength)];
                        return (
                            <li key={`${face.animalId ?? face.name}`} className="flex items-center gap-2">
                                <Face other={face} size={40} />
                                <span className="flex flex-col text-[12px] leading-4">
                                    <span className="font-semibold text-white">{face.name}{face.ownerLabel ? <span className="font-normal text-ink-400"> {face.ownerLabel}</span> : null}</span>
                                    {face.strength ? <span className="flex items-center gap-1 font-bold text-primary-400"><span aria-hidden="true"><Icon size={12} /></span>{face.strength.label}</span> : null}
                                </span>
                            </li>
                        );
                    })}
                </ul>
            ) : null}
            {open && onOpen ? (
                <div>
                    <button type="button" onClick={onOpen} className="inline-flex min-h-[44px] items-center gap-1 text-[13px] font-bold text-primary-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" data-testid="circle-card-open">
                        {open.label}<ArkIcon.chevron size={12} />
                    </button>
                </div>
            ) : null}
        </section>
    );
}
