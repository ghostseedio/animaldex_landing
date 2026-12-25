"use client";

/**
 * A live gathering in the chat panel (lane GATHER-LIVE, owner 2026-12-21): the order card of it ("On their way · all together in
 * about N min"), who comes and who will not and why, then the talk as it happens on the Ark: each line shown at its moment, never
 * before its voice, the word heard lit. "Watch on the Ark" flies the camera to the circle; "Replay" plays it again here; "Gather
 * again" starts over. The timeline is the server's (`ark_gathering_live_timeline_v1`), the same clock every viewer reads.
 */

import {useEffect, useMemo, useRef, useState} from "react";
import ArkSpeciesIcon from "@/app/[locale]/(composited)/ark/ark-species-icon";
import {arkNamedIconUrl} from "@/lib/ark-named-icon";
import {AiNoticePassing} from "@/components/ai-gate/ai-notices";
import ToLatestButton, {useThreadToLatest} from "@/components/ask-animaldex/to-latest-button";
import {arkTalkNow} from "@/components/ark/ark-talk-store";
import {liveVoiceLeave, liveVoiceTick, readLiveTimeline, TIMELINE_MS} from "@/components/ark/ark-live-gatherings";
import {arkDialogueArtSlug} from "@/lib/ark-dialogue";
import {arkLiveDeclineText, arkLiveEtaMinutes, arkLiveLineAt, arkLiveSaid, type ArkLiveGathering, type ArkLiveMember} from "@/lib/ark-gathering-live";
import type {ArkGatheringWords} from "@/lib/ark-gathering";
import {getLocalePath} from "@/lib/site";

function Face({one}: {one: ArkLiveMember | undefined}) {
    const slug = one?.modelSlug ?? arkDialogueArtSlug(one?.species ?? "");
    return (
        <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#f6f1e7]">
            <ArkSpeciesIcon src={arkNamedIconUrl(slug)} size={40} className="h-[82%] w-[82%] object-contain" />
        </span>
    );
}

