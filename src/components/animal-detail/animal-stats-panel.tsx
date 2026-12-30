"use client";

import {type ReactNode, useState} from "react";
import SpeciesRadarStats from "@/app/[locale]/(composited)/animals/[slug]/species-radar-stats";
import {CaptureGradeExplanationSheet} from "@/app/[locale]/(authenticated)/app/_components/capture-grade-badge";
import {getSpeciesArtworkRoute} from "@/data/species-artwork";
import {SIZE_SCALE_ANCHORS} from "@/data/size-scale-anchors";
import {type SpeciesStats} from "@/lib/battle-tier";
import {MAX_ANIMAL_LEVEL_XP, animalLevel, xpForAnimalLevel} from "@/lib/animal-level";
import type {CaptureGradeBreakdown} from "@/lib/capture-grade";
import {CAPTURE_WORDS_EN, fillCaptureWords, type CaptureWords} from "@/lib/capture-words";
import {statsClassificationChips, type StatsChip} from "@/lib/capture-card-chips";
import type {CardStatGains} from "@/lib/ark-stat-gains";
import {ArkGainNote} from "@/components/animal-detail/ark-gain-note";

/**
 * The Stats tab (iOS `ScanResultMediaScopedStatsBlock` and
 * `AnimalDexSizeScaleCard`): one row of facts in one outlined chip style
 * (GRADE with its breakdown, the setting, conservation, rarity) and no battle
 * tier letter (JRN-8, IOS-22); the bond's level on your own card; the stats
 * as one flush band; the size scale with every part on its own row (IOS-02).
 */

type StatsWords = CaptureWords["stats"];

const NEON = "#A7F432";

function levelPresentation(totalXP: number) {
    const xp = Math.max(0, Math.round(totalXP));
    const level = animalLevel(xp);
    const currentThreshold = xpForAnimalLevel(level);
    const nextThreshold = level >= 100 ? MAX_ANIMAL_LEVEL_XP : xpForAnimalLevel(level + 1);
    const span = Math.max(1, nextThreshold - currentThreshold);
    const progressXP = level >= 100 ? 0 : Math.max(0, xp - currentThreshold);

    return {
        xp,
        level,
        span,
        progressXP,
        needed: level >= 100 ? 0 : Math.max(0, nextThreshold - xp),
        fraction: level >= 100 ? 1 : Math.min(1, Math.max(0, progressXP / span))
    };
}

/** iOS `AnimalDexInfoChip`: an outlined capsule, the value tinted only where it carries meaning. */
function InfoChip({chip, onClick, hint}: {chip: StatsChip; onClick?: () => void; hint?: string}) {
    const body = (
        <>
            {chip.label ? <span className="label-sm text-white/[0.62]">{chip.label}</span> : null}
            <span className="label tabular-nums" style={{color: chip.tint ?? "rgb(var(--c-white))"}}>{chip.value}</span>
            {chip.showsInfo ? (
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-2.5 w-2.5 text-white/[0.62]" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="9" /><path d="M12 11v5" strokeLinecap="round" /><circle cx="12" cy="8" r=".7" fill="currentColor" /></svg>
            ) : null}
        </>
    );
    const className = "inline-flex min-h-[30px] shrink-0 items-center gap-[5px] rounded-tag border border-white/[0.12] bg-white/[0.04] px-2.5";
    return onClick ? (
        <button type="button" onClick={onClick} title={hint} className={`${className} transition hover:bg-white/[0.08]`}>{body}</button>
    ) : (
        <span className={className}>{body}</span>
    );
}

function ClassificationChips({
    chips,
    gradeBreakdown,
    settingIntro,
    words
}: {
    chips: StatsChip[];
    gradeBreakdown?: CaptureGradeBreakdown | null;
    settingIntro: string | null;
    words: StatsWords;
}) {
    const [showsGrade, setShowsGrade] = useState(false);
    const [showsSetting, setShowsSetting] = useState(false);
    const settingChip = chips.find((chip) => chip.kind === "setting") ?? null;

    return (
        <>
            <div className="flex flex-wrap gap-2" aria-label="Capture classification">
                {chips.map((chip) => (
                    <InfoChip
                        key={chip.kind}
                        chip={chip}
                        hint={chip.kind === "grade" ? words.gradeHint : undefined}
                        onClick={chip.kind === "grade" && gradeBreakdown
                            ? () => setShowsGrade(true)
                            : chip.kind === "setting" && settingIntro
                                ? () => setShowsSetting(true)
                                : undefined}
                    />
                ))}
            </div>
            {showsGrade && gradeBreakdown ? <CaptureGradeExplanationSheet breakdown={gradeBreakdown} onClose={() => setShowsGrade(false)} /> : null}
            {showsSetting && settingChip && settingIntro ? (
                <div className="fixed inset-0 z-50 grid place-items-center bg-[#090909]/75 p-4" role="dialog" aria-modal="true" aria-label={fillCaptureWords(words.whyItSays, {setting: settingChip.value})}>
                    <button type="button" aria-label={words.done} className="absolute inset-0" onClick={() => setShowsSetting(false)} />
                    <div className="relative z-10 w-full max-w-sm border border-white/10 bg-[#1f1f1f] light:bg-surface-900 p-5">
                        <h3 className="text-[17px] font-semibold text-white">{fillCaptureWords(words.whyItSays, {setting: settingChip.title})}</h3>
                        <p className="mt-3 text-[15px] font-medium leading-6 text-white/[0.62]">{settingIntro}</p>
                        <button type="button" onClick={() => setShowsSetting(false)} className="btn btn-main btn-sm mt-5 w-full">{words.done}</button>
                    </div>
                </div>
            ) : null}
        </>
    );
}

