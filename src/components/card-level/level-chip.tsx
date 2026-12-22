"use client";

import {useCallback, useEffect, useState} from "react";
import dynamic from "next/dynamic";
import {useRouter} from "next/navigation";
import {useArkLifeWords, useArkPhase2Words} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {useAppLocale, useArkCaptureLife} from "@/components/ark/ark-life-tag";
import {arkPlacesStore, useArkCapturePlace} from "@/components/ark/ark-places";
import {arkLivesStore} from "@/components/ark/ark-life-tag";
import {useCardXp} from "@/components/card-level/use-card-level";
import {useCardLevelSeen} from "@/components/card-level/use-card-level-seen";
import {LEVEL_NEON, levelProgress, levelRing, type LevelRowId} from "@/lib/card-level";
import {fillPluralWords} from "@/lib/plural-words";

const LevelSheet = dynamic(() => import("@/components/card-level/level-sheet"), {ssr: false});
/** The alive tag's sheet, opened by the Level sheet's "Its life in the Ark" row. */
const ArkLifeSheet = dynamic(() => import("@/components/ark/ark-life-sheet"), {ssr: false});

/**
 * The thin progress ring (CLIENT-SPEC 1): 14 px (compact 12), a 2-px stroke, the track white 18 %, the progress neon lime,
 * from 12 o'clock; it eases for 0.35 s when the XP moves (not with Reduce Motion). The top level shows the ring full.
 */
export function LevelRing({fraction, compact = false}: {fraction: number; compact?: boolean}) {
    const size = compact ? 12 : 14;
    const ring = levelRing(fraction, size, 2);
    return (
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0 -rotate-90" aria-hidden="true" data-testid="level-ring" data-fraction={fraction.toFixed(3)}>
            <circle cx={ring.center} cy={ring.center} r={ring.radius} fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth={2} />
            <circle
                cx={ring.center}
                cy={ring.center}
                r={ring.radius}
                fill="none"
                stroke={LEVEL_NEON}
                strokeWidth={2}
                strokeLinecap="round"
                strokeDasharray={ring.circumference}
                strokeDashoffset={ring.dashOffset}
                className="transition-[stroke-dashoffset] duration-[350ms] ease-out motion-reduce:transition-none"
            />
        </svg>
    );
}

/** The capsule: a ring, then "Lv 12". Height 24 (compact 20), the app's glass chip look. One element for a screen reader: "Level 12". */
export function LevelChipView({level, fraction, label, ariaLabel, hint, compact = false, className = "", onClick}: {
    level: number;
    fraction: number;
    label: string;
    ariaLabel: string;
    hint: string;
    compact?: boolean;
    className?: string;
    onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
}) {
    const look = `inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-black/45 font-semibold leading-none text-white/95 ring-1 ring-white/15 backdrop-blur-xl ${compact ? "h-5 px-1.5 text-[11px]" : "h-6 px-2 text-[12px]"} ${className}`;
    const body = (
        <>
            <LevelRing fraction={fraction} compact={compact} />
            <span>{label}</span>
        </>
    );
    return onClick ? (
        <button type="button" onClick={onClick} aria-label={ariaLabel} aria-haspopup="dialog" title={hint} className={`${look} transition-colors hover:bg-black/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300`} data-testid="level-chip" data-level={level}>
            {body}
        </button>
    ) : (
        <span className={look} aria-label={ariaLabel} role="img" data-testid="level-chip" data-level={level}>{body}</span>
    );
}

export type LevelActions = {
    /** Read its lesson: the card's About tab, scrolled to the lesson band. */
    lesson: () => void;
    /** Watch its lesson video. */
    video: () => void;
    /** Pass its Training (the Warmup lives in the chat). */
    training: () => void;
    /** The Trial and the Power live in the chat with the animal. */
    talk: () => void;
};

/** Where a row goes from a screen that is not the card: the card itself, on the step (the card reads `?lesson=` and `?talk=`). */
export function levelCardHref(captureId: string, row: "lesson" | "video" | "training" | "talk"): string {
    const base = `/app/capture/${encodeURIComponent(captureId)}`;
    return row === "lesson" ? `${base}?tab=about&lesson=1`
        : row === "video" ? `${base}?tab=about&lesson=video`
            : row === "training" ? `${base}?talk=warmup`
                : `${base}?talk=1`;
}

