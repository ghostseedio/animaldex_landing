"use client";

/**
 * Stats-tab panels ported 1:1 from the iOS `ProfileScreenView` stats stack.
 *
 * iOS stacks these flush: full-bleed `AnimalDexTheme.chrome` panels with square
 * corners and a hairline bottom separator, no gaps between them. `StatsPanel`
 * is the web spelling of `profileStatsFlushChrome()`, so the panels have to be
 * rendered inside a zero-gap, edge-to-edge column.
 */

import TalkSign from "@/components/ask-animaldex/talk-sign";
import Image from "next/image";
import Link from "@/app/[locale]/_components/link";
import IdentityKindChip from "@/app/[locale]/(composited)/animals/identity-kind-chip";
import type {
    ProfileBestForTag,
    ProfileInsight,
    PublicProfileCapture
} from "@/data/public-profiles";
import {collectorScoreAccent, getCollectorScoreBand} from "@/lib/collector-score";
import {getSpeciesImageRoute} from "@/lib/species-image-public";
import {fillProfileWords, profileInsightTitle, profileTierLabel, type PageProfileWords} from "@/lib/page-profile-words";

/** `AnimalDexTheme` tokens, resolved to sRGB. */
export const THEME = {
    neon: "#A7F432",
    violet: "#9454FA",
    chrome: "#1F1F1F",
    outline: "rgba(255,255,255,0.10)",
    textSecondary: "rgba(255,255,255,0.62)",
    textTertiary: "rgba(255,255,255,0.42)",
    mint: "#00C7BE",
    cyan: "#32ADE6",
    orange: "#FF9500",
    red: "#FF3B30",
    green: "#21C05E",
    domestic: "#8CC7FF",
    farm: "#D1A659"
} as const;

/** iOS `profileStatsFlushChrome()`. */
export function StatsPanel({
    children,
    className = ""
}: {
    children: React.ReactNode;
    className?: string;
}) {
    return (
        <section
            className={`relative w-full bg-[#1F1F1F] light:bg-surface-900 after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-white/10 ${className}`}
        >
            {children}
        </section>
    );
}

function PanelTitle({children, info = null}: {children: React.ReactNode; info?: React.ReactNode}) {
    return <p className="flex items-center gap-1 text-[11px] font-semibold text-white/40">{children}{info}</p>;
}

function PanelCaption({children}: {children: React.ReactNode}) {
    return <p className="text-xs font-medium text-white/[0.62]">{children}</p>;
}

/* ------------------------------------------------------------------ *
 * Overall score — iOS `CollectorScoreCardView`
 * ------------------------------------------------------------------ */

function CatalogCompletionRing({
    completed,
    total,
    accent,
    words
}: {
    completed: number;
    total: number;
    accent: string;
    words: PageProfileWords;
}) {
    const clamped = Math.min(Math.max(completed, 0), Math.max(total, 0));
    const ratio = total > 0 ? Math.min(Math.max(clamped / total, 0), 1) : 0;
    const radius = 27.5;
    const circumference = 2 * Math.PI * radius;

    return (
        <div className="flex w-[74px] shrink-0 flex-col items-center gap-1.5">
            <div className="relative h-[62px] w-[62px]">
                <svg viewBox="0 0 62 62" className="h-[62px] w-[62px] -rotate-90">
                    <circle cx="31" cy="31" r={radius} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="7" />
                    <circle
                        cx="31"
                        cy="31"
                        r={radius}
                        fill="none"
                        stroke={accent}
                        strokeWidth="7"
                        strokeLinecap="round"
                        strokeDasharray={`${circumference * ratio} ${circumference}`}
                    />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-px">
                    <span className="text-[15px] font-extrabold leading-none text-white">
                        {total > 0 ? `${Math.round(ratio * 100)}%` : "0%"}
                    </span>
                    <span className="text-[7px] font-black leading-none text-white/40">{words.catalogCaps}</span>
                </div>
            </div>
            <p className="text-[9px] font-extrabold text-white/[0.62]">
                {clamped}/{total}
            </p>
        </div>
    );
}

