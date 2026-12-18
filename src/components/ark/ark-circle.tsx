"use client";

/**
 * Luna's Circle (lane WEB-CARDS, FLOWS 2.6, DECISIONS-UX U15/U16): who the animal is close to and who it is wary of, as
 * edge-to-edge bands (no inset cards): Friends, Rivals, Wary of, Owes a favour, and a soft Missed band that a friend's
 * death moves into for 14 real days (never pushed, never in the return stack). Faces are the species' icon art, never AI
 * art. A relation is a shape AND a word (a ring, a diamond, a claw), with four closeness pips and no numbers. A row's
 * owner label shows only under the founder-name rule (the server sends it or not); animals never say a username.
 *
 * Chat chunk only: opened from the Bond screen's Circle band and the chat's circle card, never imported by the Ark page.
 */

import React from "react";
import {ArkIcon, type ArkIconName} from "@/components/ark/ark-card-icons";
import {AskAnimalFace} from "@/components/ask-animaldex/ask-messenger";
import {getSpeciesImageRoute} from "@/lib/species-image-public";
import {ARK_CARD_WORDS_EN, fillCardWords, type ArkCardWords} from "@/lib/ark-cards/words";
import type {ArkCircleView, ArkFace, ArkFaceKind} from "@/lib/ark-cards/types";

export type CircleBand = "friends" | "rivals" | "wary" | "owes" | "missed";

/** Which band a face sits in. */
export function circleBandOf(kind: ArkFaceKind): CircleBand {
    switch (kind) {
        case "friend":
        case "close_friend":
        case "met":
            return "friends";
        case "rival":
            return "rivals";
        case "feared":
            return "wary";
        case "favour":
            return "owes";
        case "missed":
            return "missed";
    }
}

const BAND_ORDER: CircleBand[] = ["friends", "rivals", "wary", "owes", "missed"];

export function circleBands(faces: readonly ArkFace[]): Array<{band: CircleBand; faces: ArkFace[]}> {
    return BAND_ORDER.map((band) => ({band, faces: faces.filter((face) => circleBandOf(face.kind) === band)})).filter((entry) => entry.faces.length > 0);
}

/** The word for a relation. */
export function relationWord(kind: ArkFaceKind, words: ArkCardWords): string {
    switch (kind) {
        case "friend": return words.circle.friend;
        case "close_friend": return words.circle.closeFriend;
        case "met": return words.circle.met;
        case "rival": return words.circle.rival;
        case "feared": return words.circle.feared;
        case "favour": return words.circle.favour;
        case "missed": return words.circle.missed;
    }
}

const RELATION_ICON: Record<ArkFaceKind, ArkIconName> = {
    friend: "friend",
    close_friend: "friend",
    met: "friend",
    rival: "rival",
    feared: "feared",
    favour: "favour",
    missed: "missed"
};

export function bandTitle(band: CircleBand, count: number, name: string, words: ArkCardWords): string {
    switch (band) {
        case "friends": return `${words.circle.friends} (${count})`;
        case "rivals": return `${words.circle.rivals} (${count})`;
        case "wary": return `${words.circle.wary} (${count})`;
        case "owes": return `${fillCardWords(words.circle.owes, {name})} (${count})`;
        case "missed": return `${words.circle.missed} (${count})`;
    }
}

function faceUrl(face: ArkFace): string | null {
    return face.artSlug ? getSpeciesImageRoute(face.artSlug) : null;
}

/** Four closeness pips: shape and count, never a number on screen; the label says it for a screen reader. */
export function Pips({n, words}: {n: number; words: ArkCardWords}) {
    const filled = Math.max(0, Math.min(4, Math.round(n)));
    return (
        <span role="img" aria-label={fillCardWords(words.circle.strength, {n: filled})} className="inline-flex items-center gap-[3px]" data-testid="circle-pips" data-n={filled}>
            {[0, 1, 2, 3].map((index) => (
                <span key={index} aria-hidden="true" className={`block h-[7px] w-[7px] rounded-full border border-current ${index < filled ? "bg-current" : ""}`} />
            ))}
        </span>
    );
}

