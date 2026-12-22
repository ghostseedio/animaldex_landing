"use client";

/**
 * Live gatherings on the Ark (lane GATHER-LIVE, owner 2026-12-21): "anybody can watch it ... a live big event in the logs and you can
 * click on it and watch it, all the animals talking with speech bubbles above their heads".
 *
 * - The list (`ark_gatherings_live_v1`, read every `LIST_MS` while the Ark is open) gives what is happening now; each one goes into
 *   the live log once ("Live: a Red Fox, a Barn Owl and a Hedgehog are gathering"), its tap flying the camera to the host.
 * - A gathering that is talking has its timeline read (`ark_gathering_live_timeline_v1`, every `TIMELINE_MS` until it ends: the
 *   server gives a line only when its moment has come). Each frame the line and word of the shared clock go over the speaker's head
 *   (`speechLine`), the same for everyone watching.
 * - Sound: one voice per gathering in this page (`liveVoice`), however many things show it (the scene, the drawer): it plays while
 *   anything that shows it has sound on, the Ark's calls and ambience lowered under it.
 * The animals' walk itself is the live room's (ark-control): every viewer already sees those poses.
 */

import {arkLiveLineAt, arkLiveNames, arkLiveNow, decodeArkLiveGathering, decodeArkLiveList, type ArkLiveGathering} from "@/lib/ark-gathering-live";

export const LIST_MS = 10_000;
export const TIMELINE_MS = 2_500;

type Rpc = (name: string, args: Record<string, unknown>) => Promise<{data: unknown; error: unknown}>;
let rpcPromise: Promise<Rpc | null> | null = null;

/** The browser's RPC (as the signed-in person, or anonymous). */
export function liveRpc(): Promise<Rpc | null> {
    rpcPromise ??= import("@/lib/supabase/client")
        .then(({createSupabaseBrowserClient}) => {
            const supabase = createSupabaseBrowserClient();
            if (!supabase) return null;
            return async (name: string, args: Record<string, unknown>) => {
                const {data, error} = await supabase.rpc(name, args);
                return {data, error};
            };
        })
        .catch(() => null);
    return rpcPromise;
}

export async function readLiveList(island: string | null): Promise<ArkLiveGathering[]> {
    const rpc = await liveRpc();
    if (!rpc) return [];
    try {
        const {data, error} = await rpc("ark_gatherings_live_v1", island ? {p_island: island} : {});
        return error ? [] : decodeArkLiveList(data);
    } catch {
        return [];
    }
}

export async function readLiveTimeline(id: string): Promise<ArkLiveGathering | null> {
    const rpc = await liveRpc();
    if (!rpc) return null;
    try {
        const {data, error} = await rpc("ark_gathering_live_timeline_v1", {p_id: id});
        const row = Array.isArray(data) ? data[0] : data;
        return error || !row || (row as {ok?: unknown}).ok !== true ? null : decodeArkLiveGathering(row);
    } catch {
        return null;
    }
}

// MARK: One voice per gathering in the page

type Voice = {id: string; wants: Set<symbol>; audio: HTMLAudioElement | null; line: number; clips: Map<number, HTMLAudioElement>};
const voices = new Map<string, Voice>();

function voiceOf(id: string): Voice {
    let v = voices.get(id);
    if (!v) {
        v = {id, wants: new Set(), audio: null, line: -1, clips: new Map()};
        voices.set(id, v);
    }
    return v;
}

/** The clip of line n, made once (preloaded as soon as the line is known). */
function clipOf(v: Voice, n: number, url: string): HTMLAudioElement {
    let a = v.clips.get(n);
    if (!a || a.error) {
        a = new Audio(url);
        a.preload = "auto";
        v.clips.set(n, a);
    }
    return a;
}

/**
 * This frame, for one shower of the gathering (`who`): whether it wants sound. The voice plays the line of the shared clock while
 * any shower wants it, from where the clock is in the line (a late joiner hears the rest of it). Answers whether it is speaking.
 */
export function liveVoiceTick(g: ArkLiveGathering, who: symbol, sound: boolean, now: number = Date.now()): boolean {
    const v = voiceOf(g.id);
    if (sound) v.wants.add(who);
    else v.wants.delete(who);
    for (const line of g.lines) if (line.audioUrl && !v.clips.has(line.n)) clipOf(v, line.n, line.audioUrl);
    const at = arkLiveLineAt(g, now);
    const line = at ? g.lines[at.index] : null;
    if (!v.wants.size || !line || !line.audioUrl) {
        if (v.audio && !v.audio.paused) v.audio.pause();
        if (!line) v.line = -1;
        return false;
    }
    if (v.line !== line.n || !v.audio) {
        v.audio?.pause();
        const audio = clipOf(v, line.n, line.audioUrl);
        v.audio = audio;
        v.line = line.n;
        try {
            if (at!.into > 300) audio.currentTime = at!.into / 1000;
        } catch {
            // (Not loaded far enough to seek: it starts from the top.)
        }
        void audio.play().catch(() => {
            // (The browser wants a tap first: the bubbles go on without sound.)
        });
    } else if (v.audio.paused && !v.audio.ended) void v.audio.play().catch(() => {});
    return !v.audio.paused;
}

/** A shower is gone (closed, unmounted): its wish for sound with it. */
export function liveVoiceLeave(id: string, who: symbol): void {
    const v = voices.get(id);
    if (!v) return;
    v.wants.delete(who);
    if (!v.wants.size) v.audio?.pause();
}