export function CollectorScoreCard({
    score,
    archetype,
    catalogCompletion,
    tradeUnlock,
    words
}: {
    score: number;
    archetype: string;
    catalogCompletion: {completed: number; total: number} | null;
    tradeUnlock: {verifiedOverallScore: number; requiredScore: number; tradeUnlocked: boolean} | null;
    words: PageProfileWords;
}) {
    const band = getCollectorScoreBand(score);
    const accent = collectorScoreAccent(band);
    const showsTradeUnlock = Boolean(tradeUnlock && !tradeUnlock.tradeUnlocked);
    const tradeRatio = tradeUnlock && tradeUnlock.requiredScore > 0
        ? Math.min(Math.max(tradeUnlock.verifiedOverallScore / tradeUnlock.requiredScore, 0), 1)
        : 0;

    return (
        <section
            // Calm (second pass, 2026-11-06, as iOS): the number, who you are as a
            // collector with the tier after it, and the ring. No pill, no gradient wash.
            className="relative w-full p-5 after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-white/10"
            style={{background: `var(--story-card-base, ${THEME.chrome})`}}
        >
            <div className="flex items-center gap-3">
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <p className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-white/40">{words.overallScore}</p>
                    <p className="truncate text-[44px] font-extrabold leading-none text-white">{score}</p>
                    <p className="flex min-w-0 items-center gap-1.5 text-[15px] font-semibold">
                        <span className="truncate text-white/[0.62]">{archetype}</span>
                        <span className="text-white/35" aria-hidden="true">·</span>
                        <span className="shrink-0" style={{color: accent}}>{profileTierLabel(words, band.tierLabel)}</span>
                    </p>
                </div>
                {catalogCompletion ? (
                    <CatalogCompletionRing
                        completed={catalogCompletion.completed}
                        total={catalogCompletion.total}
                        accent={accent}
                        words={words}
                    />
                ) : null}
            </div>

            {showsTradeUnlock && tradeUnlock ? (
                <div className="mt-[18px] flex flex-col gap-2">
                    <p className="text-xs font-medium text-white/40">{words.tradeUnlock}</p>
                    <div className="h-2.5 overflow-hidden bg-white/[0.08]">
                        <div
                            className="h-full"
                            style={{width: `max(18px, ${tradeRatio * 100}%)`, backgroundColor: accent}}
                        />
                    </div>
                    <p className="text-xs font-medium text-white/[0.62]">
                        {fillProfileWords(words.tradeUnlockProgress, {current: tradeUnlock.verifiedOverallScore, required: tradeUnlock.requiredScore})}
                    </p>
                </div>
            ) : null}
        </section>
    );
}

/* ------------------------------------------------------------------ *
 * Wild vs zoo vs domestic vs farm — iOS `settingComparisonCard`
 * ------------------------------------------------------------------ */

const SETTING_LABEL_ALIGNMENT = {
    start: "items-start",
    center: "items-center",
    end: "items-end"
} as const;

export function SettingComparisonCard({
    wild,
    zoo,
    domestic,
    farm,
    words,
    info = null
}: {
    wild: number;
    zoo: number;
    domestic: number;
    farm: number;
    words: PageProfileWords;
    info?: React.ReactNode;
}) {
    // A thin bar and a legend (design pass, 2026-11-06, as iOS), not a slab
    // of colour: on a new account the old panel was one coloured rectangle.
    const total = wild + zoo + domestic + farm;
    const parts = [
        {key: "wild", title: words.settingWild, count: wild, color: THEME.cyan},
        {key: "zoo", title: words.settingZoo, count: zoo, color: THEME.orange},
        {key: "domestic", title: words.settingDomestic, count: domestic, color: THEME.domestic},
        {key: "farm", title: words.settingFarm, count: farm, color: THEME.farm}
    ];

    return (
        <StatsPanel className="p-4">
            <PanelTitle info={info}>{words.wildVsZoo}</PanelTitle>
            <div className="mt-3 flex h-2 w-full gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
                {total === 0 ? (
                    <div className="h-full w-full bg-white/[0.08]" />
                ) : (
                    parts.filter((part) => part.count > 0).map((part) => (
                        // Even one capture shows as a sliver.
                        <div key={part.key} className="h-full" style={{flexGrow: Math.max(part.count, total * 0.01), flexBasis: 0, backgroundColor: part.color}} />
                    ))
                )}
            </div>
            <div className="mt-3 flex flex-wrap gap-x-3.5 gap-y-1.5">
                {parts.map((part) => (
                    <span key={part.key} className="flex items-center gap-1.5 text-[12px] leading-4">
                        <span className="h-2 w-2 rounded-full" style={{backgroundColor: part.color}} aria-hidden="true" />
                        <span className="text-white/60">{part.title}</span>
                        <span className="font-semibold tabular-nums text-white">{part.count}</span>
                    </span>
                ))}
            </div>
        </StatsPanel>
    );
}