/**
 * The level chip, connected: shows the card's level and progress from the page's XP (the feed row's, the tile's, the card's;
 * moved on by the Level sheet's read and lesson awards), and a tap opens "How {name} levels up". `own` opens it with the
 * card's steps (`capture_level_v1`); anyone else's card opens the general sheet. Nothing while the XP is unknown.
 */
export default function LevelChip({captureId, xp, own, name, kind = "", compact = false, className = "", actions, autoOpen = false, onAutoOpened}: {
    captureId: string;
    xp: number | null | undefined;
    own: boolean;
    /** Its nickname, else the animal's name. */
    name: string;
    /** Its kind ("Red Fox"), for the Ark sheet's words; the name when not given. */
    kind?: string;
    compact?: boolean;
    className?: string;
    /** Where the sheet's rows go on this screen; the card's own page when not given. */
    actions?: Partial<LevelActions>;
    /** C34-MISSIONS: the sheet is open when the chip first shows (a mission's Go to "How it levels up": `?levels=1` on the card). */
    autoOpen?: boolean;
    /** Told once the chip has taken its `autoOpen`. */
    onAutoOpened?: () => void;
}) {
    const router = useRouter();
    const words = useArkPhase2Words().levels;
    const lifeWords = useArkLifeWords();
    const locale = useAppLocale();
    const shownXp = useCardXp(captureId, xp);
    // LEVEL-PERKS: an own card's level is seen here (the level-up moment rises once when it goes up).
    useCardLevelSeen(captureId, shownXp, own);
    const [open, setOpen] = useState(autoOpen);
    useEffect(() => {
        if (autoOpen) onAutoOpened?.();
        // Once, when the chip first shows.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    const [arkOpen, setArkOpen] = useState(false);
    const life = useArkCaptureLife(arkOpen ? captureId : null);
    const place = useArkCapturePlace(arkOpen && (life?.status === "alive" || life?.status === "recovering") ? captureId : null);

    const go = useCallback((row: "lesson" | "video" | "training" | "talk") => {
        const custom = actions?.[row];
        if (custom) custom();
        else router.push(levelCardHref(captureId, row));
    }, [actions, captureId, router]);

    const onRow = useCallback((id: LevelRowId) => {
        setOpen(false);
        if (id === "read") go("lesson");
        else if (id === "video") go("video");
        else if (id === "training") go("training");
        else if (id === "trial" || id === "power") go("talk");
        else if (id === "ark") setArkOpen(true);
        else router.push("/app/capture");
    }, [go, router]);

    // The Ark row opens the alive tag's sheet: it needs the card's life; one request, the tag's own store.
    useEffect(() => {
        if (arkOpen && !life && life !== undefined) setArkOpen(false);
    }, [arkOpen, life]);

    if (shownXp === null) return null;
    const progress = levelProgress(shownXp);
    return (
        <>
            <LevelChipView
                level={progress.level}
                fraction={progress.fraction}
                label={fillPluralWords(words.lv, {level: progress.level}, locale)}
                ariaLabel={fillPluralWords(words.level, {level: progress.level}, locale)}
                hint={words.levelHint}
                compact={compact}
                className={className}
                onClick={(event) => {
                    // Inside a link (a tile, a feed title): a tap here opens the sheet, never the link.
                    event.preventDefault();
                    event.stopPropagation();
                    setOpen(true);
                }}
            />
            {open ? (
                <LevelSheet
                    captureId={captureId}
                    own={own}
                    name={name}
                    xp={shownXp}
                    words={words}
                    lifeWords={lifeWords}
                    locale={locale}
                    onClose={() => setOpen(false)}
                    onRow={onRow}
                />
            ) : null}
            {arkOpen && life ? (
                <ArkLifeSheet
                    life={life}
                    words={lifeWords}
                    locale={locale}
                    name={name}
                    kind={kind || name}
                    initialPlace={place ?? null}
                    onClose={() => setArkOpen(false)}
                    onChanged={() => {
                        const lives = arkLivesStore();
                        lives?.forget(captureId);
                        lives?.request(captureId);
                        const places = arkPlacesStore();
                        places?.forget(captureId);
                        places?.request(captureId);
                    }}
                />
            ) : null}
        </>
    );
}
