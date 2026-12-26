"use client";

import {useEffect, useMemo, useRef, useState, type ReactNode} from "react";
import {useArkCaptureLife} from "@/components/ark/ark-life-tag";
import {useArkCapturePlace} from "@/components/ark/ark-places";
import {useZooWait, useZooWaitWords} from "@/components/ark/use-zoo-wait";
import ZooWaitAfter from "@/components/ark/zoo-wait-after";
import {useCardLevelRead} from "@/components/card-level/use-card-level";
import {getSessionWeights, loadCardXpWeights, readCardLevel} from "@/lib/card-level-client";
import {LEVEL_NEON, levelProgress, levelSheetRows, type CardXpWeights, type LevelRow, type LevelRowId} from "@/lib/card-level";
import type {ArkLevelsWords} from "@/lib/card-level-words";
import type {ArkLifeWords} from "@/lib/ark-capture-lives";
import {fillPluralWords} from "@/lib/plural-words";
import LevelPerksSection from "@/components/card-level/level-perks-section";
import {useCardLevelSeen} from "@/components/card-level/use-card-level-seen";

/**
 * "How {name} levels up" (CLIENT-SPEC 2): a bottom sheet on the dark canvas. The level and its bar, then seven rows
 * (read its lesson, watch its video, pass its Training, do its Trial, earn its Power, its life in the Ark, catch it again),
 * each with its XP from the server's weights, the done ones ticked and a lime "Next" on the first step still to do.
 * Shown at once from the weights the page already has; the card's own steps fill in when `capture_level_v1` lands. Someone
 * else's card, or a server without the read, opens the general sheet: the same rows with their numbers, no states, no taps.
 */

function RowIcon({id}: {id: LevelRowId}) {
    const common = {viewBox: "0 0 20 20", className: "h-4 w-4", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true};
    switch (id) {
        case "read": return <svg {...common}><path d="M10 5.2C8.7 4.2 6.8 3.8 4 3.8v10.4c2.8 0 4.7.4 6 1.4 1.3-1 3.2-1.4 6-1.4V3.8c-2.8 0-4.7.4-6 1.4Z" /><path d="M10 5.2v10.4" /></svg>;
        case "video": return <svg {...common}><rect x="3" y="4.5" width="14" height="11" rx="2.5" /><path d="M8.6 7.9v4.2l3.6-2.1-3.6-2.1Z" fill="currentColor" stroke="none" /></svg>;
        case "training": return <svg {...common}><path d="M10 3.6 2.8 7.4 10 11.2l7.2-3.8L10 3.6Z" /><path d="M5.4 9.6v3.2c0 .9 2 2 4.6 2s4.6-1.1 4.6-2V9.6" /></svg>;
        case "trial": return <svg {...common}><path d="M5 17V3.8" /><path d="M5 4.4h9.2l-1.7 3.1 1.7 3.1H5" /></svg>;
        case "power": return <svg {...common}><path d="M10.8 2.8 4.6 11h4.4l-.7 6.2L15.4 9H11l-.2-6.2Z" /></svg>;
        case "ark": return <svg {...common}><path d="M3 12.5c2.4 1.9 4.8 1.9 7 0 2.2 1.9 4.6 1.9 7 0" /><path d="M5.2 11.4 4.2 7.6h11.6l-1 3.8" /><path d="M10 7.6V4" /></svg>;
        case "catch": return <svg {...common}><path d="M3.5 6.8h2.6l1-1.7h5.8l1 1.7h2.6v8.2H3.5V6.8Z" /><circle cx="10" cy="10.6" r="2.5" /></svg>;
    }
}

function DoneMark({label}: {label: string}) {
    return (
        <span role="img" aria-label={label} className="shrink-0" data-testid="level-row-done">
            <svg viewBox="0 0 20 20" className="h-5 w-5" aria-hidden="true">
                <circle cx="10" cy="10" r="9" fill={LEVEL_NEON} />
                <path d="m5.9 10.3 2.7 2.7 5.5-5.8" fill="none" stroke="#000" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
        </span>
    );
}

/** Its lesson, from reading it to the Trial that earns its Power: what an animal that waits in the zoo cannot be taught from yet. */
const LESSON_ROWS: ReadonlySet<LevelRowId> = new Set(["read", "video", "training", "trial", "power"]);

export function LevelSheetRow({row, words, tappable, after = null, onTap}: {row: LevelRow; words: ArkLevelsWords; tappable: boolean; /** The animal waits in the zoo: when its lesson can be learned. */ after?: string | null; onTap: (id: LevelRowId) => void}) {
    const waits = after !== null && !row.done && LESSON_ROWS.has(row.id);
    const inner: ReactNode = (
        <>
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary-400/15 text-primary-300"><RowIcon id={row.id} /></span>
            <span className="min-w-0 flex-1">
                <span className={`block text-[16px] font-semibold leading-5 ${row.done ? "text-white/60" : "text-white"}`}>{row.title}</span>
                {row.detail ? <span className="mt-0.5 block text-[13px] leading-[18px] text-white/60">{row.detail}</span> : null}
                {waits ? <ZooWaitAfter after={after} className="mt-0.5" /> : null}
            </span>
            {row.done ? <DoneMark label={words.done} /> : row.next && !waits ? (
                <span className="shrink-0 rounded-full bg-primary-400 px-2 py-[3px] text-[11px] font-bold leading-4 text-black" data-testid="level-row-next">{words.next}</span>
            ) : row.note ? <span className="shrink-0 text-[13px] font-medium text-white/60">{row.note}</span> : null}
        </>
    );
    const look = "flex min-h-14 w-full items-center gap-3 rounded-2xl bg-white/[0.06] px-3 py-2 text-left";
    return tappable ? (
        <button type="button" onClick={() => onTap(row.id)} disabled={waits} className={`${look} transition-colors enabled:hover:bg-white/[0.1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300`} data-testid="level-row" data-row={row.id} data-done={row.done ? "1" : "0"}>
            {inner}
        </button>
    ) : (
        <div className={look} data-testid="level-row" data-row={row.id} data-done={row.done ? "1" : "0"}>{inner}</div>
    );
}