/* ------------------------------------------------------------------ *
 * Stat chips — iOS `profileStatChipScroller`
 * ------------------------------------------------------------------ */

export type ProfileStatChip = {
    title: string;
    value: string;
    tint: string;
    denominator?: string;
};

export function StatChipScroller({items}: {items: ProfileStatChip[]}) {
    // Two to a row, split by hairlines (second pass, 2026-11-06, as iOS): a
    // sideways strip clipped at the edge read as a bug.
    return (
        <StatsPanel>
            <div className="grid grid-cols-2">
                {items.map((item, index) => (
                    <div
                        key={item.title}
                        className={`flex min-h-[72px] flex-col justify-between px-4 py-3 ${index % 2 === 1 ? "border-l border-white/10" : ""} ${index >= 2 ? "border-t border-white/10" : ""}`}
                    >
                        <p className="truncate text-[11px] font-semibold uppercase text-white/40">{item.title}</p>
                        <p className="flex items-baseline gap-px">
                            <span className="truncate text-[20px] font-extrabold leading-none text-white">{item.value}</span>
                            {item.denominator ? (
                                <span className="text-[9px] font-bold text-white/40">{item.denominator}</span>
                            ) : null}
                        </p>
                        <span className="mt-1 block h-0.5 w-full" style={{backgroundColor: item.tint}} aria-hidden="true" />
                    </div>
                ))}
                {items.length % 2 === 1 ? <div className="border-l border-t border-white/10" aria-hidden="true" /> : null}
            </div>
        </StatsPanel>
    );
}

/* ------------------------------------------------------------------ *
 * Net worth — iOS `profileStatTile`
 * ------------------------------------------------------------------ */

export function StatTile({
    title,
    value,
    tint,
    footerText
}: {
    title: string;
    value: string;
    tint: string;
    footerText?: string;
}) {
    return (
        <StatsPanel className="flex flex-col gap-2 p-4">
            <p className="text-[11px] font-semibold uppercase text-white/40">{title}</p>
            <p className="truncate text-[28px] font-extrabold leading-none text-white">{value}</p>
            {footerText ? <p className="text-[11px] font-semibold text-white/40">{footerText}</p> : null}
            <span className="block h-[3px] w-full " style={{backgroundColor: tint}} />
        </StatsPanel>
    );
}

/* ------------------------------------------------------------------ *
 * Qualities — iOS `bestForTagsChartCard` + `ProfileBestForTagBar`
 * ------------------------------------------------------------------ */

