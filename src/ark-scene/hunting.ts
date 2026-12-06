/**
 * Encounter hunting in the scene (AnimalDex docs/ark/encounter-hunting.md): a due predator walks its forays.
 *
 * Under `hunting = 'encounter'` the server hunts on 15-Ark-minute steps (step k is Ark day k / 96): a predator whose
 * next hunt (`hunt_from_ark_day`, `voyage_hunting_v1`) has come and that is awake is at `forayAt(home, id, k)` at step
 * k, and eats a prey it finds within its detection range there. The scene draws exactly that, from the same shared
 * position module (`positions/positions.ts`): between steps k and k + 1 the hunter walks (flies, swims) from one
 * waypoint to the next, facing its way. At a step where it starts or stops hunting it walks from where its schedule
 * has it to its first waypoint (or back), over that one step, so it never jumps. Everything is a function of the
 * time, its id and what the server sent: the same for every viewer. With no hunting read (the pool, development's
 * fixtures, the visual CI) this layer is off and every animal is exactly as before.
 *
 * Its home here is the module's (the server's) spot for its slot; `spaceHomes` keeps a resting predator's home a safe
 * distance from its prey as before, and applies only while it is not hunting.
 *
 * Hunt geometry (AnimalDex decision 500; the read's `hunt_geometry`): the waypoints follow its way of hunting
 * (`positions.ts` huntForayAt, by its look in `hunt-geometry.json`): a searcher's loop leans towards where its prey lives,
 * an ambusher keeps to one spot. Where each works (its lean) is the engine's, sent with the read a day before it is used,
 * so this draws exactly the server's waypoints. Nothing here finds or catches anything.
 */
import {ARK_DAY_MS, GEO_AMBUSH, GEO_LURE, STEPS_PER_ARK_DAY, awakeAt, decodeAtlas, forayAt, homeOf, huntForayAt, huntGeometryOf, leanAt, mediumAt, stepIndex, type Atlas, type Home, type HuntGeometryTable} from "@/ark-scene/positions/positions";
import geometryTable from "@/ark-scene/positions/hunt-geometry.json";
import type {ArkDoing, TripPose} from "@/ark-scene/behaviour-schedule";
import type {ArkAnimal} from "@/ark-scene/types";
import {arkSleepOf} from "@/ark-scene/sleep-hours";
import type {ArkHunting} from "@/lib/ark-hunting";
import pin from "@/ark-scene/positions/PIN.json";
import {searchLeg, searchStyleOf, type SearchStyle} from "@/ark-scene/hunt-search";
import {airSearchAt, airSearchOf, type AirSearch} from "@/ark-scene/hunt-flight";
import {huntActOf} from "@/ark-scene/hunt-acts";
import {easedFloorAt} from "@/ark-scene/air-clear";
import {ARK_STALK_CUE, arkStalkCouldCue, arkStalkCue, type ArkHuntOdds, type ArkHuntWindow} from "@/lib/ark-eat-soon";

export type HuntPose = TripPose & {doing: ArkDoing};

/**
 * The atlas (1.6 MB) as a static file (`scripts/build-ark-bundle.mjs` copies it to public/ark/), read only when the
 * Ark hunts by encounter: never in the scene's bundle. Versioned by its pinned hash, so a new atlas is never a stale one.
 */
export const POSITIONS_ATLAS_URL = `/ark/positions-atlas.json?v=${pin.sha256["atlas.json"].slice(0, 12)}`;

let atlasLoad: Promise<Atlas> | null = null;

export function loadPositionsAtlas(url = POSITIONS_ATLAS_URL): Promise<Atlas> {
    atlasLoad ??= fetch(url)
        .then((response) => (response.ok ? response.json() : Promise.reject(new Error(`atlas ${response.status}`))))
        .then((raw) => decodeAtlas(raw))
        .catch((error) => {
            // (Asked again at the next hunting read.)
            atlasLoad = null;
            throw error;
        });
    return atlasLoad;
}

