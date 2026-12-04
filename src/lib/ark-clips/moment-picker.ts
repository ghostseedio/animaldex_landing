import {planArkEventReplay, type ArkEventReplay} from "@/ark-scene/replay/event-replay";
import {displayLength} from "@/ark-scene/sizes";
import type {ArkSnapshot} from "@/ark-scene/types";
import {arkEventRows} from "@/lib/ark-life";

/**
 * Ark moments (GROWTH lane, item 1): the day's best moments of the live Ark's record, ranked for short videos. Pure.
 *
 * A moment is one row of the public event log (`/api/ark/events`) that the recorder can film at its own time
 * (`ark-scene/replay`: the record decides, nothing ahead of now). This file only ranks: what a person scrolling past
 * would stop for. A hunt with a chase above a birth above a courtship; big animals above specks; golden hour above
 * noon above night; a species with few aboard above a common one. Then a mix: no species twice, at most two of a type.
 *
 * Words on screen and in captions name species only (`replay/README.md` rule 4): nothing here reads `bringers`.
 */

/** The moment types the hook lab learns between (`experiment.moment`). */
export const ARK_MOMENT_TYPES = ["hunt", "escape", "birth", "hatch", "courtship", "extinction", "forage", "death"] as const;
export type ArkMomentType = (typeof ARK_MOMENT_TYPES)[number];

export function isArkMomentType(value: unknown): value is ArkMomentType {
    return typeof value === "string" && (ARK_MOMENT_TYPES as readonly string[]).includes(value);
}

/** What each type is worth before the animals and the light. */
const BASE: Record<ArkMomentType, number> = {hunt: 50, escape: 42, extinction: 36, birth: 32, hatch: 26, courtship: 20, forage: 12, death: 6};

/** The light of the island's hour (UTC: `ark-scene/index.ts` ISLAND_OFFSET_HOURS = 0): sunrise 6:00, sunset 18:00. */
export type ArkMomentLight = "golden" | "day" | "dusk" | "night";

export function arkMomentLight(ms: number): ArkMomentLight {
    const hour = (((ms / 3_600_000) % 24) + 24) % 24;
    // Golden hour: the sun under ~15° (an hour each side of the horizon, as the scene's sun curve has it).
    if ((hour >= 5.75 && hour < 7.25) || (hour >= 16.75 && hour < 18.25)) return "golden";
    if (hour >= 7.25 && hour < 16.75) return "day";
    if ((hour >= 5.25 && hour < 5.75) || (hour >= 18.25 && hour < 18.9)) return "dusk";
    return "night";
}

const LIGHT_POINTS: Record<ArkMomentLight, number> = {golden: 12, day: 4, dusk: 0, night: -16};

export type ArkMomentCandidate = {
    eventId: string;
    type: ArkMomentType;
    at: string;
    /** The species the moment is about (the hunter, the mother, the pair). */
    species: string;
    /** A hunt or an escape: the other species. */
    other: string | null;
    /** The biggest of the cast, metres (true scale, `ark-scene/sizes.ts`). */
    lengthM: number;
    light: ArkMomentLight;
    /** Of the subject's species, how many live aboard now. */
    aboard: number;
    /** A recorded chase (the server's encounter step). */
    chase: boolean;
    score: number;
    /** The score, line by line: why this one. */
    why: string[];
};

type Row = Record<string, unknown>;
const rowOf = (value: unknown): Row | null => (value && typeof value === "object" && !Array.isArray(value) ? value as Row : null);

function typeOf(replay: ArkEventReplay, row: Row): ArkMomentType | null {
    switch (replay.kind) {
        case "meal": return "hunt";
        case "escaped": return "escape";
        case "mated": return "courtship";
        case "extinct": return "extinction";
        case "death": return "death";
        case "birth": return row.from_egg === true ? "hatch" : "birth";
        default: return null;
    }
}

function lengthOf(modelSlug: string): number {
    try {
        const length = displayLength(modelSlug);
        return Number.isFinite(length) && length > 0 ? length : 0.1;
    } catch {
        return 0.1;
    }
}

/** Points for size: 5 cm nothing, 50 cm +12, 5 m +24; a speck under 3 cm loses (it reads as nothing on a phone). */
function sizePoints(length: number): number {
    if (length < 0.03) return -22;
    return Math.max(0, Math.min(26, 12 * Math.log10(length / 0.05)));
}

function rarityPoints(aboard: number): number {
    if (aboard <= 2) return 10;
    if (aboard <= 5) return 5;
    return 0;
}

