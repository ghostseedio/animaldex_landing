/**
 * The page's mover for an animal under control, practice's and live's alike (lane PC-SCENE-MODULES).
 *
 * - **The world.** One per island, in that island's own frame, as the server reads it (`src/ark-control/islands.ts`): the
 *   wild island round (0, 0), the town round its own middle. The scene draws the town across the strait at its origin
 *   and hands its sampler in the world frame, so `localSampler` reads it back in the town's own frame; each island's
 *   cells come from the core's one cell rule (`islandSource` + `LazyTerrain`: the island's water rule, its pens, a
 *   most-recently-asked cache capped at `LAZY_CELLS`).
 * - **The mover.** The core's `stepMover` on that terrain, with the species' caps from the locomotion data
 *   (`species.ts`). Its state is in the island's frame (the wire's frame); `pose()` is in the world frame for the scene.
 * - **Live.** The server's `CORRECTION` puts it back: the drawn body eases there (`blendSeconds`; never a snap). An
 *   act the engine plays (a meal, a mating) holds it (`hold`), and it starts again from where the act left it (`reseed`).
 * - **Practice** (`selfCheck`): no server, so the wire's own check runs here at 10 Hz (`validatePose`; a refused pose
 *   goes back to the last accepted one), and the meters are worked out locally (`localMeters`), as practice's room has
 *   done since decision 534.
 *
 * No DOM and no three.js: the scene asks it for poses (`puppetOf`).
 */

import {onWallClip} from "@/ark-control/wall-cling";
import {hangsWhereItLands} from "@/ark-scene/locomotion/bat-hang";
import {arkWorld} from "@/ark-scene/world";
import {landSpace} from "@/ark-control/jump";
import {hurdleAhead} from "@/ark-control/hurdle";
import {waterLeapAhead} from "@/ark-control/water-leap";
import {ledgeAhead} from "@/ark-control/ledge-jump";
import {LiveCrossing, tooFarWord} from "@/ark-scene/control/crossing";
import {CrownDescent, trunkJumpOf} from "@/ark-control/crown-descent";
import {trunkClear} from "@/ark-control/branch-hop";
import type {CanopyRange} from "@/ark-scene/positions/canopy-range";
import {landBelow, landingInput, NO_LANDING_DRY, NO_LANDING_WATER, PERCH_GIVE_UP_TURN, PERCH_LOOK_M, perchSteer, perchTarget, type PerchTarget} from "@/ark-control/perch-steer";
import {islandSource, ISLANDS, type IslandId} from "@/ark-control/islands";
import type {ColliderSet} from "@/ark-scene/collide/colliders";
import {suitability, type AnimalHome} from "@/ark-control/habitat";
import {drainKind, freshMeters, signals, stepMeters, type Meters, type Signals} from "@/ark-control/meters";
import {NO_INPUT, restingY, startMover, stepMover, type ControlInput, type MoverState} from "@/ark-control/movement";
import {surfaceY, swimBand, waterModeFor, type AnimalFacts} from "@/ark-control/rules";
import {zooPenAt} from "@/ark-control/zoo-pens";
import {holdfastIndex, SeahorseHold} from "@/ark-scene/control/seahorse-hold";
import {KELP_HEIGHTS, REEF_HEIGHT, reefGrowth, type ReefKind} from "@/ark-scene/reef";
import {START_OVER_BED_M, type Holdfast} from "@/ark-control/seahorse";
import {abilitiesOf, type Abilities} from "@/ark-control/species";
import {LAZY_CELLS, LazyTerrain, standingCell, type Terrain, type TerrainCell} from "@/ark-control/terrain";
import type {Solid} from "@/ark-control/solids";
import {canopyAt, canopyFrame, canopyStep, takeHold, CANOPY_HOLD_ENDS_D, CANOPY_REACH_M, type CanopyHold, type CanopyPoint} from "@/ark-practice/canopy-walk";
import {newMotion, validatePose, type Motion} from "@/ark-control/validate";
import type {Clip, CorrectionMessage, Mode, StartPose} from "@/ark-control/protocol";
import type {ArkWorldSampler} from "@/ark-scene/world-sampler";
import type {ArkArea, ArkZone} from "@/ark-scene/types";

/** Up to this (m) a correction eases over `BLEND_S`; further ones ease longer (never a snap: the owner, 2026-12-01). */
export const SNAP_DISTANCE = 1.5;
/** How long a small correction's ease takes (s). */
export const BLEND_S = 0.15;
/** A bigger one's: `BLEND_S` plus this per metre past `SNAP_DISTANCE`, at most `BLEND_MOST_S`. */
export const BLEND_PER_M_S = 0.04;
export const BLEND_MOST_S = 0.6;

/** How long a correction of `distance` m eases (s). */
export function blendSeconds(distance: number): number {
    return Math.min(BLEND_MOST_S, BLEND_S + Math.max(0, distance - SNAP_DISTANCE) * BLEND_PER_M_S);
}
/** Practice's own check of its poses, as the wire's (ms between poses). */
export const SELF_CHECK_MS = 100;
/** PC-FEEL item 6: how long F tries for its branch before it lets the bird fly on (s). */
const PERCH_TRY_S = 6;

type Point = {x: number; z: number};

// MARK: The islands' frames

/**
 * A world-frame sampler read in an island's own frame (the town's across the strait: `islands/town/sampler.ts`
 * `townWorldSampler(open, origin)` is the scene's). Every point asked is moved by `origin`, and every place it answers
 * moved back. The wild island's origin is (0, 0): that sampler is used as it is.
 */