function LevelProgress({totalXP, recentSource, words}: {totalXP: number; recentSource?: string | null; words: StatsWords}) {
    const progress = levelPresentation(totalXP);
    return (
        <div className="space-y-2.5 px-4 py-3.5">
            <div className="flex items-baseline gap-2.5">
                <span className="rounded-tag border border-primary-400/[0.24] bg-primary-400/[0.12] px-[9px] py-1.5 text-[11px] font-extrabold text-primary-400/95">{progress.level === 100 ? words.levelMax : fillCaptureWords(words.level, {n: progress.level})}</span>
                <span className="text-xs font-medium text-white">{fillCaptureWords(words.xp, {n: progress.xp})}</span>
                <span className="ml-auto text-[11px] font-semibold text-white/60">{progress.level === 100 ? words.max : fillCaptureWords(words.xpToNext, {n: progress.needed})}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-white/[0.08]"><div className="h-full rounded-full bg-primary-400/[0.82]" style={{width: `${progress.fraction * 100}%`}} /></div>
            {progress.level < 100 ? <p className="text-[11px] font-semibold text-white/[0.62]">{fillCaptureWords(words.xpToward, {progress: progress.progressXP, span: progress.span, next: progress.level + 1})}</p> : null}
            {recentSource ? <p className="text-[11px] font-semibold text-primary-400/90">{recentSource}</p> : null}
        </div>
    );
}

/**
 * Your own card: the bond's level, the one every card of this animal shows
 * (iOS `bondLevelRow`), with "Your bond" opening the Bond tab.
 */
function BondLevel({chip, onOpen, words}: {chip: string; onOpen?: (() => void) | null; words: StatsWords}) {
    const body = (
        <>
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3 w-3 shrink-0" fill="none" stroke={NEON} strokeWidth="2.6" strokeLinecap="round"><path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1" /><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1" /></svg>
            <span className="text-xs font-semibold text-white">{chip}</span>
            {onOpen ? (
                <span className="ml-auto flex items-center gap-1.5 text-[10px] font-semibold text-white/60">
                    {words.yourBond}
                    <span aria-hidden="true" className="text-[11px] font-bold">›</span>
                </span>
            ) : null}
        </>
    );
    const className = "flex w-full items-center gap-2 px-4 py-3.5 text-left";
    return onOpen ? <button type="button" onClick={onOpen} className={`${className} transition hover:bg-white/[0.03]`}>{body}</button> : <div className={className}>{body}</div>;
}

function Artwork({slug, label, size}: {slug: string; label: string; size: number}) {
    return (
        <span
            role="img"
            aria-label={label}
            className="block shrink-0 bg-[rgb(179,184,194)] light:bg-ink-400"
            style={{
                width: size,
                height: size,
                maskImage: `url(${getSpeciesArtworkRoute(slug)})`,
                WebkitMaskImage: `url(${getSpeciesArtworkRoute(slug)})`,
                maskPosition: "center",
                WebkitMaskPosition: "center",
                maskRepeat: "no-repeat",
                WebkitMaskRepeat: "no-repeat",
                maskSize: "contain",
                WebkitMaskSize: "contain"
            }}
        />
    );
}

/** The ruler's rows, top to bottom (iOS `AnimalDexBodyScaleRuler`): nothing drawn over anything else. */
const RULER_HEIGHT = 176;
/** A public page writes the names large enough to read: "Whale Shark" takes two lines there. */
const ROOM_FOR_A_SECOND_LINE = 26;
const MARKER_CENTER_Y = 24;
const LINE_TOP = 48;
const TRACK_CENTER_Y = 100;
const ANCHOR_TOP = 119;
/** Half an anchor's width: the first and last sit whole inside the strip. */
const ANCHOR_INSET = 37;
/** Where the track begins and ends: the marker's line never stands outside it. */
const TRACK_INSET = 18;
const MARKER_INSET = 80;
/** Left out on a phone's public page, where the whole ruler stands on the screen and nothing has to be slid. */
const ANCHORS_FOR_WIDE_SCREENS = new Set(["maine-coon-cat", "asian-elephant"]);