export default function LevelSheet({captureId, own, name, xp, words, lifeWords, locale, onClose, onRow}: {
    captureId: string;
    own: boolean;
    name: string;
    xp: number;
    words: ArkLevelsWords;
    lifeWords: ArkLifeWords;
    locale: string;
    onClose: () => void;
    onRow: (id: LevelRowId) => void;
}) {
    const dialogRef = useRef<HTMLDivElement | null>(null);
    useEffect(() => dialogRef.current?.focus(), []);
    const read = useCardLevelRead(own ? captureId : null);
    const [weights, setWeights] = useState<CardXpWeights | null>(() => getSessionWeights());
    const [settled, setSettled] = useState(false);
    // The Ark row's "alive" and its wild / zoo numbers come from the tag's own reads (S1, S7), nothing new.
    const life = useArkCaptureLife(own ? captureId : null);
    const living = life?.status === "alive" || life?.status === "recovering";
    const place = useArkCapturePlace(own && living ? captureId : null);
    // It waits in the zoo: its lesson stays in sight and says when.
    const zooWait = useZooWait(place?.place === "zoo" && place.area === "zoo" ? captureId : null);
    const zooAfter = useZooWaitWords().after;

    useEffect(() => {
        let live = true;
        void (own ? readCardLevel(captureId) : Promise.resolve(null)).finally(() => live && setSettled(true));
        void loadCardXpWeights().then((value) => live && value && setWeights(value));
        return () => {
            live = false;
        };
    }, [captureId, own]);
    useEffect(() => {
        if (read?.weights) setWeights(read.weights);
    }, [read]);
    useEffect(() => {
        const escape = (event: KeyboardEvent) => {
            if (event.key === "Escape") onClose();
        };
        document.addEventListener("keydown", escape);
        return () => document.removeEventListener("keydown", escape);
    }, [onClose]);

    const steps = own && read?.own ? read.steps : null;
    // Own card whose read did not come (the function missing, a failure): the general sheet. While it is still coming: the own title.
    const general = !own || (settled && !steps);
    const total = steps && read?.totalXp !== null && read?.totalXp !== undefined ? Math.max(xp, read.totalXp) : xp;
    const progress = levelProgress(total);
    useCardLevelSeen(captureId, total, !general);
    const rows = useMemo(
        () => levelSheetRows({steps, weights, alive: living, zoo: place?.place === "zoo"}, words, locale),
        [steps, weights, living, place?.place, words, locale]
    );
    const title = general ? words.titleGeneral : fillPluralWords(words.title, {name}, locale);

    return (
        <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/65 sm:items-center" onClick={onClose} role="presentation" data-testid="level-sheet-backdrop">
            <div
                ref={dialogRef}
                tabIndex={-1}
                role="dialog"
                aria-modal="true"
                aria-label={title}
                onClick={(event) => event.stopPropagation()}
                className="max-h-[92svh] w-full max-w-md outline-none overflow-y-auto rounded-t-2xl border-t border-white/12 bg-[#0b0b0b] px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] pt-2 font-sans sm:rounded-2xl sm:border"
                data-testid="level-sheet"
                data-mode={general ? "general" : "own"}
            >
                <span aria-hidden="true" className="mx-auto mb-3 mt-1 block h-1 w-10 rounded-full bg-white/25" />
                <h2 className="font-display text-[28px] font-bold leading-8 text-white">{title}</h2>

                {general ? null : (
                    <div className="mt-4" data-testid="level-sheet-progress">
                        <div className="flex items-end justify-between gap-3">
                            <p className="font-display text-[22px] font-bold leading-7 text-white">{fillPluralWords(words.level, {level: progress.level}, locale)}</p>
                            {progress.max || progress.xpToNext === null || progress.nextLevel === null ? null : (
                                <p className="pb-0.5 text-right text-[14px] font-semibold text-white/70">{fillPluralWords(words.toNext, {xp: progress.xpToNext, next: progress.nextLevel}, locale)}</p>
                            )}
                        </div>
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.12]" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress.fraction * 100)} aria-label={fillPluralWords(words.level, {level: progress.level}, locale)}>
                            <div className="h-full rounded-full transition-[width] duration-[350ms] ease-out motion-reduce:transition-none" style={{width: `${Math.round(progress.fraction * 100)}%`, background: LEVEL_NEON}} />
                        </div>
                    </div>
                )}

                <ul className="mt-5 flex flex-col gap-3" data-testid="level-rows">
                    {rows.map((row) => (
                        <li key={row.id}><LevelSheetRow row={row} words={words} tappable={!general && Boolean(steps)} after={zooWait ? zooAfter : null} onTap={onRow} /></li>
                    ))}
                </ul>

                {/* LEVEL-PERKS (owner 2026-12-19): what each level gives, with this card's numbers, and its frames. */}
                <LevelPerksSection captureId={own ? captureId : null} xp={total} maxLevelWord={words.maxLevel} locale={locale} />

                <p className="mt-5 text-center text-[13px] leading-[18px] text-white/50">{words.footer}</p>
                <button type="button" onClick={onClose} className="mt-3 min-h-11 w-full px-5 text-sm font-bold text-white/60 transition-colors hover:text-white" data-testid="level-sheet-close">{lifeWords.sheetClose}</button>
            </div>
        </div>
    );
}