/** The face's own line for a screen reader: "Kip, Crow, Close friend. Met at the river…" */
export function faceLabel(face: ArkFace, words: ArkCardWords): string {
    const who = [face.name, face.speciesName, face.ownerLabel].filter(Boolean).join(", ");
    return fillCardWords(words.circle.row, {name: who, relation: relationWord(face.kind, words), story: face.story ?? ""}).trim();
}

export function ArkFaceRow({face, words, link: LinkTag = Anchor}: {face: ArkFace; words: ArkCardWords; link?: React.ComponentType<{href: string; className?: string; children: React.ReactNode; "aria-label"?: string}>}) {
    const Icon = ArkIcon[RELATION_ICON[face.kind]];
    const dim = face.kind === "missed";
    const body = (
        <>
            <AskAnimalFace url={faceUrl(face)} size={38} />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex flex-wrap items-baseline gap-x-1.5 text-[13px] leading-[18px]">
                    <span className={`font-semibold ${dim ? "text-ink-300" : "text-white"}`}>{face.name}</span>
                    {face.speciesName ? <span className="text-ink-400">{face.speciesName}</span> : null}
                    {face.ownerLabel ? <span className="text-ink-400">{face.ownerLabel}</span> : null}
                </span>
                <span className="flex items-center gap-2 text-[11px] font-bold leading-4 text-primary-text-400">
                    <span aria-hidden="true"><Icon size={14} /></span>
                    <span>{relationWord(face.kind, words)}</span>
                    {face.strength !== null ? <Pips n={face.strength} words={words} /> : null}
                </span>
                {face.story ? <span className="text-[12px] leading-[17px] text-ink-300">{face.story}</span> : null}
            </span>
        </>
    );
    const className = "flex items-start gap-3 px-4 py-2.5 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2";
    return (
        <li className="border-b border-[color:var(--ask-hairline)]" data-testid="circle-face" data-kind={face.kind}>
            {face.focusAnimalId ? (
                <LinkTag href={`/ark?focus=${encodeURIComponent(face.focusAnimalId)}`} className={className} aria-label={faceLabel(face, words)}>{body}</LinkTag>
            ) : (
                <div className={className} role="group" aria-label={faceLabel(face, words)}>{body}</div>
            )}
        </li>
    );
}

function Anchor({href, className, children, ...rest}: {href: string; className?: string; children: React.ReactNode; "aria-label"?: string}) {
    return <a href={href} className={className} {...rest}>{children}</a>;
}

export type CircleLoad = "loading" | "ok" | "error";