export function localSampler(world: ArkWorldSampler, origin: Point): ArkWorldSampler {
    if (origin.x === 0 && origin.z === 0) return world;
    const ox = origin.x;
    const oz = origin.z;
    const opt = <T>(fn: ((x: number, z: number) => T) | undefined) => (fn ? (x: number, z: number) => fn.call(world, x + ox, z + oz) : undefined);
    return {
        version: `${world.version}|local`,
        half: world.half,
        centre: {x: 0, z: 0},
        heightAt: (x, z) => world.heightAt(x + ox, z + oz),
        isWater: (x, z) => world.isWater(x + ox, z + oz),
        slope: (x, z) => world.slope(x + ox, z + oz),
        zoneAt: (x, z) => world.zoneAt(x + ox, z + oz),
        blocked: (x, z, clearance) => world.blocked(x + ox, z + oz, clearance),
        attachPoints: (tag, near) => world.attachPoints(tag, near ? {x: near.x + ox, z: near.z + oz, r: near.r} : undefined).map((p) => ({...p, x: p.x - ox, z: p.z - oz})),
        waterDepth: opt(world.waterDepth),
        waterSurface: opt(world.waterSurface),
        flightFloor: opt(world.flightFloor),
        canopyTop: opt(world.canopyTop),
        canopyBase: opt(world.canopyBase),
        roadway: opt(world.roadway),
        // (Its solids too, moved into the island's frame: the core's cells and body checks read them, lane
        // PC-LIVE-TERRAIN. Only the list is read there.)
        ...(world.colliders ? {colliders: {list: world.colliders.list.map((c) => shiftCollider(c, ox, oz))} as unknown as ColliderSet} : {})
    };
}

/** A collider moved by (−ox, −oz): its centre and a segment's ends (a box keeps its turn). */
function shiftCollider<C extends {cx: number; cz: number; ax?: number; az?: number; bx?: number; bz?: number}>(c: C, ox: number, oz: number): C {
    const out = {...c, cx: c.cx - ox, cz: c.cz - oz};
    if (c.ax !== undefined) out.ax = c.ax - ox;
    if (c.az !== undefined) out.az = c.az - oz;
    if (c.bx !== undefined) out.bx = c.bx - ox;
    if (c.bz !== undefined) out.bz = c.bz - oz;
    return out;
}

/** What the scene hands over for each island: its sampler in the world frame and where its origin is. */
export type ControlIsland = {sampler: ArkWorldSampler; origin: Point; open?: readonly string[]};

export type ControlWorldOptions = {
    /** Cells kept an island (default `LAZY_CELLS`: 192 m square round its animal). */
    cap?: number;
    /** The code's version for the sources (only atlases care). */
    code?: string;
};

/** The islands' terrains, each in its own frame, and the way between the world's frame and theirs. */
export class ControlWorld {
    private constructor(private readonly islands: Map<IslandId, {terrain: Terrain; origin: Point; half: number}>) {}

    /** The terrains from the scene's samplers (an island left out has none: nothing there can be steered). */
    static async open(given: Partial<Record<IslandId, ControlIsland | null>>, options: ControlWorldOptions = {}): Promise<ControlWorld> {
        const out = new Map<IslandId, {terrain: Terrain; origin: Point; half: number}>();
        for (const id of ["wild", "town"] as const) {
            const island = given[id];
            if (!island) continue;
            const sampler = localSampler(island.sampler, island.origin);
            const source = await islandSource(id, sampler, {open: island.open, code: options.code});
            const terrain = new LazyTerrain(source, options.cap ?? LAZY_CELLS);
            out.set(id, {terrain, origin: {x: island.origin.x, z: island.origin.z}, half: source.half});
            // (Lane SURFACES: the town's drawn garden rooms and ponds, the page's alone, `drawn-homes.ts`; v3, as the island's.)
            if (id === "town" && arkWorld() === "v3") (await import("@/ark-scene/islands/town/drawn-homes")).attachDrawnHomes(terrain.solids ?? null);
            // (And the wild island's termite mounds raised for the termites aboard, the page's alone, `drawn-mounds.ts`.)
            if (id === "wild" && arkWorld() === "v3") (await import("@/ark-scene/props/drawn-mounds")).attachDrawnMounds(terrain.rocks ?? null);
        }
        return new ControlWorld(out);
    }

    /** A world from terrains already in their islands' frames (tests, an atlas). */
    static of(terrains: Partial<Record<IslandId, {terrain: Terrain; origin?: Point}>>): ControlWorld {
        const out = new Map<IslandId, {terrain: Terrain; origin: Point; half: number}>();
        for (const id of ["wild", "town"] as const) {
            const t = terrains[id];
            if (t) out.set(id, {terrain: t.terrain, origin: t.origin ?? {x: 0, z: 0}, half: t.terrain.half});
        }
        return new ControlWorld(out);
    }

    has(island: IslandId): boolean {
        return this.islands.has(island);
    }

    terrain(island: IslandId): Terrain | null {
        return this.islands.get(island)?.terrain ?? null;
    }

    origin(island: IslandId): Point {
        return this.islands.get(island)?.origin ?? {x: 0, z: 0};
    }

    /** The island whose square holds a world point (the town's first: it is the smaller), or null over the open sea. */
    islandAt(x: number, z: number): IslandId | null {
        for (const id of ["town", "wild"] as const) {
            const i = this.islands.get(id);
            if (i && Math.abs(x - i.origin.x) < i.half && Math.abs(z - i.origin.z) < i.half) return id;
        }
        return null;
    }

    toLocal(island: IslandId, x: number, z: number): Point {
        const o = this.origin(island);
        return {x: x - o.x, z: z - o.z};
    }

    toWorld(island: IslandId, x: number, z: number): Point {
        const o = this.origin(island);
        return {x: x + o.x, z: z + o.z};
    }
}

// MARK: Where it starts

/**
 * The mode it starts in where it stands (the core's `waterModeFor`: on the ground, wading, paddling at the surface,
 * swimming under it) and its height; null where it can't be (a fish not over water).
 */
