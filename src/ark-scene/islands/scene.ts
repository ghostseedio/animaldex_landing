/**
 * Part C: the town island in the Ark's one world (decisions 141–142; the owner: "the second island should be pannable
 * from the first island, they should be visibly next to each other"). `mountArk` with `island` builds the wild island
 * as always and this island beside it, across the strait at its world origin (`islands/index.ts` townWorldOrigin): its
 * ground, scenery and people implied (the town lane's meshes, moved to the origin), its placement of the animals that
 * live there (in world coordinates), its camera views. The animals go through the scene's one pipeline (models, rigs,
 * the live budget, Part B's streaming), exactly as on the wild island.
 *
 * Everything here answers in world coordinates; the town's own modules work in its local frame (+ the origin).
 */

import {setDrawnHomes} from "@/ark-scene/islands/town/drawn-homes";
import {DataTexture, NearestFilter, RedFormat, UnsignedByteType, type Group, type Mesh, type ShaderMaterial, type Texture} from "three";
import type {Placement} from "@/ark-scene/placement";
import type {ArkAnimal} from "@/ark-scene/types";
import type {ChunkGrid, ChunkSpan} from "@/ark-scene/streaming/chunks";
import type {TownPlace} from "@/ark-scene/islands/town/placement";
import type {CarerPost} from "@/ark-scene/humans/carers";
import {ARK_ISLANDS, townWorldOrigin} from "@/ark-scene/islands";
import {coopPose, coopTick} from "@/ark-scene/islands/town/rural";
import {stockBed, stockTick} from "@/ark-scene/islands/town/stock-beds";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import type {FeedItem} from "@/ark-scene/islands/town/zoo-feed";
import {sleepStyle} from "@/ark-scene/sleep";
import {TOWN_CHUNK_COUNT, TOWN_GRID} from "@/ark-scene/islands/town/chunks";
import type {ArkWorldSampler} from "@/ark-scene/world-sampler";
import {arkWorld} from "@/ark-scene/world";
import type {FlightRoom, ScheduleAnimal} from "@/ark-scene/behaviour-schedule";
import type {Collider, ColliderSet} from "@/ark-scene/collide/colliders";
import type {KeepBox, ResolveBody} from "@/ark-scene/collide/resolve";
import type {TownPrepared} from "@/ark-scene/islands/town/prebuild";
import type {TownIsland} from "@/ark-scene/islands/town/render/index";
import type {WaterSpec} from "@/ark-scene/sea-depth";
import type {PetHomes} from "@/ark-scene/islands/town/render/pet-homes";
import {splitTwoSided} from "@/ark-scene/runtime/two-sided";
import {bodyShape} from "@/ark-scene/collide/bodies"; // p3 (solid)
import {displayLength} from "@/ark-scene/sizes"; // p3 (solid)
import {newcomerHoursOf} from "@/ark-scene/sleep-hours";
import type {CameraObstacle} from "@/ark-scene/runtime/camera";
import type {MovingCar} from "@/ark-scene/islands/town/render/vehicles"; // p5 (humans)
import type {SurfaceFrame} from "@/ark-scene/grounding/stand"; // ARK-JUNGLE

