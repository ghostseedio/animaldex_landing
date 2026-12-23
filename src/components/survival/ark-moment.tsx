"use client";

import React, {useEffect, useRef, useState} from "react";
import {decodeArkSnapshot} from "@/ark-scene/snapshot";
import type {ArkEventReplay} from "@/ark-scene/replay/event-replay";
import type {ArkSnapshot} from "@/ark-scene/types";
import {getSpeciesArtworkUrl} from "@/lib/species-artwork";
import {survivalMomentPlays} from "@/lib/survival-moment";
import {survivalReplayEventId} from "@/lib/survival-replay";
import {fill, survivalWords} from "@/lib/survival-words";

const DAY = 86_400_000;

type Moment = {replay: ArkEventReplay; snapshot: ArkSnapshot | null; words: never | null};
type State = "loading" | "playing" | "ended" | "card" | "failed";

/** The event's replay plan from the Ark's public reads. Throws when the event is no longer in the log. */
async function readMoment(eventId: string, at: string | null, language: string): Promise<Moment> {
    const [{planArkEventReplay}, {readArkEventLog}] = await Promise.all([import("@/ark-scene/replay/event-replay"), import("@/ark-scene/replay/event-log")]);
    const json = (url: string) => fetch(url, {cache: "no-store"}).then((response) => (response.ok ? response.json() : null));
    const when = at ? Date.parse(at) : NaN;
    const wanted = (rows: ReadonlyArray<{id?: unknown}>) => rows.some((row) => String(row.id) === eventId);
    const [voyage, words, log] = await Promise.all([
        json("/api/ark/voyage"),
        json(`/api/ark/words?lang=${encodeURIComponent(language)}`).catch(() => null),
        // From just before it happened; with no time, from a day ago on to the event.
        readArkEventLog("", {sinceMs: Number.isFinite(when) ? when - 10 * 60_000 : Date.now() - DAY, maxReads: Number.isFinite(when) ? 3 : 60, stopAt: wanted})
    ]);
    const rows = log.events as unknown[];
    const snapshot = decodeArkSnapshot((voyage as {snapshot?: unknown} | null)?.snapshot);
    return {replay: planArkEventReplay(survivalReplayEventId(rows, eventId), rows, snapshot, {now: Date.now()}), snapshot, words: (words as {ark?: never} | null)?.ark ?? null};
}

/** Whether this device and person are for the 3D Ark at all. */
function can3d(): boolean {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return false;
    const memory = (navigator as {deviceMemory?: number}).deviceMemory;
    if (typeof memory === "number" && memory <= 2) return false;
    try {
        return Boolean(document.createElement("canvas").getContext("webgl2"));
    } catch {
        return false;
    }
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
 * The moment: played in the 3D Ark, then its last frame with what happened; the words-and-icons card
 * (`ark-scene/replay/text.ts`, as Ark Lite shows a replay) when it can't be.
 */
export default function ArkMoment({eventId, at, days, language, dir, modelBase}: {eventId: string; at: string | null; days: number | null; language: string; dir: "ltr" | "rtl"; modelBase: string}) {
    const stage = useRef<HTMLDivElement | null>(null);
    const card = useRef<HTMLDivElement | null>(null);
    const [state, setState] = useState<State>("loading");
    const [line, setLine] = useState("");
    const [again, setAgain] = useState(0);
    const [closable, setClosable] = useState(false);
    const words = survivalWords(language);

    useEffect(() => setClosable(Boolean(host()) || window.history.length > 1), []);
    useEffect(() => {
        let off = false;
        let dispose: (() => void) | null = null;
        const began = performance.now();
        setState("loading");
        card.current?.replaceChildren();
        const load = async () => {
            const [moment, {arkReplayText, renderArkReplayCard}] = await Promise.all([readMoment(eventId, at, language), import("@/ark-scene/replay/text")]);
            if (off) return;
            const text = arkReplayText(moment.replay, moment.words, language);
            setLine(text.headline);
            // The words first: something to read while the 3D Ark loads, and all there is when it can't play.
            if (card.current) {
                card.current.replaceChildren();
                renderArkReplayCard(card.current, moment.replay, text, getSpeciesArtworkUrl);
            }
            const showCard = (why: string) => {
                if (off) return;
                console.info(`[survival] moment as a card: ${why}`);
                setState("card");
            };
            if (!moment.snapshot || !survivalMomentPlays(moment.replay.kind) || !can3d() || !stage.current) return showCard("no_3d");
            const {playArkMoment} = await import("@/components/survival/ark-moment-scene");
            if (off) return;
            const player = await playArkMoment({
                host: stage.current,
                replay: moment.replay,
                snapshot: moment.snapshot,
                modelBase,
                iconUrl: getSpeciesArtworkUrl,
                onStart: () => {
                    if (off) return;
                    // Time to the first picture, for measuring on a phone.
                    stage.current?.setAttribute("data-first-ms", String(Math.round(performance.now() - began)));
                    setState("playing");
                },
                onEnd: () => !off && setState("ended"),
                onFail: showCard
            });
            dispose = player.dispose;
            if (off) player.dispose();
        };
        load().catch((error) => {
            console.warn("[survival] the moment could not be shown", error);
            if (!off) setState("failed");
        });
        return () => {
            off = true;
            dispose?.();
        };
    }, [eventId, at, language, modelBase, again]);

    const close = () => {
        const bridge = host();
        if (bridge) bridge.post();
        else window.history.back();
    };
    const button = "flex min-h-14 w-full items-center justify-center px-5 text-base font-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-300";
    return (
        <div dir={dir} lang={language} data-testid="ark-moment" data-state={state} className="fixed inset-0 z-[90] bg-[#0b1422] text-white">
            {/* The 3D Ark; a touch does not move its camera. */}
            <div ref={stage} data-testid="ark-moment-stage" className={`pointer-events-none absolute inset-0 ${state === "playing" || state === "ended" ? "" : "opacity-0"}`} />
            <div className={`absolute inset-0 flex overflow-y-auto p-4 ${state === "card" || state === "loading" ? "" : "hidden"}`}>
                <div ref={card} className="m-auto w-full max-w-md" />
            </div>
            {state === "loading" ? <span role="status" aria-label="Loading" className="absolute left-1/2 top-[max(1rem,env(safe-area-inset-top))] -ml-4 h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-primary-400" /> : null}
            {state === "failed" ? <p className="absolute inset-x-4 top-1/2 text-center text-sm text-white/70">{language === "id" ? "Momen ini tidak lagi tersedia." : "This moment can't be shown any more."}</p> : null}
            <div className="absolute inset-x-0 bottom-0 pb-[env(safe-area-inset-bottom)]">
                {state === "ended" ? (
                    <div className="border-t border-white/15 bg-black/75 px-5 py-4 text-center" data-testid="ark-moment-end">
                        <p className="font-display text-2xl font-extrabold leading-tight">{line}</p>
                        {days !== null ? <p className="mt-1 text-sm text-white/70">{fill(words.daysLived, {n: days})}</p> : null}
                    </div>
                ) : null}
                {state === "ended" ? <button type="button" className={`${button} bg-primary-400 text-black`} onClick={() => setAgain((n) => n + 1)}>{words.watchAgain}</button> : null}
                {closable && state !== "loading" ? <button type="button" className={`${button} bg-black/75`} onClick={close}>{words.boarding.close}</button> : null}
            </div>
        </div>
    );
}