export function startPoseFor(a: Abilities, cell: TerrainCell | null, ground: number): {mode: Mode; y: number} | null {
    if (!cell) return a.land ? {mode: "ground", y: ground} : null;
    const mode = waterModeFor(a, cell);
    if (!mode) return null;
    if (mode === "swim") {
        // (In its band: over the bed, a fish under the surface, `rules.ts` swimBand.)
        const {floor, top} = swimBand(a, surfaceY(cell), cell.depth, ground);
        // (SEAHORSE: down among the seagrass, just over the bed, as the wild ones are drawn: `seahorse.ts`.)
        if (a.upright) return {mode, y: Math.min(floor + START_OVER_BED_M, top)};
        return {mode, y: Math.min(Math.max(surfaceY(cell) - Math.min(cell.depth * 0.4, Math.max(0.3 * a.D, 0.3)), floor), top)};
    }
    return {mode, y: restingY(a, mode, cell, ground, surfaceY(cell))};
}

/** PC-FEEL: a landing F can't make, said low over the ground: it climbs to this far over it (m) as it flies on. */
const NO_LANDING_CLEAR_M = 2;

// MARK: The mover

/** The animal under control: what the rules need of it. */
export type ControlAnimal = {id: string; slug: string; zone: ArkZone; area: ArkArea | null; enclosure?: string | null};

/** What the scene draws, in the world frame. */
export type ControlPose = {
    island: IslandId;
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    roll: number;
    mode: Mode;
    clip: Clip;
    speed: number;
    moving: boolean;
    /** On its feet (the ground, wading): the scene puts it on the ground it draws. */
    grounded: boolean;
    /** PC-FEEL #10: a wall clinger held on a building's face (`wall-cling.ts` onWallClip): drawn on the face at `y`. */
    wall?: boolean;
    /** PC-FEEL #10: a spider on its dragline (`silk-drop.ts`): the height its line is made fast at (drawn up to it). */
    silkTop?: number;
    /** PC-FEEL #10: its body's turns over a room ceiling's edge so far (`MoverState.turnOvers`): the view turns over with each. */
    turnOvers?: number;
    /** Why the last step was stopped short, for the HUD. */
    blocked: MoverState["blocked"];
};

export type ControlMoverOptions = {
    /** Practice: the wire's check runs here (no server). */
    selfCheck?: boolean;
    /** Practice: the meters worked out here (live: the server's `METER`). */
    localMeters?: boolean;
    /** The clock (ms), for the self check and the meters. */
    now?: () => number;
    /**
     * The other animals near a point as drawn now (world frame: the scene's `animalBodies`), solid to it: the page's own
     * check (`movement.ts` MoveContext.bodies), never the server's.
     */
    bodies?: ((x: number, z: number, reach: number) => Solid[]) | null;
    /**
     * PC-FEEL item 6: steered into a log, a low rock or a fence it can clear, it jumps it without Space (`hurdle.ts`: its
     * kind's own jump, tried ahead through the core; the server checks the arc as ever). Off: Space only.
     */
    autoJump?: boolean;
    /**
     * PC-FEEL item 6: F (`climb`) in the air flies a bird to the nearest branch it can stand on and down onto it
     * (`perch-steer.ts`, input only: the perch is lane SURFACES' `takeHold`); no branch there: it lands as L does.
     */
    autoPerch?: boolean;
    /**
     * SEAHORSE: its holds near a point (world frame): the tests' own; by default the reef's upright growth as the scene
     * draws it (`reefGrowth`).
     */
    holdfasts?: ((x: number, z: number, r: number) => Holdfast[]) | null;
};

let holdfasts: ((x: number, z: number, r: number) => Holdfast[]) | null = null;
/** SEAHORSE: the reef's upright growth as holds (only a steered seahorse asks; placed once, as the scene draws it). */
function reefHoldfasts(): (x: number, z: number, r: number) => Holdfast[] {
    holdfasts ??= holdfastIndex(reefGrowth(), (it) => (it.kind === "kelp" ? KELP_HEIGHTS[it.variant] ?? 3 : REEF_HEIGHT[it.kind as ReefKind] ?? 0.4) * it.scale);
    return holdfasts;
}

export class ControlMover {
    readonly a: Abilities;
    readonly facts: AnimalFacts;
    readonly island: IslandId;
    private readonly terrain: Terrain;
    private readonly home: AnimalHome;
    private s: MoverState;
    private blend: {dx: number; dy: number; dz: number; left: number; total: number} | null = null;
    private held = false;
    private readonly motion: Motion | null;
    private seq = 0;
    private lastCheck: number;
    private meterState: Meters | null;
    private habitatNow = 1;
    private sig: Signals | null = null;
    /** Resume14 item 5c: held for a moment (`ark-control/moments.ts`): the stick is ignored, it slows to a stop as when held. */
    private momentHeld = false;
    /** Lane SURFACES: up in a tree on its drawn places (`canopy-walk.ts`, the terrain's `trees`), or null. */
    private canopy: CanopyHold | null = null;
    /** A flyer gliding onto the branch it is perching on (never a snap: the server checks every step), or null. */
    private perchTo: CanopyHold | null = null;
    /** Whether it flies there (a bird) or crawls over (a climber off the trunk). */
    private perchFlying = false;
    /** PC-FEEL movement 13: a bat hangs under its branch (`bat-hang.ts`): pushed, it lets go and flies, never walks the top. */
    private readonly hangs: boolean;
    corrections = 0;
    /** PC-FEEL item 6: the HUD's word on the hurdle ahead ("Over the log", "Too high to jump: going round the log"), or null. */
    hurdleWord: string | null = null;
    /** PC-FEEL item 6: the branch F is taking it to (island frame), and till when it tries (mover time, s). */
    private perchAim: PerchTarget | null = null;
    /** PC-FEEL item 6: crossings to the next tree on its canopy range, or null. */
    private crossing: LiveCrossing | null = null;
    /** PC-FEEL: back (or Down) in the crown: over to the trunk and down it (`crown-descent.ts`). */
    private readonly descent = new CrownDescent();
    /** PC-FEEL: "no tree near enough" and till when (the mover's clock, s). */
    private miss: {word: string; until: number} | null = null;
    private perchAimUntil = 0;
    /** PC-FEEL (owner 12-03, "spins in circles"): how far it has turned toward the branch it aims at (rad), and its last facing. */
    private perchTurned = 0;
    private perchYaw = 0;
    /** F's landing with no branch (or one given up): held till it is down, or the player climbs or takes off. */
    private landHold = false;
    /** SEAHORSE (the owner, 12-05): its "Hold on" (F, or idle by a stem): `seahorse-hold.ts`. Null for any other kind. */
    private seahorse: SeahorseHold | null = null;

