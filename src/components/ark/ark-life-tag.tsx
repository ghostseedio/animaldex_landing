"use client";

import {useOldArkRests} from "@/components/ark/use-old-ark-rests";
import {useEffect, useState, useSyncExternalStore} from "react";
import dynamic from "next/dynamic";
import {
    arkLifeTag,
    arkRevivedNote,
    createArkLivesStore,
    decodeArkCaptureLives,
    type ArkCaptureLife,
    type ArkLifeWords,
    type ArkLivesStore
} from "@/lib/ark-capture-lives";
import {arkIsReleased, arkPlaceTile, type ArkPlaceTile} from "@/lib/ark-capture-place";
import {fillArkWords} from "@/lib/ark-words";
import {useHeartNumbers} from "@/components/survival/survival-config";
import {ArkHeartGlyphs} from "@/components/ark/ark-heart-glyphs";
import {heartsAria} from "@/lib/heart-numbers";
import {useArkLifeWords} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {usePathname} from "next/navigation";
import {arkPlacesStore, useArkCapturePlace} from "@/components/ark/ark-places";
import type {LevelActions} from "@/components/card-level/level-chip";
import type {ArkCardWords} from "@/lib/ark-cards/words";
import type {ArkNeedsCard} from "@/lib/ark-cards/types";
import type {ArkAroundMentionRequest} from "@/components/ark/ark-around-panel";

/** The sheet, loaded on the first tap (its spend flows and the Credit store stay out of every list's first load). */
const ArkLifeSheet = dynamic(() => import("@/components/ark/ark-life-sheet"), {ssr: false});

/** The reader's language from the address (the app's links carry it: `/id/app/...`). */
export function useAppLocale(): string {
    const pathname = usePathname() ?? "/";
    return pathname.match(/^\/([a-z]{2})(?=\/|$)/)?.[1] ?? "en";
}

/**
 * The alive tag (3.4 Companions D3, `lib/ark-capture-lives.ts`): one small glass tag on the owner's capture cards and
 * the chat header: "Alive in the Ark · 2 years old" (+ hearts), "Recovering", "Gone · eaten by a Lion, 2 days ago", "Not
 * on the Ark"; `compact` where room is tight (the chat header, the profile grid): "Alive · 2 yrs", "Gone", with the
 * full line on tap (or, inside a link, as its title). Nothing until the server has answered, and nothing at all while its read (S1) is missing or fails: the card
 * looks exactly as before. One batched read for the cards on screen, kept for a few minutes (the library's cache).
 */

async function fetchBatch(ids: string[]): Promise<Record<string, ArkCaptureLife> | null> {
    try {
        const response = await fetch(`/api/app/ark/lives?captures=${ids.map(encodeURIComponent).join(",")}`, {credentials: "same-origin", cache: "no-store"});
        if (!response.ok) return null;
        const body = await response.json() as {available?: boolean; lives?: unknown};
        if (body.available === false) return {};
        const lives = body.lives && typeof body.lives === "object" ? Object.values(body.lives as Record<string, unknown>) : [];
        return decodeArkCaptureLives(lives, ids);
    } catch {
        return null;
    }
}

let shared: ArkLivesStore | null = null;

/** The page's one store (every card and the chat read the same answers). */
export function arkLivesStore(): ArkLivesStore | null {
    if (typeof window === "undefined") return null;
    shared ??= createArkLivesStore({fetchBatch});
    return shared;
}

/** A card's life: undefined while asking, null for no tag. */
export function useArkCaptureLife(captureId: string | null | undefined, store?: ArkLivesStore | null): ArkCaptureLife | null | undefined {
    const active = store ?? arkLivesStore();
    useEffect(() => {
        if (captureId) active?.request(captureId);
    }, [active, captureId]);
    return useSyncExternalStore(
        (listener) => active?.subscribe(listener) ?? (() => undefined),
        () => (captureId ? active?.get(captureId) : null),
        () => undefined
    );
}

const TONE: Record<"alive" | "recovering" | "gone" | "off", string> = {
    alive: "bg-black/45 text-primary-100 ring-primary-400/35",
    recovering: "bg-black/45 text-amber-100 ring-amber-300/40",
    gone: "bg-black/55 text-white/80 ring-white/20",
    off: "bg-black/45 text-white/60 ring-white/15"
};

const DOT: Record<"alive" | "recovering" | "gone" | "off", string> = {
    alive: "bg-primary-400",
    recovering: "bg-amber-300",
    gone: "bg-white/45",
    off: "bg-white/25"
};

/**
 * The tag for a life already read. Tapped (round 3 R4), it opens its sheet: where it lives, its age and why Ark ages run
 * fast, release / restore / revive (`ark-life-sheet.tsx`, loaded on the first tap). `compact`: the short form ("Alive ·
 * 2 yrs"). `interactive={false}` (inside a link: a grid tile) is a plain tag with the full line as its title.
 */