type State = {startedAtMs: number; from: Map<string, number>; odds: Map<string, ArkHuntOdds>; atlas: Atlas; geometry: boolean; leans: Map<string, Array<Array<number | null>>>};

const GEOMETRY = geometryTable as unknown as HuntGeometryTable;

/**
 * How far ahead (Ark days) "hunts again in about X" looks for its first awake step on or after its next hunt: 16 Ark days
 * is about 14.7 real hours, past the longest night (the island's sun follows the real clock; an Ark day is 55 minutes).
 */
const WINDOW_AHEAD_DAYS = 16;
type Leg = {k: number; a: {x: number; z: number}; b: {x: number; z: number}; on0: boolean; on1: boolean};

const ease = (u: number) => u * u * (3 - 2 * u);
/** Share of a step an ambusher's shift to its next spot takes (a slow creep, then still). */
const CREEP_SHARE = 0.35;
/** Hunt geometry's sit-and-wait classes (`positions.ts` GEO_AMBUSH, GEO_LURE), by look. */
const isAmbushClass = (slug: string) => {
    const geo = huntGeometryOf(GEOMETRY, slug);
    return geo === GEO_AMBUSH || geo === GEO_LURE;
};
function hashUnit(key: string): number {
    let h = 2166136261;
    for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
    return ((h >>> 0) % 100000) / 100000;
}
const smooth = (u: number) => ease(Math.min(Math.max(u, 0), 1));

/** MEAL-SIZE INTERVALS: a predator this many Ark days or more from its next hunt is sated (an Ark day is about 55 real minutes). */
export const SATED_MIN_ARK_DAYS = 1;
/** Real seconds one step lasts (15 Ark minutes). */
const STEP_SECONDS = ARK_DAY_MS / STEPS_PER_ARK_DAY / 1000;
/** The ways of searching done on foot (`hunt-search.ts`): a flyer that searches so is on the ground, not in the air. */
const FOOT_STYLES: ReadonlySet<SearchStyle> = new Set<SearchStyle>(["creep", "watch", "wade", "glean"]);
/** The deepest water a flyer searching on foot stands in, as a share of its length (a heron's legs). */
const WADE_SHARE = 0.3;
/** Share of a leg (or a flight) it takes to climb off its feet or come down onto them. */
const LIFT_SHARE = 0.15;
/** A way into or out of a hunt shorter than this (m), ground to ground, is walked. */
const WALK_MOST = 6;
/** The shortest flight into or out of a hunt (s): never a zero-length one. */
const MIN_FLIGHT_SECONDS = 0.25;

export class HuntingLayer {
    private state: State | null = null;
    private homes = new Map<string, Home | null>();
    private legs = new Map<string, Leg>();
    /** EATSOON: the last due window worked out, per animal, by the step it was worked out at (the selected few only). */
    private windows = new Map<string, {k: number; window: ArkHuntWindow}>();
    /** A flyer's search on the wing, by animal (`hunt-flight.ts`). */
    private airs = new Map<string, {key: string; air: AirSearch}>();

    /** On while the server hunts by encounter and the atlas is in. */
    get active(): boolean {
        return this.state !== null;
    }

    /** The hunting read (or null: off). `startedAtMs` falls back to the snapshot's voyage start. */
    set(hunting: ArkHunting | null, atlas: Atlas | null, fallbackStartMs: number | null): void {
        const start = hunting?.startedAtMs ?? fallbackStartMs;
        this.waitYaws.clear();
        if (!hunting || hunting.hunting !== "encounter" || !atlas || start === null || !Number.isFinite(start)) {
            this.state = null;
            this.legs.clear();
            this.windows.clear();
            return;
        }
        if (this.state && this.state.atlas !== atlas) this.homes.clear();
        this.state = {startedAtMs: start, from: hunting.predators, odds: hunting.odds ?? new Map(), atlas, geometry: hunting.geometry === true, leans: hunting.leans ?? new Map()};
        this.windows.clear();
        this.legs.clear();
    }