    /**
     * From where the scene draws it (the world frame). Throws where its kind can't be (a fish out of the water) or
     * off every island the world has.
     */
    constructor(private readonly world: ControlWorld, animal: ControlAnimal, start: {x: number; z: number; yaw: number; y?: number; mode?: Mode}, private readonly options: ControlMoverOptions = {}) {
        const island = world.islandAt(start.x, start.z);
        const terrain = island ? world.terrain(island) : null;
        if (!island || !terrain) throw new Error("control: not on an island this world has");
        this.island = island;
        this.terrain = terrain;
        this.a = abilitiesOf(animal.slug);
        if (this.a.upright) this.seahorse = new SeahorseHold(this.a.D, (x, z, r) => this.localHoldfasts(x, z, r), (x, z) => this.terrain.height(x, z));
        this.hangs = hangsWhereItLands(animal.slug, this.a.canFly);
        // (A zoo resident's pen is the one the town draws it in, as the server binds it: `zoo-pens.ts` zooPenAt.)
        const at0 = world.toLocal(island, start.x, start.z);
        const pen = !animal.enclosure ? null : animal.area === "zoo" ? zooPenAt(terrain, {model_slug: animal.slug, enclosure: animal.enclosure, area: animal.area}, at0.x, at0.z) : terrain.penOf?.(animal.enclosure) ?? null;
        this.facts = {id: animal.id, slug: animal.slug, zone: animal.zone, area: animal.area, enclosure: animal.enclosure ?? null, pen};
        this.home = {zone: animal.zone, area: animal.area};
        const local = world.toLocal(island, start.x, start.z);
        let mode = start.mode;
        let y = start.y;
        if (mode === undefined || y === undefined) {
            const stand = standingCell(terrain, local.x, local.z, "swim");
            const at = startPoseFor(this.a, stand.cell, stand.ground);
            if (!at) throw new Error("control: not where this kind can be (a fish out of the water)");
            mode ??= at.mode;
            y ??= at.y;
        }
        this.s = startMover({x: local.x, y, z: local.z, yaw: start.yaw, mode}, this.ctx());
        // (Drawn up in a tree, on one of its places: it starts holding on there.)
        if (this.s.mode === "climb") this.canopy = canopyAt(this.places(local.x, local.z, 1.5), local.x, this.s.y, local.z, start.yaw);
        const now = this.now();
        this.motion = options.selfCheck ? newMotion(this.s, now) : null;
        this.lastCheck = now;
        this.meterState = options.localMeters ? freshMeters() : null;
    }

    private now(): number {
        return this.options.now ? this.options.now() : Date.now();
    }

    private ctx() {
        return {a: this.a, facts: this.facts, terrain: this.terrain, sig: this.momentHeld ? heldSignals(this.sig) : this.sig, range: this.crossing?.range ?? null, bodies: this.options.bodies ? (x: number, z: number, reach: number) => this.localBodies(x, z, reach) : null};
    }

    /** The drawn animals' bodies in this island's frame (the mover's), from the scene's world-frame ones. */
    private localBodies(x: number, z: number, reach: number): Solid[] {
        const w = this.world.toWorld(this.island, x, z);
        const dx = w.x - x;
        const dz = w.z - z;
        return (this.options.bodies?.(w.x, w.z, reach) ?? []).map((b) => (b.shape === "segment" ? {...b, ax: b.ax - dx, az: b.az - dz, bx: b.bx - dx, bz: b.bz - dz} : {...b, x: b.x - dx, z: b.z - dz}));
    }

    /** The reef's holds near a point in this island's frame (the reef is placed in the world frame), built once. */
    private localHoldfasts(x: number, z: number, r: number): Holdfast[] {
        const w = this.world.toWorld(this.island, x, z);
        const dx = w.x - x;
        const dz = w.z - z;
        return (this.options.holdfasts ?? reefHoldfasts())(w.x, w.z, r).map((h) => ({...h, x: h.x - dx, z: h.z - dz}));
    }

    /** The live server's meters as the mover's signals (no run while exhausted, the stumble). */
    setSignals(sig: Signals | null): void {
        this.sig = sig;
    }

    /** The state in the island's frame (the wire's). */
    state(): MoverState {
        return this.s;
    }

    terrainNow(): Terrain {
        return this.terrain;
    }

    /** The meters worked out here (practice), or null (live: the server's). */
    meters(): {stamina: number; habitat: number} | null {
        return this.meterState ? {stamina: this.meterState.stamina, habitat: this.habitatNow} : null;
    }

