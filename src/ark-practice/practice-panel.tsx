"use client";

/**
 * Practice mode (decision 534): the owner steers one of their own animals on the Ark, in this browser only.
 *
 * Loaded as its own chunk, and only after the server said this reader may (`/api/ark/practice`). It drives the scene
 * through `setPuppet` (the scene draws the animal where the practice room has it, playing its own gait), the stick or
 * the keys through `input.ts`, and the core's mover, pose check and meters through `room.ts`. It writes nothing and
 * sends nothing: behaviours are animations logged to the console, Hunt and Court say "shared mode only".
 */

import {ARK_BAR_COLOUR, ARK_BAR_UNKNOWN, arkBarIconSvg, arkBarRows, type ArkBarRow} from "@/ark-scene/bar-set";
import {arkBarTone, arkEnergyBar, type ArkStatusBar, type ArkStatusBars} from "@/lib/ark-animal-status";
import {arkDayEnergy} from "@/lib/ark-day-energy";
import {lazy, Suspense, useCallback, useEffect, useRef, useState} from "react";
import {LazyTerrain} from "@/ark-control/terrain";
import {setSeaLevelSource} from "@/ark-control/sea-level";
import {ARK_ENV} from "@/ark-scene/glsl";
import {ForestSurfaces, syncForest} from "@/ark-control/forest";
import {abilitiesOf} from "@/ark-control/species";
import {CentredTerrain, practiceWildSource, type IslandPens} from "@/ark-practice/terrain";
import {flightInput, keysTilt, keysVertical, stickTilt, STICK_RADIUS_PX, tiltInput, type Tilt} from "@/ark-practice/input";
import {canopyPointsOf} from "@/ark-practice/canopy-points";
import {penBefore, PracticeRoom, practiceRefusal, SHARED_ONLY_WHY, type PracticeButton, type PracticeFrame} from "@/ark-practice/room";
import {jumpOf} from "@/ark-control/jump";
import {heldStance} from "@/ark-control/moments";
import {applySteerWords, HUD_WORDS, PROMPT_COLOUR, SENSE_ICON, type SteerPrompt} from "@/ark-scene/control/hud";
import {practicePrompt} from "@/ark-practice/practice-prompt";
import type {ArkWords} from "@/lib/ark-words";
import {ARK_STEER_AWAY_EVENT, stackClearTop} from "@/ark-scene/control/steer-chrome";
import {hangFromBranch, hangSeed, hangsWhereItLands, HangTurn} from "@/ark-scene/locomotion/bat-hang";

import type {ArkPracticeWorld} from "@/ark-scene/types";
import type {ArkAnimal, ArkPracticeState, ArkSceneHandle} from "@/ark-scene/types";

/** Live's steering lines (`ark-steer-lines.tsx`), loaded with practice's own steering: the same lines, from the scene. */
/** The practice note (the owner, 12-05: in the card's "?" and its small tag, not a bar over the world). */
const PRACTICE_NOTE = "Practice: nothing here affects the shared Ark";
const SteerLines = lazy(() => import("@/app/[locale]/(composited)/ark/ark-steer-lines"));
/** The lines' words: the steering HUD's are English (contract section 8), the relation words' English defaults. */
const LINE_WORDS = {} as ArkWords;

export type PracticePanelProps = {
    /** The animal it steers now (null: none), told to the page (its toolbar's lines switch while steering). */
    onSteering?: (id: string | null) => void;
    /** The scene (null until it is up). */
    scene: () => ArkSceneHandle | null;
    /** The reader's own animals in the read (`mine`), on both islands. */
    animals: ArkAnimal[];
    /** The reader's own away recovering on a heart (the server's reads leave them out of the snapshot). */
    recovering?: ReadonlyArray<{id: string; name: string | null}>;
    /** Every animal in the read (any owner: practice steers a local puppet nobody else sees), for Nearby and the card. */
    all?: readonly ArkAnimal[];
    /** The reader's `ark.steer` words (ANIMATIONS 12-04): the HUD's words, buttons and moment line in their language
     * even when no live control has loaded them (`applySteerWords`, English key by key). */
    steerWords?: Record<string, unknown>;
    /** The card's "Steer (practice)": the animal asked for (`n` tells two asks for the same one apart). */
    ask?: {id: string; n: number} | null;
    /**
     * SURFACES resume15 (the first-visit funnel): "Try steering" for anyone (the public `practice_trial` switch): the
     * launcher says so and lists the animals near the camera. No capture or app prompt in practice (the owner 12-05:
     * noise), while it steers or after it stops.
     */
    trial?: {signedIn: boolean} | null;
    /** Opens the launcher (a new `n` each time): the page's own "Try steering" chip, before this chunk was loaded. */
    openAsk?: number | null;
};

/** SURFACES resume15: where a newcomer's "Try steering" stands (the page's chip and the panel's launcher alike): the bottom middle, over any card. */
export const TRIAL_SPOT = "absolute inset-x-0 bottom-[calc(5.5rem+var(--ark-card-h,0px))] flex flex-col-reverse items-center gap-2 px-3";
export const TRIAL_BUTTON = "pointer-events-auto bg-primary-400 px-5 py-3 text-[15px] font-bold text-black shadow-lg hover:bg-primary-300 disabled:opacity-70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white";
/** SURFACES resume15: a first steer's animal is a walker at least this long (m): a deer, a crocodile, a fox; no snail. */
export const TRIAL_MIN_D = 0.6;
/** How near the camera is to a first steer's animal before it starts (m): close enough that its chase camera has it. */
export const TRIAL_CAMERA_M = 60;
/** How long a first steer waits for the camera to get to it (500 ms ticks: 30 s; the flight waits for its model). */
export const TRIAL_WAIT_TICKS = 60;
/** How many of the fastest the first steer is picked from (a different one on another visit). */
export const TRIAL_PICK_FROM = 8;

/**
 * SURFACES resume15 (the first-visit funnel): a newcomer's first steer, in one tap, owning nothing: a walker of some
 * size (not a fish, a bird, an urchin, a snail), steerable now near the camera first; else one of the Ark's fastest on the wild
 * island (the camera flies to it: `near` false). Null: none at all.
 */
export function trialStarter(all: readonly ArkAnimal[], nearby: readonly ArkPracticeState[] | null, pick = 0): {animal: ArkAnimal; near: boolean} | null {
    const kinds = new Map<string, ReturnType<typeof abilitiesOf> | null>();
    const kind = (slug: string) => {
        if (!kinds.has(slug)) kinds.set(slug, practiceRefusal(slug) === null ? abilitiesOf(slug) : null);
        return kinds.get(slug) ?? null;
    };
    const good = (animal: ArkAnimal) => {
        const k = !animal.mine ? kind(animal.model_slug) : null;
        return Boolean(k && k.land && !k.canFly && !k.sessile && k.walk > 0 && k.D >= TRIAL_MIN_D);
    };
    const byId = new Map(all.map((animal) => [animal.id, animal]));
    for (const r of nearby ?? []) {
        const animal = byId.get(r.id);
        if (animal && good(animal) && practiceReason(animal.model_slug, r) === null) return {animal, near: true};
    }
    const wild = all.filter((animal) => good(animal) && animal.island !== "town");
    const pool = wild.length ? wild : all.filter(good);
    if (!pool.length) return null;
    const fastest = pool.slice().sort((a, b) => kind(b.model_slug)!.sprint - kind(a.model_slug)!.sprint || a.id.localeCompare(b.id)).slice(0, TRIAL_PICK_FROM);
    return {animal: fastest[Math.abs(Math.floor(pick)) % fastest.length], near: false};
}

/** Nearby: at most this many drawn land animals not the reader's, nearest the camera. */
export const NEARBY_MOST = 12;

/** One of the reader's animals in the chooser: steerable now, or why not (shown greyed, said on a tap). */
type Choice = {id: string; name: string; animal: ArkAnimal | null; reason: string | null; distance: number | null; fly: boolean};

/**
 * The chooser's rows from what the scene draws now (not the snapshot alone: the read holds own animals the scene draws
 * in their herd, past the render distance, or not yet), steerable ones first, then the nearest.
 */
