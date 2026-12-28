"use client";

import {useEffect, useLayoutEffect, useRef, useState} from "react";
import Link from "@/app/[locale]/_components/link";
import {useShellLocale} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import SeasonCircle from "@/components/season/season-circle";
import {useSeason} from "@/components/season/season-known";
import {FOCUS, MAIN_BUTTON, SeasonNumber, seasonWriting} from "@/components/season/season-parts";
import SeasonSign from "@/components/season/season-signs";
import {isSeasonShowing, withNumber, type Season} from "@/lib/season";
import type {SeasonWords} from "@/lib/season-words";

const PAGE = "/app/season?from=discover";
/** The circle with theirs, the number and the button need this much room; with less, a small circle without theirs. */
const ROOM = 500;

/** While a season runs it has one page among the posts, never the first: the circle, the number, theirs, and the way in. */
export default function SeasonDiscover() {
    const {glance, words} = useSeason();
    const isOn = isSeasonShowing(glance) && words !== null;
    const place = useRef<HTMLDivElement | null>(null);
    const [isIn, setIsIn] = useState(false);
    // Whoever has scrolled past its place already does not get it: nothing is ever pushed in above a reader. (Looked at whenever the feed
    // is drawn again, and once in, it stays.)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- every time, on purpose: it ends by itself, once it is in.
    useLayoutEffect(() => {
        const feed = place.current?.parentElement;
        if (!isIn && isOn && place.current && feed && feed.scrollTop < place.current.offsetTop - feed.clientHeight / 2) setIsIn(true);
    });
    if (!isIn || !glance || !words) return <div ref={place} aria-hidden="true" />;
    return (
        <div data-timeline-snap-item className="h-full min-h-0 snap-start snap-always">
            <Post season={glance} words={words} />
        </div>
    );
}

function Post({season, words}: {season: Season; words: SeasonWords}) {
    const locale = seasonWriting(useShellLocale());
    const room = useRef<HTMLDivElement | null>(null);
    const [isSmall, setIsSmall] = useState<boolean | null>(null);
    useEffect(() => {
        const box = room.current;
        if (!box) return undefined;
        const look = () => setIsSmall(box.clientHeight < ROOM);
        look();
        const watching = new ResizeObserver(look);
        watching.observe(box);
        return () => watching.disconnect();
    }, []);
    return (
        <section aria-label={words.title} className="h-full bg-canvas-950 pb-[var(--app-tabbar-h,0px)] pt-[var(--app-hud-top,0px)]" data-testid="season-discover">
            <div ref={room} className="mx-auto flex h-full max-w-[560px] flex-col items-center justify-center gap-6 px-4">
                {isSmall === null ? null : (
                    <>
                        {/* (Keyboards stop at the button; it leads to the same place.) */}
                        <Link href={PAGE} tabIndex={-1} aria-label={withNumber(words.left, season.left, locale)} className={`flex max-w-full flex-col items-center gap-4 rounded-chip ${FOCUS}`}>
                            <SeasonCircle left={season.left} entered={season.entered} mine={isSmall ? [] : season.mine} radius={isSmall ? 96 : 148} crown={isSmall ? 20 : 22} />
                            <SeasonNumber number={season.left} template={words.left} say={{words, locale}} isTitle={false} size={72} />
                        </Link>
                        <Link href={PAGE} className={MAIN_BUTTON} data-testid="season-discover-watch">
                            <SeasonSign name="crown" size={20} />
                            {words.watch}
                        </Link>
                    </>
                )}
            </div>
        </section>
    );
}