    /** One frame of input (`dt` s; at most 0.1 s a step). Nothing moves while an engine act holds it. */
    step(input: ControlInput, dt: number): ControlPose {
        const step = Math.min(Math.max(dt, 0), 0.1);
        if (this.blend) {
            this.blend.left -= step;
            if (this.blend.left <= 0) this.blend = null;
        }
        if (this.held) return this.pose();
        let given = input ?? NO_INPUT;
        // (PC-FEEL item 5: Space on land, by its kind: a flyer takes off, a jumper that does not fly jumps.)
        given = landSpace(this.a, this.s.mode, given);
        if (this.perchTo && this.perchFlying && (given.takeoff || given.vertical > 0.3)) this.perchTo = null;
        // (PC-FEEL item 6: F in the air: to the nearest branch and down onto it, else a landing.)
        if (this.options.autoPerch) given = this.aimPerch(given);
        // (PC-FEEL item 6: on its feet on the ground, a log it can clear it jumps without Space.)
        if (this.options.autoJump && !this.perchTo && !this.canopy && this.s.mode === "ground") {
            const call = hurdleAhead(this.s, given, this.ctx());
            given = call.input;
            this.hurdleWord = call.say;
            // (Lane SURFACES, resume14 item 2.3: a frog or toad on the bank pushed at the water leaps in: `water-leap.ts`.)
            const leap = waterLeapAhead(this.s, given, this.ctx());
            given = leap.input;
            if (leap.say) this.hurdleWord = leap.say;
            // (Lane SURFACES, resume14 item 2.6: a goat or an ibex at a face too steep to walk jumps ledge to ledge: `ledge-jump.ts`.)
            const ledge = ledgeAhead(this.s, given, this.ctx());
            given = ledge.input;
            if (ledge.say) this.hurdleWord = ledge.say;
        } else if (!this.perchAim && !this.landHold) this.hurdleWord = null;
        if (this.miss && this.s.t < this.miss.until && !this.hurdleWord) this.hurdleWord = this.miss.word;
        // (SEAHORSE: F swims it to a stem and it holds on with its tail; idle by one it takes hold by itself.)
        if (this.seahorse) {
            const h = this.seahorse.step(this.s, given, step);
            given = h.input;
            if (h.word) this.hurdleWord = h.word;
            if (h.take) this.s = {...this.s, hold: h.take};
        }
        // (PC-FEEL item 6: crossing to the next tree on its range, or holding on at a hold after one: `crossing.ts`.)
        const cross = this.crossing;
        // (PC-FEEL, owner 12-03: back or Down in the crown: over to its trunk and down it, stepping off at the foot.)
        const pace = Math.max(Math.min(this.a.walk, this.a.climb > 0 ? this.a.climb : this.a.walk), 0.02);
        if (this.canopy && !cross?.busy() && !this.perchTo && this.descent.fromWood(this.s, given, step, this.descentGround(), this.a.radius, this.canopy.under || this.canopy.on.blade ? null : this.canopy.on)) this.canopy = null;
        given = this.descent.hold(given);
        const onWood = this.canopy !== null;
        let next = (cross?.busy() ? this.crossStep(given, step) : null) ?? (this.perchTo ? this.perchStep(step) : null) ?? (this.descent.busy() ? this.descent.step(this.s, given, step, this.descentGround(), this.a.radius, pace, Math.max(this.a.climb, 0.2), trunkJumpOf(this.a)) : null) ?? (this.canopy ? this.canopyStep(given, step) : null) ?? stepMover(this.s, given, step, this.ctx());
        // (PC-FEEL item 6: on the wood, pushed on where it goes no further (or off its end), or Space: across.)
        // (PC-FEEL, owner 12-03: up a trunk as high as it goes (a sifaka, a squirrel), pushed on: across too, from its top.)
        const trunkTop = !onWood && this.s.mode === "climb" && next.mode === "climb" && !this.descent.busy() && !this.perchTo && Math.abs(next.y - this.s.y) < 1e-3;
        if (cross && (onWood || trunkTop) && !cross.busy() && cross.fromWood(this.s, given, onWood ? Math.hypot(next.x - this.s.x, next.z - this.s.z) : 0, onWood && next.mode !== "climb", step, pace)) {
            this.canopy = null;
            next = this.crossStep(given, step);
        }
        if (cross?.takeMiss()) this.miss = {word: tooFarWord(cross.range.style), until: this.s.t + 1.5};
        // (Lane SURFACES: a flyer coming down onto a drawn branch perches; a climber up a trunk takes a branch in reach.)
        if (!this.canopy && !this.perchTo && this.terrain.trees && !this.crossing?.busy() && !this.descent.busy()) {
            const took = takeHold((x, z, r) => this.places(x, z, r), this.a, this.s, next, given, this.terrain.height(next.x, next.z));
            if (took) {
                this.perchTo = took.hold;
                this.perchFlying = took.perched;
            }
        }
        const now = this.now();
        if (this.motion && now - this.lastCheck >= SELF_CHECK_MS) {
            this.lastCheck = now;
            this.seq = (this.seq + 1) & 0xffff || 1;
            const verdict = validatePose(this.motion, {...next, seq: this.seq, t: now, flags: 0}, now, this.ctx());
            if (verdict.kind === "reject") {
                this.corrections++;
                const back = this.motion.last;
                next = {...next, x: back.x, y: back.y, z: back.z, yaw: back.yaw, mode: back.mode, speed: 0, turnOvers: this.s.turnOvers};
                this.descent.reset();
                this.canopy = back.mode === "climb" ? canopyAt(this.places(back.x, back.z, 1.5), back.x, back.y, back.z, back.yaw) : null;
            }
        }
        this.s = next;
        if (this.meterState) {
            const suit = suitability(this.a, this.home, this.terrain.cell(next.x, next.z));
            this.habitatNow = suit.s;
            const kind = next.speed < 0.05 && next.mode !== "air" ? "idle" : drainKind(next.mode, next.clip, next.speed, this.a);
            this.meterState = stepMeters(this.meterState, {kind, s: suit.s, dt: step, nowS: now / 1000});
            this.sig = signals(this.meterState, now / 1000);
        }
        return this.pose();
    }