/** The full Circle: the bands, or the empty / loading / offline / error state; "Saved copy" when it is the device's. */
export function ArkCircleBands({
    circle,
    words = ARK_CARD_WORDS_EN,
    animalName,
    load = "ok",
    saved = false,
    onRetry,
    onTalk,
    nextMove,
    link
}: {
    circle: ArkCircleView | null;
    words?: ArkCardWords;
    animalName: string;
    load?: CircleLoad;
    /** The data is the device's last copy (offline). */
    saved?: boolean;
    onRetry?: () => void;
    onTalk?: (() => void) | null;
    /** "Go say hello to the crow": a ready next move from the data, sent as the person's message. */
    nextMove?: {label: string; onTap: () => void} | null;
    link?: React.ComponentType<{href: string; className?: string; children: React.ReactNode; "aria-label"?: string}>;
}) {
    if (load === "loading" && !circle) {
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
    if (load === "error" && !circle) {
        return (
            <div className="flex flex-col items-start gap-2 px-4 py-4" data-testid="circle-error">
                <p role="status" className="m-0 text-[13px] leading-5 text-ink-300">{fillCardWords(words.circle.error, {name: animalName})}</p>
                {onRetry ? <button type="button" onClick={onRetry} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[color:var(--ask-hairline)] px-3.5 text-[12px] font-semibold text-ink-200"><ArkIcon.retry size={12} />{words.circle.tryAgain}</button> : null}
            </div>
        );
    }
    const bands = circle ? circleBands(circle.faces) : [];
    return (
        <div className="flex flex-col" data-testid="circle">
            {saved ? <p role="status" className="m-0 px-4 py-1.5 text-[11px] font-semibold leading-4 text-ink-400" data-testid="circle-saved">{words.circle.offline}</p> : null}
            {bands.length === 0 ? (
                <div className="flex flex-col gap-2 px-4 py-4" data-testid="circle-empty">
                    <p className="m-0 text-[13px] leading-5 text-ink-200">{words.circle.empty}</p>
                    {circle?.emptyTry ? <p className="m-0 text-[13px] font-semibold leading-5 text-primary-text-400">{fillCardWords(words.circle.emptyTry, {order: circle.emptyTry})}</p> : null}
                </div>
            ) : bands.map(({band, faces}) => (
                <section key={band} aria-label={bandTitle(band, faces.length, animalName, words)} data-testid={`circle-band-${band}`}>
                    <h3 className="m-0 bg-white/[0.04] px-4 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-ink-300">{bandTitle(band, faces.length, animalName, words)}</h3>
                    <ul className="m-0 list-none p-0">
                        {faces.map((face) => <ArkFaceRow key={face.id} face={face} words={words} link={link} />)}
                    </ul>
                </section>
            ))}
            {nextMove || onTalk ? (
                <div className="flex flex-wrap items-center gap-3 px-4 py-3" data-testid="circle-next">
                    {nextMove ? <button type="button" onClick={nextMove.onTap} className="inline-flex min-h-[44px] items-center rounded-full border border-[rgb(var(--c-primary-text-400))] px-4 text-[13px] font-bold text-primary-text-400">{nextMove.label}</button> : null}
                    {onTalk ? <button type="button" onClick={onTalk} className="inline-flex min-h-[44px] items-center text-[13px] font-semibold text-ink-200 underline underline-offset-2">{fillCardWords(words.circle.talkTo, {name: animalName})}</button> : null}
                </div>
            ) : null}
        </div>
    );
}

/** The chat's circle card (the `circle` variant of `ark_card`): the top three faces in a row and "See Luna's circle ›". */
export function ArkCircleCard({
    circle,
    words = ARK_CARD_WORDS_EN,
    animalName,
    onOpen
}: {
    circle: ArkCircleView;
    words?: ArkCardWords;
    animalName: string;
    /** Opens the full Circle (on the web: the Bond screen's Circle band, in place). Null: no link (the Circle is off). */
    onOpen: (() => void) | null;
}) {
    const top = circle.faces.filter((face) => circleBandOf(face.kind) === "friends").slice(0, 3);
    return (
        <section role="group" aria-label={fillCardWords(words.circle.top, {name: animalName})} className="flex w-full flex-col gap-2.5" style={{borderRadius: "var(--r-panel)", backgroundColor: "var(--ask-panel)", padding: 14}} data-testid="circle-card">
            {top.length ? (
                <ul className="m-0 flex list-none flex-wrap gap-x-5 gap-y-2 p-0">
                    {top.map((face) => {
                        const Icon = ArkIcon[RELATION_ICON[face.kind]];
                        return (
                            <li key={face.id} className="flex items-center gap-2" aria-label={faceLabel(face, words)}>
                                <AskAnimalFace url={faceUrl(face)} size={40} />
                                <span className="flex flex-col text-[12px] leading-4">
                                    <span className="font-semibold text-white">{face.name}</span>
                                    <span className="flex items-center gap-1 font-bold text-primary-text-400"><span aria-hidden="true"><Icon size={12} /></span>{relationWord(face.kind, words)}</span>
                                </span>
                            </li>
                        );
                    })}
                </ul>
            ) : (
                <p className="m-0 text-[13px] leading-5 text-ink-200">{words.circle.empty}</p>
            )}
            {onOpen ? (
                <div>
                    <button type="button" onClick={onOpen} className="inline-flex min-h-[44px] items-center gap-1 text-[13px] font-bold text-primary-text-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" data-testid="circle-card-open">
                        {fillCardWords(words.circle.seeAll, {name: animalName})}<ArkIcon.chevron size={12} />
                    </button>
                </div>
            ) : null}
        </section>
    );
}