    /** Animals whose home is worked out again (a new snapshot moved its slot). */
    forget(id: string): void {
        this.homes.delete(id);
        this.windows.delete(id);
        this.legs.delete(id);
        this.airs.delete(id);
    }

    private home(animal: ArkAnimal): Home | null {
        const st = this.state!;
        let h = this.homes.get(animal.id);
        if (h !== undefined) return h;
        // (Islands mode: the atlas is the wild island's; a town animal has no home in it, so it never walks a foray across
        // the strait. The server sends it no next hunt either: the pool feeds it.)
        h = typeof animal.slot === "number" && animal.species_profile_id && animal.island !== "town"
            ? homeOf(st.atlas, {island: animal.island ?? "wild", zone: animal.zone, slug: animal.model_slug, speciesId: animal.species_profile_id, slot: animal.slot, rank: animal.slot_rank ?? 0})
            : null;
        this.homes.set(animal.id, h);
        return h;
    }

    /** Where the server has it at step k: today's foray, or under hunt geometry its way of hunting's, from its lean. */
    private waypoint(animal: ArkAnimal, home: Home, k: number): {x: number; z: number} {
        const st = this.state!;
        if (!st.geometry) return forayAt(st.atlas, home, animal.id, k);
        const geo = huntGeometryOf(GEOMETRY, home.slug);
        return geo ? huntForayAt(st.atlas, home, animal.id, k, null, geo, leanAt(st.leans.get(animal.id), k)) : forayAt(st.atlas, home, animal.id, k);
    }

    /** Is it hunting at step k: its next hunt has come and it is awake (the module's sleep, its stored activity first). */
    private on(animal: ArkAnimal, home: Home, from: number, k: number): boolean {
        const day = k / STEPS_PER_ARK_DAY;
        // (One active at any hour sleeps its own bouts, as the server's awake time has it: `sleep-hours.ts`.)
        return day >= from && awakeAt(animal.activity ?? home.sheet.activity ?? null, this.state!.startedAtMs, day, 0, arkSleepOf(animal));
    }

    /** True when this animal is walking its forays now (the tap card, the audit). */
    hunting(animal: ArkAnimal, epochSeconds: number): boolean {
        const st = this.state;
        const from = st?.from.get(animal.id);
        if (!st || from === undefined) return false;
        const home = this.home(animal);
        if (!home) return false;
        const k = stepIndex((epochSeconds * 1000 - st.startedAtMs) / ARK_DAY_MS);
        return this.on(animal, home, from, k) || this.on(animal, home, from, k + 1);
    }

    /** When its forays began (epoch s; the newest hunt under way is the marker's), or null when it is not hunting now. */
    since(animal: ArkAnimal, epochSeconds: number): number | null {
        const st = this.state;
        const from = st?.from.get(animal.id);
        if (!st || from === undefined) return null;
        const home = this.home(animal);
        if (!home) return null;
        let k = stepIndex((epochSeconds * 1000 - st.startedAtMs) / ARK_DAY_MS);
        if (!this.on(animal, home, from, k)) return null;
        // Back to its first step on (a day at most).
        for (let n = 0; n < STEPS_PER_ARK_DAY && this.on(animal, home, from, k - 1); n++) k--;
        return (st.startedAtMs + (k / STEPS_PER_ARK_DAY) * ARK_DAY_MS) / 1000;
    }