/**
 * Every filmable moment of the log in `[since, now]`, scored, best first. `raw`: the event log as the server answers
 * it (it must reach back past `since` for a hunt's or a birth's own records); `snapshot`: the Ark's read now.
 */
export function scoreArkMoments(raw: unknown, snapshot: ArkSnapshot | null, options: {sinceMs: number; now: number}): ArkMomentCandidate[] {
    const bySpecies = new Map<string, number>();
    for (const animal of snapshot?.animals ?? []) bySpecies.set(animal.species_profile_id, (bySpecies.get(animal.species_profile_id) ?? 0) + 1);
    const out: ArkMomentCandidate[] = [];
    const seenLitters = new Set<string>();
    for (const item of arkEventRows(raw)) {
        const row = rowOf(item);
        if (!row) continue;
        const atMs = typeof row.at === "string" ? Date.parse(row.at) : NaN;
        if (!Number.isFinite(atMs) || atMs < options.sinceMs || atMs > options.now) continue;
        // A litter is one act: its first row only.
        if (row.kind === "birth") {
            const litter = `${row.at}|${String(row.species_profile_id ?? "")}`;
            if (seenLitters.has(litter)) continue;
            seenLitters.add(litter);
        }
        let replay: ArkEventReplay;
        try {
            replay = planArkEventReplay(String(row.id), raw, snapshot, {now: options.now});
        } catch {
            continue;
        }
        if (replay.provisional) continue;
        const type = typeOf(replay, row);
        if (!type) continue;
        // A meal of something that is not an animal aboard (eggs, a brood, carrion) is foraging, not a hunt.
        const finalType: ArkMomentType = type === "hunt" && !rowOf(row.other) ? "forage" : type;
        const lengthM = Math.max(...replay.cast.map((member) => lengthOf(member.record.model_slug)), 0.01);
        const light = arkMomentLight(replay.t0 * 1000);
        const subject = replay.cast[0]?.record ?? null;
        const aboard = subject ? bySpecies.get(subject.species_profile_id) ?? 0 : 0;
        const chase = Boolean(rowOf(row.encounter) ?? rowOf(rowOf(row.payload)?.encounter));
        const other = replay.cast.find((member) => member.record.species_profile_id !== subject?.species_profile_id)?.record.name ?? null;
        const why: string[] = [`${finalType} ${BASE[finalType]}`];
        let score = BASE[finalType];
        const size = sizePoints(lengthM);
        score += size;
        why.push(`size ${lengthM.toFixed(2)} m ${size >= 0 ? "+" : ""}${size.toFixed(1)}`);
        score += LIGHT_POINTS[light];
        why.push(`${light} ${LIGHT_POINTS[light] >= 0 ? "+" : ""}${LIGHT_POINTS[light]}`);
        const rare = rarityPoints(aboard);
        if (rare) {
            score += rare;
            why.push(`${aboard} aboard +${rare}`);
        }
        if (chase && (finalType === "hunt" || finalType === "escape")) {
            score += 8;
            why.push("chase +8");
        }
        // A stand-in (an animal gone since) is drawn from its record: fine, but a live one is likelier to act cleanly.
        if (replay.cast.some((member) => !member.aboard) && finalType !== "hunt" && finalType !== "extinction") {
            score -= 4;
            why.push("stand-in -4");
        }
        out.push({eventId: replay.eventId, type: finalType, at: replay.at, species: replay.species.name || subject?.name || "", other: finalType === "hunt" || finalType === "escape" ? other : null, lengthM, light, aboard, chase, score: Math.round(score * 10) / 10, why});
    }
    return out.sort((a, b) => b.score - a.score || Date.parse(b.at) - Date.parse(a.at));
}

/** The day's picks: best first, no species twice, at most `perType` of a type (default 2). */
export function pickArkMoments(candidates: readonly ArkMomentCandidate[], count: number, options: {perType?: number; minScore?: number} = {}): ArkMomentCandidate[] {
    const perType = options.perType ?? 2;
    const minScore = options.minScore ?? 30;
    const picked: ArkMomentCandidate[] = [];
    const species = new Set<string>();
    const types = new Map<ArkMomentType, number>();
    for (const candidate of candidates) {
        if (picked.length >= count) break;
        if (candidate.score < minScore) break;
        const key = candidate.species.toLowerCase();
        if (species.has(key) || (candidate.other && species.has(candidate.other.toLowerCase()))) continue;
        if ((types.get(candidate.type) ?? 0) >= perType) continue;
        picked.push(candidate);
        species.add(key);
        if (candidate.other) species.add(candidate.other.toLowerCase());
        types.set(candidate.type, (types.get(candidate.type) ?? 0) + 1);
    }
    return picked;
}
