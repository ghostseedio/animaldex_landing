"use client";

/**
 * The Stats tab (C34-PROFILE, CONTRACT §3): a big-number hero (Animals · Species), then grouped lists in the new card
 * sheets' style — Collecting, In the Ark, Learning, then everything else that exists today (Ark Score, Qualities, This week,
 * Averages, Top cards, Community) — each block with its ⓘ, empty blocks hidden, and on your own profile ONE
 * next action at the bottom. Numbers are white; lime only on the one button and on progress bars.
 */

import {useEffect, useMemo, useState, type ReactNode} from "react";
import Image from "next/image";
import Link from "@/app/[locale]/_components/link";
import StatInfo from "@/components/ui/stat-info";
import {GroupRow, GroupRows, GroupSection, HeroNumber, NEON, PRIMARY_CAPSULE} from "@/components/ui/grouped-list";
import {fillPluralWords} from "@/lib/plural-words";
import {formatAppInteger} from "@/lib/format-numbers";
import type {ArkStats} from "@/lib/ark";
import {decodeQualitySources, qualityFromLine, type ProfileQualityRow} from "@/lib/profile-qualities";
import {createSupabaseBrowserClient} from "@/lib/supabase/client";
import type {CompanionWords} from "@/lib/companion-bond";
import type {ProfileArkLifeCounts, ProfileStatsInfoWords} from "@/lib/profile-stats-info";
import {profileCollectingInfo} from "@/lib/profile-stats-info";
import {profileNextAction, profileViewsHalves, settingParts, trialsSplitLine, type Profile34Words, type ProfileLevelsSummary} from "@/lib/profile-34";
import {fillProfileWords, profileInsightTitle, type PageProfileWords} from "@/lib/page-profile-words";
import type {ProfileBestForTag, ProfileInsight} from "@/data/public-profiles";
import type {ProfileStatsWeek, ProfileViewStats} from "@/data/profile-authenticated";
import type {ArkScoreRead} from "@/lib/ark-world";

type ArkWords = CompanionWords["ark"];

export type ProfileStatsTabProps = {
    isOwner: boolean;
    isLoggedIn: boolean;
    locale: string;
    localePrefix: string;
    words: Profile34Words;
    info: ProfileStatsInfoWords;
    arkWords: ArkWords;
    /** "Your qualities", the section's name on your own profile. */
    ownQualitiesTitle: string;
    pageWords: PageProfileWords;
    counts: {
        animals: number;
        species: number;
        indexed: number;
        catalogTotal: number;
        unindexed: number;
        wild: number;
        zoo: number;
        domestic: number;
        farm: number;
        places: number | null;
        binders: number | null;
        missionsCompleted: number;
        collectionValue: string | null;
        discoveryDistance: string | null;
    };
    rarest: {name: string; href: string} | null;
    lives: ProfileArkLifeCounts | null;
    /** The zoo upkeep row's value ("3 animals · next due Dec 16"); null hides it. */
    zooUpkeep: string | null;
    trials: {done: number; worked: number; partly: number; didntWork: number} | null;
    powersEarned: number | null;
    levels: ProfileLevelsSummary | null;
    arkScore: ArkScoreRead | null;
    arkWeekChange: number | null;
    arkStats: ArkStats | null;
    money: (usd: number) => string;
    week: ProfileStatsWeek | null;
    qualities: ProfileBestForTag[];
    averages: {dominance: number; speed: number; size: number; intelligence: number; rarity: number};
    insights: ProfileInsight[];
    wildInsights: ProfileInsight[];
    follows: {followers: number; following: number} | null;
    onOpenFollows?: (kind: "followers" | "following") => void;
    profileViews: ProfileViewStats | null;
    onCompare?: () => void;
    joined: string | null;
    /** The newest alive card (the first Trial opens on it); null: none. */
    trialCardId: string | null;
    hasMissions: boolean;
    arkHref: string;
};

function Info({lines, label}: {lines: string[]; label: string}) {
    return <StatInfo lines={lines} label={label} />;
}

