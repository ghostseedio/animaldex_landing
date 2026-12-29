"use client";

/**
 * Where the season shows in the rest of the app: one line after a catch, one row on the card, one line when a level rises or a lesson
 * moves on, one row in the menu. All of them wear the gold crown and lead to the page; season-gate.tsx draws them only once the server
 * has something to say.
 */

import {useEffect, type ReactNode} from "react";
import {useShellLocale} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import type {SeasonMenuRow, SeasonPlaceProps} from "@/components/season/season-gate";
import {seasonKnown, useSeason} from "@/components/season/season-known";
import {SeasonDots, SeasonHearts, SeasonRow, seasonWriting, TYPE, type SeasonSay} from "@/components/season/season-parts";
import {SeasonCrown} from "@/components/season/season-signs";
import {SEASON_LOOK_MS, seasonCardFor, seasonLessonMoved, useSeasonComingUp} from "@/components/season/season-store";
import {isSeasonShowing, seasonCardRow, seasonNumber, seasonWeekday} from "@/lib/season";

/** "Next season · Monday" */
const nextSeason = (at: number, {words, locale}: SeasonSay) => `${words.nextSeason} · ${seasonWeekday(at, locale)}`;

/** A small gold crown and a few words, wherever something counts for the season. */
function CrownLine({children, isUnknown = false, testId}: {children: ReactNode; isUnknown?: boolean; testId?: string}) {
    return (
        <p
            aria-hidden={isUnknown}
            className={`flex items-center justify-center gap-2 text-center text-white transition-opacity duration-200 motion-reduce:transition-none ${TYPE.callout} ${isUnknown ? "opacity-0" : ""}`}
            data-testid={testId}
        >
            <SeasonCrown size={18} />
            {children}
        </p>
    );
}

/** At the end of the reveal, only once the server says that this animal is in. (Its room is there before, so nothing moves.) */
function AfterACatch({captureId, say}: {captureId: string; say: SeasonSay}) {
    const next = useSeason().cards[captureId.toLowerCase()]?.next ?? null;
    useEffect(() => {
        // A new card's kind may be a moment behind it.
        const timers = [0, 2000, 6000].map((after) => window.setTimeout(() => {
            if (!seasonKnown().cards[captureId.toLowerCase()]?.next) void seasonCardFor(captureId, true);
        }, after));
        return () => timers.forEach((timer) => window.clearTimeout(timer));
    }, [captureId]);
    return <CrownLine isUnknown={next === null} testId="season-reveal">{say.words.inTheNextSeason}{next ? ` · ${seasonWeekday(next.startsAt, say.locale)}` : ""}</CrownLine>;
}

/** On its card: how far it is with getting ready, then how it is doing, then where it ended. It opens that animal's story, or the page. */
function OnItsCard({captureId, say}: {captureId: string; say: SeasonSay}) {
    const card = useSeason().cards[captureId.toLowerCase()];
    // (While it is still in, again and again: it may lose a heart at any minute.)
    const isIn = card?.standing === "in";
    useEffect(() => {
        void seasonCardFor(captureId);
        if (!isIn) return;
        const timer = window.setInterval(() => {
            if (document.visibilityState === "visible") void seasonCardFor(captureId);
        }, SEASON_LOOK_MS);
        return () => window.clearInterval(timer);
    }, [captureId, isIn]);
    const row = seasonCardRow(card ?? null, say.words, say.locale);
    // (Not asked yet: its room, so that the page does not move.)
    if (!row) return card === undefined ? <div aria-hidden="true" className="min-h-[59px] border-b border-white/[0.08]" /> : null;
    return (
        <div className="border-b border-white/[0.08]">
            <SeasonRow
                href={`/app/season?from=card${card?.standing ? `&animal=${card.n}` : ""}`}
                picture={<SeasonCrown size={24} isOut={row.isOut} />}
                title={row.title}
                detail={row.detail}
                end={row.hearts !== null ? <SeasonHearts hearts={row.hearts} words={say.words} /> : row.lesson !== null ? <SeasonDots done={row.lesson} words={say.words} /> : null}
                opensPage
                className="min-h-[58px] !px-5"
                testId="season-card"
            />
        </div>
    );
}

/** Under "Level 9!": what that is good for, and from when it counts. */
function WhenALevelRises({say}: {say: SeasonSay}) {
    const coming = useSeasonComingUp();
    if (!coming) return null;
    return (
        <div className="flex flex-col items-center gap-0.5" data-testid="season-lasts-longer">
            <CrownLine>{say.words.longer}</CrownLine>
            <p className={`text-center text-white/65 ${TYPE.caption}`}>{nextSeason(coming.next.startsAt, say)}</p>
        </div>
    );
}

/** In Talk, under the five dots of its lesson: which season this counts for. */
function UnderItsLesson({say}: {say: SeasonSay}) {
    const coming = useSeasonComingUp();
    // (Leaving the chat: its lesson may have moved on.)
    useEffect(() => seasonLessonMoved, []);
    if (!coming) return null;
    return (
        <span className={`mt-0.5 flex max-w-full items-center gap-1.5 text-ink-300 [padding-inline-start:22px] ${TYPE.caption}`} data-testid="season-counts-for">
            <SeasonCrown size={13} />
            <bdi>{nextSeason(coming.next.startsAt, say)}</bdi>
        </span>
    );
}

function InAMenu({at, row, say}: {at: "menu" | "profile"; row: (menu: SeasonMenuRow) => ReactNode; say: SeasonSay}) {
    const {glance} = useSeason();
    return <>{row({
        href: `/app/season?from=${at}`,
        title: say.words.title,
        left: isSeasonShowing(glance) ? seasonNumber(glance.left, say.locale) : null,
        crown: (size) => <SeasonCrown size={size} />
    })}</>;
}

export default function SeasonPlaces(place: Exclude<SeasonPlaceProps, {at: "discover"}>) {
    const {words} = useSeason();
    const locale = seasonWriting(useShellLocale());
    if (!words) return null;
    const say = {words, locale};
    switch (place.at) {
        case "reveal": return place.captureId ? <AfterACatch captureId={place.captureId} say={say} /> : null;
        case "card": return <OnItsCard captureId={place.captureId} say={say} />;
        case "level": return <WhenALevelRises say={say} />;
        case "talk": return <UnderItsLesson say={say} />;
        case "menu":
        case "profile": return <InAMenu at={place.at} row={place.row} say={say} />;
        default: return null;
    }
}