// MARK: The Ark page's layer

type SceneLike = {
    speechLine?: (line: {key: string; speakerId: string; text: string; colour: number; word?: number; final?: boolean}) => void;
    endSpeechLines?: (conversation: string) => void;
    setSoundUnderSpeech?: (under: boolean) => void;
    yieldSpeech?: () => void;
};

export type LiveLogLine = {id: string; text: string; hostId: string; hostSpecies: string | null; zone: string | null};

/**
 * The Ark page's live gatherings: the log's lines, the bubbles and the voices. `sound()`: the Ark's sound is on. `say`: a new live
 * gathering for the log (the caller words it). Returns a stop.
 */
export function startLiveGatherings(o: {scene: () => SceneLike | null; island: () => string | null; sound: () => boolean; say: (g: ArkLiveGathering) => void}): () => void {
    const who = Symbol("ark-scene");
    const told = new Set<string>();
    const live = new Map<string, ArkLiveGathering>();
    const shown = new Map<string, {speakerId: string; text: string; colour: number; n: number}>();
    let stopped = false;
    let under = false;

    const list = async () => {
        // (FABLE-UX-PERF: not from a tab nobody is looking at: the read went out six times a minute for every open tab,
        // signed in or not. Back in view, read at once: `seen`.)
        if (document.visibilityState !== "visible") return;
        const rows = await readLiveList(o.island());
        if (stopped) return;
        const now = Date.now();
        for (const g of rows) {
            if (!arkLiveNow(g, now)) continue;
            if (!told.has(g.id)) {
                told.add(g.id);
                o.say(g);
            }
            const had = live.get(g.id);
            // (The list carries no lines: a timeline already read keeps its own.)
            live.set(g.id, had ? {...g, lines: had.lines, skew: had.skew} : g);
        }
    };
    const timelines = async () => {
        const now = Date.now();
        await Promise.all(Array.from(live.values()).filter((g) => g.status === "talking" || (g.status === "walking" && g.circleFrom === null)).map(async (g) => {
            if (g.circleTo !== null && now + g.skew > g.circleTo + 2_000) return;
            const t = await readLiveTimeline(g.id);
            if (t && !stopped) live.set(g.id, t);
        }));
    };
    void list();
    const listTimer = window.setInterval(() => void list(), LIST_MS);
    const seen = () => void list();
    document.addEventListener("visibilitychange", seen);
    const timelineTimer = window.setInterval(() => void timelines(), TIMELINE_MS);

    const frame = window.setInterval(() => {
        const scene = o.scene();
        const now = Date.now();
        let speaking = false;
        for (const g of live.values()) {
            const key = `gathering:${g.id}`;
            const at = arkLiveLineAt(g, now);
            const line = at ? g.lines[at.index] : null;
            const before = shown.get(g.id);
            if (before && (!line || before.n !== line.n)) {
                scene?.speechLine?.({key, ...before, final: true});
                shown.delete(g.id);
            }
            if (line) {
                const colour = Math.max(0, g.members.findIndex((m) => m.animalId === line.animalId));
                const text = line.words.length ? line.words.map((w) => w.text).join(" ") : line.text;
                const next = {speakerId: line.animalId, text, colour, n: line.n};
                shown.set(g.id, next);
                if (!before || before.n !== line.n) scene?.yieldSpeech?.();
                scene?.speechLine?.({key, speakerId: next.speakerId, text, colour, ...(line.words.length ? {word: at!.word} : {})});
            }
            if (liveVoiceTick(g, who, o.sound(), now)) speaking = true;
            if (g.circleTo !== null && now + g.skew > g.circleTo + 60_000) {
                scene?.endSpeechLines?.(key);
                liveVoiceLeave(g.id, who);
                live.delete(g.id);
            }
        }
        if (speaking !== under) {
            under = speaking;
            scene?.setSoundUnderSpeech?.(speaking);
        }
    }, 100);

    return () => {
        stopped = true;
        document.removeEventListener("visibilitychange", seen);
        window.clearInterval(listTimer);
        window.clearInterval(timelineTimer);
        window.clearInterval(frame);
        const scene = o.scene();
        for (const id of live.keys()) {
            scene?.endSpeechLines?.(`gathering:${id}`);
            liveVoiceLeave(id, who);
        }
        if (under) scene?.setSoundUnderSpeech?.(false);
    };
}

/** The Ark page's layer, its log line worded here (so the page's own first JavaScript carries none of this). */
export function startArkPageGatherings(o: {
    scene: () => SceneLike | null;
    sound: () => boolean;
    words: () => Partial<{logLine: string; and: string}> | undefined;
    say: (line: {id: string; text: string; name: string; hostId: string; hostSpecies: string | null; zone: string | null}) => void;
}): () => void {
    return startLiveGatherings({
        scene: o.scene,
        island: () => null,
        sound: o.sound,
        say: (g) => {
            const host = g.members.find((m) => m.host) ?? g.members[0];
            if (!host) return;
            const w = o.words();
            const text = (w?.logLine ?? "Live · {names} are gathering to talk").replace("{names}", arkLiveNames(g, w?.and ?? "and"));
            o.say({id: g.id, text, name: host.species, hostId: host.animalId, hostSpecies: host.speciesProfileId, zone: g.zone});
        }
    });
}

/** Read one gathering again by id (the drawer's follow-along), decoded. */
export {decodeArkLiveGathering};