function SizeScale({speciesName, speciesSlug, score, wide = false, words}: {speciesName: string; speciesSlug: string; score: number; wide?: boolean; words: StatsWords}) {
    const clampedScore = Math.min(100, Math.max(0, Math.round(score)));
    const markerLeft = `clamp(${TRACK_INSET}px, ${clampedScore}%, calc(100% - ${TRACK_INSET}px))`;
    // (On a public page the rows are as far apart as the reader's text is large.)
    const at = (px: number) => wide ? `${px / 16}rem` : px;
    const height = at(wide ? RULER_HEIGHT + ROOM_FOR_A_SECOND_LINE : RULER_HEIGHT);
    return (
        <div className={wide ? "" : "mt-5 border-t border-white/[0.09] pt-3.5"}>
            {wide ? (
                <div className="flex items-baseline justify-between gap-4">
                    <h3 className="part-title-sm">{words.sizeScale}</h3>
                    <p className="text-xl font-semibold tabular-nums text-white">{clampedScore}/100</p>
                </div>
            ) : (
                <>
                    <p className="px-4 text-xs font-medium text-white/60">{words.sizeScale}</p>
                    <div className="mt-3.5 flex justify-end px-4">
                        <span className="rounded-tag bg-primary-400/[0.14] px-3 py-2 text-[17px] font-extrabold tabular-nums text-primary-400">{clampedScore}/100</span>
                    </div>
                </>
            )}
            <div className={`mt-3.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${wide ? "rounded-control bg-white/[0.06]" : ""}`} style={{height}}>
                <div className={`relative ${wide ? "" : "min-w-[560px] border border-white/[0.07] light:bg-none light:bg-surface-800 bg-[linear-gradient(135deg,rgba(255,255,255,.04),rgba(24,24,24,.92),rgba(24,24,24,.92))]"}`} style={{height}}>
                    {/* The track; the anchors below already say tiny to giant. */}
                    <div className="absolute -translate-y-1/2" style={{top: at(TRACK_CENTER_Y), left: TRACK_INSET, right: TRACK_INSET}}>
                        <div className="relative h-2.5 rounded-full bg-[linear-gradient(to_right,rgba(255,255,255,.10),rgba(255,255,255,.14),rgba(167,244,50,.12))] light:bg-none light:bg-white/10">
                            <div className="absolute inset-x-2 top-2 flex items-start justify-between">
                                {Array.from({length: 21}, (_, index) => <span key={index} className={`w-px ${index % 5 === 0 ? "h-4 bg-white/[.18]" : "h-2.5 bg-white/[.08]"}`} />)}
                            </div>
                        </div>
                    </div>

                    {SIZE_SCALE_ANCHORS.map((anchor) => (
                        <div
                            key={anchor.slug}
                            className={`absolute -translate-x-1/2 flex-col items-center gap-1.5 ${wide && ANCHORS_FOR_WIDE_SCREENS.has(anchor.slug) ? "hidden sm:flex" : "flex"}`}
                            style={{width: ANCHOR_INSET * 2, top: at(ANCHOR_TOP), left: `clamp(${ANCHOR_INSET}px, ${anchor.position}%, calc(100% - ${ANCHOR_INSET}px))`}}
                        >
                            <Artwork slug={anchor.slug} label={anchor.label} size={34} />
                            <span className={`max-w-full ${wide ? "text-center text-[0.8125rem] font-semibold leading-tight text-ink-300 [overflow-wrap:anywhere]" : "truncate text-[9px] font-bold text-white/[0.62]"}`}>{anchor.label}</span>
                        </div>
                    ))}

                    {/* The animal and its score side by side, so the line down never runs through the score. */}
                    <div
                        className="absolute flex max-w-[160px] -translate-x-1/2 -translate-y-1/2 items-center gap-2"
                        style={{top: at(MARKER_CENTER_Y), left: `clamp(${MARKER_INSET}px, ${clampedScore}%, calc(100% - ${MARKER_INSET}px))`}}
                    >
                        <Artwork slug={speciesSlug} label={speciesName} size={30} />
                        <span className="flex min-w-0 flex-col">
                            <span className={`truncate font-bold text-white ${wide ? "text-[0.9375rem] leading-tight" : "text-xs"}`}>{speciesName}</span>
                            <span className={`font-semibold tabular-nums ${wide ? "text-[0.8125rem] text-ink-300" : "text-[10px] text-white/[0.62]"}`}>{fillCaptureWords(words.scaleScore, {n: clampedScore})}</span>
                        </span>
                    </div>
                    <span className="absolute w-[3px] -translate-x-1/2 rounded-full bg-primary-400" style={{left: markerLeft, top: at(LINE_TOP), height: at(TRACK_CENTER_Y - LINE_TOP)}} />
                    <span className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary-400" style={{left: markerLeft, top: at(TRACK_CENTER_Y)}} />
                </div>
            </div>
        </div>
    );
}