    /** The drawn trees' places near a point, in the island's frame (the terrain's: the atlas's on the server). */
    /**
     * PC-FEEL item 6: its canopy range (`canopy-live.ts`, built round the session's start as the server builds it), or
     * null: no crossings (the switch off, not a tree-dweller, the town).
     */
    setRange(range: CanopyRange | null): void {
        // (PC-FEEL tree descent stage 2: and a hop to a place of its own tree where no tree is that way, `branch-hop.ts`.)
        const hops = {places: (x: number, z: number, r: number) => this.places(x, z, r), clear: trunkClear(this.terrain.solids ?? null, this.a.radius)};
        this.crossing = range ? new LiveCrossing(range, (x, y, z, reach) => canopyAt(this.places(x, z, CANOPY_REACH_M + 1), x, y, z, 0, reach) !== null, hops) : null;
    }

    /** PC-FEEL item 6: a crossing's step; at its end on the next tree's drawn places (the hold), else at its hold. */
    private crossStep(given: ControlInput, step: number): MoverState {
        let took: CanopyHold | null = null;
        const r = this.crossing!.step(this.s, given, step, (x, y, z, yaw, reach) => {
            took = canopyAt(this.places(x, z, CANOPY_REACH_M + 1), x, y, z, yaw, reach);
            if (!took) return null;
            const f = canopyFrame(took);
            return {x: f.x, y: f.y, z: f.z, yaw: Math.atan2(f.tx, f.tz)};
        });
        if (r.onWood && took) this.canopy = took;
        return r.next;
    }

    /** PC-FEEL item 6: F in the air (`perch-steer.ts`); the steering toward the branch until SURFACES' perch takes it. */
    private aimPerch(given: ControlInput): ControlInput {
        const s = this.s;
        if (s.mode !== "air" || this.perchTo || this.canopy || !this.a.canFly) {
            this.perchAim = null;
            this.landHold = false;
            return given;
        }
        // (The player climbing, taking off or stooping calls F's landing off, a branch's or one below.)
        const calledOff = given.takeoff || given.vertical > 0.3 || given.dive;
        if (given.climb) {
            this.perchAim = this.terrain.trees ? perchTarget(this.places(s.x, s.z, PERCH_LOOK_M), s, this.a.D, (x, z) => this.terrain.height(x, z)) : null;
            this.perchAimUntil = s.t + PERCH_TRY_S;
            this.perchTurned = 0;
            this.perchYaw = s.yaw;
            this.landHold = !this.perchAim;
        } else if (calledOff) {
            this.perchAim = null;
            this.landHold = false;
            return given;
        }
        if (this.perchAim) {
            // (PC-FEEL, owner 12-03: never round and round it. Turned past PERCH_GIVE_UP_TURN, or its time spent: it lands below.)
            this.perchTurned += Math.abs(Math.atan2(Math.sin(s.yaw - this.perchYaw), Math.cos(s.yaw - this.perchYaw)));
            this.perchYaw = s.yaw;
            if (this.perchTurned > PERCH_GIVE_UP_TURN || s.t > this.perchAimUntil) {
                this.perchAim = null;
                this.landHold = true;
            } else {
                this.hurdleWord = "Landing on a branch";
                return perchSteer(s, {...given, climb: false}, this.perchAim, Math.max(this.a.radius + 0.15, 0.25));
            }
        }
        if (!this.landHold) return given;
        // (No branch near: straight down onto what is below, the way it is going; a swimmer settles on water; over water it
        // can't land on, it says so and flies on level, coming down once it is over land again.)
        const cell = this.terrain.cell(s.x, s.z);
        const below = landBelow(this.a.canSwim, cell, this.a.land);
        if (below === "water" || below === "dry") {
            this.hurdleWord = below === "dry" ? NO_LANDING_DRY : NO_LANDING_WATER;
            // (Already low over the ground when it is told: up to a couple of metres first, so a rise ahead never holds it.)
            const low = s.y - this.terrain.height(s.x, s.z) < NO_LANDING_CLEAR_M;
            return {...given, climb: false, land: false, flap: true, vertical: Math.max(given.vertical, low ? 0.6 : 0)};
        }
        this.hurdleWord = "Landing";
        const ground = this.terrain.height(s.x, s.z);
        const floor = cell ? Math.max(ground, surfaceY(cell)) : ground;
        return landingInput(given, s.y - floor, this.a.fly);
    }

    /** The terrain as the crown descent reads it: what it stands on at a foot, a rock's top included (`standingCell`). */
    private descentGround() {
        const t = this.terrain;
        return {height: (x: number, z: number) => t.height(x, z), cell: (x: number, z: number) => t.cell(x, z), solids: t.solids ?? null, floor: (x: number, z: number, y: number) => standingCell(t, x, z, "ground", y).ground};
    }

    private places(x: number, z: number, r: number): CanopyPoint[] {
        return (this.terrain.trees?.near(x, z, r) ?? []) as CanopyPoint[];
    }

    /**
     * The glide onto a perch: straight at it, slowing as it comes (at most half its flight speed, at least 0.3 m/s), in
     * the air till it is there, then holding on (the server sees a flight and then a perch, never a jump between them).
     */
    private perchStep(dt: number): MoverState {
        const to = this.perchTo!;
        const s = this.s;
        const dx = to.x - s.x;
        const dy = to.y - s.y;
        const dz = to.z - s.z;
        const d = Math.hypot(dx, dy, dz);
        const flying = this.perchFlying;
        // (A climber crawls over at its climbing pace, up or down no faster than it climbs: the server's caps.)
        const v = flying ? Math.min(Math.max(this.a.fly * 0.5, 0.3), Math.max(d * 4, 0.3)) : Math.max(Math.min(this.a.walk, this.a.climb > 0 ? this.a.climb : this.a.walk), 0.05);
        const rise = Math.max(this.a.climb, 0.2);
        let k = d > 1e-6 ? Math.min(1, (v * dt) / d) : 1;
        if (!flying && Math.abs(dy) > 1e-6) k = Math.min(k, (rise * dt) / Math.abs(dy));
        const t = s.t + dt;
        if (k >= 1 || d < 0.02) {
            this.perchTo = null;
            this.canopy = to;
            return {...s, x: to.x, y: to.y, z: to.z, mode: "climb", clip: "hang", vy: 0, speed: d / Math.max(dt, 1e-6), t, blocked: null};
        }
        return {...s, x: s.x + dx * k, y: s.y + dy * k, z: s.z + dz * k, yaw: this.turnToward(Math.atan2(dx, dz), dt, flying), mode: flying ? "air" : "climb", clip: flying ? "land" : "climb", vy: (dy * k) / Math.max(dt, 1e-6), speed: (Math.hypot(dx, dz) * k) / Math.max(dt, 1e-6), t, blocked: null};
    }