/** Why one the scene has can't be steered now, or null when it can. */
export function practiceReason(slug: string, r: ArkPracticeState | null | undefined): string | null {
    const refusal = practiceRefusal(slug);
    return refusal === "sessile" ? "Stays put" : !r?.drawn ? "Not on screen: move closer" : r.busy ? "Busy in a scene: try again soon" : null;
}

/** Nearby: the drawn land animals nearest the camera that aren't the reader's (by the scene's list), steerable first. */
export function practiceNearbyChoices(all: readonly ArkAnimal[], nearby: readonly ArkPracticeState[] | null): Choice[] {
    const byId = new Map(all.map((animal) => [animal.id, animal]));
    const rows: Choice[] = [];
    for (const r of nearby ?? []) {
        const animal = byId.get(r.id);
        if (!animal || animal.mine || practiceRefusal(animal.model_slug) !== null) continue;
        rows.push({id: animal.id, name: animal.name, animal, reason: practiceReason(animal.model_slug, r), distance: r.distance, fly: false});
        if (rows.length >= NEARBY_MOST) break;
    }
    const far = (d: number | null) => (d === null ? Number.POSITIVE_INFINITY : d);
    return rows.sort((a, b) => Number(a.reason !== null) - Number(b.reason !== null) || far(a.distance) - far(b.distance));
}

export function practiceChoices(animals: readonly ArkAnimal[], roster: readonly ArkPracticeState[] | null, recovering: ReadonlyArray<{id: string; name: string | null}>): Choice[] {
    const seen = new Map((roster ?? []).map((r) => [r.id, r]));
    const rows: Choice[] = animals.map((animal) => {
        const r = seen.get(animal.id);
        const reason = practiceReason(animal.model_slug, r);
        return {id: animal.id, name: animal.name, animal, reason, distance: r?.distance ?? null, fly: reason === "Not on screen: move closer"};
    });
    for (const away of recovering) if (!rows.some((row) => row.id === away.id)) rows.push({id: away.id, name: away.name ?? "One of yours", animal: null, reason: "Recovering", distance: null, fly: false});
    const far = (d: number | null) => (d === null ? Number.POSITIVE_INFINITY : d);
    return rows.sort((a, b) => Number(a.reason !== null) - Number(b.reason !== null) || far(a.distance) - far(b.distance) || a.name.localeCompare(b.name));
}

/** The lazy terrain's reach (m): past the wild island's edge on every world. */
const TERRAIN_HALF = 600;

/** The town's pens for its zoo's open set (the core's own, `islands.ts` islandSource), worked out once a set. */
const townPensMemo = new Map<string, Promise<IslandPens | null>>();
/** The open sets whose pens are in. */
const townPensReady = new Set<string>();
function townPensFor(world: Extract<ArkPracticeWorld, {island: "town"}>): Promise<IslandPens | null> {
    const open = [...(world.open ?? [])].sort();
    const key = open.join(",");
    let pens = townPensMemo.get(key);
    if (!pens) {
        // (Only its pens are read: they are in the town's own frame whatever sampler it is given.)
        const t0 = performance.now();
        pens = import("@/ark-practice/terrain")
            .then(({practiceTownPens}) => practiceTownPens(world.sampler, open, world.centre))
            .then((source): IslandPens => {
                townPensReady.add(key);
                console.info(`[ark practice] the town's pens: ${source.pens.length} in ${Math.round(performance.now() - t0)} ms`);
                return source;
            })
            .catch((error) => {
                console.error("[ark practice] the town's pens", error);
                return null;
            });
        townPensMemo.set(key, pens);
    }
    return pens;
}

/** Practice's terrain for an island (the town's with its pens). */
function practiceTerrain(world: ArkPracticeWorld, pens: IslandPens | null): CentredTerrain | LazyTerrain {
    // (The town island in its own square across the strait, with its pens; the wild island round the middle.)
    return world.island === "town" ? new CentredTerrain("town", world.half, world.sampler, world.centre, penBefore() ? null : pens) : new LazyTerrain(practiceWildSource(world.sampler.half ?? TERRAIN_HALF, world.sampler));
}

/** A practice room for an animal where the scene draws it (the panel's start and the development sweep). */
/**
 * Lane SURFACES (resume14 item 1): Energy where the scene has none of its own, worked out as the control server works it
 * out for a live session (`lib/ark-day-energy.ts`, from its activity as the engine reads it and its sleep on the island clock), so practice
 * and live read the same. Worked out once a minute.
 */
const dayEnergyKept = new Map<string, {minute: number; bar: ArkStatusBar | null}>();
function withDayEnergy(bars: ArkStatusBars | null, animal: ArkAnimal, activity: string | null): ArkStatusBars | null {
    if (bars?.energy) return bars;
    const minute = Math.floor(Date.now() / 60_000);
    let kept = dayEnergyKept.get(animal.id);
    if (!activity) return bars;
    if (!kept || kept.minute !== minute) {
        kept = {minute, bar: arkEnergyBar(arkDayEnergy(animal, activity, Date.now() / 1000))};
        dayEnergyKept.set(animal.id, kept);
    }
    return kept.bar ? {fed: bars?.fed ?? null, health: bars?.health ?? null, energy: kept.bar, age: bars?.age ?? null} : bars;
}

/**
 * Catch coherence (12-05): Fed as practice's meal leaves it: eating its catch, it fills toward full over the engine's
 * feed (a kill fills it, `ark-animal-status.ts` arkFed); steered off part way, it keeps what it ate. From where its own
 * bar was (half, where not known).
 */
export function withPracticeMeal(bars: ArkStatusBars | null, room: Pick<PracticeRoom, "eating" | "ateShare">): ArkStatusBars | null {
    const eating = room.eating;
    const share = Math.max(room.ateShare, eating ?? 0);
    if (!share && eating === null) return bars;
    const from = bars?.fed?.value ?? 0.5;
    const value = Math.min(from + (1 - from) * share, 1);
    const fed: ArkStatusBar = {value, tone: arkBarTone(value), state: eating !== null ? "eating" : "fed"};
    return {fed, health: bars?.health ?? null, energy: bars?.energy ?? null, age: bars?.age ?? null};
}

function practiceRoom(handle: ArkSceneHandle, animal: ArkAnimal, world: ArkPracticeWorld, terrain: CentredTerrain | LazyTerrain, at: {x: number; z: number; yaw: number; y?: number}, log: (line: string) => void): PracticeRoom {
    // (Lane CLIMB: a rider (a flea): its host as the scene has it, and its spot there if it is on it now.)
    const ride = handle.practiceRide?.(animal.id) ?? null;
    return new PracticeRoom({
        animal: {id: animal.id, slug: animal.model_slug, zone: animal.zone, area: animal.area ?? null, enclosure: animal.enclosure ?? null},
        start: at,
        terrain,
        now: performance.now(),
        // (Resume14 item 5c: its dung and urine moments on the world's clock, as the wild ones' and live's.)
        clock: handle.worldNow ?? (() => Date.now()),
        log,
        hasClip: handle.puppetClips?.(animal.model_slug) ?? undefined,
        // (The town's as the server's solids have them: each raised pool's rim as drawn, `practiceTownPens`.)
        colliders: (terrain instanceof CentredTerrain ? terrain.colliders : null) ?? world.sampler.colliders ?? null,
        movers: world.island === "town" ? world.movers ?? null : null,
        // (Lane SURFACES: the other animals as drawn are solid to it.)
        bodies: handle.animalBodies?.(animal.id) ?? null,
        hostOf: handle.practiceHost ?? null,
        waterSurface: world.sampler.waterSurfaceSmooth ? (x: number, z: number) => world.sampler.waterSurfaceSmooth!(x, z) : world.sampler.waterSurface ? (x: number, z: number) => world.sampler.waterSurface!(x, z) : null,
        // (Lane CLIMB: a clinger walks over the town's drawn roofs.)
        climbTop: (world.sampler as {climbTop?: (x: number, z: number) => number | null}).climbTop ?? null,
        // (ZOO-FIX: the dome's boardwalk: up its ramp and along its deck.)
        walkTop: world.sampler.walkTop ? (x: number, z: number) => world.sampler.walkTop!(x, z) : null,
        // (A bug up in a tree walks its leaves, branches and bark: the drawn trees' own places, `canopy-walk.ts`.)
        canopy: (x: number, z: number, r: number) => canopyPointsOf(world.sampler, x, z, r),
        // (Lane ARBOREAL: a tree-dweller's canopy range while the server's switch is on: Space crosses to the next tree.)
        range: handle.practiceRange?.(animal.id) ?? null,
        // (PRACTICE-PEN: where the town keeps it as drawn: its tank, cage, vivarium, room or zoo house.)
        kept: world.island === "town" ? world.kept ?? null : null,
        rideHost: ride?.host ?? null,
        rideOn: ride?.spot ?? null
    });
}