export type ArkIslandScene = {
    id: "town";
    /** How its build went on the main thread: the slices, their work (ms) and the longest one, and its wall time. */
    buildStats?: {slices: number; workMs: number; longestMs: number; wallMs: number};
    /** Its local origin in the world frame. */
    origin: {x: number; z: number};
    /** Its meshes, already at the origin. */
    root: Group;
    /** Half its square (m), and its sea floor's depth map over it (r = depth / 16 m) for the one world's sea (decision 143). */
    half: number;
    seaDepth: Texture | null;
    /**
     * Its chunks as drawn now (1 drawn, 0 not; one texel a chunk over its square, rows along z): the one sea applies the
     * town's sea floor only where its chunk is drawn, so a chunk that is not drawn never shows the town's shallows (white)
     * through the land's place, only the open sea.
     */
    drawnMask: Texture;
    /** Within its square (its ground answers there; the wild island's outside). */
    contains: (x: number, z: number) => boolean;
    /** The ground's height in the world frame (inside its square). */
    heightAt: (x: number, z: number) => number;
    /**
     * Lane TB: the ground as it is drawn there (world frame): its ground tile's triangles, its decals (roads, pavements,
     * paths, fields, the zoo's ground, bridge decks) and its floors (`islands/town/drawn-ground.ts`). Feet, the
     * grounding stand, contact shadows and selection rings stand on it, never on the wild island's sea floor.
     */
    /** `near`: the body's height (its pose's base): the floor it stands on where floors are stacked (balconies). */
    drawnHeight: (x: number, z: number, near?: number) => number;
    /** ARK-CONTACT: a body resting on a planned eave perch at (x, y, z) (world frame): the eave as drawn, else null (`islands/town/eave-draw.ts`). */
    drawnEave?: (x: number, y: number, z: number) => {x: number; y: number; z: number} | null;
    /** SURFACES 12-04: the nest under the planned eave a body rests on at (x, y, z), its floor (world frame), else null (`islands/town/eave-draw.ts` eaveNestAt). */
    eaveNest?: (x: number, y: number, z: number, depth: number, tall: number, radius: number) => {x: number; y: number; z: number; nx: number; nz: number} | null;
    drawnGround: (x: number, z: number) => {height: number; nx: number; ny: number; nz: number};
    /**
     * The drawn ground under a point and the water's surface over it (null on dry land), for contact shadows and rings.
     * `near`: the body's height (its pose's base), so where floors are stacked the one it is on is taken (p2 contact).
     */
    groundUnder: (x: number, z: number, seaLevel: number, near?: number) => {height: number; water: number | null};
    /** Lives on this island (the server's `island`, else a kept area). */
    has: (animal: Pick<ArkAnimal, "island" | "area">) => boolean;
    /** Part B (its chunks in its local frame, the streamer places them at `origin`). */
    grid: ChunkGrid;
    spans: ChunkSpan[];
    content: Uint8Array;
    /** Part B's states for its chunks (STATE_IN full, STATE_MAP map style, STATE_OUT hidden); `allIn`: everything drawn. */
    applyStream: (states: Uint8Array, allIn: boolean) => void;
    /**
     * Decision 153: shown a few chunks a frame as it joins the world (its GPU uploads spread over frames, never one long
     * frame): `beginReveal` hides it, each `stepReveal(n)` shows n more chunks; true while there is more to show.
     */
    beginReveal: () => void;
    stepReveal: (chunks: number) => boolean;
    /** Decision 153: its animals join a few hundred at a time; meanwhile their places keep the whole town's open enclosures. */
    joining: (on: boolean) => void;
    /** Every frame: the world's clock (epoch ms), for the people implied and the zoo's day. */
    update: (epochMs: number) => void;
    /** p5 (humans): the moving cars now (town frame) and how many the traffic has: their drivers (`humans/town-humans.ts`). */
    movingCars?: () => {cars: readonly MovingCar[] | null; count: number};
    /** Humans visible (2026-11-18): the tower apartments the record's pets live in now (their ids). */
    petRooms?: () => readonly string[];
    /** Humans visible: the apartments people live in (`TownHumans.homeRooms`): drawn furnished, as the pets' are. */
    setPeopleRooms?: (ids: readonly string[]) => void;
    /**
     * Lane GB: the scene's answer for the town's moving cars (world frame, epoch seconds): the animals near a point at a
     * moment (their shared poses and L5's body radius), null while the town's schedules are not wired yet.
     */
    setTrafficAnimals: (query: ((x: number, z: number, radius: number, epochSeconds: number) => Array<{x: number; z: number; r: number; h?: number}> | null) | null) => void;
    setShadows: (on: boolean) => void;
    setTier: (tier: "high" | "medium" | "low") => void;
    /** Its animals' places in the world frame (the snapshot's animals of this island). */
    /**
     * Its animals' places in the world frame (the snapshot's animals of this island). `activityOf`: each one's activity as
     * its behaviour schedule reads it (its own, else its kind's), for its zoo enclosure's feeding times (`zooRhythm`).
     */
    place: (animals: ArkAnimal[], activityOf?: (animal: ArkAnimal) => string | null | undefined) => Map<string, Placement>;
    /** The town's facts for a placed animal (its area, home, enclosure and range; local frame). */
    townPlace: (id: string) => TownPlace | undefined;
    /**
     * ZOO FEEDING TIME (`islands/town/zoo-feed.ts`): a zoo resident's piece of food in the feeding on now (world frame,
     * on the drawn floor), its times (s into its keeper's visit: landed, eaten from, eaten by) and the clock's `s`; null
     * when its enclosure is not being fed or it has no piece.
     */
    /**
     * ZOO FEEDING TIME (zoo_feeding_times): how fed a zoo resident is now, the engine's meal model (`zoo-feed.ts` zooFed):
     * falling between its keeper's feedings, rising only as it eats its piece. Null for one not in the zoo.
     */
    zooFedOf?: (id: string, epochMs: number) => {value: number; eating: boolean} | null;
    zooFeedOf?: (id: string, epochMs: number) => {x: number; z: number; y: number; food: string; size: number; s: number; landAt: number; eatFrom: number; eatTo: number; left: number} | null;
    /** Carers (decision 418): the keepers', farmers' and owners' posts for the kept animals placed now (town frame; `islands/town/carer-posts.ts`). */
    carerPosts?: () => Promise<readonly CarerPost[]>;
    /**
     * A zoo animal's hard bound: a world pose pulled back inside its enclosure's mask. Lane TB: and any town animal's
     * scheduled pose under the drawn ground where no water is (a drink at the canal's walled edge, a swim by its wall)
     * stands on the ground there instead, never in it.
     */
    bound: (id: string, pose: {x: number; z: number; base?: number; afloat?: boolean; water?: unknown; surface?: unknown; yaw?: number}, body?: ResolveBody | null) => void;
    /**
     * Lane PENKEEP: a penned animal's keep box (its pen or its enclosure's box, its margin in from the rails, world frame),
     * the very box its bound holds it to, for the collisions (`CollideHooks.keep`); null when it has none.
     */
    keep?: (id: string) => KeepBox | null;
    /** ZOO-FIX: a zoo aviary resident's flight room for its schedule (`islands/town/placement.ts` flightRoomOf), or null. */
    room?: (id: string) => FlightRoom | null;
    /** The zoo's open enclosures now (the brood sites' zoo trees: `brood-sites.ts`). */
    zooOpen?: () => readonly string[];
    /**
     * Lane ZOOSLEEP: a zoo resident's own bed in its enclosure (world frame, and the way it lies), handed out with all
     * its enclosure's others (`islands/town/zoo-beds.ts`); null when it has none and picks its own.
     */
    bed?: (id: string) => {x: number; z: number; heading: number} | null;
    /** Lane ZOOSLEEP: the others kept outdoors in a zoo resident's enclosure (ids), whose beds its goals keep off. */
    mates?: (id: string) => readonly string[];
    /** Its behaviour world in the world frame (`islands/town/sampler.ts`): places, ground, walk grid, obstacles. */
    sampler: () => ArkWorldSampler;
    /** Its colliders in the world frame (`islands/town/colliders.ts`, through L5's `collide/` per island). */
    colliders: () => ColliderSet;
    /**
     * Its buildings as the camera's obstacles (world frame; `runtime/camera.ts`): a box per building of the plan, from
     * a metre under its ground to its ridge. The camera's eye is kept out of a building it is not looking into (before,
     * a view of a garden or the square from across a house stood inside the house: its walls gone, its floor cut by
     * the near plane). It leaves toward what it looks at (`sight`), to the near side of the wall between them. A
     * building the view's target is inside is not an obstacle (a pet at its window); the zoo's houses are not in the
     * plan's list at all.
     */
    cameraObstacles: () => CameraObstacle[];
    /** The cars standing and moving now near (x, z) (world frame), solid boxes for a steered animal (the owner, 2026-12-01). */
    carColliders?: (x: number, z: number, reach: number) => Collider[];
    /** On the behaviour schedule (not one kept still at a window, behind the glass or in a tank or pool). */
    scheduled: (id: string) => boolean;
    /**
     * Lane TB: a tank's resident's pose now (the aquarium's tanks, a home's tank, a garden pond: `islands/town/tanks.ts`),
     * world frame, at its drawn length and height and the shared clock (s); null for anyone else.
     */
    tankPose: (id: string, length: number, height: number, clock: number) => {x: number; z: number; yaw: number; pitch: number; base: number; spec: WaterSpec} | null;
    /**
     * p5 (homes): a pet indoors (its garden room, a tower apartment: `islands/town/home-rooms.ts`): its pose now on its
     * room's floor at the shared clock (s), world frame; null for anyone else.
     */
    roomPose: (id: string, length: number, clock: number) => {x: number; z: number; yaw: number; base: number; moving: boolean} | null;
    /** Whether a point is on its room's free floor, `margin` m in from its edge. */
    roomFree: (id: string, x: number, z: number, margin: number) => boolean;
    /** Lane TB: held at its place (in a cage, a vivarium, a tank, a zoo house): never walks off it. */
    held: (id: string) => boolean;
    /** resume18 item 3: a road, a kerb, a pavement slab or a footpath drawn there (world frame): no buried sleeper digs in. */
    paved?: (x: number, z: number) => boolean;
    /**
     * PRACTICE-PEN: where a held animal is kept as drawn (its tank's water, its cage's or vivarium's floor, its room's cell, its
     * zoo house's floor: `town/kept-place.ts`), world frame, for practice's terrain; null for one not held.
     */
    keptPlace?: (id: string) => import("@/ark-scene/islands/town/kept-place").KeptPlace | null;
    /**
     * ARK-JUNGLE: a primate house resident out on the hall's climbing frames now (`islands/town/zoo-swing.ts`): its frame
     * (world), or null while it is on its spot (`spot`: where it is held, world).
     */
    zooSwing: (animal: {id: string; model_slug: string; scientific_name?: string | null; activity?: ArkAnimal["activity"]}, length: number, spot: {x: number; y: number; z: number}, epoch: number, awake: boolean) => (SurfaceFrame & {air: boolean; phase: string; arms?: import("@/ark-scene/locomotion/brachiate").LocoCanopy | null; leap?: number | null; canopy?: boolean}) | null;
    /**
     * Lane TB: where a herd's member figure stands (its lowest point, m): in its tank's water, on its display's tray or
     * its zoo house's floor (`ground`, its place's), else on the town's drawn ground there (never the wild sea floor).
     */
    figureBase: (id: string, x: number, z: number, ground: number, tall: number) => number;
    /** Lane TB (decision 255): a tank resident's figure's point and heading (its loop at a fixed moment), world frame; null for others. */
    figurePose: (id: string, length: number) => {x: number; z: number; yaw: number} | null;
    /**
     * p5 (rural): where a resting figure stands now by the clock when not at its own place (a hen in her hen house from
     * dusk, world frame; `ground` her floor), else null; `roostTick` changes whenever any of them must be placed again.
     */
    roostFigure: (id: string, x: number, z: number) => {x: number; z: number; ground: number} | null;
    roostTick: () => number;
    /** The most its home range may reach (m): its garden, paddock or enclosure. */
    rangeOf: (id: string) => number | null;
    /** A kept animal (house, farm, zoo): its home is never moved away from prey. */
    kept: (id: string) => boolean;
    /**
     * A zoo resident's schedule animal for the slot holding `epoch`: during its feeding (its rhythm's feeding times in its
     * enclosure, on the island clock, decided at the slot's start) the same animal with the feeding station as its home
     * and a small range; else itself. `rhythm`: its activity and whether it is awake at a world time (the schedule's
     * `awakeAt`): asleep at the slot's start, it is not fed (lane ark-its-day: feeding falls in its waking hours).
     */
    feedingAnimal: (animal: ScheduleAnimal, epoch: number, rhythm?: {activity: string | null | undefined; awake: (epochSeconds: number) => boolean}) => ScheduleAnimal;
    /** Its whole-island view: target (world) and the radius it fits. */
    home: {x: number; z: number; radius: number; radiusTall: number};
    /** The camera's target is kept within this of its middle. */
    worldRadius: number;
    dispose: () => void;
};

