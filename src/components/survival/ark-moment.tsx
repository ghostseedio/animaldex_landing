"use client";

import React, {useEffect, useRef, useState} from "react";
import {decodeArkSnapshot} from "@/ark-scene/snapshot";
import {getSpeciesArtworkUrl} from "@/lib/species-artwork";
import {survivalReplayEventId} from "@/lib/survival-replay";

const DAY = 86_400_000;

/** The recorded event as the Ark's replay card (`ark-scene/replay/text.ts`, as Ark Lite shows a replay). */
export default function ArkMoment({eventId, at, language, dir}: {eventId: string; at: string | null; language: string; dir: "ltr" | "rtl"}) {
    const mount = useRef<HTMLDivElement | null>(null);
    const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
    useEffect(() => {
        const host = mount.current;
        if (!host) return;
        let off = false;
        const json = (url: string) => fetch(url, {cache: "no-store"}).then((response) => (response.ok ? response.json() : null));
        const load = async () => {
            const [{planArkEventReplay}, {arkReplayText, renderArkReplayCard}, {readArkEventLog}] = await Promise.all([
                import("@/ark-scene/replay/event-replay"), import("@/ark-scene/replay/text"), import("@/ark-scene/replay/event-log")
            ]);
            const when = at ? Date.parse(at) : NaN;
            const wanted = (rows: ReadonlyArray<{id?: unknown}>) => rows.some((row) => String(row.id) === eventId);
            const [voyage, words, log] = await Promise.all([
                json("/api/ark/voyage"),
                json(`/api/ark/words?lang=${encodeURIComponent(language)}`).catch(() => null),
                // From just before it happened; with no time, from a day ago on to the event.
                readArkEventLog("", {sinceMs: Number.isFinite(when) ? when - 10 * 60_000 : Date.now() - DAY, maxReads: Number.isFinite(when) ? 3 : 60, stopAt: wanted})
            ]);
            if (off) return;
            const rows = log.events as unknown[];
            const plan = planArkEventReplay(survivalReplayEventId(rows, eventId), rows, decodeArkSnapshot((voyage as {snapshot?: unknown} | null)?.snapshot), {now: Date.now()});
            host.replaceChildren();
            renderArkReplayCard(host, plan, arkReplayText(plan, (words as {ark?: never} | null)?.ark ?? null, language), getSpeciesArtworkUrl);
            setState("ready");
        };
        load().catch((error) => {
            console.warn("[survival] the moment could not be shown", error);
            if (!off) setState("failed");
        });
        return () => {
            off = true;
        };
    }, [eventId, at, language]);
    return (
        <div dir={dir} lang={language} data-testid="ark-moment" data-state={state} className="fixed inset-0 z-[90] flex flex-col overflow-y-auto bg-[#0b1422] p-4 text-white">
            <div ref={mount} className="m-auto w-full max-w-md" />
            {state === "loading" ? <span role="status" aria-label="Loading" className="m-auto h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-primary-400" /> : null}
            {state === "failed" ? <p className="m-auto text-center text-sm text-white/70">{language === "id" ? "Momen ini tidak lagi tersedia." : "This moment can't be shown any more."}</p> : null}
        </div>
    );
}
