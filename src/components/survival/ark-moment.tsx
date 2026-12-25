"use client";

import React, {useEffect, useRef, useState} from "react";
import type {ArkReplayText} from "@/ark-scene/replay/text";
import type {ArkEventReplay} from "@/ark-scene/replay/event-replay";
import {arkNamedIconUrl} from "@/lib/ark-named-icon";
import {filmLookAgain, type DeathFilm} from "@/lib/survival-moment";
import {survivalFight, survivalReplayEventId, survivalReplayRows} from "@/lib/survival-replay";
import {useSurvivalWords} from "@/components/survival/use-survival-words";
import {fill, survivalWords} from "@/lib/survival-words";
import {loadSurvivalWords} from "@/lib/survival-words-loaded";

const DAY = 86_400_000;

type Told = {replay: ArkEventReplay; text: ArkReplayText};

/** What happened, in words, from the Ark's public log. Throws when the event is no longer in it. */
async function readWords(eventId: string, at: string | null, language: string): Promise<Told> {
    const [{planArkEventReplay}, {readArkEventLog}, {arkReplayText}] = await Promise.all([import("@/ark-scene/replay/event-replay"), import("@/ark-scene/replay/event-log"), import("@/ark-scene/replay/text")]);
    const when = at ? Date.parse(at) : NaN;
    const wanted = (rows: ReadonlyArray<{id?: unknown}>) => rows.some((row) => String(row.id) === eventId);
    const [words, log] = await Promise.all([
        fetch(`/api/ark/words?lang=${encodeURIComponent(language)}`).then((response) => (response.ok ? response.json() : null)).catch(() => null),
        // From just before it happened; with no time, from a day ago on to the event.
        readArkEventLog("", {sinceMs: Number.isFinite(when) ? when - 10 * 60_000 : Date.now() - DAY, maxReads: Number.isFinite(when) ? 3 : 60, stopAt: wanted})
    ]);
    const rows = survivalReplayRows(log.events, eventId);
    const plan = planArkEventReplay(survivalReplayEventId(rows, eventId), rows, null, {now: Date.now()});
    // (Who is still aboard is not read here, so nothing is said of it.)
    const replay = {...plan, cast: plan.cast.map((member) => ({...member, aboard: true}))};
    const text = arkReplayText(replay, (words as {ark?: never} | null)?.ark ?? null, language);
    // (A fight is told by who it was between: a contest's own line knows only rivals of one kind.)
    const fight = survivalFight(log.events, eventId);
    await loadSurvivalWords(language);
    const own = survivalWords(language);
    const headline = !fight ? text.headline : fight.died ? fill(own.death.fightBy, {animal: fight.winner}) : fill(own.beat, {winner: fight.winner, loser: fight.loser});
    return {replay, text: {...text, headline}};
}

/** The apps' bridges, to say the moment was closed. */
function host(): {post: () => void} | null {
    const win = window as unknown as {webkit?: {messageHandlers?: {ark?: {postMessage: (message: unknown) => void}}}; AndroidArk?: {postMessage: (message: string) => void}};
    const ios = win.webkit?.messageHandlers?.ark;
    if (ios) return {post: () => ios.postMessage({type: "ark:close"})};
    if (win.AndroidArk) return {post: () => win.AndroidArk!.postMessage(JSON.stringify({type: "ark:close"}))};
    return null;
}

/**
 * The moment: its film at once, silent until tapped, then what happened under its last picture; while it is not filmed
 * yet, the words and icons, and a look for the film now and then.
 */