/** Builds the town for the scene (its modules on demand, so a one-island page does not carry them). */
/**
 * How long a slice of the town's build waits for an idle moment at most (ms). The live scene draws every frame, so
 * idle moments are rare and a slice mostly runs at this timeout: about two frames, not 120 ms (decision 153's town
 * took 13 such waits, 1.2-2.4 s, for under 0.2 s of work).
 */
export const TOWN_IDLE_TIMEOUT_MS = 34;

/** The next idle moment (or the next frame's time where the browser has no idle callbacks). */
function idle(): Promise<void> {
    return new Promise((resolve) => {
        const ric = (globalThis as {requestIdleCallback?: (cb: () => void, options?: {timeout: number}) => number}).requestIdleCallback;
        if (ric) ric(() => resolve(), {timeout: TOWN_IDLE_TIMEOUT_MS});
        else setTimeout(resolve, 16);
    });
}

/**
 * The next task: the slice ends, the browser draws a frame if one is due, then the next slice. Once the live scene draws,
 * its frames leave few idle moments and an idle wait ran late (about 1.2 s for one on the phone profile); so did a
 * plain task (0.9-1.2 s: the page's loading work goes first), so where the browser has the Prioritized Task Scheduling
 * API the next slice is a user-blocking task. Between tasks the frames still come first.
 */
export function nextTask(): Promise<void> {
    return new Promise((resolve) => {
        const scheduler = (globalThis as {scheduler?: {postTask?: (cb: () => void, options?: {priority?: string}) => Promise<unknown>}}).scheduler;
        if (scheduler?.postTask) {
            scheduler.postTask(resolve, {priority: "user-blocking"}).catch(() => resolve());
            return;
        }
        if (typeof MessageChannel === "undefined") {
            setTimeout(resolve, 0);
            return;
        }
        const channel = new MessageChannel();
        channel.port1.onmessage = () => {
            channel.port1.close();
            resolve();
        };
        channel.port2.postMessage(null);
    });
}

/**
 * `prepared`: the town's prebuild worker's answer (`islands/town/prebuild.ts`, decision 153). `sliceMs`: the build runs
 * in slices of about this long (its meshes chunk by chunk), never one long task; absent: all at once. `between`: what
 * a slice waits for: an idle moment (default; before the live scene draws) or the next task (`nextTask`, once it does).
 * `zooOpen`: the zoo's open plots (absent: those its animals name; an order's replay has only a few of them, `town/film.ts`).
 */
