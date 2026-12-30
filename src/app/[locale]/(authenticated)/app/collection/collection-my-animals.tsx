"use client";

import {useEffect, useMemo, useSyncExternalStore} from "react";
import Link from "@/app/[locale]/_components/link";
import ArkLifeTag, {arkLivesStore, useAppLocale} from "@/components/ark/ark-life-tag";
import {useArkLifeWords} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import LevelChip from "@/components/card-level/level-chip";
import {formatAnimalDexNumber} from "@/lib/animaldex-number";
import {sortByArkLife} from "@/lib/ark-capture-place";
import {smallPhoto} from "@/lib/small-photo";

export type MyAnimal = {
    captureId: string;
    /** Its name on the card (a nickname, else its kind). */
    name: string;
    kind: string;
    imageSrc: string;
    href: string;
    /** The card's XP (`total_progression_xp`): its level chip, top left over the photo (C34-LEVELS). */
    xp?: number | null;
    /** Its kind's number in the AnimalDex: the chip, top right over the photo. None: nothing. */
    number?: number | null;
};

/**
 * Collection's "My animals" (3.4 round 3 R3): every card of the reader's, alive in the Ark first, then recovering,
 * gone (faded) and not aboard, each with its alive tag (tap: its sheet). One batched read for all of them (S1, the
 * tag's own store). Without the read the cards stay newest first, with no tags.
 */
export default function CollectionMyAnimals({animals}: {animals: MyAnimal[]}) {
    const store = arkLivesStore();
    const words = useArkLifeWords();
    const locale = useAppLocale();
    useEffect(() => {
        for (const animal of animals) store?.request(animal.captureId);
    }, [animals, store]);
    // Re-sort as lives arrive (the store's version changes; the sort reads the store).
    const version = useSyncExternalStore(
        (listener) => store?.subscribe(listener) ?? (() => undefined),
        () => animals.map((animal) => store?.get(animal.captureId)?.status ?? "").join(","),
        () => ""
    );
    const sorted = useMemo(
        () => sortByArkLife(animals, (animal) => store?.get(animal.captureId)?.status),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [animals, store, version]
    );
    if (!animals.length) {
        return (
            <div className="border border-white/10 bg-white/[0.03] px-5 py-8 text-center" data-testid="collection-my-animals-empty">
                <p className="text-sm leading-6 text-white/70">{words.collectionEmpty}</p>
                <Link href="/app/capture" className="mt-4 inline-flex min-h-11 items-center rounded-full bg-primary-400 px-5 text-sm font-black text-black hover:bg-primary-300">{words.collectionCatch}</Link>
            </div>
        );
    }
    return (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" data-testid="collection-my-animals">
            {sorted.map((animal) => {
                const status = store?.get(animal.captureId)?.status ?? null;
                const gone = status === "gone" || status === "not_aboard";
                return (
                    <li key={animal.captureId} className="relative min-w-0 border border-white/10 bg-white/[0.03]" data-status={status ?? ""}>
                        <Link href={animal.href} className="block">
                            <span className={`block aspect-square overflow-hidden bg-white/[0.04] ${gone ? "opacity-55 grayscale-[45%]" : ""}`}>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img loading="lazy" decoding="async" src={smallPhoto(animal.imageSrc)} alt="" className="h-full w-full object-cover" />
                            </span>
                            <span className={`mx-2.5 mt-2 text-sm font-bold line-clamp-2 ${gone ? "text-white/60" : "text-white"}`}>{animal.name}</span>
                        </Link>
                        {/* The level chip, top left over the photo (a button of its own, never inside the link); the alive tag stays below. */}
                        <div className="absolute left-2 top-2 z-10">
                            <LevelChip captureId={animal.captureId} xp={animal.xp} own name={animal.name} kind={animal.kind} compact />
                        </div>
                        {animal.number ? (
                            <span
                                className={`pointer-events-none absolute right-2 top-2 rounded-full bg-black/55 px-[7px] py-1 text-[10px] font-extrabold leading-none tabular-nums text-white ${gone ? "opacity-60" : ""}`}
                                data-testid="my-animals-number"
                            >
                                {formatAnimalDexNumber(animal.number)}
                            </span>
                        ) : null}
                        <div className="flex min-w-0 px-2.5 pb-2.5 pt-1.5">
                            <ArkLifeTag captureId={animal.captureId} compact withPlace name={animal.name} kind={animal.kind} words={words} locale={locale} faded={gone} />
                        </div>
                    </li>
                );
            })}
        </ul>
    );
}
