/**
 * Live gatherings (lane GATHER-LIVE, owner 2026-12-21): a gathering that really happens on the Ark. Pure.
 *
 * - The start's answer (AnimalDex `_shared/ark-gathering/turn.ts`, `live: true`): who comes, who will not and why, when they will all
 *   be there, what it cost.
 * - The timeline everyone reads (`ark_gathering_live_timeline_v1`, anon): the circle's times and the lines whose moment has come, each
 *   at `at_ms` from the circle's start, with its clip and word times. Every viewer works out the same line and word from the clock.
 * - The live list (`ark_gatherings_live_v1`): what is happening now and today, for the Ark's log and its bubbles.
 * No user id, no capture id, no name anywhere in them.
 */

export type ArkLiveDeclineReason =
    | "asleep" | "dormant" | "unwell" | "kept" | "steered" | "busy" | "too_far" | "across_water" | "on_land"
    | "hunter_in_circle" | "would_hunt" | "feared" | "rival" | "hungry" | "danger_near" | "not_now";

export const ARK_LIVE_DECLINE_REASONS: readonly ArkLiveDeclineReason[] = [
    "asleep", "dormant", "unwell", "kept", "steered", "busy", "too_far", "across_water", "on_land",
    "hunter_in_circle", "would_hunt", "feared", "rival", "hungry", "danger_near", "not_now"
];

export type ArkLiveMember = {animalId: string; speciesProfileId: string | null; species: string; modelSlug: string | null; host: boolean; arrivedAt: number | null; missing: string | null};
export type ArkLiveDecline = {species: string; speciesProfileId: string | null; reason: ArkLiveDeclineReason; otherSpecies: string | null; wakesAt: number | null; message: string | null};
export type ArkLiveWord = {text: string; start: number; end: number};
export type ArkLiveLine = {n: number; animalId: string; text: string; atMs: number; ms: number | null; words: ArkLiveWord[]; audioUrl: string | null};
export type ArkLiveStatus = "walking" | "talking" | "done" | "failed";

export type ArkLiveGathering = {
    id: string;
    status: ArkLiveStatus;
    island: string | null;
    zone: string | null;
    meet: {x: number; z: number} | null;
    createdAt: number;
    allThereAt: number | null;
    circleFrom: number | null;
    circleTo: number | null;
    members: ArkLiveMember[];
    declined: ArkLiveDecline[];
    lines: ArkLiveLine[];
    yours: boolean;
    creditCost: number | null;
    gapMs: number;
    /** The server's clock when it answered (epoch ms), against the reader's: `skew` = server − reader. */
    skew: number;
};

const rec = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function members(v: unknown): ArkLiveMember[] {
    return (Array.isArray(v) ? v : []).flatMap((raw) => {
        const m = rec(raw);
        const id = str(m?.animal_id);
        if (!m || !id || !UUID.test(id)) return [];
        return [{
            animalId: id,
            speciesProfileId: str(m.species_profile_id),
            species: str(m.species) ?? str(m.species_name) ?? "",
            modelSlug: str(m.model_slug),
            host: m.host === true || m.is_you === true,
            arrivedAt: num(m.arrived_at),
            missing: str(m.missing)
        }];
    });
}

function declines(v: unknown): ArkLiveDecline[] {
    return (Array.isArray(v) ? v : []).flatMap((raw) => {
        const d = rec(raw);
        const reason = str(d?.reason) as ArkLiveDeclineReason | null;
        if (!d || !reason || !ARK_LIVE_DECLINE_REASONS.includes(reason)) return [];
        return [{species: str(d.species) ?? str(d.species_name) ?? "", speciesProfileId: str(d.species_profile_id), reason, otherSpecies: str(d.other_species), wakesAt: num(d.wakes_at), message: str(d.message)}];
    });
}

