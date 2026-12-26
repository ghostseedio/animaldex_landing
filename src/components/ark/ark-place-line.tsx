"use client";

import {useEffect, useState} from "react";
import dynamic from "next/dynamic";
import {useArkLifeWords} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {arkLivesStore, useAppLocale, useArkCaptureLife} from "@/components/ark/ark-life-tag";
import {arkPlacesStore, useArkCapturePlace} from "@/components/ark/ark-places";
import {useZooWait} from "@/components/ark/use-zoo-wait";
import ZooWaitBar from "@/components/ark/zoo-wait-bar";
import {arkCanOfferRelease, arkPlaceLine, type ArkPlaceMoment} from "@/lib/ark-capture-place";
import type {ArkCaptureLife, ArkLifeWords} from "@/lib/ark-capture-lives";

/** The sheet, loaded on the first tap (as the tag's own: its spend flows stay out of every card's first load). */
const ArkLifeSheet = dynamic(() => import("@/components/ark/ark-life-sheet"), {ssr: false});

/**
 * Zoo upkeep, said where it matters (C34-UPKEEPUI, owner 12-09: "is there upcost for keeping zoo animals in the ark? if
 * yes why can't i see it being mentioned anywhere"). One quiet line from S7 (`lib/ark-capture-place.ts` `arkPlaceLine`):
 *
 *   reveal   "Lives in the Ark zoo · free for 7 days, then 8 Credits a month", then a small "Release to the wild" text
 *            button for a zoo animal that can go (both open the tag's sheet, where the release is confirmed with its price)
 *   card     the same line with its next date ("... · kept until Dec 16, then 8 Credits a month"), a tap opens the sheet
 *   chat     the same, one line under the name
 *
 * Nothing while S7 is missing (the route answers `available: false`), signed out, or the card has no place (not living).
 * Every number is S7's; the free week and the price are never written here.
 */

type Variant = "reveal" | "card" | "header";

const LOOK: Record<Variant, string> = {
    reveal: "max-w-full justify-center rounded-2xl bg-black/45 px-3 py-1.5 text-center text-[12.5px] font-semibold leading-snug text-white/85 ring-1 ring-white/15 backdrop-blur-xl hover:bg-black/60",
    card: "max-w-full rounded-2xl bg-white/[0.05] px-3 py-1.5 text-left text-[12.5px] font-semibold leading-snug text-white/75 ring-1 ring-white/10 hover:bg-white/[0.09]",
    header: "max-w-full text-left text-[11px] font-medium leading-4 text-ink-300 hover:text-white"
};

export default function ArkPlaceLine({captureId, variant, words, locale, name = "", kind = "", className = "", life: given}: {
    captureId: string;
    variant: Variant;
    words?: ArkLifeWords;
    locale?: string;
    /** The card's animal's name and kind, for the sheet's words. */
    name?: string;
    kind?: string;
    className?: string;
    /** The card's life when the caller already reads it (else read here, from the same store). */
    life?: ArkCaptureLife | null;
}) {
    const read = useArkCaptureLife(given === undefined ? captureId : null);
    const life = given === undefined ? read : given;
    const living = life?.status === "alive" || life?.status === "recovering";
    const place = useArkCapturePlace(living ? captureId : null);
    const shell = useArkLifeWords();
    const pathLocale = useAppLocale();
    const shownWords = words ?? shell;
    const shownLocale = locale ?? pathLocale;
    const [sheet, setSheet] = useState<"open" | "release" | null>(null);
    // A fresh arrival: S7 may take a moment to know its place after S1 says it is aboard, so the reveal asks again a few times.
    const noPlace = place === null;
    useEffect(() => {
        if (variant !== "reveal" || !living || !noPlace) return undefined;
        const timers = [4_000, 10_000, 20_000].map((delay) => window.setTimeout(() => {
            const places = arkPlacesStore();
            places?.forget(captureId);
            places?.request(captureId);
        }, delay));
        return () => timers.forEach((timer) => window.clearTimeout(timer));
    }, [variant, living, noPlace, captureId]);
    const zooWait = useZooWait(living && variant !== "header" && place?.place === "zoo" && place.area === "zoo" ? captureId : null);
    if (!living || !life) return null;
    const moment: ArkPlaceMoment = variant === "reveal" ? "reveal" : "dated";
    const text = arkPlaceLine(place, shownWords, shownLocale, moment);
    if (!text) return null;
    const release = variant === "reveal" && arkCanOfferRelease(place) && !zooWait;
    const readAgain = () => {
        const lives = arkLivesStore();
        lives?.forget(captureId);
        lives?.request(captureId);
        const places = arkPlacesStore();
        places?.forget(captureId);
        places?.request(captureId);
    };
    return (
        <span className={`inline-flex min-w-0 max-w-full flex-col ${variant === "reveal" ? "items-center" : "items-start"} gap-1 ${className}`} data-testid="ark-place" data-place={place?.place ?? ""} data-variant={variant}>
            <button
                type="button"
                onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    setSheet("open");
                }}
                aria-haspopup="dialog"
                title={text}
                className={`inline-flex min-w-0 items-start gap-1.5 transition-colors ${LOOK[variant]}`}
                data-testid="ark-place-line"
            >
                <span className={variant === "header" ? "min-w-0 truncate" : "min-w-0"}>{text}</span>
            </button>
            {zooWait ? <ZooWaitBar wait={zooWait} captureId={captureId} name={name || kind} locale={shownLocale} className="mt-2 w-full min-w-[16rem] text-start" onReleased={readAgain} /> : null}
            {release ? (
                <button
                    type="button"
                    onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        setSheet("release");
                    }}
                    aria-haspopup="dialog"
                    className="inline-flex min-h-8 items-center px-2 text-[13px] font-semibold text-white/60 underline decoration-white/30 underline-offset-4 transition-colors hover:text-white"
                    data-testid="ark-place-release"
                >
                    {shownWords.releaseWild}
                </button>
            ) : null}
            {sheet ? (
                <ArkLifeSheet
                    life={life}
                    words={shownWords}
                    locale={shownLocale}
                    name={name}
                    kind={kind}
                    startAt={sheet === "release" ? "release" : undefined}
                    initialPlace={place ?? null}
                    onClose={() => setSheet(null)}
                    onChanged={readAgain}
                />
            ) : null}
        </span>
    );
}
