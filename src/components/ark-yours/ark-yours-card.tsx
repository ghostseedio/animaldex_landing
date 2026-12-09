"use client";

import {useEffect, useMemo, useState, useSyncExternalStore} from "react";
import Link from "@/app/[locale]/_components/link";
import ArkLifeTag, {arkLivesStore, useAppLocale} from "@/components/ark/ark-life-tag";
import {useArkLifeWords, useArkPhase2Words} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {sortByArkLife} from "@/lib/ark-capture-place";
import {fillPluralWords} from "@/lib/plural-words";

type YoursAnimal = {captureId: string; name: string; kind: string; imageSrc: string; chatHref: string; todayPoints: number | null};
type YoursAnswer = {available: boolean; animals: YoursAnimal[]; story: {captureId: string; body: string} | null};

/** One read per page load (the feed may mount the card again within a session). */
let cached: Promise<YoursAnswer | null> | null = null;
function readYours(): Promise<YoursAnswer | null> {
    cached ??= fetch("/api/app/ark/yours", {credentials: "same-origin", cache: "no-store"})
        .then((response) => (response.ok ? response.json() as Promise<YoursAnswer> : null))
        .catch(() => null);
    return cached;
}

/** The story line as one short sentence (the first, at most ~110 characters). */
export function storyTeaser(body: string): string {
    const first = body.split(/(?<=[.!?。！？])\s+/u)[0] ?? body;
    return first.length > 110 ? `${first.slice(0, 107).trimEnd()}…` : first;
}

/**
 * 3.4 Phase 2 P4: the first card of each "For you" session for a signed-in reader. Their animals (alive first) with
 * the alive tags, today's Power points (P2) and the newest Ark story line; an animal opens its chat; "See all" opens
 * Collection. A reader with no cards gets the capture prompt instead. Hidden signed out or when the read fails.
 */
export default function ArkYoursCard() {
    const [answer, setAnswer] = useState<YoursAnswer | null | undefined>(undefined);
    const words = useArkPhase2Words().yours;
    const lifeWords = useArkLifeWords();
    const locale = useAppLocale();
    const store = arkLivesStore();
    useEffect(() => {
        let live = true;
        void readYours().then((value) => {
            if (live) setAnswer(value);
        });
        return () => {
            live = false;
        };
    }, []);
    const animals = useMemo(() => answer?.animals ?? [], [answer]);
    useEffect(() => {
        for (const animal of animals) store?.request(animal.captureId);
    }, [animals, store]);
    const version = useSyncExternalStore(
        (listener) => store?.subscribe(listener) ?? (() => undefined),
        () => animals.map((animal) => store?.get(animal.captureId)?.status ?? "").join(","),
        () => ""
    );
    const sorted = useMemo(
        () => sortByArkLife(animals, (animal) => store?.get(animal.captureId)?.status).slice(0, 12),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [animals, store, version]
    );
    if (!answer?.available) return null;
    if (!animals.length) {
        return (
            <section className="mx-3 my-3 rounded-[22px] border border-white/10 bg-white/[0.06] px-5 py-5 text-center backdrop-blur-xl" data-testid="ark-yours-empty">
                <p className="text-[15px] font-bold leading-6 text-white">{words.emptyTitle}</p>
                <Link href="/app/capture" className="mt-3 inline-flex min-h-11 items-center rounded-full bg-primary-400 px-5 text-sm font-black text-black hover:bg-primary-300">{words.emptyButton}</Link>
            </section>
        );
    }
    const storyAnimal = answer.story ? animals.find((animal) => animal.captureId === answer.story?.captureId) ?? null : null;
    return (
        <section className="mx-3 my-3 rounded-[22px] border border-white/10 bg-white/[0.06] py-4 backdrop-blur-xl" data-testid="ark-yours">
            <div className="flex items-center justify-between px-4">
                <h2 className="text-[15px] font-black text-white">{words.title}</h2>
                <Link href="/app/collection" className="text-[13px] font-bold text-primary-300 hover:text-primary-200" data-testid="ark-yours-see-all">{words.seeAll}</Link>
            </div>
            {answer.story && storyAnimal ? (
                <Link href={storyAnimal.chatHref} className="mx-4 mt-2 block text-[13px] leading-5 text-white/70 hover:text-white" data-testid="ark-yours-story">
                    <span className="font-bold text-white/90">{storyAnimal.name}: </span>{storyTeaser(answer.story.body)}
                </Link>
            ) : null}
            <ul className="mt-3 flex gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none]" data-testid="ark-yours-strip">
                {sorted.map((animal) => {
                    const status = store?.get(animal.captureId)?.status ?? null;
                    const faded = status === "gone" || status === "not_aboard";
                    return (
                        <li key={animal.captureId} className="w-[112px] shrink-0">
                            <Link href={animal.chatHref} className="block" data-testid="ark-yours-animal">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={animal.imageSrc} alt="" loading="lazy" className={`h-[112px] w-[112px] rounded-2xl object-cover ${faded ? "opacity-45 grayscale" : ""}`} />
                                <p className="mt-1.5 truncate text-[13px] font-bold text-white">{animal.name}</p>
                            </Link>
                            <ArkLifeTag captureId={animal.captureId} words={lifeWords} locale={locale} store={store} compact showHearts={false} interactive={false} name={animal.name} kind={animal.kind} faded={faded} className="mt-1" />
                            {animal.todayPoints && animal.todayPoints > 0 && !faded ? (
                                <p className="mt-1 text-[12px] font-bold text-amber-200/90" data-testid="ark-yours-points">{fillPluralWords(words.pointsToday, {n: animal.todayPoints}, locale)}</p>
                            ) : null}
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}
