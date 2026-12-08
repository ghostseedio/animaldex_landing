"use client";

import {useEffect, useSyncExternalStore} from "react";
import {
    arkLifeTag,
    arkRevivedNote,
    createArkLivesStore,
    decodeArkCaptureLives,
    type ArkCaptureLife,
    type ArkLifeWords,
    type ArkLivesStore
} from "@/lib/ark-capture-lives";
import {fillArkWords} from "@/lib/ark-words";
import {useArkLifeWords} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {usePathname} from "next/navigation";

/** The reader's language from the address (the app's links carry it: `/id/app/...`). */
export function useAppLocale(): string {
    const pathname = usePathname() ?? "/";
    return pathname.match(/^\/([a-z]{2})(?=\/|$)/)?.[1] ?? "en";
}

/**
 * The alive tag (3.4 Companions D3, `lib/ark-capture-lives.ts`): one small glass tag on the owner's capture cards and
 * the chat header: "Alive in the Ark · day N" (+ hearts), "Recovering", "Gone · eaten by a Lion, 2 days ago", "Not on
 * the Ark". Nothing until the server has answered, and nothing at all while its read (S1) is missing or fails: the card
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

/** The tag for a life already read (the chat header, the dev gallery). */
export function ArkLifeTagView({life, words, locale, className = "", now, fluid = false}: {life: ArkCaptureLife; words: ArkLifeWords; locale: string; className?: string; now?: number; /** Shrinks (its words cut short) before what is beside it does: the chat header, beside the name. */ fluid?: boolean}) {
    const tag = arkLifeTag(life, words, locale, now);
    const revived = arkRevivedNote(life, words, locale);
    const hearts = tag.hearts !== null && tag.tone !== "gone" && tag.tone !== "off" ? Math.max(0, Math.min(3, tag.hearts)) : null;
    return (
        <span
            className={`inline-flex h-[24px] max-w-full ${fluid ? "min-w-0 shrink" : "shrink-0"} items-center gap-1.5 rounded-full px-2.5 text-[0.68rem] font-bold leading-none ring-1 backdrop-blur-xl ${TONE[tag.tone]} ${className}`}
            data-testid="ark-life-tag"
            data-tone={tag.tone}
            title={revived ?? undefined}
        >
            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT[tag.tone]}`} aria-hidden="true" />
            <span className="min-w-0 truncate">{tag.text}</span>
            {hearts !== null ? (
                <span className="shrink-0 tracking-[1px] text-[#ff6b7a]" role="img" aria-label={fillArkWords(words.heartsLabel, {n: String(hearts)})}>
                    {Array.from({length: 3}, (_, i) => <span key={i} className={i < hearts ? undefined : "text-white/25"}>♥</span>)}
                </span>
            ) : null}
        </span>
    );
}

/** The tag for a card by its capture id: nothing until answered, nothing without the read. */
export default function ArkLifeTag({captureId, words, locale, className, store}: {captureId: string; words?: ArkLifeWords; locale?: string; className?: string; store?: ArkLivesStore | null}) {
    const life = useArkCaptureLife(captureId, store);
    const shellWords = useArkLifeWords();
    const pathLocale = useAppLocale();
    return life ? <ArkLifeTagView life={life} words={words ?? shellWords} locale={locale ?? pathLocale} className={className} /> : null;
}