const NOTICES: Record<NonNullable<PracticeFrame["notice"]>, string> = {
    cant_swim: "Too deep to swim here",
    cant_climb: "It can't climb that",
    terrain: "It can't go there",
    steep: "Too steep",
    pen: "That's another pen",
    paddle: "Too far to paddle"
};

/** A button's word: the behaviour's own name from its kind's data, or Hunt or Court. */
export function buttonLabel(b: PracticeButton): string {
    return b.kind === "behaviour" ? b.behaviour.label : HUD_WORDS.actions[b.kind];
}

type Running = {room: PracticeRoom; animal: ArkAnimal; frame: PracticeFrame | null; /** Lane SURFACES: the wild island's logging as drawn (`ark-control/forest.ts`). */ forest: ForestSurfaces | null; /** Resume14 item 5c: the last moment whose mark it left. */ marked?: string};

export default function PracticePanel({scene, animals, recovering = [], all = [], ask = null, trial = null, openAsk = null, steerWords, onSteering}: PracticePanelProps) {
    useEffect(() => {
        if (steerWords) applySteerWords(steerWords);
    }, [steerWords]);
    const [open, setOpen] = useState(false);
    // (No capture or app prompts in practice, the owner 12-05: no card after a trial stops ("noise"), no line while it
    // steers. The Practice pill says what it is.)
    const [choices, setChoices] = useState<Choice[]>([]);
    const [nearby, setNearby] = useState<Choice[]>([]);
    const [steering, setSteering] = useState<ArkAnimal | null>(null);
    const [hud, setHud] = useState<{stamina: number; habitat: number; bars?: ArkStatusBars | null; notice: string | null; water?: boolean; canFly?: boolean; aloft?: boolean; flight?: string | null; encounter?: string | null} | null>(null);
    const [toast, setToast] = useState<string | null>(null);
    const [touch, setTouch] = useState(false);
    const [knob, setKnob] = useState<{x: number; y: number} | null>(null);
    /** The steered kind's own buttons (keys 1–6), and whether it jumps. */
    const [buttons, setButtons] = useState<readonly PracticeButton[]>([]);
    /** PC-FEEL item 1: why each button can't play here and now (null: it plays), refreshed with the HUD. */
    const [refusals, setRefusals] = useState<ReadonlyArray<string | null>>([]);
    // (Coordinator 70 for the owner, 12-05: live's guidance in practice: the prompt. The lines' switch is the toolbar's own.)
    const [prompt, setPrompt] = useState<SteerPrompt | null>(null);
    const [jumps, setJumps] = useState(false);
    /** The steering card's "?": the controls and the practice note (the owner, 12-05: not a bar over the world). */
    const [help, setHelp] = useState(false);
    const steeringId = steering?.id ?? null;
    useEffect(() => {
        onSteering?.(steeringId);
        return () => onSteering?.(null);
    }, [steeringId, onSteering]);
    /** PC-FEEL: an animal under live control (the scene's `controlling`): the launcher is put away, its HUD panel stands there. */
    const [liveOn, setLiveOn] = useState(false);
    useEffect(() => {
        const timer = window.setInterval(() => setLiveOn(Boolean(scene()?.controlling?.())), 500);
        return () => window.clearInterval(timer);
    }, [scene]);
    /** Space on land, or the touch Jump button, since the last frame. */
    const jumpPressed = useRef(false);
    const running = useRef<Running | null>(null);
    const keys = useRef(new Set<string>());
    const stick = useRef<{id: number; x0: number; y0: number; tilt: Tilt} | null>(null);
    // (PC-FEEL, owner 12-05 "the steering card overlaps a pill label": the card under the page's left stack, as live's;
    // the live log stays, clear of it: `steer-chrome.ts`.)
    const card = useRef<HTMLDivElement | null>(null);
    useEffect(() => {
        if (!steering) return;
        const place = () => {
            const el = card.current;
            const root = el?.offsetParent;
            if (!el || !(root instanceof HTMLElement)) return;
            const want = `${stackClearTop(root)}px`;
            if (el.style.top !== want) el.style.top = want;
        };
        place();
        const timer = setInterval(place, 250);
        return () => clearInterval(timer);
    }, [steering]);
    const runHeld = useRef(false);
    /** The touch Up and Down buttons held (in the water): 1, −1 or 0. */
    const depthHeld = useRef(0);
    /** F or the touch Fly / Land button pressed since the last frame; a landing asked for, held until it is down. */
    const flyPressed = useRef(false);
    /** Space pressed since the last frame (a jump on land). */
    const spaceEdge = useRef(false);
    const landing = useRef(false);

    useEffect(() => {
        setTouch(window.matchMedia?.("(pointer: coarse)").matches ?? false);
    }, []);

    const say = useCallback((text: string) => {
        setToast(text);
        window.setTimeout(() => setToast((now) => (now === text ? null : now)), 2600);
    }, []);

    // POWERS IN THE ARK (coordinator 70, 12-05): its button or hunt that is its kind's Power says "Power moment"
    // (`power-moments.ts`, loaded when a steer starts, never with /ark's first JavaScript).
    const powers = useRef<typeof import("@/ark-scene/live/power-moments") | null>(null);
    useEffect(() => {
        if (!steering || powers.current) return;
        void import("@/ark-scene/live/power-moments").then((module) => {
            powers.current = module;
        }).catch(() => undefined);
    }, [steering]);
    const powerMoment = useCallback((slug: string, triggers: ReadonlyArray<import("@/ark-scene/live/power-moments").ArkPowerTrigger>) => {
        for (const trigger of triggers) {
            const text = powers.current?.powerMomentOf(slug, trigger, {powerMoment: HUD_WORDS.powerMoment}) ?? null;
            if (text) return text;
        }
        return null;
    }, []);

    const stop = useCallback(() => {
        running.current = null;
        setSeaLevelSource(null);
        scene()?.practiceCaughtClear?.();
        scene()?.setPuppet?.(null);
        setSteering(null);
        setHud(null);
        setPrompt(null);
        setKnob(null);
        stick.current = null;
    }, [scene, trial]);
    // (The owner, 12-05: another animal chosen while steering ends the practice and selects it, no Stop needed.)
    useEffect(() => {
        if (!steering) return;
        const away = () => stop();
        window.addEventListener(ARK_STEER_AWAY_EVENT, away);
        return () => window.removeEventListener(ARK_STEER_AWAY_EVENT, away);
    }, [steering, stop]);

    const start = useCallback(
        async (animal: ArkAnimal) => {
            const handle = scene();
            const world = handle?.practiceSampler?.(animal.id) ?? null;
            const drawn = handle?.puppetStart?.(animal.id) ?? null;
            if (!handle?.setPuppet || !world || !drawn) {
                say(drawn ? "The island is still being built: try again in a moment" : "Find it on the island first: it isn't drawn yet");
                return;
            }
            // (The town's pens: worked out once, then at once.)
            if (world.island === "town" && !townPensReady.has([...(world.open ?? [])].sort().join(","))) say("Getting its pen ready…");
            const pens = world.island === "town" ? await townPensFor(world) : null;
            // (Development: `__arkPracticeStartAt = {x, z, yaw, y?}` starts it there instead, for set routes and stills.)
            const override = process.env.NODE_ENV !== "production" ? (window as unknown as {__arkPracticeStartAt?: {x: number; z: number; yaw: number; y?: number} | null}).__arkPracticeStartAt : null;
            const at = override ?? handle.puppetStart?.(animal.id) ?? drawn;
            let room: PracticeRoom;
            const terrain = practiceTerrain(world, pens);
            // (PC-FEEL: it floats on the sea as the scene draws it now, the tide's level, `sea-level.ts`.)
            setSeaLevelSource(() => ARK_ENV.seaLevel.value);
            try {
                room = practiceRoom(handle, animal, world, terrain, at, (line) => console.info(line));
                // (SENSES, owner 12-04: practice senses as the engine would with every sense switch on: nothing is recorded.)
                handle.setSenses?.({wind: true, trails: true, calls: true});
            } catch (error) {
                // (The real reason, in the console and for the development probe: the toast's words were a guess.)
                console.error("[ark practice] refused", animal.model_slug, at, world.island, error);
                if (process.env.NODE_ENV !== "production") (window as unknown as {__arkPracticeError?: unknown}).__arkPracticeError = {slug: animal.model_slug, at, island: world.island, error: String((error as Error)?.stack ?? error)};
                say(/out of the water/.test(String(error)) ? "It can't be steered from where it is (out of the water)" : "It can't be steered just now");
                setSeaLevelSource(null);
                return;
            }
            if (process.env.NODE_ENV !== "production") (window as unknown as {__arkPracticeCanopy?: unknown}).__arkPracticeCanopy = (x: number, z: number, r: number) => canopyPointsOf(world.sampler, x, z, r);
            // (Lane SURFACES: felled trees gone, stumps, logs and limbs solid, saplings their drawn size, as the scene has them.)
            const forest = world.island === "wild" && handle.forestNow ? new ForestSurfaces(terrain) : null;
            if (forest) syncForest(forest, handle.forestNow?.());
            const run: Running = {room, animal, frame: null, forest};
            // (PC-FEEL movement 13: a bat held still on a branch hangs under it by its feet, head down: `bat-hang.ts`.)
            const hangs = hangsWhereItLands(animal.model_slug, room.a.canFly);
            const turn = new HangTurn();
            const seed = hangSeed(animal.id);
            const ok = handle.setPuppet({
                id: animal.id,
                at: () => {
                    const f = run.frame;
                    if (!f) return {x: at.x, z: at.z, yaw: at.yaw, moving: false, ...(at.y !== undefined ? {base: at.y} : {})};
                    const water: "wade" | "surface" | "under" | null = f.mode === "wade" ? "wade" : f.mode === "paddle" ? "surface" : f.mode === "swim" ? "under" : null;
                    const drawn = {x: f.x, z: f.z, yaw: f.yaw, moving: f.moving, water, aloft: f.aloft, surface: f.surface, ride: f.ride, ...(f.clip === "leap" ? {leaping: true} : {}), ...(f.clip === "slither" ? {sliding: true} : {}), ...(f.clip === "run" || f.clip === "sprint" ? {hurrying: true} : {}), ...(f.grounded ? {} : {base: f.y, pitch: f.pitch, ...(f.roll ? {roll: f.roll} : {})})};
                    // (Resume14 item 5c: in its moment, its stance: a squat, a leg lifted, a cat's spray, as live's.)
                    const m = f.moment;
                    const held = m && !f.moving ? heldStance(m.kind, (handle.worldNow?.() ?? Date.now()) / 1000 - m.start, m.until - m.start, animal.model_slug, animal.id, room.a.D) : null;
                    if (held) return {...drawn, pitch: (f.grounded ? 0 : f.pitch) + held.pitch, roll: (f.grounded ? 0 : f.roll ?? 0) + held.roll};
                    if (!hangs) return drawn;
                    const nowS = performance.now() / 1000;
                    return hangFromBranch(drawn, turn.step(f.mode === "climb" && Boolean(f.surface) && !f.moving, nowS), Math.max(room.a.D, 0.03), nowS, seed);
                },
                clips: () => run.frame?.clips ?? null,
                // (PC-FEEL item 3: in a hunt's rush, prey near scatter from it as from a chase.)
                chasing: () => run.room.chasing
            });
            if (!ok) {
                say("It can't be steered just now (it's busy in a scene)");
                return;
            }
            console.info(`[ark practice] steering ${animal.model_slug} (practice: nothing is sent or recorded)`);
            running.current = run;
            // (The owner, 12-05: its own catch in the page's live log, "Your … caught …", as live's.)
            room.onCaught = (preyId) => {
                handle.steeredAct?.({id: `practice:${animal.id}:${Date.now()}`, animalId: animal.id, by: null, mine: true, otherId: preyId, act: {kind: "hunt", ate: true}});
                // (Catch coherence, 12-05: dead for this practice, its body where it fell, and the hunter eats it.)
                const meal = handle.practiceCaught?.(preyId, animal.id) ?? null;
                if (meal) room.eatCatch(preyId, meal.seconds, performance.now());
            };
            // (Coordinator 70, 12-05: "prey at the mouth": it eats with its mouth on the carcass, wherever the catch's
            // lunge left it.)
            room.onMealStart = (preyId) => handle.practiceMealAt?.(preyId, animal.id);
            setButtons(room.buttons);
            setJumps(jumpOf(room.a) !== null || room.hopper);
            setSteering(animal);
            setOpen(false);
            setPrompt(null);
        },
        [scene, say]
    );
    // The town's pens, worked out once the town is drawn (a few seconds' work), so the first steer there starts at once.
    useEffect(() => {
        let done = false;
        const timer = window.setInterval(() => {
            if (done) return;
            const handle = scene();
            const town = all.find((a) => a.island === "town" && handle?.puppetStart?.(a.id));
            const world = town ? handle?.practiceSampler?.(town.id) ?? null : null;
            if (world?.island !== "town") return;
            done = true;
            window.clearInterval(timer);
            void townPensFor(world);
        }, 2000);
        return () => window.clearInterval(timer);
    }, [all, scene]);
    // Development: start practice on any listed animal by its slug or id (`__arkPracticeTry("domestic-horse")`).
    useEffect(() => {
        if (process.env.NODE_ENV === "production") return;
        const all = [...choices, ...nearby];
        (window as unknown as {__arkPracticeTry?: unknown}).__arkPracticeTry = (key: string) => {
            const hit = all.find((c) => c.animal && (c.id === key || c.animal.model_slug === key));
            if (!hit?.animal) return {listed: all.map((c) => c.animal?.model_slug ?? c.name)};
            start(hit.animal);
            return {started: hit.animal.model_slug};
        };
    }, [choices, nearby, start]);

    // Development: steer each listed animal headless from where it is drawn, each way in turn (W, A, S, D for `seconds`
    // each, the camera looking north), and say how far it got, where it ended and what refused it (`__arkPracticeSweep`).
    useEffect(() => {
        if (process.env.NODE_ENV === "production") return;
        (window as unknown as {__arkPracticeSweep?: unknown}).__arkPracticeSweep = async (ids: string[], seconds = 2) => {
            const handle = scene();
            const rows: unknown[] = [];
            for (const id of ids) {
                const animal = all.find((a) => a.id === id) ?? animals.find((a) => a.id === id);
                const world = handle?.practiceSampler?.(id) ?? null;
                const at = handle?.puppetStart?.(id) ?? null;
                if (!handle || !animal || !world || !at) {
                    rows.push({id, error: !animal ? "not listed" : !at ? "not drawn" : "no world"});
                    continue;
                }
                const pens = world.island === "town" ? await townPensFor(world) : null;
                const terrain = practiceTerrain(world, pens);
                const ways: Record<string, unknown> = {};
                let facts: unknown = null;
                let bound: string | null = null;
                for (const key of ["KeyW", "KeyA", "KeyS", "KeyD"]) {
                    const lines: string[] = [];
                    let room: PracticeRoom;
                    try {
                        room = practiceRoom(handle, animal, world, terrain, at, (line) => lines.push(line));
                        facts = {area: room.facts.area, enclosure: room.facts.enclosure, pen: room.facts.pen ?? null};
                    } catch (error) {
                        ways[key] = {error: String(error).slice(0, 120)};
                        continue;
                    }
                    bound = lines.find((l) => l.includes("its pen")) ?? bound;
                    const input = tiltInput(keysTilt(new Set([key])), 0, false);
                    let t = performance.now();
                    let f: PracticeFrame | null = null;
                    const notices: Record<string, number> = {};
                    // (Its first frame's height and the lowest it went: a start that sinks through its floor.)
                    let y0: number | null = null;
                    let low = Infinity;
                    for (let i = 0; i < seconds * 60; i++) {
                        t += 1000 / 60;
                        f = room.step(input, 1 / 60, t);
                        y0 ??= f.y;
                        low = Math.min(low, f.y);
                        if (f.notice) notices[f.notice] = (notices[f.notice] ?? 0) + 1;
                    }
                    const refused: Record<string, number> = {};
                    for (const l of lines) {
                        const m = /refused \((\w+)\)/.exec(l);
                        if (m) refused[m[1]] = (refused[m[1]] ?? 0) + 1;
                    }
                    const endPen = f ? ("penAt" in terrain ? terrain.penAt(f.x, f.z) : terrain.cell(f.x, f.z)?.pen ?? 0) : null;
                    ways[key] = {moved: f ? +Math.hypot(f.x - at.x, f.z - at.z).toFixed(2) : 0, endPen, notices, refused, mode: f?.mode ?? null, aloft: f?.aloft ?? null, y: f ? +f.y.toFixed(2) : null, y0: y0 === null ? null : +y0.toFixed(2), low: +low.toFixed(2), end: f ? [+f.x.toFixed(1), +f.z.toFixed(1)] : null, held: lines.filter((l) => !/refused|its pen/.test(l)).slice(0, 3)};
                }
                const ab = abilitiesOf(animal.model_slug);
                rows.push({id, slug: animal.model_slug, area: animal.area ?? null, enclosure: animal.enclosure ?? null, at: [+at.x.toFixed(1), +at.z.toFixed(1), +(at.y ?? 0).toFixed(2)], bound, facts, ways, pace: +Math.max(ab.walk, ab.swim, ab.paddle, ab.climb).toFixed(4)});
            }
            return rows;
        };
        // (Development: one animal's start as practice sees it: its spot, its place, the cells and the solids round it, a trace.)
        (window as unknown as {__arkPracticeProbe?: unknown}).__arkPracticeProbe = async (id: string, key = "KeyW", frames = 40) => {
            const handle = scene();
            const animal = all.find((a) => a.id === id) ?? animals.find((a) => a.id === id);
            const world = handle?.practiceSampler?.(id) ?? null;
            const at = handle?.puppetStart?.(id) ?? null;
            if (!handle || !animal || !world || !at) return {id, error: "not drawn"};
            const pens = world.island === "town" ? await townPensFor(world) : null;
            const terrain = practiceTerrain(world, pens);
            const lines: string[] = [];
            let room: PracticeRoom;
            try {
                room = practiceRoom(handle, animal, world, terrain, at, (l) => lines.push(l));
            } catch (error) {
                const c = terrain.cell(at.x, at.z);
                return {id, slug: animal.model_slug, error: String(error).slice(0, 100), at, kept: world.island === "town" ? world.kept ?? null : null, cell: c ? {f: c.flags, h: c.height, d: c.depth, s: c.surface} : null, lines};
            }
            const inner = room as unknown as {terrain: typeof terrain; mover: {x: number; z: number; y: number; mode: string}};
            const cellAt = (x: number, z: number) => {
                const c = inner.terrain.cell(x, z);
                return c ? {f: c.flags, h: +c.height.toFixed(2), d: +c.depth.toFixed(2), pen: c.pen, sl: +c.slope.toFixed(2)} : null;
            };
            const m0 = {...inner.mover};
            const ring = [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dz]) => ({dx, dz, ...cellAt(m0.x + dx, m0.z + dz), base: cellAt(m0.x + dx, m0.z + dz) && terrain.cell(m0.x + dx, m0.z + dz)?.flags}));
            const near = (world.sampler.colliders?.near(m0.x, m0.z, 1.5) ?? []).map((c) => ({id: c.id, kind: c.kind, soft: c.soft ?? false, y0: +c.y0.toFixed(2), y1: +c.y1.toFixed(2)}));
            const input = tiltInput(keysTilt(new Set([key])), 0, false);
            let t = performance.now();
            const trace: unknown[] = [];
            for (let i = 0; i < frames; i++) {
                t += 1000 / 60;
                const f = room.step(input, 1 / 60, t);
                if (i % 5 === 0) trace.push([+f.x.toFixed(2), +f.z.toFixed(2), +f.y.toFixed(2), f.mode, +f.speed.toFixed(2), f.notice]);
            }
            return {id, slug: animal.model_slug, at, start: m0, kept: world.island === "town" ? world.kept ?? null : null, ring, near, trace, lines: lines.slice(0, 12)};
        };
    }, [all, animals, scene]);

    const press = useCallback(
        (button: PracticeButton) => {
            const run = running.current;
            if (!run) return;
            const result = run.room.press(button, performance.now(), touch);
            const slug = run.animal.model_slug;
            const own = (b: {id: string; source: string}) => (b.source === "defence" ? `defence:${b.id}` : `recipe:${b.id}`) as `defence:${string}` | `recipe:${string}`;
            if (result.kind === "shared_only") say(SHARED_ONLY_WHY[result.button]);
            else if (result.kind === "refused") say(result.why);
            else if (result.kind === "hunt") {
                const moment = powerMoment(slug, ["hunt"]);
                say(moment ? `${result.line} · ${moment}` : result.line);
            } else if (result.kind === "hunt_off" || result.kind === "raid") say(result.line);
            else if (result.kind === "court") {
                // (PC-FEEL rule C: its partner answers, or not; a rival may square up. Practice: nothing recorded.)
                const answer = scene()?.practiceCourt?.(run.animal.id, result.behaviour.clips);
                const moment = powerMoment(slug, ["court", own(result.behaviour)]);
                if (answer || moment) say([answer?.line, moment].filter(Boolean).join(" · "));
            } else if (result.kind === "played") {
                const moment = powerMoment(slug, [own(result.behaviour)]);
                if (moment) say(moment);
            }
        },
        [say, touch, scene, powerMoment]
    );

    // The chooser: what the scene draws now, again each second while it is open.
    useEffect(() => {
        if (!open) return;
        const read = () => {
            setChoices(practiceChoices(animals, scene()?.practiceRoster?.() ?? null, recovering));
            // (Asked a few more than shown: the swimmers and the reader's own among them are left out.)
            setNearby(practiceNearbyChoices(all, scene()?.practiceNearby?.(NEARBY_MOST * 3) ?? null));
        };
        read();
        const timer = window.setInterval(read, 1000);
        return () => window.clearInterval(timer);
    }, [open, animals, recovering, all, scene]);

    const choose = useCallback(
        (c: Choice) => {
            if (!c.reason && c.animal) return start(c.animal);
            say(`${c.name}: ${c.reason}`);
            // (Off screen: the camera flies to it; chosen, it is drawn one by one, and steerable once it is in view.)
            if (c.fly) scene()?.select(c.id, true);
        },
        [scene, say, start]
    );

    // SURFACES resume15: "Try steering", owning nothing: straight into a good one (`trialStarter`); the camera flies to it
    // first when none is near. The chooser opens only when there is none, or it isn't drawn within 10 s.
    const trialFly = useRef<number | null>(null);
    const trialGo = useCallback(() => {
        if (trialFly.current !== null) window.clearInterval(trialFly.current);
        trialFly.current = null;
        const picked = trialStarter(all, scene()?.practiceNearby?.(NEARBY_MOST * 3) ?? null, Math.random() * TRIAL_PICK_FROM);
        if (!picked) return setOpen(true);
        setOpen(false);
        const id = picked.animal.id;
        // (Steered once the camera is with it, its flight over: the scene's chase camera then follows it.)
        const there = () => {
            const handle = scene();
            const state = handle?.practiceState?.(id) ?? null;
            return Boolean(handle && !handle.flying?.() && state?.distance != null && state.distance <= TRIAL_CAMERA_M && practiceReason(picked.animal.model_slug, state) === null);
        };
        const go = () => {
            const handle = scene();
            handle?.select(null);
            handle?.follow(id);
            void start(picked.animal);
        };
        console.info(`[ark practice] try steering: ${picked.animal.model_slug} ${id}${picked.near ? " (near)" : ""}`);
        if (there()) return go();
        scene()?.select(id, true);
        say(`Off to a ${picked.animal.name}…`);
        let tries = 0;
        trialFly.current = window.setInterval(() => {
            if (!alive.current) {
                window.clearInterval(trialFly.current!);
                trialFly.current = null;
            } else if (there()) {
                window.clearInterval(trialFly.current!);
                trialFly.current = null;
                go();
            } else if (++tries >= TRIAL_WAIT_TICKS) {
                window.clearInterval(trialFly.current!);
                trialFly.current = null;
                setOpen(true);
            }
        }, 500);
    }, [all, scene, say, start]);
    // (Mounted: the wait ends itself once the panel is gone; an unmount and mount again (React's dev check) keeps it.)
    const alive = useRef(true);
    useEffect(() => {
        alive.current = true;
        return () => {
            alive.current = false;
        };
    }, []);
    const trialFirst = Boolean(trial && !animals.length);
    // The page's own "Try steering" chip (pressed before this chunk was in): the same.
    const openSeen = useRef<number | null>(null);
    useEffect(() => {
        // (Once a press: an effect run twice (React's dev check) is not a second press.)
        if (!openAsk || openSeen.current === openAsk) return;
        openSeen.current = openAsk;
        if (!trialFirst) setOpen(true);
        else if (!running.current) trialGo();
        // (Only a new press.)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [openAsk]);

    // The card's "Steer (practice)": any animal the scene draws; one that can't be steered says why.
    useEffect(() => {
        if (!ask) return;
        const animal = all.find((a) => a.id === ask.id) ?? animals.find((a) => a.id === ask.id);
        if (!animal) return;
        const reason = practiceReason(animal.model_slug, scene()?.practiceState?.(animal.id) ?? null);
        if (reason) say(`${animal.name}: ${reason}`);
        else {
            if (running.current) stop();
            start(animal);
        }
        // (Only a new ask: not when the read or the lists change.)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ask]);

    // The loop: input → the room → the scene reads the frame.
    useEffect(() => {
        if (!steering) return;
        let raf = 0;
        let last = performance.now();
        let hudAt = 0;
        const touchNow = window.matchMedia?.("(pointer: coarse)").matches ?? false;
        const frame = () => {
            raf = requestAnimationFrame(frame);
            const run = running.current;
            if (!run) return;
            const now = performance.now();
            const dt = Math.min((now - last) / 1000, 0.1);
            last = now;
            const tilt = stick.current ? stick.current.tilt : keysTilt(keys.current);
            const yaw = scene()?.cameraYaw?.() ?? 0;
            const moved = tiltInput(tilt, yaw, runHeld.current || keys.current.has("ShiftLeft") || keys.current.has("ShiftRight"));
            // (Up and down: a swimmer's depth, from the keys or the touch buttons.)
            const vertical = depthHeld.current || keysVertical(keys.current);
            // (Development: `__arkPracticeSteerTo = {x, z}` walks it there, for the encounter stills.)
            const to = process.env.NODE_ENV !== "production" ? (window as unknown as {__arkPracticeSteerTo?: {x: number; z: number; run?: boolean} | null}).__arkPracticeSteerTo : null;
            const toward = to && run.frame && Math.hypot(to.x - run.frame.x, to.z - run.frame.z) > 0.3 ? {...moved, dirX: (to.x - run.frame.x) / Math.hypot(to.x - run.frame.x, to.z - run.frame.z), dirZ: (to.z - run.frame.z) / Math.hypot(to.x - run.frame.x, to.z - run.frame.z), amount: 1, run: Boolean(to.run)} : moved;
            const plain = vertical ? {...toward, vertical} : toward;
            let input = plain;
            // (PC-FEEL item 5: Space on land takes a flyer up, a beetle as a bird, as live does: `jump.ts` landSpace.)
            if (run.room.a.canFly && (run.frame?.mode ?? "ground") === "ground" && !run.frame?.ride && spaceEdge.current && keys.current.has("Space")) {
                flyPressed.current = true;
                spaceEdge.current = false;
            }
            if (run.room.a.canFly) {
                // A flyer: F (or Fly) takes off and lands; Space or E flaps and climbs, Q or C sinks, Shift stoops.
                const k = keys.current;
                const shift = k.has("ShiftLeft") || k.has("ShiftRight");
                const flight = flightInput(plain, run.frame?.mode ?? "ground", {flyPressed: flyPressed.current, up: vertical > 0, down: vertical < 0, dive: shift}, landing.current);
                input = flight.input;
                landing.current = flight.landing;
            }
            flyPressed.current = false;
            // A jump: Space on land (in the water or the air Space is up), or the touch Jump button.
            // (Lane CLIMB: a flea on its host jumps off it.)
            const onFoot = (run.frame?.mode ?? "ground") === "ground" || Boolean(run.frame?.ride);
            if (onFoot && (jumpPressed.current || (keys.current.has("Space") && spaceEdge.current))) input = {...input, jump: true, vertical: 0};
            jumpPressed.current = false;
            spaceEdge.current = false;
            if (run.forest) syncForest(run.forest, scene()?.forestNow?.());
            // (Lane CLIMB: on a host the stick steers in the rider's own frame: its tilt as it is.)
            run.frame = run.room.step(input, dt, now, {tilt});
            // (Resume14 item 5c: its moment leaves its mark where it stands, once, drawn as the wild ones' are.)
            const moment = run.frame.moment;
            if (moment && run.marked !== moment.key) {
                run.marked = moment.key;
                scene()?.leaveMark?.(`practice:${moment.key}`, {x: moment.x, z: moment.z, yaw: moment.yaw, length: run.room.a.D, slug: run.animal.model_slug, kind: moment.kind, at: moment.start});
            }
            // (Development: the room's frame now, for the probes.)
            if (process.env.NODE_ENV !== "production") (window as unknown as {__arkPracticeFrame?: unknown}).__arkPracticeFrame = run.frame;
            if (now - hudAt > 250) {
                hudAt = now;
                const f = run.frame;
                // (PC-FEEL item 2: what the animals near it are doing about it, and whether it may court.)
                const handle = scene();
                const met = handle?.practiceEncounter?.(run.animal.id) ?? null;
                if (met) run.room.setCourt(met.court);
                // (PC-FEEL item 3: the nearest prey its kind eats, and where a prey is drawn, for Hunt's autopilot.)
                // (Coordinator 70, 12-05: prey only in its reach; why not, for Hunt's greyed line; and each frame whether its hunt's still is.)
                if (handle?.practicePrey) run.room.setPrey(handle.practicePrey(run.animal.id), (id) => handle.practicePreyAt?.(id) ?? null, handle.practicePreyWhy?.(run.animal.id) ?? null, (id) => handle.practicePreyReach?.(run.animal.id, id) ?? null);
                // (PC-FEEL egg raids: the nearest drawn nest its kind raids, by the engine's table (the scene's); a raid held off plays the guard.)
                const nest = handle?.practiceNest?.(run.animal.id) ?? null;
                run.room.setNest(nest && nest.odds !== undefined ? {broodId: nest.broodId, name: nest.name, x: nest.x, z: nest.z, odds: nest.odds} : null);
                // (An egg eater with no Hunt: Eat eggs, by the table.)
                const eats = handle?.practiceEatsEggs?.(run.animal.id) ?? null;
                if (eats !== null && run.room.setEatsEggs(eats)) setButtons(run.room.buttons);
                const drove = run.room.takeDroveOff();
                if (drove) handle?.liveNestDefended?.(drove, run.animal.id);
                setHud({stamina: f.stamina, habitat: f.habitat, bars: withPracticeMeal(withDayEnergy(handle?.animalStatus?.(run.animal.id)?.bars ?? null, run.animal, handle?.animalActivity?.(run.animal.id) ?? null), run.room), notice: f.moment ? HUD_WORDS.moment : f.hint ?? (f.notice ? NOTICES[f.notice] : null), water: f.mode === "swim" || f.mode === "paddle", canFly: run.room.a.canFly, aloft: f.aloft, flight: f.flight, encounter: run.room.huntLine ?? met?.line ?? null});
                const next = practicePrompt({
                    buttons: run.room.buttons,
                    threat: handle?.liveThreat?.(run.animal.id) ?? null,
                    prey: handle?.practicePrey?.(run.animal.id) ?? null,
                    nest: nest !== null,
                    partner: handle?.liveCourt?.(run.animal.id) ?? null,
                    stamina: f.stamina,
                    busy: run.room.huntLine !== null
                });
                setPrompt((p) => (p?.text === next?.text && p?.sense === next?.sense ? p : next));
                // (PC-FEEL item 1: its rig came in after it was steered: its buttons are the ones it can play.)
                if (run.room.rig === false) {
                    const handle = scene();
                    const state = handle?.puppetRig?.(run.animal.model_slug) ?? "ready";
                    const has = state === "ready" ? handle?.puppetClips?.(run.animal.model_slug) ?? null : null;
                    if (has || state === "none") {
                        run.room.setClips(has);
                        setButtons(run.room.buttons);
                    }
                }
                setRefusals(run.room.buttons.map((b) => run.room.refusal(b, touchNow)));
            }
        };
        raf = requestAnimationFrame(frame);
        return () => cancelAnimationFrame(raf);
    }, [steering, scene]);

    // The keys (desktop): WASD or the arrows, Shift to run, 1-5 the buttons, Escape to stop.
    useEffect(() => {
        if (!steering) return;
        const typing = (event: KeyboardEvent) => event.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName);
        const down = (event: KeyboardEvent) => {
            if (typing(event)) return;
            if (event.code === "Escape") return stop();
            const index = /^[1-6]$/.test(event.key) ? Number(event.key) - 1 : -1;
            const pressed = index >= 0 ? running.current?.room.buttons[index] : undefined;
            if (pressed) return press(pressed);
            if (event.code === "Space" && !event.repeat) spaceEdge.current = true;
            if (event.code === "KeyF") {
                if (!event.repeat) flyPressed.current = true;
                event.preventDefault();
                return;
            }
            if (/^(Key[WASDQEC]|Space|Arrow(Up|Down|Left|Right)|Shift(Left|Right))$/.test(event.code)) {
                keys.current.add(event.code);
                // (Movement only, owner 11-30: not the page's scroll, the world's arrow-key panning or a card's paging.)
                event.preventDefault();
                event.stopPropagation();
            }
        };
        document.documentElement.dataset.arkSteering = "1";
        // (Page Up/Down, Home/End: no scrolling the page under the steered animal either.)
        const noScroll = (event: KeyboardEvent) => {
            if (!typing(event) && /^(PageUp|PageDown|Home|End)$/.test(event.code)) event.preventDefault();
        };
        window.addEventListener("keydown", noScroll, true);
        const held = keys.current;
        const up = (event: KeyboardEvent) => held.delete(event.code);
        const blur = () => held.clear();
        window.addEventListener("keydown", down, true);
        window.addEventListener("keyup", up);
        window.addEventListener("blur", blur);
        return () => {
            delete document.documentElement.dataset.arkSteering;
            window.removeEventListener("keydown", noScroll, true);
            window.removeEventListener("keydown", down, true);
            window.removeEventListener("keyup", up);
            window.removeEventListener("blur", blur);
            held.clear();
        };
    }, [steering, press, stop]);

    // Leaving the page: the animal goes back to its own life.
    useEffect(() => () => {
        setSeaLevelSource(null);
        scene()?.practiceCaughtClear?.();
        scene()?.setPuppet?.(null);
    }, [scene]);

    const stickDown = (event: React.PointerEvent<HTMLDivElement>) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        stick.current = {id: event.pointerId, x0: event.clientX, y0: event.clientY, tilt: {x: 0, y: 0}};
        setKnob({x: 0, y: 0});
    };
    const stickMove = (event: React.PointerEvent<HTMLDivElement>) => {
        const s = stick.current;
        if (!s || s.id !== event.pointerId) return;
        const dx = event.clientX - s.x0;
        const dy = event.clientY - s.y0;
        s.tilt = stickTilt(dx, dy);
        const len = Math.hypot(dx, dy);
        const k = len > STICK_RADIUS_PX ? STICK_RADIUS_PX / len : 1;
        setKnob({x: dx * k, y: dy * k});
    };
    const stickUp = (event: React.PointerEvent<HTMLDivElement>) => {
        if (stick.current?.id !== event.pointerId) return;
        stick.current = null;
        setKnob(null);
    };

    const chip = "pointer-events-auto rounded-full bg-black/55 px-3 py-2 text-[13px] font-semibold text-white backdrop-blur-md transition-colors hover:bg-black/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white";

    if (!animals.length && !recovering.length && !all.length) return null;
    return (
        <div className="pointer-events-none absolute inset-0 z-30 select-none" data-ark-practice="">
            {steering ? (
                <>
                    {/* (The owner, 12-05: no bar over the top: Stop is Esc, the card's Steer or a tap on another animal; the lines'
                        switch is the toolbar's; the controls and the practice note are under the card's small "?".) */}
                    <div className="absolute inset-x-0 top-3 flex flex-col items-center gap-1.5 px-16">
                        {prompt ? (
                            <p className="rounded-full bg-black/55 px-3 py-1.5 text-center text-[13px] font-semibold text-white backdrop-blur-md" style={{borderWidth: 1, borderColor: PROMPT_COLOUR[prompt.tone], boxShadow: prompt.tone !== "info" ? `0 0 0 1px ${PROMPT_COLOUR[prompt.tone]}` : undefined}} aria-live="polite" data-ark-prompt="" data-tone={prompt.tone}>
                                {prompt.sense ? (
                                    <span className="mr-1.5 inline-block align-[-2px]" role="img" aria-label={SENSE_ICON[prompt.sense].title} title={SENSE_ICON[prompt.sense].title}>
                                        <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" dangerouslySetInnerHTML={{__html: SENSE_ICON[prompt.sense].svg}} />
                                    </span>
                                ) : null}
                                {prompt.text}
                            </p>
                        ) : null}
                    </div>
                    <div ref={card} className="absolute left-3 top-28 flex flex-col gap-1.5 rounded-xl bg-black/55 px-3 py-2 text-[12px] text-white backdrop-blur-md" data-ark-steer-card="">
                        <span className="flex items-center gap-1.5">
                            <span className="font-semibold">{steering.name}</span>
                            <span className="bg-amber-300/90 px-1 text-[9.5px] font-bold uppercase tracking-wide text-black" title={PRACTICE_NOTE} data-ark-practice-tag="">
                                Practice
                            </span>
                            <button type="button" className="pointer-events-auto ml-auto flex h-5 w-5 items-center justify-center border border-white/25 text-[11px] font-bold text-white/60 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white" aria-label="Player controls" aria-expanded={help} onClick={() => setHelp((now) => !now)} data-testid="ark-steer-help">
                                ?
                            </button>
                        </span>
                        {help ? (
                            <span className="pointer-events-auto flex max-w-[16rem] flex-col gap-1 border-t border-white/15 pt-1.5 text-[11.5px] leading-snug text-white/85" role="note" data-ark-steer-help="">
                                <span className="font-semibold text-amber-200">{PRACTICE_NOTE}</span>
                                <span>{touch ? "The stick to move · drag to look round · the buttons to act" : `WASD or arrows to move · Shift to run${jumps && !hud?.canFly && !hud?.aloft && !hud?.water ? " · Space to jump" : ""}${hud?.water ? " · E/Space up, Q/C down" : ""}${hud?.canFly ? " · F or Space to fly, F to land, in the air Space/E flap up, Q/C sink, Shift dive" : ""} · 1-6 the buttons · drag to look round · Esc to stop`}</span>
                            </span>
                        ) : null}
                        {/* (PC-FEEL, owner 2026-12-04 "merge them": the one bar set, its own bars then stamina and habitat: `bar-set.ts`.) */}
                        <span className="flex flex-col gap-1" data-ark-bars="">
                            {arkBarRows(hud?.bars ?? null, {stamina: hud?.stamina ?? 1, habitat: hud?.habitat ?? 1}).map((row) => (
                                <Meter key={row.key} row={row} />
                            ))}
                        </span>
                        {hud?.flight ? <span className="font-semibold text-sky-200">{hud.flight}</span> : null}
                        {hud?.notice ? <span className="text-amber-200">{hud.notice}</span> : null}
                        {hud?.encounter ? <span className="max-w-[14rem] font-semibold text-sky-100">{hud.encounter}</span> : null}
                    </div>
                    <Suspense fallback={null}>
                        <SteerLines key={steering.id} animal={steering} snapshot={{animals: all} as never} scene={scene} words={LINE_WORDS} />
                    </Suspense>
                    <div className={`absolute right-3 flex max-w-[70%] flex-wrap justify-end gap-2 ${touch ? "bottom-40" : "bottom-[min(calc(1rem+var(--ark-card-h,0px)),45%)]"}`}>
                        {buttons.map((b, i) => {
                            // (PC-FEEL item 1: greyed only with its reason, said again on a tap; never a button that does nothing.)
                            const why = refusals[i] ?? null;
                            return (
                                <button key={b.kind === "behaviour" ? b.behaviour.id : b.kind} type="button" className={`${chip} ${why ? "opacity-50" : ""}`} style={prompt?.glow && prompt.glow === b.kind && !why ? {boxShadow: `0 0 0 2px ${PROMPT_COLOUR[prompt.tone]}`} : undefined} aria-disabled={why ? true : undefined} onClick={() => press(b)} title={why ?? (b.kind === "behaviour" ? `${b.behaviour.about}${touch ? "" : ` · Key ${i + 1}`}` : touch ? undefined : `Key ${i + 1}`)}>
                                    {buttonLabel(b)}
                                </button>
                            );
                        })}
                        {touch && jumps && !hud?.aloft && !hud?.water ? (
                            <button type="button" className={`${chip} bg-white/25`} onClick={() => (jumpPressed.current = true)}>
                                Jump
                            </button>
                        ) : null}
                        {touch && hud?.canFly ? (
                            <button type="button" className={`${chip} bg-sky-400/40`} onClick={() => (flyPressed.current = true)}>
                                {hud.aloft ? "Land" : "Fly"}
                            </button>
                        ) : null}
                        {touch && (hud?.water || hud?.aloft)
                            ? ([["Up", 1], ["Down", -1]] as const).map(([label, way]) => (
                                  <button key={label} type="button" className={`${chip} bg-sky-400/40`} onPointerDown={() => (depthHeld.current = way)} onPointerUp={() => (depthHeld.current = 0)} onPointerCancel={() => (depthHeld.current = 0)} onPointerLeave={() => (depthHeld.current = 0)}>
                                      {label}
                                  </button>
                              ))
                            : null}
                        {touch ? (
                            <button type="button" className={`${chip} bg-white/25`} onPointerDown={() => (runHeld.current = true)} onPointerUp={() => (runHeld.current = false)} onPointerCancel={() => (runHeld.current = false)} onPointerLeave={() => (runHeld.current = false)}>
                                Run
                            </button>
                        ) : null}
                    </div>
                    {touch ? (
                        <div
                            className="pointer-events-auto absolute bottom-4 right-4 h-32 w-32 touch-none rounded-full border-2 border-white/40 bg-black/30 backdrop-blur-sm"
                            onPointerDown={stickDown}
                            onPointerMove={stickMove}
                            onPointerUp={stickUp}
                            onPointerCancel={stickUp}
                            aria-label="Steering stick"
                        >
                            <span className="absolute left-1/2 top-1/2 h-14 w-14 rounded-full bg-white/80 shadow" style={{transform: `translate(calc(-50% + ${knob?.x ?? 0}px), calc(-50% + ${knob?.y ?? 0}px))`}} />
                        </div>
                    ) : null}
                    {toast ? (
                        <div className="absolute inset-x-0 top-1/3 flex justify-center px-4">
                            <p className="rounded-full bg-black/75 px-4 py-2 text-[14px] font-semibold text-white">{toast}</p>
                        </div>
                    ) : null}
                </>
            ) : liveOn ? null : (
                // (SURFACES resume15: a newcomer's "Try steering" at the bottom middle, where a thumb is and nothing covers it (top
                // left, a phone's loading and Newest panels lie over it); the chooser above it.)
                <div className={trialFirst ? TRIAL_SPOT : "absolute left-3 top-40 flex flex-col items-start gap-2"}>
                    <button type="button" className={trialFirst && !open ? TRIAL_BUTTON : chip} onClick={() => (trialFirst && !open ? trialGo() : setOpen((now) => !now))} aria-expanded={open} data-testid="ark-practice-launcher">
                        {open ? "Close" : trialFirst ? "Try steering" : "Practice"}
                    </button>
                    {trialFirst && !open ? (
                        <button type="button" className="pointer-events-auto text-[12px] text-white/80 underline-offset-2 hover:underline" onClick={() => setOpen(true)} data-testid="ark-practice-choose">
                            Choose an animal
                        </button>
                    ) : null}
                    {toast ? <p className="rounded-full bg-black/75 px-3 py-1.5 text-[13px] text-white">{toast}</p> : null}
                    {open ? (
                        <div className="pointer-events-auto max-h-[45vh] w-64 overflow-y-auto rounded-xl bg-black/70 p-2 text-white backdrop-blur-md">
                            {trial && !animals.length ? (
                                <p className="px-2 pb-2 pt-1 text-[12px] text-white/80">Try steering any animal near you. Only you see it: nothing is sent or recorded.</p>
                            ) : (
                                <p className="px-2 pb-2 pt-1 text-[12px] text-white/80">Practice: steer one of your animals. Nothing here affects the shared Ark.</p>
                            )}
                            {trial && !animals.length ? null : <p className="px-2 pb-1 pt-1 text-[11px] font-bold uppercase tracking-wide text-white/60">Yours</p>}
                            {choices.length && choices.every((c) => c.reason) ? <p className="px-2 pb-2 text-[12px] text-amber-200">None of yours can be steered right now: each one says why. Tap one off screen to fly to it.</p> : null}
                            {choices.map((c) => (
                                <ChoiceRow key={c.id} c={c} onChoose={choose} />
                            ))}
                            <p className="px-2 pb-1 pt-3 text-[11px] font-bold uppercase tracking-wide text-white/60">Nearby</p>
                            {nearby.length ? nearby.map((c) => <ChoiceRow key={c.id} c={c} onChoose={choose} />) : <p className="px-2 pb-1 text-[12px] text-white/70">No land animals drawn near the camera: move closer to some.</p>}
                        </div>
                    ) : null}
                </div>
            )}
        </div>
    );
}

function ChoiceRow({c, onChoose}: {c: Choice; onChoose: (c: Choice) => void}) {
    return (
        <button type="button" className={`block w-full rounded-lg px-2 py-2 text-left hover:bg-white/10 ${c.reason ? "opacity-55" : ""}`} onClick={() => onChoose(c)} data-testid="ark-practice-choice" data-reason={c.reason ? "" : undefined}>
            <span className="block text-[14px]">{c.name}</span>
            {c.reason ? <span className="block text-[11px] text-white/80">{c.reason}</span> : null}
        </button>
    );
}

/** One of the one bar set's rows (`bar-set.ts`), as the selection box and the live HUD draw it. */
function Meter({row}: {row: ArkBarRow}) {
    const pct = row.value === null ? 0 : Math.round(Math.max(row.value, 0.04) * 100);
    return (
        <span className="flex items-center gap-2" title={row.hint} data-ark-bar={row.key}>
            <span className="inline-flex shrink-0 text-white/85" dangerouslySetInnerHTML={{__html: arkBarIconSvg(row.key, 12)}} />
            <span className="w-16 shrink-0 text-white/85">{row.label}</span>
            {row.value === null ? (
                <span className="w-20 italic text-white/60">{ARK_BAR_UNKNOWN}</span>
            ) : (
                <span className="h-1.5 w-20 overflow-hidden rounded-full bg-white/20">
                    <span className="block h-full rounded-full" style={{width: `${pct}%`, background: ARK_BAR_COLOUR[row.tone]}} />
                </span>
            )}
        </span>
    );
}