    /**
     * EATSOON: a hunter's due window (`ark-eat-soon.ts`): its awake steps in the next Ark day on or after its next hunt
     * (the server's), and the first such step within a few Ark days. Null when the read names no next hunt for it (not a
     * hunter, the pool, a town animal). At most 16 x 96 `awakeAt` reads (a few hundred microseconds), once per step (15 Ark minutes, about 35 real
     * seconds) per animal asked: the card's selected animal, and the stalking cue's few hunters (`stalkers`).
     */
    window(animal: ArkAnimal, epochSeconds: number): ArkHuntWindow | null {
        const st = this.state;
        const from = st?.from.get(animal.id);
        if (!st || from === undefined) return null;
        const home = this.home(animal);
        if (!home) return null;
        const k = stepIndex((epochSeconds * 1000 - st.startedAtMs) / ARK_DAY_MS);
        const known = this.windows.get(animal.id);
        if (known && known.k === k) return known.window;
        let steps = 0;
        let first: number | null = null;
        for (let j = k + 1; j <= k + WINDOW_AHEAD_DAYS * STEPS_PER_ARK_DAY; j++) {
            if (j > k + STEPS_PER_ARK_DAY && first !== null) break;
            if (j / STEPS_PER_ARK_DAY < from) {
                j = Math.max(j, Math.ceil(from * STEPS_PER_ARK_DAY) - 1);
                continue;
            }
            if (!this.on(animal, home, from, j)) continue;
            if (first === null) first = (st.startedAtMs + (j / STEPS_PER_ARK_DAY) * ARK_DAY_MS) / 1000;
            if (j <= k + STEPS_PER_ARK_DAY) steps++;
        }
        const window = {steps, firstAt: first};
        this.windows.set(animal.id, {k, window});
        if (this.windows.size > 64) this.windows.delete(this.windows.keys().next().value as string);
        return window;
    }

    /** EATSOON: the engine's find share and catch chance for a hunter, when the read sends them. */
    odds(id: string): ArkHuntOdds | null {
        return this.state?.odds.get(id) ?? null;
    }

    /**
     * The stalking cue (`ark-eat-soon.ts` arkStalkCue): the hunters out on their forays now whose chance of a catch in the
     * next Ark day is high, by id, with that chance. Only the read's hunters with the engine's two numbers are looked
     * at, and only those whose numbers could reach the cue get a window (cached per step): the scene asks every few seconds.
     */
    stalkers(animalOf: (id: string) => ArkAnimal | null, epochSeconds: number, least = ARK_STALK_CUE): Map<string, number> {
        const out = new Map<string, number>();
        const st = this.state;
        if (!st) return out;
        for (const [id, odds] of Array.from(st.odds)) {
            if (!arkStalkCouldCue(odds, least)) continue;
            const animal = animalOf(id);
            if (!animal) continue;
            const now = this.hunting(animal, epochSeconds);
            const chance = now ? arkStalkCue(odds, this.window(animal, epochSeconds), now, least) : null;
            if (chance !== null) out.set(id, chance);
        }
        return out;
    }

    /**
     * MEAL-SIZE INTERVALS (app DECISIONS 651): sated at `epochSeconds`: the read's next hunt for it (the engine's, which
     * after a large kill is days away) is at least `SATED_MIN_ARK_DAYS` off, so its schedule rests its meal off
     * (`sd-rhythm.ts` ARK_SATED_SHIFT). False with no read or no next hunt for it (not a hunter, the pool, the town).
     */
    sated(animal: {id: string}, epochSeconds: number): boolean {
        const st = this.state;
        const from = st?.from.get(animal.id);
        if (!st || from === undefined) return false;
        return from - (epochSeconds * 1000 - st.startedAtMs) / ARK_DAY_MS >= SATED_MIN_ARK_DAYS;
    }

    /** The predators the read names (their ids). */
    predators(): string[] {
        return this.state ? Array.from(this.state.from.keys()) : [];
    }