export default function ArkMoment({eventId, at, days, language, dir, film, ready}: {eventId: string; at: string | null; days: number | null; language: string; dir: "ltr" | "rtl"; film: DeathFilm | null; ready: boolean}) {
    const video = useRef<HTMLVideoElement | null>(null);
    const card = useRef<HTMLDivElement | null>(null);
    const [has, setHas] = useState(ready);
    const [ended, setEnded] = useState(false);
    const [still, setStill] = useState(false);
    const [muted, setMuted] = useState(true);
    const [told, setTold] = useState<Told | null>(null);
    const [lost, setLost] = useState(false);
    // Whether a film may still come.
    const [coming, setComing] = useState(Boolean(film));
    const [closable, setClosable] = useState(false);
    // Opened from a link somebody sent: there is nothing to close back to, so the way on is the Ark itself.
    const [arrived, setArrived] = useState(false);
    useSurvivalWords(language);
    const words = survivalWords(language);

    useEffect(() => {
        const back = Boolean(host()) || window.history.length > 1;
        setClosable(back);
        setArrived(!back);
        // The film was asked for by the page's own markup: an answer that came before React is read here.
        if (video.current?.error || video.current?.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) setHas(false);
    }, []);
    useEffect(() => {
        let off = false;
        readWords(eventId, at, language).then((read) => !off && setTold(read)).catch((error) => {
            console.warn("[survival] the moment's words could not be read", error);
            if (!off) setLost(true);
        });
        return () => {
            off = true;
        };
    }, [eventId, at, language]);
    // Playing by itself, but not for someone who asked for less movement: the still and a button.
    useEffect(() => {
        if (!has || !video.current) return;
        if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return setStill(true);
        // (Power saving can refuse it: the button then.)
        video.current.play().catch((error) => (error as Error)?.name === "NotAllowedError" && setStill(true));
    }, [has]);
    // The words and icons card, while there is no film.
    useEffect(() => {
        const into = card.current;
        if (has || !told || !into) return;
        let off = false;
        import("@/ark-scene/replay/text").then(({renderArkReplayCard}) => {
            if (off) return;
            into.replaceChildren();
            renderArkReplayCard(into, told.replay, told.text, arkNamedIconUrl);
        }).catch(() => undefined);
        return () => {
            off = true;
        };
    }, [has, told]);
    // Not filmed yet: asked for once, then looked for now and then while the page is open and seen.
    useEffect(() => {
        if (has || !film || !coming) return;
        let off = false;
        let looks = 0;
        let timer = 0;
        void fetch("/api/ark/moment/film", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({id: eventId})})
            .then((response) => response.json()).then((answer: {none?: boolean}) => !off && answer.none && setComing(false)).catch(() => undefined);
        const look = async () => {
            if (document.visibilityState === "visible") {
                const found = await fetch(film.video, {method: "HEAD", cache: "no-store"}).then((response) => response.ok).catch(() => false);
                if (off) return;
                if (found) return setHas(true);
                looks++;
            }
            timer = window.setTimeout(look, filmLookAgain(looks));
        };
        timer = window.setTimeout(look, filmLookAgain(0));
        return () => {
            off = true;
            window.clearTimeout(timer);
        };
    }, [has, film, eventId, coming]);

    const play = () => {
        const player = video.current;
        if (!player) return;
        setStill(false);
        setEnded(false);
        player.currentTime = 0;
        void player.play().catch(() => setStill(true));
    };
    const close = () => {
        const bridge = host();
        if (bridge) bridge.post();
        else window.history.back();
    };
    const arkHref = language === "id" ? "/id/ark" : "/ark";
    const button = "flex min-h-14 w-full items-center justify-center px-5 text-base font-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-300";
    const state = has ? (ended ? "ended" : still ? "still" : "playing") : lost ? "failed" : told ? "card" : "loading";
    return (
        <div dir={dir} lang={language} data-testid="ark-moment" data-state={state} className="fixed inset-0 z-[90] bg-[#0b1422] text-white">
            {has && film ? (
                <>
                    <video
                        ref={video}
                        data-testid="ark-moment-film"
                        className="absolute inset-0 h-full w-full object-cover"
                        src={film.video}
                        poster={film.poster}
                        preload="auto"
                        playsInline
                        muted={muted}
                        aria-label={told?.text.headline ?? words.watch}
                        onClick={() => setMuted((on) => !on)}
                        onPlay={() => setEnded(false)}
                        onEnded={() => setEnded(true)}
                        onError={() => setHas(false)}
                    />
                    <button type="button" aria-label={muted ? words.soundOn : words.soundOff} onClick={() => setMuted((on) => !on)} className="absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] flex h-12 w-12 items-center justify-center rounded-full bg-black/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-300 rtl:left-3 rtl:right-auto">
                        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor" />
                            {muted ? <path d="m16 9 6 6m0-6-6 6" /> : <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />}
                        </svg>
                    </button>
                </>
            ) : (
                <div className="absolute inset-0 flex overflow-y-auto p-4 pb-32">
                    <div className="m-auto w-full max-w-md">
                        <div ref={card} />
                        {lost ? <p className="text-center text-sm text-white/70">{words.momentGone}</p> : null}
                        {coming && !lost ? <p role="status" className="mt-5 flex items-center justify-center gap-3 text-center text-base font-bold" data-testid="ark-moment-filming"><span aria-hidden="true" className="h-3 w-3 animate-pulse rounded-full bg-red-500 motion-reduce:animate-none" />{words.filming}</p> : null}
                    </div>
                </div>
            )}
            <div className="absolute inset-x-0 bottom-0 pb-[env(safe-area-inset-bottom)]">
                {state === "ended" && told ? (
                    <div className="border-t border-white/15 bg-black/75 px-5 py-4 text-center" data-testid="ark-moment-end">
                        <p className="font-display text-2xl font-extrabold leading-tight">{told.text.headline}</p>
                        {days !== null ? <p className="mt-1 text-sm text-white/70">{fill(words.daysLived, {n: days})}</p> : null}
                    </div>
                ) : null}
                {state === "ended" || state === "still" ? <button type="button" className={`${button} bg-primary-400 text-black`} onClick={play}>{state === "ended" ? words.watchAgain : words.watch}</button> : null}
                {closable ? <button type="button" className={`${button} bg-black/75`} onClick={close}>{words.boarding.close}</button> : null}
                {arrived ? <a href={arkHref} data-testid="ark-moment-ark" className={`${button} bg-black/75`}>{words.explainer.title}</a> : null}
            </div>
        </div>
    );
}