function lines(v: unknown): ArkLiveLine[] {
    return (Array.isArray(v) ? v : []).flatMap((raw) => {
        const l = rec(raw);
        const n = num(l?.n), at = num(l?.at_ms), id = str(l?.animal_id);
        if (!l || n === null || at === null || !id || !str(l.text)) return [];
        const words = (Array.isArray(l.words) ? l.words : []).flatMap((w) => {
            const x = rec(w);
            const text = str(x?.text), start = num(x?.start), end = num(x?.end);
            return text && start !== null && end !== null ? [{text, start, end}] : [];
        });
        const url = str(l.audio_url);
        return [{n, animalId: id, text: String(l.text), atMs: at, ms: num(l.ms), words, audioUrl: url && /^https:\/\//.test(url) ? url : null}];
    }).sort((a, b) => a.n - b.n);
}

/** One gathering as the list or the timeline answers it (null: not one). `readerNow`: the reader's clock as it arrived. */
export function decodeArkLiveGathering(raw: unknown, readerNow: number = Date.now()): ArkLiveGathering | null {
    const g = rec(raw);
    const id = str(g?.id);
    if (!g || !id || !UUID.test(id)) return null;
    const status = str(g.status);
    const meet = rec(g.meet);
    const mx = num(meet?.x), mz = num(meet?.z);
    const serverNow = num(g.now);
    return {
        id,
        status: status === "talking" || status === "done" || status === "failed" ? status : "walking",
        island: str(g.island),
        zone: str(g.zone),
        meet: mx !== null && mz !== null ? {x: mx, z: mz} : null,
        createdAt: num(g.created_at) ?? 0,
        allThereAt: num(g.all_there_at),
        circleFrom: num(g.circle_from),
        circleTo: num(g.circle_to),
        members: members(g.members),
        declined: declines(g.declined),
        lines: lines(g.lines),
        yours: g.yours === true,
        creditCost: num(g.credit_cost),
        gapMs: num(g.gap_ms) ?? 250,
        skew: serverNow !== null ? serverNow - readerNow : 0
    };
}

export function decodeArkLiveList(raw: unknown, readerNow: number = Date.now()): ArkLiveGathering[] {
    return (Array.isArray(raw) ? raw : []).map((one) => decodeArkLiveGathering(one, readerNow)).filter((one): one is ArkLiveGathering => one !== null);
}

/** The start's answer (`{ok, live: true, gathering}`), as a gathering on its way (null: not that answer). */
export function decodeArkLiveStart(body: unknown): ArkLiveGathering | null {
    const b = rec(body);
    const g = rec(b?.gathering);
    if (!b || b.live !== true || !g) return null;
    const you = rec(g.you);
    const host = you ? [{...you, is_you: true}] : [];
    return decodeArkLiveGathering({
        id: g.id,
        status: "walking",
        meet: g.meet,
        all_there_at: g.all_there_at,
        members: [...host, ...(Array.isArray(g.companions) ? g.companions : [])],
        declined: g.declined,
        yours: true,
        credit_cost: g.credit_cost,
        created_at: Date.now()
    });
}

/** What is being said at a moment (the reader's clock): the line, the word lit (-1 between words), or nothing. */
export function arkLiveLineAt(g: Pick<ArkLiveGathering, "circleFrom" | "lines" | "skew">, readerNow: number): {index: number; word: number; into: number} | null {
    if (g.circleFrom === null) return null;
    const t = readerNow + g.skew - g.circleFrom;
    for (let i = g.lines.length - 1; i >= 0; i--) {
        const line = g.lines[i];
        if (t < line.atMs) continue;
        const into = t - line.atMs;
        const length = line.ms ?? Math.max(1200, line.text.split(/\s+/).length * 380);
        if (into > length) return null;
        const s = into / 1000;
        let word = -1;
        for (let w = 0; w < line.words.length; w++) if (s >= line.words[w].start && s <= line.words[w].end + 0.05) word = w;
        return {index: i, word, into};
    }
    return null;
}

/** The lines already said by a moment (the drawer lists them as they come, never ahead of their voice). */
export function arkLiveSaid(g: Pick<ArkLiveGathering, "circleFrom" | "lines" | "skew">, readerNow: number): number {
    if (g.circleFrom === null) return 0;
    const t = readerNow + g.skew - g.circleFrom;
    return g.lines.filter((line) => t >= line.atMs).length;
}

/** Minutes until all are there (at least 1), or null once they are. */
export function arkLiveEtaMinutes(g: Pick<ArkLiveGathering, "allThereAt" | "skew" | "status" | "circleFrom">, readerNow: number): number | null {
    if (g.status !== "walking" || g.allThereAt === null) return null;
    const left = g.allThereAt - (readerNow + g.skew);
    return left <= 15_000 ? null : Math.max(1, Math.ceil(left / 60_000));
}

/** "about 3 h" / "about 40 min" from a waking time (the words' templates: `{n}`). */
export function arkLiveWakeIn(wakesAt: number, readerNow: number, words: {wakeMin: string; wakeHours: string}): string {
    const minutes = Math.max(1, Math.round((wakesAt - readerNow) / 60_000));
    return minutes < 60 ? words.wakeMin.replace("{n}", String(minutes)) : words.wakeHours.replace("{n}", String(Math.round(minutes / 60)));
}

/** A decline in the reader's words: the reason's template with the names and the waking time. */
export function arkLiveDeclineText(d: ArkLiveDecline, words: Record<string, string>, readerNow: number): string {
    const template = words[`decline_${d.reason}`];
    if (!template) return d.message ?? "";
    const wake = d.wakesAt ? arkLiveWakeIn(d.wakesAt, readerNow, {wakeMin: words.wakeMin ?? "about {n} min", wakeHours: words.wakeHours ?? "about {n} h"}) : "";
    const out = template.replace("{species}", d.species).replace("{other}", d.otherSpecies ?? "").replace("{wake}", wake);
    return d.reason === "asleep" && !d.wakesAt ? (words.decline_asleep_plain ?? out).replace("{species}", d.species) : out;
}

/** The live log's line: the members named ("a Red Fox, a Barn Owl and a Hedgehog"). */
export function arkLiveNames(g: Pick<ArkLiveGathering, "members">, and: string): string {
    const names = g.members.filter((m) => !m.missing).map((m) => m.species).filter(Boolean);
    if (names.length <= 1) return names.join("");
    return `${names.slice(0, -1).join(", ")} ${and} ${names[names.length - 1]}`;
}

/** Live now: walking or talking, or ended less than a minute ago (the log keeps the line a moment). */
export function arkLiveNow(g: Pick<ArkLiveGathering, "status" | "circleTo" | "skew">, readerNow: number): boolean {
    if (g.status === "walking") return true;
    if (g.status !== "talking" && g.status !== "done") return false;
    return g.circleTo === null || readerNow + g.skew < g.circleTo + 60_000;
}