    /**
     * Its pose now when it hunts (or is on its way into or out of a hunt), else null (its schedule's). `schedule` is its
     * schedule's pose at this moment; `heightAt` the ground's height.
     */
    pose(animal: ArkAnimal, epochSeconds: number, length: number, heightAt: (x: number, z: number) => number, schedule: () => HuntPose): HuntPose | null {
        const st = this.state;
        if (!st) return null;
        const from = st.from.get(animal.id);
        if (from === undefined) return null;
        const home = this.home(animal);
        if (!home) return null;
        const day = (epochSeconds * 1000 - st.startedAtMs) / ARK_DAY_MS;
        const k = stepIndex(day);
        let leg = this.legs.get(animal.id);
        if (!leg || leg.k !== k) {
            leg = {k, a: this.waypoint(animal, home, k), b: this.waypoint(animal, home, k + 1), on0: this.on(animal, home, from, k), on1: this.on(animal, home, from, k + 1)};
            this.legs.set(animal.id, leg);
        }
        if (!leg.on0 && !leg.on1) return null;
        const u = Math.min(Math.max(day * STEPS_PER_ARK_DAY - k, 0), 1);
        const flyer = home.sheet.flies;
        if (flyer) return this.flyerPose(animal, leg, u, length, heightAt, schedule);
        const swimmer = home.sheet.aquatic && !home.sheet.amphibious;
        const at = (p: {x: number; z: number}, toward: {x: number; z: number}): HuntPose => {
            const ground = heightAt(p.x, p.z);
            const dx = toward.x - p.x, dz = toward.z - p.z;
            return {
                x: p.x,
                z: p.z,
                y: swimmer ? Math.min(-0.2, Math.max(ground + 0.6 * length, ground * 0.5)) : ground,
                yaw: Math.atan2(dx, dz),
                moving: dx * dx + dz * dz > 1e-6,
                aloft: false,
                nx: 0,
                ny: 1,
                nz: 0,
                beat: swimmer ? "swim" : "walk",
                doing: swimmer ? "swim" : "stalk"
            };
        };
        // Its species' way of searching (`hunt-search.ts`): the same waypoints, reached on the step, walked in its own way.
        const style = leg.on0 && leg.on1 ? searchStyleOf(animal.model_slug) : null;
        // AMBUSH STRIKE (owner via coordinator 70, 12-05): an ambusher holds still at its spot while it hunts.
        if (leg.on0 && leg.on1 && st.geometry && isAmbushClass(home.slug)) return this.waiting(animal, home, leg, u, at);
        if (leg.on0 && leg.on1) return this.walked(animal, leg, u, length, at, style);
        // Into a hunt (to its first waypoint) or out of one (back to where its schedule has it), over this one step.
        return blendWalk(leg, u, at, schedule());
    }

    /**
     * AMBUSH STRIKE: an ambusher's leg (hunt geometry's `ambush` and `lure` classes: a crocodilian, a frog, a mantis, a
     * snake that lunges, a monitor). Its spot holds for two Ark hours and then shifts about a body length (`positions.ts`
     * huntForayAt): at its spot it lies still, facing where prey comes from (a water ambusher the nearest shore; else the
     * way it came, so it never snaps round); a shift is a slow creep over the first part of the step, then still again.
     * The same waypoints as the server's: only the way between them is drawn so.
     */
    private waiting(animal: ArkAnimal, home: Home, leg: Leg, u: number, at: (p: {x: number; z: number}, toward: {x: number; z: number}) => HuntPose): HuntPose {
        const dx = leg.b.x - leg.a.x, dz = leg.b.z - leg.a.z;
        const d = Math.hypot(dx, dz);
        const creep = d > 0.02;
        const k = creep ? smooth(u / CREEP_SHARE) : 1;
        const p = {x: leg.a.x + dx * k, z: leg.a.z + dz * k};
        const pose = at(p, leg.b);
        pose.yaw = creep ? Math.atan2(dx, dz) : this.waitYaw(animal, home, leg.b);
        if (creep && k > 0.8) {
            // (Settling at the new spot: turning to face where it will wait.)
            const to = this.waitYaw(animal, home, leg.b);
            const turn = Math.atan2(Math.sin(to - pose.yaw), Math.cos(to - pose.yaw));
            pose.yaw += turn * smooth((k - 0.8) / 0.2);
        }
        pose.moving = creep && k < 1;
        pose.beat = pose.moving ? (pose.beat === "swim" ? "swim" : "stalk") : "pause";
        return pose;
    }

