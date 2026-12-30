"use client";

import {useCallback, useEffect, useRef, useState} from "react";
import Link from "@/app/[locale]/_components/link";
import ArkSpeciesIcon from "@/app/[locale]/(composited)/ark/ark-species-icon";
import {ARK_PLACEHOLDER_ICON} from "@/ark-scene/placeholder-icon";
import {arkNamedIconUrl} from "@/lib/ark-named-icon";
import {
    arkCrisisBandWord,
    arkCrisisCountries,
    arkCrisisDuration,
    arkCrisisSavedByLine,
    arkCrisisSeeItPath,
    arkCrisisSummary,
    decodeArkCrises,
    fetchArkCrises,
    type ArkCrisis,
    type ArkCrisesAnswer,
    type ArkEndangeredWords
} from "@/lib/ark-crises";
import {arkCrisesFixture} from "@/lib/ark-crises-fixture";

/**
 * The Endangered now list (text and cards: nothing here needs WebGL, so Ark Lite and a phone with no 3D read the same
 * page). Reads `/api/ark/crises` once on load and every minute while visible; nothing shown is invented: a count, a
 * band, and how long ago the crisis opened. No read, a 404 or an empty list is the calm empty state; only a transport
 * error says "can't check right now".
 */

const REFRESH_MS = 60_000;

type Props = {words: ArkEndangeredWords; locale: string; lang: string | null; highlight: string | null; fixture: string | null};

function Band({crisis, words}: {crisis: ArkCrisis; words: ArkEndangeredWords}) {
    // An ended crisis says how it ended in its own line below; only an open one has a band.
    if (crisis.status !== "open") return null;
    const last = crisis.band === "last";
    return (
        <p className={`mt-1.5 text-[15px] font-semibold ${last ? "text-red-300" : "text-amber-200"}`}>{arkCrisisBandWord(words, crisis)}</p>
    );
}

function Card({crisis, words, locale, now, highlighted}: {crisis: ArkCrisis; words: ArkEndangeredWords; locale: string; now: number; highlighted: boolean}) {
    const seeIt = arkCrisisSeeItPath(crisis);
    const countries = arkCrisisCountries(crisis.countries, locale);
    const open = crisis.status === "open";
    const savedBy = arkCrisisSavedByLine(words, crisis, locale);
    return (
        <li
            id={`crisis-${crisis.id}`}
            data-crisis={crisis.id}
            data-band={crisis.band}
            data-status={crisis.status}
            aria-label={arkCrisisSummary(words, crisis, now, locale)}
            className={`box flex flex-col gap-3 ${highlighted ? "ring-2 ring-primary-300" : ""}`}
        >
            <div className="flex items-center gap-4">
                <ArkSpeciesIcon
                    src={crisis.modelSlug ? arkNamedIconUrl(crisis.modelSlug) : ARK_PLACEHOLDER_ICON}
                    size={96}
                    className={`h-[96px] w-[96px] shrink-0 object-contain ${open ? "" : "opacity-70 grayscale"}`}
                />
                <div className="min-w-0">
                    <h3 className="part-title-sm break-words">{crisis.name}</h3>
                    {crisis.scientificName ? <p className="mt-0.5 text-[15px] italic text-ink-300">{crisis.scientificName}</p> : null}
                    <Band crisis={crisis} words={words} />
                </div>
            </div>

            {open ? (
                <p className="flex flex-wrap gap-x-3 gap-y-1 font-semibold text-white">
                    <span>{words.wildCount.replace("{count}", crisis.wildCount.toLocaleString(locale))}</span>
                    <span className="text-ink-300" aria-hidden="true">·</span>
                    <span>{words.openFor.replace("{duration}", arkCrisisDuration(crisis.openedAt, now, locale))}</span>
                </p>
            ) : (
                <div className="flex flex-col gap-1">
                    <p className="font-semibold text-white">{crisis.status === "saved" ? words.saved : words.lost}</p>
                    {savedBy ? (
                        <p data-saved-by className="text-[15px] text-ink-200">
                            {savedBy}
                        </p>
                    ) : null}
                </div>
            )}

            {crisis.habitat || countries.length ? (
                <dl className="flex flex-col gap-2 text-[15px] leading-snug text-ink-200">
                    {crisis.habitat ? (
                        <div className="flex gap-2"><dt className="w-20 shrink-0 text-ink-300">{words.habitat}</dt><dd className="min-w-0 flex-1">{crisis.habitat}</dd></div>
                    ) : null}
                    {countries.length ? (
                        <div className="flex gap-2"><dt className="w-20 shrink-0 text-ink-300">{words.foundIn}</dt><dd className="min-w-0 flex-1">{countries.join(", ")}</dd></div>
                    ) : null}
                </dl>
            ) : null}

            {seeIt ? (
                <Link href={seeIt} className="btn btn-sm btn-second mt-1 w-fit">{words.seeInArk}</Link>
            ) : null}
        </li>
    );
}

function Skeleton() {
    return (
        <ul aria-hidden="true" className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {[0, 1, 2].map((one) => (
                <li key={one} className="h-44 animate-pulse rounded-control bg-white/[0.06] motion-reduce:animate-none" />
            ))}
        </ul>
    );
}

export default function ArkEndangeredList({words, locale, lang, highlight, fixture}: Props) {
    const [answer, setAnswer] = useState<ArkCrisesAnswer | null>(null);
    const [now, setNow] = useState(() => Date.now());
    const scrolled = useRef(false);

    const load = useCallback(async () => {
        if (fixture) {
            const decoded = decodeArkCrises(arkCrisesFixture(Date.now(), fixture === "crises-ended").crises) ?? [];
            setAnswer({state: "ready", crises: decoded});
        } else {
            setAnswer(await fetchArkCrises({crisis: highlight, lang}));
        }
        setNow(Date.now());
    }, [fixture, highlight, lang]);

    useEffect(() => {
        void load();
        const timer = setInterval(() => {
            if (typeof document === "undefined" || !document.hidden) void load();
        }, REFRESH_MS);
        return () => clearInterval(timer);
    }, [load]);

    // A deep link: bring that crisis into view once it is drawn.
    useEffect(() => {
        if (!highlight || scrolled.current || !answer?.crises.some((one) => one.id === highlight)) return;
        scrolled.current = true;
        document.getElementById(`crisis-${highlight}`)?.scrollIntoView({block: "center", behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"});
    }, [answer, highlight]);

    if (!answer) {
        return (
            <div aria-busy="true" data-ark-endangered="loading">
                <Skeleton />
            </div>
        );
    }
    if (answer.state === "error") {
        return (
            <div role="status" data-ark-endangered="error" className="flex flex-col items-start gap-4">
                <p className="text-ink-100">{words.unavailable}</p>
                <button
                    type="button"
                    onClick={() => void load()}
                    className="btn btn-sm btn-second"
                >
                    {words.retry}
                </button>
            </div>
        );
    }
    if (!answer.crises.length) {
        return (
            <div role="status" data-ark-endangered="empty">
                <p className="part-title">{words.empty}</p>
                <p className="part-intro">{words.emptyHint}</p>
            </div>
        );
    }
    return (
        <ul aria-label={words.listLabel} data-ark-endangered={answer.crises.length} className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {answer.crises.map((crisis) => (
                <Card key={crisis.id} crisis={crisis} words={words} locale={locale} now={now} highlighted={crisis.id === highlight} />
            ))}
        </ul>
    );
}