export function BestForTagsChartCard({
    scores,
    title,
    isOwner = false,
    usernameHandle = "@collector",
    words,
    info = null
}: {
    scores: ProfileBestForTag[];
    title: string;
    isOwner?: boolean;
    usernameHandle?: string;
    words: PageProfileWords;
    /** The ⓘ beside the title (R13). */
    info?: React.ReactNode;
}) {
    const sorted = [...scores].sort((left, right) => {
        if (right.score !== left.score) return right.score - left.score;
        if (right.captureCount !== left.captureCount) return right.captureCount - left.captureCount;
        return left.tagLabel.localeCompare(right.tagLabel);
    });
    const maxScore = Math.max(...sorted.map((score) => score.score), 1);

    return (
        <StatsPanel className="flex flex-col gap-3.5 p-4">
            <div className="flex items-center gap-3">
                <PanelTitle info={info}>{title}</PanelTitle>
                <span className="ml-auto shrink-0">
                    <PanelCaption>{sorted.length === 0 ? words.noneEarnedYet : words.top25}</PanelCaption>
                </span>
            </div>

            {sorted.length === 0 ? (
                // Qualities are earned, not collected: a sighting scores one
                // only once the animal's Power is held.
                <div className="flex flex-col gap-2 py-2.5">
                    <p className="flex items-center gap-2 text-[15px] font-bold text-white">
                        <TalkSign kind="lesson" />
                        {isOwner ? words.qualitiesEarnedTitle : words.qualitiesNoPowers}
                    </p>
                    <p className="text-sm leading-6 text-white/[0.62]">
                        {isOwner
                            ? words.qualitiesEarnedBody
                            : fillProfileWords(words.qualitiesOtherBody, {handle: usernameHandle})}
                    </p>
                </div>
            ) : (
                <div className="flex items-start gap-2">
                    <div className="flex h-32 w-7 shrink-0 flex-col justify-between pt-[22px] text-right text-[11px] font-semibold text-white/40">
                        <span>{maxScore}</span>
                        <span>0</span>
                    </div>
                    <div className="h-[280px] flex-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                        <div className="flex h-[274px] items-end gap-[9px] px-0.5">
                            {sorted.map((score) => (
                                <div key={score.tagKey} className="flex w-[34px] shrink-0 flex-col items-center gap-2">
                                    <span className="h-3.5 text-[11px] font-semibold leading-none text-white/[0.62]">
                                        {score.score}
                                    </span>
                                    <div className="relative flex h-32 w-6 items-end bg-white/[0.045]">
                                        <div
                                            className="w-full border border-white/[0.18] shadow-[0_0_8px_rgba(167,244,50,0.16)]"
                                            style={{
                                                height: `${Math.max(10, (score.score / maxScore) * 128)}px`,
                                                background: `linear-gradient(to bottom, ${THEME.neon}F2, ${THEME.violet}C7, rgba(50,173,230,0.62))`
                                            }}
                                        />
                                    </div>
                                    <div className="grid h-28 w-[26px] place-items-center">
                                        <span className="w-28 -rotate-90 truncate text-center text-[9px] font-extrabold uppercase leading-[18px] text-white/[0.62]">
                                            {score.tagLabel}
                                        </span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}
        </StatsPanel>
    );
}

/* ------------------------------------------------------------------ *
 * Average traits — iOS `averageTraitsCard` + `ProfileRadarChart`
 * ------------------------------------------------------------------ */

export type ProfileAverageStats = {
    dominance: number;
    speed: number;
    size: number;
    intelligence: number;
    rarity: number;
};


function radarPoint(center: number, radius: number, index: number, total: number) {
    const angle = -Math.PI / 2 + index * ((Math.PI * 2) / total);
    return {x: center + Math.cos(angle) * radius, y: center + Math.sin(angle) * radius};
}

function ProfileRadarChart({stats, words}: {stats: ProfileAverageStats; words: PageProfileWords}) {
    const radarLabels = [words.radarDominance, words.radarSpeed, words.radarSize, words.radarIntelligence, words.radarRarity];
    const size = 150;
    const center = size / 2;
    const radius = size * 0.34;
    const values = [stats.dominance, stats.speed, stats.size, stats.intelligence, stats.rarity];
    const total = values.length;
    const polygon = (ringRadius: number) =>
        Array.from({length: total}, (_, index) => {
            const point = radarPoint(center, ringRadius, index, total);
            return `${point.x},${point.y}`;
        }).join(" ");
    const valuePolygon = values
        .map((value, index) => {
            const point = radarPoint(center, (radius * Math.min(Math.max(value, 0), 100)) / 100, index, total);
            return `${point.x},${point.y}`;
        })
        .join(" ");

    return (
        <svg viewBox={`0 0 ${size} ${size}`} className="h-[150px] w-[150px] shrink-0" aria-hidden="true">
            <defs>
                <linearGradient id="profile-radar-fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={THEME.neon} stopOpacity="0.28" />
                    <stop offset="100%" stopColor={THEME.violet} stopOpacity="0.22" />
                </linearGradient>
            </defs>
            {[1, 2, 3, 4].map((step) => (
                <polygon
                    key={step}
                    points={polygon((radius * step) / 4)}
                    fill="none"
                    stroke={step === 4 ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.06)"}
                    strokeWidth="1"
                />
            ))}
            {Array.from({length: total}, (_, index) => {
                const point = radarPoint(center, radius, index, total);
                return (
                    <line
                        key={index}
                        x1={center}
                        y1={center}
                        x2={point.x}
                        y2={point.y}
                        stroke="rgba(255,255,255,0.08)"
                        strokeWidth="1"
                    />
                );
            })}
            <polygon
                points={valuePolygon}
                fill="url(#profile-radar-fill)"
                stroke={THEME.neon}
                strokeOpacity="0.82"
                strokeWidth="2"
            />
            {values.map((value, index) => {
                const point = radarPoint(center, (radius * Math.min(Math.max(value, 0), 100)) / 100, index, total);
                return <circle key={index} cx={point.x} cy={point.y} r="4" fill="#ffffff" />;
            })}
            {radarLabels.map((label, index) => {
                const point = radarPoint(center, radius + 18, index, total);
                return (
                    <text
                        key={label}
                        x={point.x}
                        y={point.y}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fontSize="11"
                        fontWeight="600"
                        fill="rgba(255,255,255,0.42)"
                    >
                        {label}
                    </text>
                );
            })}
        </svg>
    );
}

export function AverageTraitsCard({stats, words, info = null}: {stats: ProfileAverageStats; words: PageProfileWords; info?: React.ReactNode}) {
    const legend: Array<[string, number, string]> = [
        [words.traitDominance, stats.dominance, "rgba(255,59,48,0.88)"],
        [words.traitSpeed, stats.speed, "rgba(50,173,230,0.9)"],
        [words.traitSize, stats.size, "rgba(148,84,250,0.95)"],
        [words.traitIntelligence, stats.intelligence, "rgba(50,173,230,0.92)"],
        [words.traitRarity, stats.rarity, "rgba(255,149,0,0.92)"]
    ];
    const isEmpty = legend.every(([, value]) => value === 0);

    return (
        <StatsPanel className="flex flex-col gap-3.5 p-4">
            <div className="flex items-center gap-3">
                <PanelTitle info={info}>{words.averageTraits}</PanelTitle>
                <span className="ml-auto">
                    <PanelCaption>{isEmpty ? words.notEnoughData : words.collectionProfile}</PanelCaption>
                </span>
            </div>
            <div className="flex items-center gap-4">
                <ProfileRadarChart stats={stats} words={words} />
                <div className="flex min-w-0 flex-1 flex-col gap-2.5">
                    {legend.map(([label, value, tint]) => (
                        <div key={label} className="flex items-center gap-2.5">
                            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{backgroundColor: tint}} />
                            <span className="truncate text-xs font-medium text-white/[0.62]">{label}</span>
                            <span className="ml-auto text-[17px] font-semibold text-white">{Math.round(value)}</span>
                        </div>
                    ))}
                </div>
            </div>
        </StatsPanel>
    );
}

/* ------------------------------------------------------------------ *
 * Insights — iOS `profileInsightsSection`
 * ------------------------------------------------------------------ */

function InsightCaptureIcon({capture}: {capture: PublicProfileCapture}) {
    const iconSrc = capture.speciesSlug ? getSpeciesImageRoute(capture.speciesSlug) : capture.imageSrc;

    return (
        <Image
            src={iconSrc}
            alt=""
            width={34}
            height={34}
            unoptimized
            className="h-[34px] w-[34px] shrink-0 border border-white/10 object-cover"
        />
    );
}

function SparklesIcon() {
    return (
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="currentColor" aria-hidden="true">
            <path d="M12 2.5 13.6 8 19 9.6 13.6 11.2 12 16.7 10.4 11.2 5 9.6 10.4 8z" />
            <path d="M18.5 14.2l.85 2.9 2.9.85-2.9.85-.85 2.9-.85-2.9-2.9-.85 2.9-.85z" />
            <path d="M5.4 15.1l.6 2.05 2.05.6-2.05.6-.6 2.05-.6-2.05L2.75 17.75l2.05-.6z" />
        </svg>
    );
}

function InsightRow({insight, words}: {insight: ProfileInsight; words: PageProfileWords}) {
    const body = (
        <div className="flex items-center gap-3 p-3.5">
            <p className="text-xs font-medium text-white/40">{profileInsightTitle(words, insight.title)}</p>
            <div className="ml-auto flex min-w-0 items-center gap-2.5">
                {insight.capture ? <InsightCaptureIcon capture={insight.capture} /> : null}
                <div className="flex min-w-0 flex-col items-end gap-1">
                    <span className="truncate text-[17px] font-semibold text-white">
                        {insight.capture?.animalName ?? words.keepScanning}
                    </span>
                    {insight.capture?.identityKind ? (
                        <IdentityKindChip
                            identityKind={insight.capture.identityKind}
                            animalName={insight.capture.animalName}
                            compact
                            showsInfoIcon={false}
                        />
                    ) : null}
                </div>
            </div>
        </div>
    );

    return (
        <StatsPanel>
            {insight.capture ? (
                <Link href={insight.capture.href} className="block transition hover:bg-white/[0.03]">
                    {body}
                </Link>
            ) : (
                body
            )}
        </StatsPanel>
    );
}

export function ProfileInsightsSection({
    insights,
    isWildScope,
    onToggleWildScope,
    words,
    info = null
}: {
    insights: ProfileInsight[];
    isWildScope: boolean;
    onToggleWildScope: (isWild: boolean) => void;
    words: PageProfileWords;
    info?: React.ReactNode;
}) {
    return (
        <>
            <StatsPanel className="px-[18px] py-3">
                <div className="flex items-center gap-2.5">
                    <span style={{color: THEME.neon}}>
                        <SparklesIcon />
                    </span>
                    <p className="text-xs font-medium uppercase tracking-[0.09em] text-white">{words.insights}</p>
                    {info}
                    <div className="ml-auto flex items-center gap-1.5">
                        <span className={`text-xs font-medium ${isWildScope ? "text-white" : "text-white/[0.62]"}`}>
                            {words.insightsWild}
                        </span>
                        <button
                            type="button"
                            role="switch"
                            aria-checked={isWildScope}
                            aria-label={words.wildInsightsAria}
                            onClick={() => onToggleWildScope(!isWildScope)}
                            className="relative h-[24px] w-[40px] shrink-0 rounded-full transition-colors duration-200"
                            style={{backgroundColor: isWildScope ? THEME.neon : "rgba(255,255,255,0.16)"}}
                        >
                            <span
                                className="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[left] duration-200"
                                style={{left: isWildScope ? 18 : 2}}
                            />
                        </button>
                    </div>
                </div>
            </StatsPanel>
            {insights.map((insight) => (
                <InsightRow key={insight.title} insight={insight} words={words} />
            ))}
        </>
    );
}

/* ------------------------------------------------------------------ *
 * Completed binders — iOS `completedSetsSection`
 * ------------------------------------------------------------------ */

export type ProfileBinder = {
    key: string;
    title: string;
    shortTitle: string;
    found: number;
    total: number;
    accentHex: string;
    primaryHex: string;
    secondaryHex: string;
    href: string;
};

const hex = (value: string) => `#${value.replace(/^#/, "")}`;

/**
 * iOS `BinderCoverCard`: the set's two-tone board lit from the top-left, an
 * accent spine, the short title, and a footer plate with the count and a
 * full-width progress band. Every binder here is complete, so it always
 * carries the COMPLETE stamp and the accent glow.
 */
function BinderCover({binder, words}: {binder: ProfileBinder; words: PageProfileWords}) {
    const accent = hex(binder.accentHex);
    const primary = hex(binder.primaryHex);
    const secondary = hex(binder.secondaryHex);
    const fraction = binder.total > 0 ? Math.min(1, binder.found / binder.total) : 0;

    return (
        <div
            className="relative aspect-[0.76] overflow-hidden border"
            style={{
                borderColor: `${accent}8C`,
                background: `radial-gradient(circle at 16% 6%, rgba(255,255,255,.18), transparent 70%), linear-gradient(135deg, ${primary}, ${primary}E0, ${secondary})`,
                boxShadow: `0 6px 16px rgba(0,0,0,.35), 0 0 24px ${accent}47`
            }}
        >
            <div className="absolute inset-0 bg-gradient-to-b from-white/5 via-transparent to-black/20" />
            {/* Spine: a darkened cut of the board with the accent as its hinge line. */}
            <div
                className="absolute inset-y-0 left-0 w-2.5"
                style={{
                    background: `linear-gradient(${secondary}, ${primary}8C, ${secondary})`,
                    boxShadow: `inset -1px 0 0 ${accent}8C, 1px 0 2px rgba(0,0,0,.45)`
                }}
            />
            <div className="relative flex flex-col items-center gap-2 px-4 pl-[22px] pt-[26px] text-center">
                <span className="h-0.5 w-6" style={{backgroundColor: accent}} />
                <p className="text-[13px] font-extrabold uppercase leading-tight tracking-[0.1em] text-white [text-shadow:0_1px_3px_rgba(0,0,0,.45)]">
                    {binder.shortTitle}
                </p>
                <p className="text-[8px] font-black tabular-nums tracking-[0.16em]" style={{color: `${accent}D9`}}>
                    {fillProfileWords(words.binderSpecies, {count: binder.total})}
                </p>
            </div>
            <div className="absolute inset-x-0 bottom-0 flex flex-col gap-2 bg-gradient-to-b from-transparent via-black/55 to-black/80 pt-[30px]">
                <div className="flex items-baseline justify-between gap-1.5 pl-4 pr-2.5">
                    <span className="text-sm font-extrabold tabular-nums text-white">{binder.found} / {binder.total}</span>
                    <span className="px-1.5 py-[3px] text-[8px] font-black tracking-[0.1em] text-black/80" style={{backgroundColor: accent}}>
                        {words.binderComplete}
                    </span>
                </div>
                <div className="h-1 bg-black/45">
                    <div className="h-full" style={{width: `${Math.max(fraction * 100, 2)}%`, backgroundColor: accent}} />
                </div>
            </div>
        </div>
    );
}

function SealCheckIcon() {
    return (
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="currentColor" aria-hidden="true">
            <path d="M12 1.8l2.4 1.9 3-.35 1.2 2.8 2.75 1.35-.7 2.95.7 2.95-2.75 1.35-1.2 2.8-3-.35L12 22.2l-2.4-1.9-3 .35-1.2-2.8L2.65 16.5l.7-2.95-.7-2.95L5.4 9.25l1.2-2.8 3 .35z" />
            <path d="M10.6 15.4 7.4 12.2l1.4-1.4 1.8 1.8 4.6-4.6 1.4 1.4z" fill="#1F1F1F" />
        </svg>
    );
}

export function CompletedBindersSection({binders, words}: {binders: ProfileBinder[]; words: PageProfileWords}) {
    if (binders.length === 0) return null;

    return (
        <>
            <StatsPanel className="px-[18px] py-3">
                <div className="flex items-baseline gap-2.5">
                    <span style={{color: THEME.neon}}>
                        <SealCheckIcon />
                    </span>
                    <p className="text-xs font-medium uppercase tracking-[0.09em] text-white">{words.completedBinders}</p>
                    <span className="ml-auto text-xs font-medium text-white/[0.62]">{binders.length}</span>
                </div>
            </StatsPanel>
            <StatsPanel>
                <div className="flex gap-3.5 overflow-x-auto px-[18px] py-3.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {binders.map((binder) => (
                        <Link key={binder.key} href={binder.href} className="flex w-[148px] shrink-0 flex-col gap-2">
                            <BinderCover binder={binder} words={words} />
                            <p className="line-clamp-2 text-sm font-semibold text-white">{binder.title}</p>
                        </Link>
                    ))}
                </div>
            </StatsPanel>
        </>
    );
}