    /** Which way an ambusher faces at its spot: a water ambusher the nearest land (where land prey comes to drink), else away from its home's centre (its id's own way at the centre). */
    private waitYaw(animal: ArkAnimal, home: Home, p: {x: number; z: number}): number {
        // (Per frame for every waiting ambusher: kept per spot, which holds two Ark hours.)
        const key = `${animal.id}:${p.x}:${p.z}`;
        const kept = this.waitYaws.get(key);
        if (kept !== undefined) return kept;
        if (this.waitYaws.size > 512) this.waitYaws.clear();
        const yaw = this.facing(animal, home, p);
        this.waitYaws.set(key, yaw);
        return yaw;
    }
    private readonly waitYaws = new Map<string, number>();

    private facing(animal: ArkAnimal, home: Home, p: {x: number; z: number}): number {
        const st = this.state!;
        const sheet = home.sheet;
        if (sheet.aquatic || sheet.amphibious) {
            const reach = Math.max(sheet.len * 2, 2);
            for (let r = 1; r <= 4; r++) {
                for (let i = 0; i < 16; i++) {
                    const a = (i / 16) * Math.PI * 2;
                    if (mediumAt(st.atlas, home.island, p.x + Math.sin(a) * reach * r / 2, p.z + Math.cos(a) * reach * r / 2) === 0) return a;
                }
            }
        }
        const ox = p.x - home.x, oz = p.z - home.z;
        if (ox * ox + oz * oz > 0.09) return Math.atan2(ox, oz);
        return (hashUnit(animal.id) * 2 - 1) * Math.PI;
    }

    /** A leg walked (swum) in its species' way between two waypoints. */
    private walked(animal: ArkAnimal, leg: Leg, u: number, length: number, at: (p: {x: number; z: number}, toward: {x: number; z: number}) => HuntPose, style: SearchStyle | null): HuntPose {
        const k = leg.k;
        const shaped = style ? searchLeg(style, u, `${animal.id}:${k}`, length, false) : null;
        const along = shaped ? shaped.u : u;
        const walk = at({x: leg.a.x + (leg.b.x - leg.a.x) * along, z: leg.a.z + (leg.b.z - leg.a.z) * along}, leg.b);
        if (shaped) {
            const dx = leg.b.x - leg.a.x;
            const dz = leg.b.z - leg.a.z;
            const d = Math.hypot(dx, dz);
            if (d > 1e-3 && shaped.side !== 0) {
                // (To the left of the way it goes.)
                walk.x += (-dz / d) * shaped.side;
                walk.z += (dx / d) * shaped.side;
            }
            walk.moving = shaped.moving && d > 1e-3;
            if (!shaped.moving || shaped.beat !== "walk") walk.beat = shaped.beat;
            // (Its card keeps saying what it said: `doing` is the foray's own.)
        }
        return walk;
    }