    /** Its heading turned toward `want` at its own turn rate (the server's turn check), in the air at its flying rate. */
    private turnToward(want: number, dt: number, flying: boolean): number {
        const most = this.a.turnRate * (flying ? 0.8 : 1) * dt;
        const d = Math.atan2(Math.sin(want - this.s.yaw), Math.cos(want - this.s.yaw));
        return this.s.yaw + Math.max(-most, Math.min(most, d));
    }

    /**
     * A step up in a tree on its places (`canopy-walk.ts`), the way practice walks them: at most its climbing pace across
     * and up (the server's caps for its mode); Takeoff from it for a flyer; null when it got off (the mover takes over).
     */
    private canopyStep(input: ControlInput, dt: number): MoverState | null {
        const was = this.canopy!;
        const s = this.s;
        if ((input.takeoff || (this.hangs && input.amount > 0.2)) && this.a.canFly) {
            this.canopy = null;
            return {...s, mode: "air", clip: "takeoff", vy: 1.5, y: s.y + 0.02, t: s.t + dt, switchUntil: s.t + dt + 0.6, blocked: null};
        }
        const pace = Math.max(Math.min(this.a.walk, this.a.climb > 0 ? this.a.climb : this.a.walk), 0.02);
        const rise = Math.max(this.a.climb, 0.2);
        const ground = (x: number, z: number) => this.terrain.height(x, z);
        const points = this.places(was.x, was.z, CANOPY_REACH_M + 0.5);
        let res = canopyStep(points, was, input, pace, dt, ground, this.a.D >= CANOPY_HOLD_ENDS_D);
        // (Up or down its places no faster than it climbs: the server's check of a climb's rate.)
        if (res.hold && Math.abs(res.hold.y - was.y) > rise * dt) res = canopyStep(points, was, input, (pace * rise * dt) / Math.abs(res.hold.y - was.y), dt, ground, this.a.D >= CANOPY_HOLD_ENDS_D);
        if (!res.hold) {
            this.canopy = null;
            const off = res.off ?? {x: was.x, y: was.y, z: was.z, fall: true};
            // (A bird lets go into the air; anything else to the ground under it, the core's mover from there.)
            return this.a.canFly ? {...s, x: off.x, y: off.y, z: off.z, mode: "air", clip: "takeoff", vy: 0.5, t: s.t + dt, blocked: null} : {...s, x: off.x, y: ground(off.x, off.z), z: off.z, mode: "ground", clip: "idle", vy: 0, t: s.t + dt, blocked: null};
        }
        this.canopy = res.hold;
        const f = canopyFrame(res.hold);
        const speed = Math.hypot(f.x - was.x, f.z - was.z) / Math.max(dt, 1e-6);
        return {...s, x: f.x, y: f.y, z: f.z, yaw: Math.atan2(f.tx, f.tz), speed, mode: "climb", clip: speed > 0.02 || Math.abs(f.y - was.y) > 1e-3 ? "climb" : "hang", vy: (f.y - was.y) / Math.max(dt, 1e-6), t: s.t + dt, blocked: null};
    }

    /** Moved by something other than the mover (practice's back-off step), in the island's frame. */
    place(next: Partial<Pick<MoverState, "x" | "y" | "z" | "yaw" | "speed">>): void {
        this.s = {...this.s, ...next};
    }

    /**
     * The server's correction (in the island's frame). The mover (the prediction) goes there at once, and the drawn body
     * eases from where it was drawn (`blendSeconds`: 0.15 s under `SNAP_DISTANCE`, longer for bigger ones, a change of
     * mode too): it is never seen to snap. A correction during an ease starts from where the body is drawn then.
     */
    correct(c: Pick<CorrectionMessage, "x" | "y" | "z" | "yaw" | "mode">): void {
        const s = this.s;
        const b = this.blend;
        const k = b ? b.left / b.total : 0;
        const dx = s.x + (b ? b.dx * k : 0) - c.x;
        const dy = s.y + (b ? b.dy * k : 0) - c.y;
        const dz = s.z + (b ? b.dz * k : 0) - c.z;
        this.s = {...s, x: c.x, y: c.y, z: c.z, yaw: c.yaw, mode: c.mode, speed: 0};
        this.crossing?.reset();
        this.descent.reset();
        // (Put back on a place of its tree, it holds on there; elsewhere it lets go.)
        this.canopy = c.mode === "climb" ? canopyAt(this.places(c.x, c.z, 1.5), c.x, c.y, c.z, c.yaw) : null;
        const total = blendSeconds(Math.hypot(dx, dz));
        this.blend = Math.abs(dx) + Math.abs(dy) + Math.abs(dz) > 1e-6 ? {dx, dy, dz, left: total, total} : null;
        this.corrections++;
    }

    /** An engine act has the body (a meal, a mating): the mover waits. */
    hold(on: boolean): void {
        this.held = on;
    }

    /** Resume14 item 5c: its moment on or over (the driver's, `LiveDriver`). */
    setMoment(on: boolean): void {
        this.momentHeld = on;
    }