export default function AnimalStatsPanel({
    speciesName,
    speciesSlug,
    baseStats,
    effectiveStats = baseStats,
    totalProgressionXP,
    recentProgressionSource,
    captureGrade,
    gradeBreakdown = null,
    settingTag,
    humanContext = null,
    conservationTier,
    bondChip = null,
    onBondLevel = null,
    layout = "compact",
    words = CAPTURE_WORDS_EN.stats,
    arkGain = null,
    children = null
}: {
    speciesName: string;
    speciesSlug: string;
    baseStats: SpeciesStats;
    effectiveStats?: SpeciesStats;
    totalProgressionXP?: number | null;
    recentProgressionSource?: string | null;
    captureGrade?: number | null;
    /** The photo grade's breakdown, opened from the GRADE chip. */
    gradeBreakdown?: CaptureGradeBreakdown | null;
    settingTag?: string | null;
    /** A free-ranging domestic animal tagged Wild reads "Free-ranging", uncoloured. */
    humanContext?: string | null;
    conservationTier?: string | null;
    /** Your own card: the bond's stage ("Working together") in place of the card's level. */
    bondChip?: string | null;
    /** Opens the Bond tab from the bond's line. */
    onBondLevel?: (() => void) | null;
    layout?: "compact" | "wide";
    words?: StatsWords;
    /** STATS-GROW: what its animal earned on the Ark (null: nothing, the switch off, or no Ark animal). */
    arkGain?: CardStatGains | null;
    /** What stands under the size scale (a public page: the ranked photos of this animal). */
    children?: ReactNode;
}) {
    const wide = layout === "wide";
    const Title = wide ? "h3" : "h2";
    const {chips: allChips, settingIntro} = statsClassificationChips({
        captureGrade: captureGrade ?? null,
        settingTag: settingTag ?? null,
        humanContext,
        conservationTier: conservationTier ?? null,
        rarity: baseStats.rarity,
        words
    });
    // (A public page says in its facts how rare the animal is, on the website's own scale: "Relatively common" there, "Uncommon" on this chip.)
    const chips = wide ? allChips.filter((chip) => chip.kind !== "rarity") : allChips;
    const statLabels: Record<keyof SpeciesStats, string> = {
        dominance: words.dominance,
        speed: words.speed,
        size: words.size,
        intelligence: words.intelligence,
        rarity: words.rarity
    };

    return (
        <section className={wide ? "grid grid-cols-1 gap-10 lg:grid-cols-2 lg:items-start lg:gap-14" : "-mx-5 font-sans"}>
            <div className="min-w-0">
                {chips.length ? (
                    <div className={wide ? "mb-4" : "px-4 pb-2"}>
                        <ClassificationChips chips={chips} gradeBreakdown={gradeBreakdown} settingIntro={settingIntro} words={words} />
                    </div>
                ) : null}
                {bondChip
                    ? <BondLevel chip={bondChip} onOpen={onBondLevel} words={words} />
                    : totalProgressionXP != null ? <LevelProgress totalXP={totalProgressionXP} recentSource={recentProgressionSource} words={words} /> : null}
                {bondChip || totalProgressionXP != null ? <div className="h-px bg-white/[0.09]" /> : null}
                <div className={wide ? "" : "py-3.5"}>
                    <Title className={wide ? "part-title-sm" : "px-4 text-[22px] font-bold leading-[1.25] text-white"}>{words.statsTitle}</Title>
                    <div className="mt-3">
                        <SpeciesRadarStats stats={effectiveStats} baseStats={baseStats} labels={statLabels} wide={wide} />
                    </div>
                    {arkGain ? <ArkGainNote gain={arkGain} words={words} labels={statLabels} /> : null}
                </div>
            </div>
            <div className={wide ? "flex min-w-0 flex-col gap-10" : "min-w-0"}>
                <SizeScale speciesName={speciesName} speciesSlug={speciesSlug} score={baseStats.size} wide={wide} words={words} />
                {children}
            </div>
        </section>
    );
}