function Bar({fraction}: {fraction: number}) {
    return (
        <span className="mt-2 block h-1 w-full overflow-hidden rounded-full bg-white/[0.1]" aria-hidden="true">
            <span className="block h-full rounded-full" style={{width: `${Math.round(Math.max(0, Math.min(1, fraction)) * 100)}%`, backgroundColor: NEON}} />
        </span>
    );
}

/** The single thin split bar under "Wild · Zoo · Pet · Farm": four greys from white down (from ink down on a light page), no extra accent colours. */
function SplitBar({parts}: {parts: Array<{key: string; value: number}>}) {
    const total = parts.reduce((sum, part) => sum + part.value, 0);
    if (total <= 0) return null;
    const shades: Record<string, string> = {wild: "rgb(var(--c-white) / 0.92)", zoo: "rgb(var(--c-white) / 0.6)", pet: "rgb(var(--c-white) / 0.38)", farm: "rgb(var(--c-white) / 0.22)"};
    return (
        <span className="mt-2 flex h-1 w-full overflow-hidden rounded-full bg-white/[0.08]" aria-hidden="true">
            {parts.map((part) => <span key={part.key} className="h-full" style={{width: `${(part.value / total) * 100}%`, backgroundColor: shades[part.key]}} />)}
        </span>
    );
}

/**
 * Your qualities (CONTRACT-QUALITIES §2): each its name and bar and, on your own profile, the animals that taught it.
 * No number on screen; nothing until one is earned.
 */
function ProfileQualities({scores, isOwner, title, info, fromWords}: {scores: ProfileBestForTag[]; isOwner: boolean; title: string; info: ReactNode; fromWords: string}) {
    const [sources, setSources] = useState<ProfileQualityRow[] | null>(null);
    useEffect(() => {
        if (!isOwner) return;
        let isCurrent = true;
        void (async () => {
            const supabase = createSupabaseBrowserClient();
            if (!supabase) return;
            const {data, error} = await supabase.rpc("my_quality_sources_v1");
            if (isCurrent && !error) setSources(decodeQualitySources(data));
        })().catch(() => {});
        return () => { isCurrent = false; };
    }, [isOwner]);
    const rows: ProfileQualityRow[] = (isOwner && sources?.length ? sources : [...scores]
        .sort((a, b) => b.score - a.score || b.captureCount - a.captureCount)
        .map((item) => ({key: item.tagKey, label: item.tagLabel, score: item.score, animals: []}))).slice(0, 6);
    if (rows.length === 0) return null;
    const top = Math.max(1, ...rows.map((row) => row.score));
    return (
        <GroupSection title={title} info={info} testId="stats-qualities">
            <GroupRows>
                {rows.map((row) => {
                    const from = qualityFromLine(fromWords, row.animals);
                    return (
                        <div key={row.key} className="px-4 py-3">
                            <span className="block truncate text-[16px] font-medium text-white">{row.label}</span>
                            <Bar fraction={row.score / top} />
                            {from ? <p className="mt-1.5 text-[13px] leading-4 text-white/60">{from}</p> : null}
                        </div>
                    );
                })}
            </GroupRows>
        </GroupSection>
    );
}