export async function loadTownScene(options: {tier: "high" | "medium" | "low"; animals: readonly ArkAnimal[]; offsetHours?: number; origin?: {x: number; z: number}; prepared?: TownPrepared | null; sliceMs?: number; between?: "idle" | "task"; zooOpen?: readonly string[]}): Promise<ArkIslandScene> {
    const pause = options.between === "task" ? nextTask : idle;
    const [{townIslandSteps}, {townClockAt}, {placeTownAnimals, keepInPen, keepInDome, clearWithin, maskBox, penKeep, flightRoomOf}, {enclosuresIn, launchEnclosures, layoutInPiece, zooLayout}, {inPoly, centroid, toLocal}, {townWorldSampler}, {buildZooLife}, {residentFeeding, zooRhythm, feedingHome, zooFeedingAt}, {SLOT_SECONDS, slotOffset}, {townHeight}, {feedNow, feedStation, itemLeft, residentLength, visitOffsets, zooFed, zooFeedingTimes}] = await Promise.all([
        import("@/ark-scene/islands/town/render/index"),
        import("@/ark-scene/islands/town/people"),
        import("@/ark-scene/islands/town/placement"),
        import("@/ark-scene/islands/town/areas"),
        import("@/ark-scene/islands/town/geom"),
        import("@/ark-scene/islands/town/sampler"),
        import("@/ark-scene/islands/town/render/zoo-life"),
        import("@/ark-scene/islands/town/zoo-life"),
        import("@/ark-scene/behaviour-schedule"),
        import("@/ark-scene/islands/town/ground"),
        import("@/ark-scene/islands/town/zoo-feed")
    ]);
    const {townColliderSet} = await import("@/ark-scene/islands/town/colliders");
    const {townZooBeds} = await import("@/ark-scene/islands/town/zoo-beds");
    const {buildSolidProxies} = await import("@/ark-scene/islands/town/render/solid-proxies");
    // ZOO-FIX: the dome's boardwalk deck, stood on (`dome-boardwalk.ts`).
    const {domeBoardwalkFloor} = await import("@/ark-scene/islands/town/dome-boardwalk");
    const {primeTownDrawnGrid, setTownWalkSurfaces, townDrawnGround, townDrawnHeight, townStillWater, townWalkSurfaces, townWaterLevel, townWaterSurface} = await import("@/ark-scene/islands/town/drawn-ground");
    const {setIslandWater} = await import("@/ark-scene/water-level");
    const {homeSites, tankPose, tankBody} = await import("@/ark-scene/islands/town/tanks");
    const {clearOfHallRocks} = await import("@/ark-scene/islands/town/hall-rocks"); // p3 (solid)
    const {keptPlaceOf} = await import("@/ark-scene/islands/town/kept-place"); // PRACTICE-PEN
    const {buildPetHomes} = await import("@/ark-scene/islands/town/render/pet-homes");
    const {roomPose, towerApartments} = await import("@/ark-scene/islands/town/home-rooms"); // p5 (homes)
    const {townHouseholds} = await import("@/ark-scene/islands/town/areas");
    const {modelBase} = await import("@/ark-scene/grounding/base");
    const {townPlan} = await import("@/ark-scene/islands/town/plan");
    const [{drawnSurfaceAt}, {clipStreets}] = await Promise.all([import("@/ark-scene/islands/town/pavement-overlap"), import("@/ark-scene/islands/town/street-clip")]); // resume18 item 3
    let pavedClip: ReturnType<typeof clipStreets> | null = null;
    const {buildingCameraBoxes} = await import("@/ark-scene/islands/town/render/building-parts");
    const [{zooSleepFrame, zooSwingFrame, zooTreeBed}, {hallClimbs, hallLimbs}] = await Promise.all([import("@/ark-scene/islands/town/zoo-swing"), import("@/ark-scene/islands/town/render/zoo-houses")]); // ARK-JUNGLE
    const origin = options.origin ?? townWorldOrigin();
    let eaveDraw: ((x: number, y: number, z: number) => {x: number; y: number; z: number} | null) | null = null;
    let eaveNestDraw: typeof import("@/ark-scene/islands/town/eave-draw").eaveNestAt | null = null;
    let eaveLoad: Promise<void> | null = null;
    const def = ARK_ISLANDS.town;
    const has = (animal: Pick<ArkAnimal, "island" | "area">) => animal.island === "town" || (!animal.island && (animal.area === "house" || animal.area === "farm" || animal.area === "zoo"));
    const open = options.zooOpen ? [...options.zooOpen] : enclosuresIn(options.animals.filter(has));
    const zooOpen = open.length ? open : launchEnclosures();
    const prepared = options.prepared ?? null;
    const steps = townIslandSteps({tier: options.tier, zooOpen, built: prepared?.built ?? undefined});
    const sliced = options.sliceMs !== undefined;
    let town: TownIsland;
    const buildStats = {slices: 0, workMs: 0, longestMs: 0, wallMs: 0};
    const wallStart = performance.now();
    const counted = (from: number) => {
        const ms = performance.now() - from;
        buildStats.slices++;
        buildStats.workMs += ms;
        buildStats.longestMs = Math.max(buildStats.longestMs, ms);
    };
    for (;;) {
        const sliceStart = performance.now();
        let next = steps.next();
        while (!next.done && (!sliced || performance.now() - sliceStart < options.sliceMs!)) next = steps.next();
        counted(sliceStart);
        if (next.done) {
            town = next.value;
            break;
        }
        await pause();
    }
    if (sliced) await pause();
    town.root.position.set(origin.x, 0, origin.z);
    // BEE HOMES (the owner, 12-05): the colonies' homes in the world's frame, for the bees' trips (`bee-colonies.ts`).
    {
        const [{setBeeHomes}, {townBeeHomes, worldBeeHomes}] = await Promise.all([import("@/ark-scene/bee-colonies"), import("@/ark-scene/islands/town/bee-homes")]);
        setBeeHomes("town", worldBeeHomes(townBeeHomes(townPlan()).homes, origin));
    }
    // Lane TB: the drawn ground's grid (the prebuild's, when there is one) and its walk surfaces: every decal the town
    // draws, the zoo's included (and, as they change, the zoo's and the displays' floors: `walkSurfacesNow`).
    primeTownDrawnGrid(prepared?.built?.grid.heights ?? null);
    /** The zoo houses' floors and the drawn home displays' floors (cages' trays and perches, vivaria, garden rooms). */
    let houseFloors = new Float32Array(0);
    let petFloors = new Float32Array(0);
    const walkSurfacesNow = () => {
        const sources: Float32Array[] = [houseFloors, petFloors, domeBoardwalkFloor()];
        town.root.traverse((o) => {
            const mesh = o as Mesh;
            if (mesh.isMesh && (mesh.name === "decal" || mesh.name === "zoo:decal" || mesh.name === "zoo:cover" /* p3 (zoofix) */)) sources.push(mesh.geometry.getAttribute("position").array as Float32Array);
        });
        setTownWalkSurfaces(townWalkSurfaces(sources));
    };
    // Lane TB: the town's water at its own level for the schedule and the depth bands (the canal's 1.15 m, not the sea's 0).
    const inside = (x: number, z: number) => Math.abs(x - origin.x) < def.half && Math.abs(z - origin.z) < def.half;
    setIslandWater({level: (x, z) => (inside(x, z) ? townWaterLevel(x - origin.x, z - origin.z) : null), surface: (x, z) => (inside(x, z) ? townWaterSurface(x - origin.x, z - origin.z) : null), still: (x, z) => (inside(x, z) ? townStillWater(x - origin.x, z - origin.z) : undefined)}); // p3 (reflect): still water
    // p2 (ground): what covers the town's ground at bug scale (bug-ground.ts), loaded with the town.
    const [{townBugCover}, {setBugIslandCover}] = await Promise.all([import("@/ark-scene/islands/town/bug-cover"), import("@/ark-scene/bug-ground")]);
    setBugIslandCover({inside, cover: (x, z) => townBugCover(x - origin.x, z - origin.z)});
    // What Part B's streamer draws, and how much of the town is shown yet as it joins (decision 153).
    let streamDrawn: ((chunk: number) => boolean) | null = null;
    let joinOpen: string[] | null = null;
    let revealed = Number.POSITIVE_INFINITY;
    let hidden: Group["children"] = [];
    // (The one sea's fail-safe: the drawn chunks, for its town patch.)
    const drawnBytes = new Uint8Array(TOWN_CHUNK_COUNT).fill(255);
    const drawnMask = new DataTexture(drawnBytes, TOWN_GRID.columns, TOWN_GRID.rows, RedFormat, UnsignedByteType);
    drawnMask.magFilter = NearestFilter;
    drawnMask.minFilter = NearestFilter;
    drawnMask.needsUpdate = true;
    let splitAt = -Infinity;
    const applyDrawn = () => {
        const stream = streamDrawn;
        const upTo = revealed;
        const drawn = upTo >= TOWN_CHUNK_COUNT ? stream : (chunk: number) => chunk < upTo && (!stream || stream(chunk));
        // (The town lane: its chunk layers' batches let in one a reveal step, never all uploaded in one frame.)
        town.setRevealed(Math.min(upTo, TOWN_CHUNK_COUNT));
        town.setDrawn(drawn);
        let changed = false;
        for (let chunk = 0; chunk < TOWN_CHUNK_COUNT; chunk++) {
            const value = !drawn || drawn(chunk) ? 255 : 0;
            if (drawnBytes[chunk] !== value) {
                drawnBytes[chunk] = value;
                changed = true;
            }
        }
        if (changed) drawnMask.needsUpdate = true;
    };
    // One sea for the world (decision 143): the wild island's; the town's own plane would lie over it.
    const sea = town.root.getObjectByName("town:sea") as Mesh | undefined;
    if (sea) sea.visible = false;
    const seaDepth = ((sea?.material as ShaderMaterial | undefined)?.uniforms?.depthMap?.value as Texture | null | undefined) ?? null;
    town.root.updateMatrixWorld(true);
    let openKey = zooOpen.join(",");
    // (The prebuild's sampler and colliders are for the enclosures open when it ran.)
    const preparedKey = prepared?.built?.zooOpen.join(",") ?? null;
    // The zoo's day: its enrichment and the food at its stations (`render/zoo-life.ts`), in the town's frame.
    const zooStart = performance.now();
    // (ZOO FEEDING TIME: the keepers' food lands on the drawn floor, a house's too.)
    const foodFloor = (x: number, z: number) => townDrawnHeight(x, z);
    let zooLife = buildZooLife(layoutInPiece(zooLayout(openKey.split(","))).enclosures, townHeight, foodFloor);
    town.root.add(zooLife.group);
    houseFloors = zooLife.floors;
    walkSurfacesNow();
    // Lane TB: the pets kept at home, in their garden rooms, on their balconies, in their ponds (`render/pet-homes.ts`).
    let petHomes: PetHomes | null = null;
    let petKey = "";
    // Humans visible (2026-11-18): the apartments people live in (`TownHumans.homeRooms`), drawn furnished as those pets
    // live in are; and the apartments pets live in (for people's homes: a pet beside them).
    let peopleRooms: string[] = [];
    let petRoomIds: string[] = [];
    let lastPlaces: Map<string, TownPlace> = new Map();
    const showPetHomes = (places: Map<string, TownPlace>) => {
        lastPlaces = places;
        const byHousehold = new Map<string, Set<string>>();
        // p5 (homes): the rooms with pets indoors (garden rooms drawn for them too; the apartments' interiors).
        const rooms = new Map<string, NonNullable<TownPlace["room"]>["room"]>();
        places.forEach((info) => {
            if (info.room) rooms.set(info.room.room.id, info.room.room);
            if (!info.display) return;
            let set = byHousehold.get(info.display.household);
            if (!set) byHousehold.set(info.display.household, (set = new Set()));
            set.add(info.display.id);
        });
        petRoomIds = Array.from(rooms.values()).filter((room) => room.kind === "apartment").map((room) => room.id).sort();
        if (peopleRooms.length) {
            const wanted = new Set(peopleRooms);
            for (const flat of towerApartments(townPlan())) if (wanted.has(flat.id) && !rooms.has(flat.id)) rooms.set(flat.id, flat);
        }
        const key = Array.from(byHousehold.values(), (set) => Array.from(set).sort().join("+")).sort().join(",") + "|" + Array.from(rooms.keys()).sort().join(",");
        if (key === petKey) return;
        petKey = key;
        const sites = homeSites(townHouseholds());
        const used = Array.from(byHousehold.entries()).flatMap(([household, displays]) => {
            const site = sites.get(household);
            return site ? [{site, displays}] : [];
        });
        // (A garden room with pets and no displays in use is drawn too, its displays' stand empty.)
        rooms.forEach((room) => {
            if (room.kind !== "garden_room" || byHousehold.has(room.building)) return;
            const site = sites.get(room.building);
            if (site) used.push({site, displays: new Set<string>()});
        });
        if (petHomes) {
            town.root.remove(petHomes.group);
            petHomes.dispose();
        }
        petHomes = buildPetHomes(used, Array.from(rooms.values()));
        town.root.add(petHomes.group);
        // (Lane SURFACES: the walkers are kept out of the garden rooms and ponds drawn, and only those.)
        setDrawnHomes(petHomes.homes);
        petFloors = petHomes.floors;
        walkSurfacesNow();
    };
    counted(zooStart);
    if (sliced) await pause();
    buildStats.wallMs = performance.now() - wallStart;
    for (const key of ["workMs", "longestMs", "wallMs"] as const) buildStats[key] = Math.round(buildStats[key]);
    const clockAt = (ms: number) => townClockAt(ms, options.offsetHours ?? 0);
    let hoursNow = 12;
    /** Each zoo resident's feeding variant (one object each: the schedule's memo is kept per animal). */
    const feeding = new WeakMap<ScheduleAnimal, ScheduleAnimal>();
    let towned = new Map<string, TownPlace>();
    // Carers (decision 418): the last placement's local spots and rhythms, and its posts once asked for.
    let placedNow = new Map<string, Placement>();
    let rhythmsNow = new Map<string, Array<ReturnType<typeof zooRhythm>>>();
    // ZOO FEEDING TIME: the residents fed in each enclosure, its keeper's visit in a feeding, one plan a feeding.
    let residentsNow = new Map<string, Array<{id: string; slug: string; length: number; times?: readonly number[]}>>();
    /** Each zoo resident's rhythm (its feeding times). */
    let rhythmOf = new Map<string, ReturnType<typeof zooRhythm>>();
    let feedOffsets = new Map<string, {offset: number; span: number}>();
    const feedPlans = new Map<string, FeedItem[]>();
    let carerPostsFor: Promise<readonly CarerPost[]> | null = null;
    /** The town's animals by id (a tank resident's slug and zone for its band). */
    const townAnimals = new Map<string, ArkAnimal>();
    /**
     * ZOO-FIX: a hall's residents of one kind that sleep huddled (`sleep.ts` social huddle or pile), by id, sorted (the first
     * leads): they share a bed (`zoo-swing.ts` zooSleepFrame). Empty for a kind that sleeps apart. Pure in the town's animals.
     */
    const huddleMemo = new Map<string, string[]>();
    let huddleFor: Map<string, TownPlace> | null = null;
    const huddleMates = (slug: string, enclosure: string): string[] => {
        const social = sleepStyle(slug).social;
        if (social !== "huddle" && social !== "pile") return [];
        // (Worked out again when the town's places are.)
        if (huddleFor !== towned) {
            huddleMemo.clear();
            huddleFor = towned;
        }
        const key = `${enclosure}|${slug}|${townAnimals.size}`;
        let ids = huddleMemo.get(key);
        if (!ids) {
            ids = [];
            townAnimals.forEach((a, id) => { if (a.model_slug === slug && towned.get(id)?.enclosure?.id === enclosure) ids!.push(id); });
            ids.sort();
            huddleMemo.set(key, ids);
        }
        return ids;
    };
    /** ZOO-FIX: a hall's beds on its tree, each once, sorted (`zoo-swing.ts` zooTreeBed): its lemurs'. */
    const treeBeds = (enclosure: string): string[] => {
        if (huddleFor !== towned) {
            huddleMemo.clear();
            huddleFor = towned;
        }
        const key = `beds|${enclosure}|${townAnimals.size}`;
        let beds = huddleMemo.get(key);
        if (!beds) {
            const set = new Set<string>();
            townAnimals.forEach((a, id) => {
                if (!/lemur$/.test(a.model_slug) || towned.get(id)?.enclosure?.id !== enclosure) return;
                const social = sleepStyle(a.model_slug).social;
                set.add(zooTreeBed(id, a.model_slug, social === "huddle" || social === "pile"));
            });
            beds = Array.from(set).sort();
            huddleMemo.set(key, beds);
        }
        return beds;
    };
    // SIG3 (the aquarium's pile): the tanks' residents, who take turns in their caves (`tanks.ts` caveTurn); one list
    // for every tank, made again when the placements change.
    let roster: {of: Map<string, TownPlace>; list: Array<{id: string; tank: string; model_slug: string; zone: string; length: number}>} | null = null;
    const tankRoster = () => {
        if (roster?.of !== towned) {
            const list: Array<{id: string; tank: string; model_slug: string; zone: string; length: number}> = [];
            towned.forEach((info, id) => {
                const animal = info.tank ? townAnimals.get(id) : undefined;
                if (animal) list.push({id, tank: info.tank!.id, model_slug: animal.model_slug, zone: animal.zone, length: displayLength(animal)});
            });
            roster = {of: towned, list};
        }
        return roster.list;
    };
    let sampler: {key: string; sampler: ArkWorldSampler} | null = null;
    let collidersMemo: {key: string; set: ColliderSet} | null = null;
    let matesMemo: {places: Map<string, TownPlace>; by: Map<string, string[]>} | null = null;
    let bedsMemo: {places: Map<string, TownPlace>; set: ColliderSet; beds: Map<string, {x: number; z: number; heading: number}>} | null = null;
    // SIG4: the town's solid scenery as invisible prisms for the seat pass (its drawn meshes let their arrays go), made
    // from the colliders whenever they are made again (`render/solid-proxies.ts`).
    let solidProxies: ReturnType<typeof buildSolidProxies> | null = null;
    const collidersNow = (): ColliderSet => {
        if (!collidersMemo || collidersMemo.key !== openKey) {
            collidersMemo = {key: openKey, set: townColliderSet(openKey ? openKey.split(",") : [], origin, openKey === preparedKey ? prepared?.colliders ?? undefined : undefined)};
            if (solidProxies) town.root.remove(solidProxies.group);
            solidProxies?.dispose();
            solidProxies = buildSolidProxies(collidersMemo.set.list, origin);
            town.root.add(solidProxies.group);
            solidProxies.group.updateMatrixWorld(true);
        }
        return collidersMemo.set;
    };
    /** p3 (solid): a zoo resident's body radius, for its bound (`clearWithin`). */
    const boundRadius = new Map<string, number>();
    /** A town animal's drawn length (m), for whether it fits its hen house (`rural.ts` COOP_MOST_LENGTH); 0 when unknown. */
    const coopLength = (id: string): number => {
        const animal = townAnimals.get(id);
        return animal ? displayLength(animal) : 0;
    };
    /** Lane PENKEEP: the collisions' body as the pose faces, its feet at the pose's base (none without a body or a heading). */
    const penBody = (pose: {base?: number; yaw?: number}, body: ResolveBody | null | undefined) => (body && pose.yaw !== undefined ? {...body, yaw: pose.yaw, y: pose.base} : null);
    const STILL_WHERE = new Set(["window", "indoor", "pool"]);
    const half = def.half;
    // ZOO FEEDING TIME: a resident's piece in the feeding on now (world frame), for the walk to it and its Fed.
    const zooFeedAt = (id: string, epochMs: number) => {
        const enclosure = towned.get(id)?.enclosure;
        const list = enclosure ? residentsNow.get(enclosure.id) : undefined;
        const visit = enclosure ? feedOffsets.get(enclosure.id) : undefined;
        if (!enclosure || !list || !visit) return null;
        const clock = clockAt(epochMs);
        const now = feedNow(enclosure, zooFeedingAt(enclosure.type, clock, rhythmsNow.get(enclosure.id)), clock.hours, clock.day, visit.offset, list, feedPlans);
        const item = now?.items.find((i) => i.eaters.includes(id));
        if (!now || !item) return null;
        return {x: item.x + origin.x, z: item.z + origin.z, y: townDrawnHeight(item.x, item.z), food: item.food, size: item.size, s: now.s, landAt: item.landAt, eatFrom: item.eatFrom, eatTo: item.eatTo, left: itemLeft(item, now.s)};
    };
    return {
        id: "town",
        buildStats,
        origin,
        root: town.root,
        half: def.half,
        seaDepth,
        drawnMask,
        contains: (x, z) => Math.abs(x - origin.x) <= half && Math.abs(z - origin.z) <= half,
        // (The town's boxes turn the other way round from the camera's: `geom.ts` toLocal against `camera.ts` penetration.)
        // Each building's footprint, and the parts of it that stick out (a bay, a porch, a step, the eaves: drawn by
        // `buildings.ts` and boxed from that drawing, `render/building-parts.ts`), so the eye stays out of a bay too.
        carColliders: (x, z, reach) =>
            town.vehicles.carsNear(x - origin.x, z - origin.z, reach).map((c, i): Collider => {
                const g = town.heightAt(c.x, c.z);
                // (A car's box: its heading is the box's turn, `collide/colliders.ts` local z = dx sin + dz cos.)
                return {shape: "box", kind: "building", id: `car:${i}`, cx: c.x + origin.x, cz: c.z + origin.z, cos: Math.cos(c.heading), sin: Math.sin(c.heading), hx0: -c.halfWidth, hx1: c.halfWidth, hz0: -c.halfLength, hz1: c.halfLength, y0: g - 0.2, y1: g + 1.5, reach: Math.hypot(c.halfWidth, c.halfLength), gap: 0};
            }),
        cameraObstacles: () => buildingCameraBoxes(origin, (x, z) => town.heightAt(x, z), prepared?.cameraParts ?? undefined),
        heightAt: (x, z) => town.heightAt(x - origin.x, z - origin.z),
        drawnHeight: (x, z, near) => townDrawnHeight(x - origin.x, z - origin.z, undefined, near),
        drawnEave: (x, y, z) => {
            // (Loaded with the town's other modules, off the first paint: none until it is in.)
            if (!eaveDraw) {
                eaveLoad ??= import("@/ark-scene/islands/town/eave-draw").then((m) => {
                    eaveDraw = m.drawnEave;
                    eaveNestDraw = m.eaveNestAt;
                });
                return null;
            }
            const at = eaveDraw(x - origin.x, y, z - origin.z);
            return at ? {x: at.x + origin.x, y: at.y, z: at.z + origin.z} : null;
        },
        eaveNest: (x, y, z, depth, tall, radius) => {
            // (Loaded with `drawnEave`'s module: none until it is in.)
            const at = eaveNestDraw ? eaveNestDraw(x - origin.x, y, z - origin.z, depth, tall, radius) : null;
            return at ? {x: at.x + origin.x, y: at.y, z: at.z + origin.z, nx: at.nx, nz: at.nz} : null;
        },
        drawnGround: (x, z) => townDrawnGround(x - origin.x, z - origin.z),
        groundUnder: (x, z, seaLevel, near) => {
            const lx = x - origin.x;
            const lz = z - origin.z;
            // p2 (contact): the floor it is on (`near`), as its feet have it; without it the highest surface there (a
            // cage's perch over its tray, a platform, a balcony) took the shadow, drawn across the animal's body.
            const height = townDrawnHeight(lx, lz, undefined, near);
            // (The canal, the millpond and the ponds at their own level, `townWaterSurface`, the cells the movers' water is
            // (`ark-control/islands.ts`); the sea and the harbour at the tide's. Lane SURFACES, 12-05: "under the sea's
            // level" came first, so the canal's water, its bed at −0.55 m, read 1.15 m under its sheet; and the sea's is over
            // the drawn ground, as its plane covers it and as the movers have it (`terrain.ts` waterAtPoint): the analytic
            // height stood up to 6 cm over the drawn beach.)
            const fresh = townWaterSurface(lx, lz);
            const water = fresh !== null ? fresh : height < seaLevel ? seaLevel : null;
            return {height, water: water !== null && water > height ? water : null};
        },
        has,
        grid: town.grid,
        spans: town.spans,
        content: town.content,
        applyStream: (states, allIn) => {
            streamDrawn = allIn ? null : (chunk) => states[chunk] !== 0;
            applyDrawn();
        },
        joining: (on) => {
            joinOpen = on ? openKey.split(",") : null;
        },
        beginReveal: () => {
            revealed = 0;
            // (The chunks show a few a step; so do their layers' batches, let in by the town itself: `setRevealed`.)
            hidden = town.root.children.filter((child) => !child.name.startsWith("town:chunk:") && !child.userData.townChunks && child.visible);
            for (const child of hidden) child.visible = false;
            applyDrawn();
        },
        stepReveal: (chunks) => {
            if (revealed >= TOWN_CHUNK_COUNT) return false;
            revealed = Math.min(revealed + chunks, TOWN_CHUNK_COUNT);
            if (revealed >= TOWN_CHUNK_COUNT) {
                for (const child of hidden) child.visible = true;
                hidden = [];
            }
            applyDrawn();
            return revealed < TOWN_CHUNK_COUNT;
        },
        update: (epochMs) => {
            const clock = clockAt(epochMs);
            hoursNow = clock.hours; // p5 (rural): the hens' shut-in by the clock.
            town.update(clock);
            zooLife.update(clock);
            // Mobile performance lane: its transparent double-sided meshes (the zoo's glass, cage bars and nets) as two
            // meshes each, the same picture without three's two program look-ups a frame for each (`runtime/two-sided.ts`);
            // looked for every few seconds, for what is built or rebuilt later (an enclosure opening).
            const now = typeof performance !== "undefined" ? performance.now() : 0;
            if (now - splitAt > 3000) {
                splitAt = now;
                splitTwoSided(town.root);
            }
        },
        setTrafficAnimals: (query) => {
            // (The town's cars ask in its own frame and on the island clock's seconds: the world's frame and epoch here.)
            const shift = (options.offsetHours ?? 0) * 3600;
            town.setTrafficAnimals(
                query
                    ? (x, z, radius, islandSeconds) => {
                          const found = query(x + origin.x, z + origin.z, radius, islandSeconds - shift);
                          return found && found.map((a) => ({x: a.x - origin.x, z: a.z - origin.z, r: a.r, h: a.h}));
                      }
                    : null
            );
        },
        setShadows: town.setShadows,
        setTier: town.setTier,
        movingCars: () => ({cars: town.vehicles.movingCars(), count: town.vehicles.sim.traffic.cars.length}), // p5 (humans)
        place: (animals, activityOf) => {
            const placed = placeTownAnimals(animals, joinOpen ?? undefined);
            // The zoo's open enclosures follow the snapshot (an arrival opening the next plot).
            const key = placed.open.join(",");
            if (key !== openKey) {
                openKey = key;
                // (Lane SURFACES 12-04: the walkers' ground for the new set, worked out in a worker now, so taking an
                // animal here builds no scenery on the main thread; `walk-sources.ts` workTownControlWalk. World v3.)
                if (arkWorld() === "v3") void import("@/ark-scene/islands/town/walk-sources").then(({workTownControlWalk}) => workTownControlWalk(placed.open));
                town.setZooOpen(placed.open);
                town.root.remove(zooLife.group);
                zooLife.dispose();
                zooLife = buildZooLife(layoutInPiece(zooLayout(placed.open)).enclosures, townHeight, foodFloor);
                town.root.add(zooLife.group);
                houseFloors = zooLife.floors;
                walkSurfacesNow();
            }
            towned = placed.town;
            placedNow = placed.places;
            carerPostsFor = null;
            // Each enclosure's residents' rhythms: the food goes down at each one's feeding times.
            const rhythms = new Map<string, Array<ReturnType<typeof zooRhythm>>>();
            for (const animal of animals) {
                const enclosure = placed.town.get(animal.id)?.enclosure;
                if (!enclosure) continue;
                const rhythm = zooRhythm(activityOf ? activityOf(animal) : animal.activity);
                const list = rhythms.get(enclosure.id) ?? [];
                if (!list.includes(rhythm)) list.push(rhythm);
                rhythms.set(enclosure.id, list);
            }
            zooLife.setRhythms(rhythms);
            rhythmsNow = rhythms;
            // ZOO FEEDING TIME (`zoo-feed.ts`): each enclosure's residents, a piece of food each.
            // (Each at its own rhythm's feeding times, as the engine feeds it: zoo_feeding_times.)
            const fedBy = new Map<string, Array<{id: string; slug: string; length: number; times: readonly number[]}>>();
            rhythmOf = new Map();
            for (const animal of animals) {
                const enclosure = placed.town.get(animal.id)?.enclosure;
                if (!enclosure) continue;
                const rhythm = zooRhythm(activityOf ? activityOf(animal) : animal.activity);
                rhythmOf.set(animal.id, rhythm);
                const list = fedBy.get(enclosure.id) ?? [];
                list.push({id: animal.id, slug: animal.model_slug, length: residentLength(animal.model_slug), times: zooFeedingTimes(enclosure.type, rhythm)});
                fedBy.set(enclosure.id, list);
            }
            zooLife.setResidents(fedBy);
            residentsNow = fedBy;
            feedOffsets = visitOffsets(Array.from(fedBy.keys()));
            feedPlans.clear();
            showPetHomes(placed.town);
            for (const animal of animals) townAnimals.set(animal.id, animal);
            const world = new Map<string, Placement>();
            placed.places.forEach((p, id) => world.set(id, {...p, x: p.x + origin.x, z: p.z + origin.z}));
            return world;
        },
        townPlace: (id) => towned.get(id),
        zooFeedOf: zooFeedAt,
        zooFedOf: (id, epochMs) => {
            const enclosure = towned.get(id)?.enclosure;
            const rhythm = rhythmOf.get(id);
            if (!enclosure || !rhythm) return null;
            const clock = clockAt(epochMs);
            const piece = zooFeedAt(id, epochMs);
            return zooFed(enclosure.type, rhythm, clock.day * 24 + clock.hours - 4 * 24, piece);
        },
        carerPosts: () => {
            // (Built once per placement, on demand: the module comes only when the server's carers are on.)
            if (!carerPostsFor) {
                const places = placedNow, town = towned, rhythms = rhythmsNow;
                carerPostsFor = import("@/ark-scene/islands/town/carer-posts").then(({carerPosts}) => {
                    const kept: Array<{id: string; place: TownPlace; x: number; z: number}> = [];
                    town.forEach((place, id) => {
                        const at = places.get(id);
                        if (at && (place.area === "house" || place.area === "farm" || place.area === "zoo")) kept.push({id, place, x: at.x, z: at.z});
                    });
                    return carerPosts(kept, rhythms);
                });
            }
            return carerPostsFor;
        },
        petRooms: () => petRoomIds, // humans visible
        setPeopleRooms: (ids) => {
            const next = ids.slice().sort();
            if (next.join(",") === peopleRooms.join(",")) return;
            peopleRooms = next;
            showPetHomes(lastPlaces);
        },
        mates: (id) => {
            const e = towned.get(id)?.enclosure;
            const info = towned.get(id);
            if (!e || info?.area !== "zoo" || info.enclosureMargin === undefined) return [];
            if (!matesMemo || matesMemo.places !== towned) matesMemo = {places: towned, by: new Map()};
            let list = matesMemo.by.get(e.id);
            if (!list) {
                list = [];
                for (const [other, o] of Array.from(towned)) if (o.area === "zoo" && o.enclosure?.id === e.id && o.enclosureMargin !== undefined && !o.still) list.push(other);
                matesMemo.by.set(e.id, list);
            }
            return list;
        },
        bed: (id) => {
            // (Every bed at once, for the placement and the colliders they were handed out with.)
            const set = collidersNow();
            if (!bedsMemo || bedsMemo.places !== towned || bedsMemo.set !== set) {
                const list: Array<{id: string; model_slug: string; length: number}> = [];
                townAnimals.forEach((animal, aid) => list.push({id: aid, model_slug: animal.model_slug, length: displayLength(animal)}));
                bedsMemo = {places: towned, set, beds: townZooBeds(towned, list, set, origin.x, origin.z)};
            }
            return bedsMemo.beds.get(id) ?? null;
        },
        zooOpen: () => (openKey ? openKey.split(",") : []),
        keep: (id) => {
            const info = towned.get(id);
            if (info?.pen) return penKeep(info.pen, info.penMargin ?? 0, origin.x, origin.z);
            const mask = info?.enclosure?.mask;
            return mask && info!.enclosureMargin !== undefined ? penKeep(maskBox(mask), info!.enclosureMargin, origin.x, origin.z) : null;
        },
        room: (id) => {
            const info = towned.get(id);
            const animal = townAnimals.get(id);
            return info && animal ? flightRoomOf(info, displayLength(animal), origin.x, origin.z) : null;
        },
        bound: (id, pose, body) => {
            if (pose.base !== undefined && !pose.water && !pose.surface) {
                const lx = pose.x - origin.x;
                const lz = pose.z - origin.z;
                // (Under the analytic ground the scene would draw it afloat, under the drawn one: stood on the drawn ground.)
                const analytic = townHeight(lx, lz);
                const water = townWaterSurface(lx, lz);
                if (pose.base < analytic - 0.02 && (water === null || analytic >= water)) {
                    pose.base = townDrawnHeight(lx, lz, undefined, analytic);
                    pose.afloat = false;
                }
            }
            // gfx (PLACE): a kept animal on a farm or at a home stays inside its pen, its body clear of the rails.
            const pen = towned.get(id)?.pen;
            if (pen) {
                // p3 (solid): and off what stands in the pen (a garden room, a trough, a bush), the town's colliders.
                // (Lane PENKEEP: with the collisions' body, so the bound keeps clear as they do and finds their answer kept.)
                keepInPen(pen, towned.get(id)!.penMargin ?? 0, pose, origin.x, origin.z, collidersMemo?.set, penBody(pose, body));
                // p5 (rural): a countryside hen to her hen house at dusk, shut in until the morning (`rural.ts` coopPose).
                const coop = coopPose(towned.get(id)!.place, id, hoursNow, pose.x - origin.x, pose.z - origin.z, coopLength(id));
                if (coop) {
                    pose.x = coop.x + origin.x;
                    pose.z = coop.z + origin.z;
                    if (pose.base !== undefined) pose.base = townHeight(coop.x, coop.z) + coop.floor;
                }
                return;
            }
            const mask = towned.get(id)?.enclosure?.mask;
            if (!mask) return;
            // p4 (zoolive): an outdoor resident's whole body inside its enclosure's fence (a tapir stood through the mesh).
            const margin = towned.get(id)!.enclosureMargin;
            if (margin !== undefined) {
                keepInPen(maskBox(mask), margin, pose, origin.x, origin.z, collidersMemo?.set, penBody(pose, body));
                // p5 (zoospace): the free-flight dome's birds stay inside its volume, on the wing too (under the shell).
                if (towned.get(id)!.enclosure!.slot.annex === "dome") {
                    const animal = townAnimals.get(id);
                    keepInDome(animal ? displayLength(animal) : 0.5, pose, origin.x, origin.z);
                }
                return;
            }
            const lx = pose.x - origin.x;
            const lz = pose.z - origin.z;
            if (inPoly(mask, lx, lz)) return;
            const c = centroid(mask);
            let lo = 0;
            let hi = 1;
            for (let k = 0; k < 8; k++) {
                const t = (lo + hi) / 2;
                if (inPoly(mask, c.x + (lx - c.x) * t, c.z + (lz - c.z) * t)) lo = t;
                else hi = t;
            }
            pose.x = origin.x + c.x + (lx - c.x) * lo;
            pose.z = origin.z + c.z + (lz - c.z) * lo;
            // p3 (solid): and off what stands in the enclosure (its rockwork, bushes, logs), the town's colliders.
            const animal = collidersMemo ? townAnimals.get(id) : undefined;
            if (!animal || !collidersMemo) return;
            let radius = boundRadius.get(id);
            // (Its whole body whichever way it faces: its spine's half and its width.)
            if (radius === undefined) {
                const body = bodyShape(animal.model_slug, displayLength(animal));
                boundRadius.set(id, (radius = body.radius + body.half));
            }
            clearWithin(pose, radius, collidersMemo.set, (x, z) => inPoly(mask, x - origin.x, z - origin.z));
        },
        sampler: () => {
            if (!sampler || sampler.key !== openKey) {
                const set = collidersNow();
                sampler = {key: openKey, sampler: townWorldSampler(openKey ? openKey.split(",") : [], origin, set, openKey === preparedKey ? prepared?.sampler ?? undefined : undefined)};
            }
            return sampler.sampler;
        },
        colliders: () => {
            return collidersNow();
        },
        tankPose: (id, length, height, clock) => {
            const info = towned.get(id);
            const tank = info?.tank;
            const animal = tank ? townAnimals.get(id) : undefined;
            if (!tank || !animal) return null;
            const plan = modelBase(animal.model_slug)?.plan ?? null;
            // p3 (solid): off the aquarium hall's rocks but through its caves (`hall-rocks.ts`).
            const body = tankBody(animal.model_slug, plan, length);
            const pose = clearOfHallRocks(tank, tankPose(tank, animal, length, height, plan, clock, tankRoster()), body.length, body.width, height);
            return {x: pose.x + origin.x, z: pose.z + origin.z, yaw: pose.yaw, pitch: pose.pitch, base: pose.base, spec: pose.spec};
        },
        zooSwing: (animal, length, spot, epoch, awake) => {
            const info = towned.get(animal.id);
            const e = info?.enclosure;
            if (!info || !e || e.type !== "primate_house" || info.where !== "indoor") return null;
            // (Lane ark-sleep: asleep, a climber sleeps up on the frames' beams, `zooSleepFrame`. ZOO-FIX: a lemur up the hall's
            // tree, a huddler beside its kind, and climbing there before it sleeps and down after it wakes: its bedtime.)
            const bedtime = {limbs: hallLimbs(e), mates: huddleMates(animal.model_slug, e.id), beds: treeBeds(e.id), length, spot: {x: spot.x - origin.x, y: spot.y, z: spot.z - origin.z}, epoch, activity: animal.activity ?? townAnimals.get(animal.id)?.activity, newcomer: newcomerHoursOf(townAnimals.get(animal.id) ?? {})};
            const f: ReturnType<typeof zooSwingFrame> = zooSleepFrame(animal, hallClimbs(e), awake, behaviourProfile(animal.model_slug).roost, bedtime) ?? zooSwingFrame(animal, length, {x: spot.x - origin.x, y: spot.y, z: spot.z - origin.z}, hallClimbs(e), epoch, awake);
            if (!f) return null;
            // (ARK-CANOPY: its hands' holds into the world's frame too; a sleeper on a beam holds none.)
            const arms = f.arms;
            const out = (p: {x: number; y: number; z: number} | null) => (p ? {x: p.x + origin.x, y: p.y, z: p.z + origin.z} : null);
            return {...f, x: f.x + origin.x, z: f.z + origin.z, ...(arms ? {arms: {...arms, hand: out(arms.hand), next: out(arms.next)}} : {})};
        },
        roomPose: (id, length, clock) => {
            const room = towned.get(id)?.room;
            if (!room) return null;
            const pose = roomPose(room, id, length, clock);
            return {x: pose.x + origin.x, z: pose.z + origin.z, yaw: pose.yaw, base: pose.base, moving: pose.moving};
        },
        roomFree: (id, x, z, margin) => {
            const room = towned.get(id)?.room;
            if (!room) return false;
            const l = toLocal(room.room.free, x - origin.x, z - origin.z);
            return Math.abs(l.x) <= room.room.free.w / 2 - margin && Math.abs(l.z) <= room.room.free.d / 2 - margin;
        },
        roostFigure: (id, x, z) => {
            const info = towned.get(id);
            const coop = info?.pen ? coopPose(info.place, id, hoursNow, x - origin.x, z - origin.z, coopLength(id)) : null;
            if (coop) return {x: coop.x + origin.x, z: coop.z + origin.z, ground: townHeight(coop.x, coop.z) + coop.floor};
            // Lane ark-sleep: a kept mammal's figure sleeps by its pen's shelter (`stock-beds.ts`): the field shelter, the
            // pig ark, the stable or barn, a garden pet by its home; by day at its own place.
            const animal = info?.pen && !info.room && !info.display && !info.tank ? townAnimals.get(id) : undefined;
            if (!animal || !info?.pen || !sleepStyle(animal.model_slug).mammal) return null;
            const margin = info.penMargin ?? 0;
            const bed = stockBed(info.pen, margin, id, Math.max((margin - 0.3) / 0.625, 0.3), behaviourProfile(animal.model_slug).activity, hoursNow);
            return bed ? {x: bed.x + origin.x, z: bed.z + origin.z, ground: townHeight(bed.x, bed.z)} : null;
        },
        roostTick: () => coopTick(hoursNow) * 4 + stockTick(hoursNow),
        figureBase: (id, x, z, ground, tall) => {
            const info = towned.get(id);
            // p5 (rural): a hen shut in stands on her hen house's floor (`roostFigure`'s ground), not the grass under it.
            if (info?.pen && coopPose(info.place, id, hoursNow, x - origin.x, z - origin.z, coopLength(id))?.inside) return ground;
            if (info?.tank) return Math.max(info.tank.floor + 0.05, (info.tank.floor + info.tank.top) / 2 - tall / 2);
            if (info && (info.display || info.where === "indoor" || info.where === "window" || info.where === "pool")) return ground;
            return townDrawnHeight(x - origin.x, z - origin.z, undefined, ground);
        },
        figurePose: (id, length) => {
            const info = towned.get(id);
            const animal = info?.tank ? townAnimals.get(id) : undefined;
            if (!info?.tank || !animal) return null;
            const pose = tankPose(info.tank, animal, length, length * 0.3, modelBase(animal.model_slug)?.plan ?? null, 0);
            return {x: pose.x + origin.x, z: pose.z + origin.z, yaw: pose.yaw};
        },
        keptPlace: (id) => keptPlaceOf(towned.get(id), origin),
        paved: (x, z) => drawnSurfaceAt((pavedClip ??= clipStreets(townPlan().streets)), x - origin.x, z - origin.z) !== "off",
        held: (id) => {
            const info = towned.get(id);
            return Boolean(info && (info.tank || info.display || info.where === "indoor" || info.where === "window"));
        },
        scheduled: (id) => {
            const info = towned.get(id);
            return Boolean(info) && !info!.still && !STILL_WHERE.has(info!.where);
        },
        rangeOf: (id) => {
            const info = towned.get(id);
            return info ? Math.max(info.range, 0.6) * 1.5 : null;
        },
        kept: (id) => {
            const area = towned.get(id)?.area;
            return area === "house" || area === "farm" || area === "zoo";
        },
        feedingAnimal: (animal, epoch, rhythm) => {
            const enclosure = towned.get(animal.id)?.enclosure;
            if (!enclosure) return animal;
            // (Decided at the start of the slot holding `epoch`: one goal a slot, the schedule's rule; at its own rhythm's
            // times, and only awake then.)
            const offset = slotOffset(animal.id);
            const start = Math.floor((epoch + offset) / SLOT_SECONDS) * SLOT_SECONDS - offset;
            const own = zooRhythm(rhythm ? rhythm.activity : townAnimals.get(animal.id)?.activity);
            if (!residentFeeding(enclosure.type, own, clockAt(start * 1000), rhythm ? rhythm.awake(start) : true)) return animal;
            let variant = feeding.get(animal);
            if (!variant) {
                // (ZOO FEEDING TIME: at the food, in front of the hatch, `zoo-feed.ts`; the old station was in the keepers' shed.)
                const station = feedingHome(enclosure, townHeight, feedStation(enclosure));
                const lead = (base: ScheduleAnimal) => (towned.get(base.id)?.enclosure?.id === enclosure.id ? (feeding.get(base) ?? base) : base);
                variant = Object.create(animal, {
                    home: {value: {x: station.x + origin.x, y: station.y, z: station.z + origin.z}, enumerable: true},
                    range: {value: station.range * 1.5, enumerable: true},
                    // (Its group's leader feeds too: the same enclosure, the same time.)
                    group: {get: () => (animal.group ? {...animal.group, leader: lead(animal.group.leader)} : animal.group), enumerable: true}
                }) as ScheduleAnimal;
                feeding.set(animal, variant);
            }
            return variant;
        },
        home: {x: origin.x + def.home.target[0], z: origin.z + def.home.target[2], radius: 205, radiusTall: 230},
        worldRadius: half * 0.92,
        dispose: () => {
            setIslandWater(null);
            setBugIslandCover(null); // p2 (ground)
            setTownWalkSurfaces(null);
            petHomes?.dispose();
            zooLife.dispose();
            town.dispose();
        }
    };
}

/**
 * One sampler over the one world (decision 141): another island's inside its square (`contains`), the wild island's
 * elsewhere. For what reads the world everywhere at once (the reactive layer's sight and cover); the schedules read
 * each island's own.
 */
export function composedSampler(wild: ArkWorldSampler, other: ArkWorldSampler, contains: (x: number, z: number) => boolean): ArkWorldSampler {
    const at = (x: number, z: number) => (contains(x, z) ? other : wild);
    return {
        version: `${wild.version}+${other.version}`,
        heightAt: (x, z) => at(x, z).heightAt(x, z),
        isWater: (x, z) => at(x, z).isWater(x, z),
        slope: (x, z) => at(x, z).slope(x, z),
        zoneAt: (x, z) => at(x, z).zoneAt(x, z),
        attachPoints: (tag, near) => (near ? at(near.x, near.z).attachPoints(tag, near) : [...wild.attachPoints(tag), ...other.attachPoints(tag)]),
        blocked: (x, z, clearance) => at(x, z).blocked(x, z, clearance)
    };
}