    /**
     * A flyer on its forays (`hunt-flight.ts`). One that searches on foot (a heron or an egret wades, a blackbird gleans,
     * an owl or a shrike watches, a cormorant swims) walks the leg on the ground or the shallows, in its species' way, and
     * flies only where it cannot stand (water deeper than it wades): it takes off and lands there, never hangs. One that
     * searches on the wing (a kite, a buzzard, a swallow, a dragonfly, any flyer with no way of its own) loiters between
     * the waypoints at its loiter speed, never under its floor. Into or out of a hunt it keeps its schedule's pose until
     * it must go, then flies straight there at its loiter speed (or walks a short way on the ground).
     */
    private flyerPose(animal: ArkAnimal, leg: Leg, u: number, length: number, heightAt: (x: number, z: number) => number, schedule: () => HuntPose): HuntPose {
        const slug = animal.model_slug;
        const style = searchStyleOf(slug);
        const foot = style !== null && FOOT_STYLES.has(style);
        const surface = !foot && huntActOf(slug) === "dive";
        const onFoot = foot || surface;
        // (Over the town's roofs, towers and chimneys and the walls, trunks and rocks in its way: `air-clear.ts`, the
        // floor the mover's flyers keep to.)
        const airY = (x: number, z: number) => Math.max(Math.max(heightAt(x, z), 0) + 2.5 + 1.5 * length, easedFloorAt(x, z, Math.max(length * 0.5, 0.08)) + 0.3);
        // (Where it can stand: dry ground or water no deeper than about a third of its length; a swimmer anywhere.)
        const stands = (p: {x: number; z: number}) => surface || heightAt(p.x, p.z) >= -WADE_SHARE * length;
        const footY = (x: number, z: number) => (surface ? Math.max(heightAt(x, z), 0) : heightAt(x, z));
        const footAt = (p: {x: number; z: number}, toward: {x: number; z: number}): HuntPose => {
            const y = footY(p.x, p.z);
            const dx = toward.x - p.x, dz = toward.z - p.z;
            const afloat = surface && heightAt(p.x, p.z) < 0;
            return {x: p.x, z: p.z, y, yaw: Math.atan2(dx, dz), moving: dx * dx + dz * dz > 1e-6, aloft: false, nx: 0, ny: 1, nz: 0, beat: afloat ? "swim" : "walk", doing: afloat ? "swim" : "stalk"};
        };
        const mid = {x: (leg.a.x + leg.b.x) / 2, z: (leg.a.z + leg.b.z) / 2};
        const legOnFoot = onFoot && stands(leg.a) && stands(mid) && stands(leg.b);
        const air = this.air(animal, length, style);
        const T = STEP_SECONDS;
        if (leg.on0 && leg.on1) {
            if (legOnFoot) return this.walked(animal, leg, u, length, footAt, style);
            // On the wing: down to its feet at a waypoint it searches on foot from, else aloft through it.
            const lift = (from: boolean, to: boolean) => Math.min(from ? smooth(u / LIFT_SHARE) : 1, to ? smooth((1 - u) / LIFT_SHARE) : 1);
            const w = lift(onFoot && stands(leg.a), onFoot && stands(leg.b));
            const p = airSearchAt(air, leg.a, leg.b, u, T);
            const ground = heightAt(p.x, p.z);
            const low = onFoot ? footY(p.x, p.z) : Math.max(ground, 0);
            const y = low + (airY(p.x, p.z) - low) * w;
            const aloft = w > 0;
            return {x: p.x, y, z: p.z, yaw: p.yaw, moving: true, aloft, nx: 0, ny: 1, nz: 0, beat: aloft ? (air.soars ? "glide" : "fly") : "walk", doing: aloft ? "fly" : "stalk", ...(aloft ? {air: {stage: w < 1 ? (u < 0.5 ? "climb" : "descend") : "cruise", speed: p.speed, from: low, to: low}} : {})} as HuntPose;
        }
        // Into a hunt or out of one: where it searches from at that waypoint.
        const into = leg.on1;
        const end = into ? leg.b : leg.a;
        const endOnFoot = onFoot && stands(end);
        const sched = schedule();
        if (!endOnFoot) {
            // In the air at that waypoint: its rounds over the whole step, their centre drifting from where its schedule
            // has it to the waypoint (or back), climbing off it at the start (coming down onto it at the end), at speed
            // all the way; it meets its first leg's rounds on the same round at the same speed, so there is no turn on the spot.
            const from = into ? sched : end;
            const to = into ? end : sched;
            const p = airSearchAt(air, from, to, u, T);
            const w = into ? (sched.aloft ? 1 : smooth(u / LIFT_SHARE)) : sched.aloft ? 1 : smooth((1 - u) / LIFT_SHARE);
            const high = airY(p.x, p.z);
            const low = sched.aloft ? high : sched.y;
            const y = low + (high - low) * w;
            const aloft = w > 0;
            if (!aloft) return sched;
            return {x: p.x, y, z: p.z, yaw: p.yaw, moving: true, aloft, nx: 0, ny: 1, nz: 0, beat: air.soars && w >= 1 ? "glide" : "fly", doing: "fly", air: {stage: w < 1 ? (into ? "climb" : "descend") : "cruise", speed: p.speed, from: sched.aloft ? Math.max(heightAt(p.x, p.z), 0) : sched.y, to: sched.aloft ? Math.max(heightAt(p.x, p.z), 0) : sched.y}} as HuntPose;
        }
        const huntEnd = footAt(end, into ? end : leg.b);
        const dist = Math.hypot(huntEnd.x - sched.x, huntEnd.z - sched.z);
        // A short way between two spots on the ground: walked as a walker's.
        if (endOnFoot && !sched.aloft && dist < WALK_MOST) {
            const at = (p: {x: number; z: number}, toward: {x: number; z: number}) => footAt(p, toward);
            return blendWalk(leg, u, at, sched);
        }
        // Flown: straight, at its loiter speed (faster when the way is longer than a step at it), in the step's last
        // seconds into a hunt and its first out of one; its schedule's pose before (after) that.
        const span = Math.min(Math.max(dist / air.loiter, MIN_FLIGHT_SECONDS), T);
        const s = into ? (u * T - (T - span)) / span : (u * T) / span;
        // (Not yet off (into) or already there (out of): its schedule's; at the waypoint itself: the hunt's.)
        if (into ? s <= 0 : s >= 1) return sched;
        if (into ? s >= 1 : s <= 0) return huntEnd;
        const from = into ? sched : huntEnd;
        const to = into ? huntEnd : sched;
        const x = from.x + (to.x - from.x) * s;
        const z = from.z + (to.z - from.z) * s;
        // (Up off the ground and down again in one arc, no higher than a fifth of the way, so it climbs and comes down at
        // under its speed; from or to its schedule's own flight, a straight line.)
        const hop = from.aloft || to.aloft ? 0 : Math.min(Math.max(airY(x, z) - Math.max(from.y, to.y), 0), 0.2 * dist);
        const y = from.y + (to.y - from.y) * s + hop * Math.sin(Math.PI * s);
        const yaw = dist > 1e-3 ? Math.atan2(to.x - from.x, to.z - from.z) : to.yaw;
        const speed = dist / span;
        // (The surfaces it leaves and comes down on: the ground under one already in the air.)
        const surfaceOf = (p: HuntPose) => (p.aloft ? Math.max(heightAt(p.x, p.z), 0) : p.y);
        return {...to, x, y, z, yaw, moving: true, aloft: true, nx: 0, ny: 1, nz: 0, beat: "fly", doing: "fly", air: {stage: s < 0.5 && !from.aloft ? "climb" : !to.aloft && s >= 0.5 ? "descend" : "cruise", speed, from: surfaceOf(from), to: surfaceOf(to)}} as HuntPose;
    }