    holding(): boolean {
        return this.held;
    }

    /** Start again from where an act left it (the world frame), its mode worked out there unless given. */
    reseed(at: {x: number; z: number; yaw: number; y?: number; mode?: Mode}): void {
        const local = this.world.toLocal(this.island, at.x, at.z);
        const stand = standingCell(this.terrain, local.x, local.z, "swim");
        const fit = startPoseFor(this.a, stand.cell, stand.ground);
        const mode = at.mode ?? fit?.mode ?? this.s.mode;
        const y = at.y ?? fit?.y ?? this.terrain.height(local.x, local.z);
        this.s = startMover({x: local.x, y, z: local.z, yaw: at.yaw, mode}, this.ctx());
        this.canopy = this.s.mode === "climb" ? canopyAt(this.places(local.x, local.z, 1.5), local.x, this.s.y, local.z, at.yaw) : null;
        this.blend = null;
        this.crossing?.reset();
        this.descent.reset();
        if (this.motion) Object.assign(this.motion, newMotion(this.s, this.now()));
    }

    /** Where it is drawn now (the world frame), a correction's ease included. */
    pose(): ControlPose {
        const s = this.s;
        const b = this.blend;
        // (Eased out: fast at first, settling onto the server's pose.)
        const u = b ? b.left / b.total : 0;
        const k = u * u * (3 - 2 * u);
        const w = this.world.toWorld(this.island, s.x + (b ? b.dx * k : 0), s.z + (b ? b.dz * k : 0));
        return {
            island: this.island,
            x: w.x,
            y: s.y + (b ? b.dy * k : 0),
            z: w.z,
            yaw: s.yaw,
            pitch: s.pitch,
            roll: s.roll,
            mode: s.mode,
            clip: s.clip,
            speed: s.speed,
            moving: s.speed > 0.05,
            // (On a town roof it stands at its own height, over the ground the scene draws under the building; on a drawn rock
            // at the rock's, turned onto it: lane SURFACES. Indoors on its room's floor, PC-FEEL item 1: a storey or an
            // apartment is no ground the scene draws.)
            grounded: (s.mode === "ground" && !onWallClip(this.a, s.mode, s.clip) && !s.silk && !(() => {
                const c = standingCell(this.terrain, s.x, s.z, "ground", s.y).cell;
                return c?.onRoof || c?.rockNormal || c?.indoor !== undefined;
            })()) || s.mode === "wade",
            ...(onWallClip(this.a, s.mode, s.clip) ? {wall: true} : {}),
            ...(s.turnOvers ? {turnOvers: s.turnOvers} : {}),
            ...(s.silk ? {silkTop: s.silk.top} : {}),
            blocked: s.blocked
        };
    }
}

// MARK: The puppet (what the scene draws)

/** In the water: wading on the bed, at the surface, or under it (the scene's swim pose: it swims there, never walks). */
export type PuppetWater = "wade" | "surface" | "under" | null;

/**
 * The scene's puppet (`types.ts` ArkPuppet on main since practice, decision 534): its pose each frame and the clips a
 * behaviour asks for. Practice and live both hand the scene this, so the scene has one control path.
 */
export type ControlPuppet = {
    id: string;
    at: () => {x: number; z: number; yaw: number; base?: number; pitch?: number; roll?: number; water?: PuppetWater; moving: boolean; leaping?: boolean; wall?: boolean; silk?: number; climbing?: boolean} | null;
    clips?: () => readonly string[] | null;
    /** PC-FEEL: steered live: the scene's reactions to it are narration only (short flights that ease back). */
    live?: boolean;
    /** PC-FEEL steering item 2: in the live hunt autopilot's rush (prey near scatter from it, as in practice). */
    chasing?: () => boolean;
};

export function puppetWater(mode: Mode): PuppetWater {
    return mode === "wade" ? "wade" : mode === "paddle" ? "surface" : mode === "swim" ? "under" : null;
}

/** A pose as the puppet gives it: grounded ones on the ground the scene draws; the rest at their own height. */
export function puppetAt(p: Pick<ControlPose, "x" | "y" | "z" | "yaw" | "pitch" | "mode" | "moving" | "grounded" | "wall" | "silkTop"> & {roll?: number; clip?: string}): NonNullable<ReturnType<ControlPuppet["at"]>> {
    // (PC-FEEL item 7: in a jump, `leaping`: the scene plays its rig's leap.)
    return {x: p.x, z: p.z, yaw: p.yaw, moving: p.moving, water: puppetWater(p.mode), ...(p.clip === "leap" ? {leaping: true} : {}), ...(p.clip === "slither" ? {sliding: true} : {}), ...(p.clip === "run" || p.clip === "sprint" ? {hurrying: true} : {}), ...(p.grounded ? {} : {base: p.y, pitch: p.pitch, ...(p.roll ? {roll: p.roll} : {})}), ...(p.wall ? {wall: true} : {}), ...(p.silkTop !== undefined ? {silk: p.silkTop} : {}), ...(p.mode === "climb" ? {climbing: true} : {})};
}

/** The puppet for an animal whose pose comes from `pose` (the mover's, or a remote one's), with `clips` for behaviours. */
/** The signals with it held (a moment): the rest as the meters say, or rested. */
export function heldSignals(sig: Signals | null): Signals {
    return {...(sig ?? {breathless: false, exhausted: false, distressed: false, lying: false, uncomfortable: false, distressedByPlace: false, inDanger: false, noRun: false, walkFactor: 1}), held: true};
}

export function puppetOf(id: string, pose: () => ControlPose | null, clips?: () => readonly string[] | null): ControlPuppet {
    return {id, at: () => {
        const p = pose();
        return p ? puppetAt(p) : null;
    }, clips, live: true};
}

/** An island's square for tests and the HUD (half-width, m). */
export function islandHalf(island: IslandId): number {
    return ISLANDS[island].half;
}