export default function ArkGatheringLiveView({initial, words, name, locale, onAgain}: {initial: ArkLiveGathering; words: ArkGatheringWords; name: string; locale: string; onAgain: () => void}) {
    const [g, setG] = useState<ArkLiveGathering>(initial);
    const [now, setNow] = useState(() => Date.now());
    const [sound, setSound] = useState(true);
    const [replayFrom, setReplayFrom] = useState<number | null>(null);
    const who = useRef(Symbol("ark-gathering-drawer"));
    const list = useRef<HTMLOListElement | null>(null);
    const scroller = useRef<HTMLDivElement | null>(null);

    // The server's timeline, until it has ended.
    const over = g.status === "failed" || (g.status === "done" && g.circleTo !== null && now + g.skew > g.circleTo);
    useEffect(() => {
        if (over) return;
        let live = true;
        const read = async () => {
            const t = await readLiveTimeline(g.id);
            if (live && t) setG((before) => ({...t, declined: t.declined.length ? t.declined : before.declined}));
        };
        void read();
        const timer = window.setInterval(() => void read(), TIMELINE_MS);
        return () => {
            live = false;
            window.clearInterval(timer);
        };
    }, [g.id, over]);

    // The clock: often while they talk (the lit word), seldom while they walk.
    const talking = g.circleFrom !== null && !over;
    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), talking || replayFrom !== null ? 100 : 5_000);
        return () => window.clearInterval(timer);
    }, [talking, replayFrom]);

    // A replay is the same timeline from a new start, heard here only.
    const shown = useMemo<ArkLiveGathering>(() => (replayFrom === null ? g : {...g, id: `${g.id}:replay`, circleFrom: replayFrom, skew: 0}), [g, replayFrom]);
    useEffect(() => {
        liveVoiceTick(shown, who.current, sound, now);
    }, [shown, sound, now]);
    useEffect(() => {
        const me = who.current;
        const id = shown.id;
        return () => liveVoiceLeave(id, me);
    }, [shown.id]);
    useEffect(() => {
        if (replayFrom === null || g.circleTo === null || g.circleFrom === null) return;
        if (now - replayFrom > g.circleTo - g.circleFrom + 1_000) setReplayFrom(null);
    }, [now, replayFrom, g.circleTo, g.circleFrom]);

    const at = arkLiveLineAt(shown, now);
    const said = replayFrom === null && over ? g.lines.length : arkLiveSaid(shown, now);
    // The talk goes along with its newest line until the reader scrolls back up.
    const {shows: showsLatest, measure, toLatest, follows} = useThreadToLatest(scroller, said);
    useEffect(() => {
        if (follows()) list.current?.querySelector(`[data-line="${Math.max(0, said - 1)}"]`)?.scrollIntoView({block: "nearest", behavior: "smooth"});
    }, [said, follows]);

    const eta = arkLiveEtaMinutes(g, now);
    const status = g.status === "failed"
        ? words.calledOff
        : over
            ? words.ended
            : g.circleFrom !== null && now + g.skew >= g.circleFrom
                ? words.talkingNow
                : eta !== null
                    ? words.onTheirWay.replace("{n}", String(eta))
                    : g.members.every((m) => m.arrivedAt !== null || m.missing)
                        ? words.waitingWords
                        : words.almostThere;
    const byId = new Map(g.members.map((m) => [m.animalId, m]));
    const host = g.members.find((m) => m.host);
    const watch = () => {
        const scene = arkTalkNow().stage?.scene();
        if (scene && host) scene.select(host.animalId, true);
        else if (host) window.location.assign(getLocalePath(locale, `/ark?focus=${encodeURIComponent(host.animalId)}`));
    };
    const button = "w-full bg-primary-400 px-4 py-3 text-sm font-bold text-canvas-950 transition-colors hover:bg-primary-300 disabled:opacity-60";
    const quiet = "flex-1 border border-white/15 px-3 py-2.5 text-sm font-semibold text-ink-100 transition-colors hover:text-white";
    const paid = g.creditCost !== null && g.creditCost > 0 ? (g.creditCost === 1 ? words.paidOne : words.paid.replace("{n}", String(g.creditCost))) : null;

    return (
        <div className="flex min-h-0 flex-1 flex-col" data-ark-gathering-live={g.status}>
            <div ref={scroller} onScroll={measure} className="min-h-0 flex-1 overflow-y-auto">
                {/* The order card: where it stands, the track, who comes. */}
                <section className="border-b border-white/10 px-4 py-3" aria-live="polite">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-primary-300">{words.liveLabel}</p>
                    <p className="mt-1 text-[15px] font-semibold leading-snug text-white" data-testid="ark-gathering-live-status">{status}</p>
                    <ol className="mt-2 flex gap-1" aria-hidden="true">
                        {[true, g.members.every((m) => m.arrivedAt !== null || m.missing) || g.circleFrom !== null, over].map((done, i) => (
                            <li key={i} className={`h-1 flex-1 ${done ? "bg-primary-400" : "bg-white/15"}`} />
                        ))}
                    </ol>
                    <ul className="mt-3 space-y-1.5">
                        {g.members.map((m) => (
                            <li key={m.animalId} className="flex items-center gap-3">
                                <Face one={m} />
                                <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-white">{m.host ? `${name}` : m.species}</span>
                                <span className={`shrink-0 text-[12px] ${m.missing ? "text-[#ffb4a6]" : m.arrivedAt !== null ? "text-primary-300" : "text-ink-400"}`}>
                                    {m.missing ? words.hadToLeave : m.arrivedAt !== null ? words.arrived : m.host ? words.yours : words.coming}
                                </span>
                            </li>
                        ))}
                    </ul>
                    {g.declined.length ? (
                        <div className="mt-3">
                            <p className="text-[11px] font-bold uppercase tracking-wide text-ink-400">{words.wontCome}</p>
                            <ul className="mt-1 space-y-1">
                                {g.declined.map((d, i) => (
                                    <li key={i} className="text-[13.5px] leading-snug text-ink-200" data-decline={d.reason}>{arkLiveDeclineText(d, words, now)}</li>
                                ))}
                            </ul>
                        </div>
                    ) : null}
                    {paid ? <p className="mt-2 text-[12px] text-ink-400">{paid}</p> : null}
                </section>

                {/* The talk, line by line at its moment. */}
                {said > 0 ? <AiNoticePassing text={words.aiNotice} /> : null}
                <ol ref={list}>
                    {g.lines.slice(0, said).map((line, index) => {
                        const speaker = byId.get(line.animalId);
                        const lit = at?.index === index;
                        return (
                            <li key={line.n} data-line={index} aria-current={lit ? "true" : undefined} className={`flex gap-3 px-4 py-2.5 transition-colors ${lit ? "bg-white/[0.06]" : ""}`}>
                                <Face one={speaker} />
                                <div className="min-w-0 flex-1">
                                    <p className={`text-[11px] font-bold uppercase tracking-wide ${speaker?.host ? "text-primary-300" : "text-[#9fb0ff]"}`}>{speaker?.host ? name : speaker?.species}</p>
                                    <p className="text-[15px] leading-6">
                                        {lit && line.words.length
                                            ? line.words.map((token, w) => <span key={w} className={w === at!.word ? "text-primary-300" : undefined}>{w ? " " : ""}{token.text}</span>)
                                            : line.text}
                                    </p>
                                </div>
                            </li>
                        );
                    })}
                </ol>
            </div>
            <div className="relative">
                {showsLatest && said > 0 ? <ToLatestButton label={words.latestMessages} onClick={toLatest} className="bottom-2 right-4 rtl:left-4 rtl:right-auto" /> : null}
            </div>
            <footer className="space-y-2 border-t border-white/10 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
                <div className="flex gap-2">
                    {host && g.status !== "failed" && !over ? <button type="button" onClick={watch} className={quiet} data-ark-gathering-watch="">{words.watch}</button> : null}
                    <button type="button" onClick={() => setSound((on) => !on)} aria-pressed={sound} className={quiet}>{sound ? words.soundOn : words.soundOff}</button>
                    {over && g.status !== "failed" && g.lines.length ? <button type="button" onClick={() => setReplayFrom(Date.now() - (g.lines[0]?.atMs ?? 0) + 200)} className={quiet}>{words.replay}</button> : null}
                </div>
                {over ? <button type="button" onClick={onAgain} className={button}>{words.again}</button> : null}
            </footer>
        </div>
    );
}