    /** Its search on the wing (cached per animal). */
    private air(animal: ArkAnimal, length: number, style: SearchStyle | null): AirSearch {
        const key = `${animal.model_slug}:${length}`;
        let a = this.airs.get(animal.id);
        if (!a || a.key !== key) {
            a = {key, air: airSearchOf(animal.model_slug, length, animal.id, style === "weave" ? "eight" : "circle", STEP_SECONDS)};
            this.airs.set(animal.id, a);
        }
        return a.air;
    }
}

/** Into a hunt (to its first waypoint) or out of one (back to where its schedule has it), over this one step, walking. */
function blendWalk(leg: Leg, u: number, at: (p: {x: number; z: number}, toward: {x: number; z: number}) => HuntPose, sched: HuntPose): HuntPose {
    const into = leg.on1;
    const w = into ? ease(u) : 1 - ease(u);
    const hunt = into ? at(leg.b, leg.b) : at(leg.a, leg.b);
    const x = sched.x + (hunt.x - sched.x) * w;
    const z = sched.z + (hunt.z - sched.z) * w;
    const dest = into ? hunt : sched;
    const dx = dest.x - x, dz = dest.z - z;
    return {...(w >= 0.5 ? hunt : sched), x, z, y: sched.y + (hunt.y - sched.y) * w, yaw: dx * dx + dz * dz > 1e-4 ? Math.atan2(dx, dz) : dest.yaw, moving: true};
}