export default function ProfileStatsTab(props: ProfileStatsTabProps) {
    const {words, info, locale, arkWords, pageWords} = props;
    const [wildScope, setWildScope] = useState(false);
    const n = (value: number) => formatAppInteger(value, locale);
    const label = info.infoLabel;
    const settings = settingParts(words, props.counts);

    const insights = useMemo(() => {
        const list = wildScope && props.wildInsights.length > 0 ? props.wildInsights : props.insights;
        return list.filter((insight) => insight.capture);
    }, [props.insights, props.wildInsights, wildScope]);

    // 1. Collecting.
    const catalogShare = props.counts.catalogTotal > 0 ? Math.round((props.counts.indexed / props.counts.catalogTotal) * 100) : null;
    const collectingRows: ReactNode[] = [
        <GroupRow key="indexed" title={words.indexed} value={props.counts.catalogTotal > 0 ? `${n(props.counts.indexed)} / ${n(props.counts.catalogTotal)}` : n(props.counts.indexed)} testId="stats-indexed" />,
        catalogShare !== null ? (
            <div key="catalog" className="px-4 py-3" data-testid="stats-catalog">
                <div className="flex items-baseline justify-between gap-3">
                    <span className="text-[16px] font-medium text-white">{words.catalog}</span>
                    <span className="text-[15px] font-medium tabular-nums text-white/60">{catalogShare}%</span>
                </div>
                <Bar fraction={catalogShare / 100} />
            </div>
        ) : null,
        props.rarest ? <GroupRow key="rarest" title={words.rarest} value={props.rarest.name} href={props.rarest.href} testId="stats-rarest" /> : null,
        props.counts.places ? <GroupRow key="places" title={words.places} value={n(props.counts.places)} /> : null,
        props.counts.binders ? <GroupRow key="binders" title={words.bindersComplete} value={n(props.counts.binders)} href={props.isOwner ? `${props.localePrefix}/app/collection?segment=binders` : undefined} /> : null,
        props.counts.unindexed > 0 && props.isOwner ? <GroupRow key="waiting" title={words.waitingForName} value={n(props.counts.unindexed)} /> : null,
        props.counts.collectionValue ? <GroupRow key="value" title={words.collectionValue} value={props.counts.collectionValue} /> : null,
        props.counts.discoveryDistance ? <GroupRow key="distance" title={words.discoveryDistance} value={props.counts.discoveryDistance} /> : null,
        settings.length > 0 ? (
            <div key="settings" className="px-4 py-3" data-testid="stats-settings">
                <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1 text-[16px] font-medium text-white">{words.settingsRow}<Info lines={[info.settings]} label={label} /></span>
                </div>
                <SplitBar parts={settings} />
                <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[13px] text-white/60">
                    {settings.map((part) => <span key={part.key}><span className="font-semibold tabular-nums text-white">{n(part.value)}</span> {part.label}</span>)}
                </p>
            </div>
        ) : null
    ];

    // 2. In the Ark (your own cards' animals, S1 + S7).
    const lives = props.lives && props.lives.alive + props.lives.recovering + props.lives.gone > 0 ? props.lives : null;
    const aliveSplit = lives && (lives.aliveWild != null || lives.aliveZoo != null)
        ? fillPluralWords(words.aliveSplit, {w: n(lives.aliveWild ?? 0), z: n(lives.aliveZoo ?? 0)}, locale)
        : null;
    const arkRows: ReactNode[] = lives ? [
        <GroupRow key="alive" title={words.alive} detail={aliveSplit ?? undefined} value={n(lives.alive)} href={props.arkHref} testId="stats-alive" />,
        lives.recovering > 0 ? <GroupRow key="recovering" title={words.recovering} value={n(lives.recovering)} /> : null,
        <GroupRow key="gone" title={words.gone} value={n(lives.gone)} testId="stats-gone" />,
        <GroupRow key="revived" title={words.revived} value={n(lives.revived)} />,
        props.zooUpkeep ? <GroupRow key="upkeep" title={words.zooUpkeep} value={props.zooUpkeep} testId="stats-upkeep" /> : null
    ] : [];

    // 3. Learning.
    const trials = props.trials;
    const levels = props.levels;
    const learningRows: ReactNode[] = [
        trials ? <GroupRow key="trials" title={words.trialsDone} detail={trialsSplitLine(words, trials, locale) ?? undefined} value={n(trials.done)} testId="stats-trials" /> : null,
        props.powersEarned !== null ? <GroupRow key="powers" title={words.powersEarned} value={n(props.powersEarned)} testId="stats-powers" /> : null,
        props.isOwner && props.counts.missionsCompleted > 0 ? <GroupRow key="missions" title={words.missionsComplete} value={n(props.counts.missionsCompleted)} /> : null,
        levels && levels.cards > 0 ? <GroupRow key="highest" title={words.highestLevel} value={fillPluralWords(words.levelValue, {n: levels.highestLevel}, locale)} testId="stats-highest-level" /> : null,
        levels && levels.cards > 0 ? <GroupRow key="lv5" title={words.cardsLevel5} value={n(levels.cardsLevel5Plus)} /> : null,
        levels && levels.cards > 0 ? <GroupRow key="xp" title={words.totalXp} value={n(levels.totalXp)} testId="stats-total-xp" /> : null
    ];
    const learningInfo = [info.steps, ...(levels && levels.cards > 0 ? [words.levelsInfo] : [])];

    // 4. The rest.
    const week = props.week;
    const views = props.profileViews
        ? profileViewsHalves(words, {week: n(props.profileViews.thisWeek), all: n(props.profileViews.allTime)}, locale)
        : null;
    const weekRows: ReactNode[] = week ? (week.ark ? [
        <GroupRow key="trials" title={words.weekTrials} value={n(week.ark.steps)} />,
        <GroupRow key="powers" title={words.weekPowers} value={n(week.ark.powers)} />,
        (week.ark.worldChange ?? week.ark.arkScoreChange) !== 0 ? <GroupRow key="score" title={words.arkScore} value={`${(week.ark.worldChange ?? week.ark.arkScoreChange) > 0 ? "+" : ""}${n(week.ark.worldChange ?? week.ark.arkScoreChange)}`} /> : null
    ] : [
        <GroupRow key="captures" title={words.weekCaptures} value={n(week.captures)} />,
        <GroupRow key="species" title={words.weekNewSpecies} value={n(week.newSpecies)} />
    ]) : [];
    const averages = [
        [pageWords.traitDominance, props.averages.dominance],
        [pageWords.traitSpeed, props.averages.speed],
        [pageWords.traitSize, props.averages.size],
        [pageWords.traitIntelligence, props.averages.intelligence],
        [pageWords.traitRarity, props.averages.rarity]
    ] as const;
    const hasAverages = averages.some(([, value]) => value > 0);

    const next = profileNextAction({isOwner: props.isOwner, cards: props.counts.animals, trialsDone: trials?.done ?? null, hasTrialCard: Boolean(props.trialCardId), hasMissions: props.hasMissions});
    const nextHref = next === "catch" ? `${props.localePrefix}/app/capture` : next === "trial" ? `${props.localePrefix}/app/capture/${encodeURIComponent(props.trialCardId ?? "")}?tab=bond` : `${props.localePrefix}/app/missions`;
    const nextLabel = next === "catch" ? words.nextCatch : next === "trial" ? words.nextTrial : words.nextMissions;

    return (
        <div className="flex flex-col gap-6 pb-8 pt-5" data-testid="profile-stats-tab">
            {/* 0. Hero */}
            <div className="flex items-start gap-4 px-5" data-testid="stats-hero">
                <HeroNumber value={n(props.counts.animals)} label={words.heroAnimals} info={<Info lines={profileCollectingInfo(info, Boolean(lives)).slice(0, 1)} label={label} />} />
                <HeroNumber value={n(props.counts.species)} label={words.heroSpecies} />
            </div>

            {collectingRows.some(Boolean) ? (
                <GroupSection title={words.collecting} info={<Info lines={profileCollectingInfo(info, Boolean(lives)).slice(1)} label={label} />} testId="stats-collecting">
                    <GroupRows>{collectingRows}</GroupRows>
                </GroupSection>
            ) : null}

            {arkRows.length > 0 ? (
                <GroupSection title={words.inTheArk} info={<Info lines={[info.ark]} label={label} />} testId="stats-ark">
                    <GroupRows>{arkRows}</GroupRows>
                </GroupSection>
            ) : null}

            {learningRows.some(Boolean) ? (
                <GroupSection title={words.learning} info={<Info lines={learningInfo} label={label} />} testId="stats-learning">
                    <GroupRows>{learningRows}</GroupRows>
                </GroupSection>
            ) : null}

            {props.arkScore ? (
                <GroupSection title={words.arkScore} info={<Info lines={[info.score]} label={label} />} testId="stats-ark-score">
                    <GroupRow
                        title={words.arkScore}
                        value={`${n(props.arkScore.value)}${props.arkScore.outOf ? ` / ${n(props.arkScore.outOf)}` : ""}`}
                        detail={props.arkWeekChange ? `${props.arkWeekChange > 0 ? "+" : ""}${n(props.arkWeekChange)} · ${words.thisWeek}` : undefined}
                    />
                </GroupSection>
            ) : null}

            <ProfileQualities scores={props.qualities} isOwner={props.isOwner} title={props.isOwner ? props.ownQualitiesTitle : words.qualities} info={<Info lines={[info.qualities]} label={label} />} fromWords={arkWords.qualitiesFrom} />

            {weekRows.length > 0 ? (
                <GroupSection title={words.thisWeek} info={<Info lines={[info.week]} label={label} />} testId="stats-week">
                    <GroupRows>{weekRows}</GroupRows>
                </GroupSection>
            ) : null}

            {hasAverages ? (
                <GroupSection title={words.averages} info={<Info lines={[info.traits]} label={label} />} testId="stats-averages">
                    <GroupRows>
                        {averages.map(([name, value]) => <GroupRow key={name} title={name} value={n(Math.round(value))} />)}
                    </GroupRows>
                </GroupSection>
            ) : null}

            {insights.length > 0 ? (
                <GroupSection
                    title={words.topCards}
                    info={
                        <span className="flex items-center gap-2">
                            {props.wildInsights.length > 0 ? (
                                <button type="button" role="switch" aria-checked={wildScope} onClick={() => setWildScope((value) => !value)} className={`rounded-full px-2.5 py-1 text-[12px] font-semibold transition-colors ${wildScope ? "bg-white text-black" : "bg-white/[0.1] text-white/70"}`}>
                                    {words.wildOnly}
                                </button>
                            ) : null}
                            <Info lines={[info.insights]} label={label} />
                        </span>
                    }
                    testId="stats-top-cards"
                >
                    <GroupRows inset={64}>
                        {insights.map((insight) => (
                            <GroupRow
                                key={insight.title}
                                icon={insight.capture?.imageSrc ? <Image src={insight.capture.imageSrc} alt="" width={32} height={32} unoptimized className="h-8 w-8 rounded-full object-cover" /> : undefined}
                                title={insight.capture?.animalName ?? ""}
                                detail={profileInsightTitle(pageWords, insight.title)}
                                href={insight.capture?.href}
                            />
                        ))}
                    </GroupRows>
                </GroupSection>
            ) : null}

            {props.follows || props.profileViews || props.onCompare ? (
                <GroupSection title={words.community} testId="stats-community">
                    <GroupRows>
                        {[
                            props.follows ? <GroupRow key="followers" title={words.followers} value={n(props.follows.followers)} onClick={props.onOpenFollows ? () => props.onOpenFollows?.("followers") : undefined} /> : null,
                            props.follows ? <GroupRow key="following" title={words.following2} value={n(props.follows.following)} onClick={props.onOpenFollows ? () => props.onOpenFollows?.("following") : undefined} /> : null,
                            views ? <GroupRow key="views" title={words.profileViews} detail={views.all} value={views.week} testId="stats-views" /> : null,
                            props.onCompare ? <GroupRow key="compare" title={words.compareWithYou} onClick={props.onCompare} /> : null
                        ]}
                    </GroupRows>
                </GroupSection>
            ) : null}

            {props.joined ? <p className="px-5 text-[13px] text-white/60">{fillProfileWords(words.joined, {date: props.joined})}</p> : null}

            {next ? (
                <div className="px-4">
                    <Link href={nextHref} className={PRIMARY_CAPSULE} data-testid="stats-next-action" data-next={next}>{nextLabel}</Link>
                </div>
            ) : null}
        </div>
    );
}