export function ArkLifeTagView(props: Parameters<typeof ArkLifeTagShown>[0]) {
    return useOldArkRests() ? null : <ArkLifeTagShown {...props} />;
}

function ArkLifeTagShown({life, words, locale, className = "", now, compact = false, interactive = true, showHearts = true, iconOnly = false, word, pill = false, brokenHeart = false, levelActions, rightNow, seeInArk, aroundMention, name = "", kind = "", faded = false, tile = null, released = false, autoOpen = false, onAutoOpened}: {
    life: ArkCaptureLife;
    words: ArkLifeWords;
    locale: string;
    className?: string;
    now?: number;
    compact?: boolean;
    interactive?: boolean;
    /** False on a small tile (the profile grid): the hearts are on the card itself. */
    showHearts?: boolean;
    /** Someone else's grid tile (owner 2026-12-11): the Ark glyph alone, no words; the full line stays its label. */
    iconOnly?: boolean;
    /** The owner's own profile tile, as on the phones: the Ark glyph and this one word (none: the glyph alone); the full line is its title. */
    word?: string;
    /**
     * The chat's header (the owner, 2026-12-18): the Ark glyph and the hearts, no words (the full line, the age and the
     * upkeep warning stay its label), a small amber dot on the glyph when the upkeep is due within three days (`tile.warns`).
     * Its sheet carries what the bar no longer does: the card's level and the zoo / upkeep line.
     */
    pill?: boolean;
    /** The pill's sheet: where the level sheet's rows go in this chat (the Trial and the Power are the chat itself). */
    levelActions?: Partial<LevelActions>;
    /** The pill's sheet opens on "Right now" (where it is, hunger, fear, energy): the chat's needs read and its words. */
    rightNow?: {card: ArkNeedsCard | null; stale: boolean; words: ArkCardWords; title: string};
    /** "See it in the Ark": opens the Ark beside the chat, where the chat has one. */
    seeInArk?: {label: string; onOpen: () => void} | null;
    /** The pill's sheet, the radar (AROUND-ME): a dot's "Make friends" / "Run away" hands the choice to the chat, which puts the @mention in its bar. */
    aroundMention?: (request: ArkAroundMentionRequest) => void;
    /** The card's animal's name and kind, for the sheet's words ("Revive Luna", "catch another Red Fox"). */
    name?: string;
    kind?: string;
    faded?: boolean;
    /** C34-UPKEEPUI (My animals tiles, compact only): "Alive · Zoo" / "Alive · Wild", or the amber "Upkeep in 2 days" / "Leaves in 2 days". */
    tile?: ArkPlaceTile | null;
    /** C34-LEVELS: S7 v2 says this living wild animal came out of the zoo: "Alive · Zoo → Wild" (+ its age words on the full tag). */
    released?: boolean;
    /** C34-MISSIONS: the sheet is open when the tag first shows (a mission's Go: `?arktag=1` on the card). */
    autoOpen?: boolean;
    /** Told once the tag has taken its `autoOpen`, so the caller does not ask again if the tag is drawn anew. */
    onAutoOpened?: () => void;
    /** The new Talk's head: a gone animal's sign is the broken heart, as on the phones. */
    brokenHeart?: boolean;
}) {
    const tag = arkLifeTag(life, words, locale, now, released);
    const shown = compact && tile ? tile : null;
    const revived = arkRevivedNote(life, words, locale);
    const hearts = showHearts && tag.hearts !== null && tag.tone !== "gone" && tag.tone !== "off" ? Math.max(0, tag.hearts) : null;
    const [open, setOpen] = useState(autoOpen && interactive);
    const numbers = useHeartNumbers();
    useEffect(() => {
        if (autoOpen) onAutoOpened?.();
        // Once, when the tag first shows.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    const base = revived ? `${tag.text} · ${revived}` : tag.text;
    const full = shown ? `${base} · ${shown.text}` : base;
    // A warning tile is the recovering tag's amber.
    const tone = shown?.warns ? "recovering" : tag.tone;
    const warn = pill && Boolean(shown?.warns);
    const glyph = brokenHeart ? (
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" data-testid="ark-life-broken-heart">
            <path d="M12 20.5 4.4 12.9a4.9 4.9 0 0 1 6.9-6.9l.7.7.7-.7a4.9 4.9 0 0 1 6.9 6.9Z" />
            <path d="m12 6.7-2 3.4 3.6 2.2-2 3.6" />
        </svg>
    ) : (
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 14h18l-2.5 5h-13Z" />
            <path d="M7 14v-4h10v4M12 10V5m0 0 4 2.5" />
        </svg>
    );
    const heartsView = hearts !== null ? (
        <ArkHeartGlyphs held={hearts} max={numbers.max ?? 3} label={heartsAria(words.heartsLabel, hearts, numbers.max)} className="shrink-0" />
    ) : null;
    const body = pill ? (
        <>
            {glyph}
            {heartsView}
            {warn ? <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-amber-300 ring-2 ring-canvas-950" data-testid="ark-life-warn" /> : null}
        </>
    ) : iconOnly ? (
        glyph
    ) : word !== undefined ? (
        <>
            <span className={`inline-flex shrink-0 ${tone === "alive" ? "text-primary-400" : ""}`}>{glyph}</span>
            {word ? <span className="min-w-0 truncate" data-testid="ark-life-word">{word}</span> : null}
        </>
    ) : (
        <>
            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT[tone]}`} aria-hidden="true" />
            <span className={shown ? "min-w-0 truncate" : compact ? "whitespace-nowrap" : "min-w-0 truncate"} data-testid={shown ? "ark-life-tile-text" : undefined}>{shown ? shown.text : compact ? tag.short : tag.text}</span>
            {heartsView}
        </>
    );
    const chrome = `relative inline-flex ${pill ? "h-8 min-w-8 justify-center" : "h-[24px]"} max-w-full shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[0.68rem] font-bold leading-none ring-1 backdrop-blur-xl ${TONE[tone]} ${faded ? "opacity-70" : ""}`;
    if (!interactive) {
        return (
            <span className={`${chrome} ${className}`} data-testid="ark-life-tag" data-tone={tag.tone} data-warn={shown?.warns ? "1" : undefined} data-compact={compact ? "1" : undefined} data-icon-only={iconOnly ? "1" : undefined} title={compact ? full : revived ?? undefined} role={iconOnly || word === "" ? "img" : undefined} aria-label={iconOnly || word === "" ? full : undefined}>
                {body}
            </span>
        );
    }
    return (
        <span className={`relative inline-flex min-w-0 max-w-full shrink-0 ${className}`}>
            <button
                type="button"
                className={`${chrome} transition-colors hover:bg-black/60`}
                onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    setOpen(true);
                }}
                aria-haspopup="dialog"
                aria-label={full}
                title={pill ? full : undefined}
                data-testid="ark-life-tag"
                data-tone={tag.tone}
                data-warn={shown?.warns ? "1" : undefined}
                data-compact={compact ? "1" : undefined}
                data-pill={pill ? "1" : undefined}
            >
                {body}
            </button>
            {open ? (
                <ArkLifeSheet
                    life={life}
                    words={words}
                    locale={locale}
                    name={name}
                    kind={kind}
                    chatRows={pill ? {levelActions, rightNow, seeInArk, aroundMention} : undefined}
                    onClose={() => setOpen(false)}
                    onChanged={() => {
                        const store = arkLivesStore();
                        store?.forget(life.captureId);
                        store?.request(life.captureId);
                        const places = arkPlacesStore();
                        places?.forget(life.captureId);
                        places?.request(life.captureId);
                    }}
                />
            ) : null}
        </span>
    );
}

/** The tag for a card by its capture id: nothing until answered, nothing without the read. */
export default function ArkLifeTag({captureId, words, locale, className, store, compact, interactive, showHearts, iconOnly, tileWords, name, kind, faded, withPlace = false, autoOpen = false, onAutoOpened}: {
    captureId: string;
    words?: ArkLifeWords;
    locale?: string;
    className?: string;
    store?: ArkLivesStore | null;
    compact?: boolean;
    interactive?: boolean;
    showHearts?: boolean;
    /** The Ark glyph alone, no words (the side menu's recent chats, owner 2026-12-18); the whole line stays its label. */
    iconOnly?: boolean;
    /** The profile's own tiles: the glyph and one of these words, as on the phones; an animal that is not aboard has the glyph alone. */
    tileWords?: {alive: string; recovering: string; gone: string};
    name?: string;
    kind?: string;
    faded?: boolean;
    /** The My animals tile, the card: also read S7's place and say "Alive · Zoo" / "Alive · Wild" / "Alive · Zoo → Wild" or the upkeep warning (only alive cards are asked). */
    withPlace?: boolean;
    /** The sheet opens when the tag first shows (C34-MISSIONS: a mission's Go to "release or revive"). */
    autoOpen?: boolean;
    onAutoOpened?: () => void;
}) {
    const life = useArkCaptureLife(captureId, store);
    const shellWords = useArkLifeWords();
    const pathLocale = useAppLocale();
    const shownWords = words ?? shellWords;
    const shownLocale = locale ?? pathLocale;
    const place = useArkCapturePlace(withPlace && life?.status === "alive" ? captureId : null);
    const tile = withPlace && compact ? arkPlaceTile(place, life?.status, shownWords, shownLocale) : null;
    return life ? <ArkLifeTagView life={life} words={shownWords} locale={shownLocale} className={className} compact={compact} interactive={interactive} showHearts={showHearts} iconOnly={iconOnly} word={tileWords ? (life.status === "not_aboard" ? "" : tileWords[life.status]) : undefined} name={name} kind={kind} faded={faded} tile={tile} released={arkIsReleased(place)} autoOpen={autoOpen} onAutoOpened={onAutoOpened} /> : null;
}
