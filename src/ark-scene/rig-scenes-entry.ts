/**
 * The rig player's scene recordings' page script (development only;
 * `scripts/ark-rig-scenes.mjs` builds it into `.ark-golden/` and serves it,
 * nothing deploys it). The live scene on the v2 fixture with a small cast,
 * the rigs read from the page's `?rig=` folder (a local test set) and the
 * v1 fallback beside the model set, as `window.__arkRig`:
 *
 *   setup(name)   arrange a scene: the cast's shared paths pinned (the harness standing in for the schedule: a
 *                 duck's flight across open ground into a landing and a walk, a herd's grazing beats, a deer at
 *                 rest near the camera), the camera; resolves when drawn.
 *   sample()      every cast animal's rig now (clip, phase, weight, flying) and its head look.
 *
 * The pinned paths are the harness's; the rig player (`rigFor`, the clips, the look on the bones) is the real one.
 */

import {decodeArkSnapshot, mountArk} from "@/ark-scene";
import type {ArkSceneHandle} from "@/ark-scene/types";
import {heightAt, LAKE, ZONE_SITES} from "@/ark-scene/world";
import {arkNowMs, pinArkClock} from "@/ark-scene/shared-clock";
import {IcosahedronGeometry, InstancedMesh, Mesh, MeshStandardMaterial, Raycaster, SkinnedMesh, SpotLight, Vector3, type Camera, type Object3D} from "three";
import fixture from "@/ark-scene/fixtures/snapshot-v2.json";
import {hipShare} from "@/ark-scene/locomotion/flee";
import {allAttachPoints, attachPoints, surfaceAt} from "@/ark-scene/sampler";
import {placedTrunk, treeClimb, treeClimbAt, trunkFrame, type Trunk} from "@/ark-scene/tree-climb";
import {roostPosture} from "@/ark-scene/behaviour-recipes";
import {G} from "@/ark-scene/locomotion/gaits";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
import {launchEnclosures, townAreas} from "@/ark-scene/islands/town/areas";
import {townHeight} from "@/ark-scene/islands/town/ground";
import {WallIndex, dryAt, townWater, wallPose, wallStretches, wallTrip, type SchedAt, type WallTrip} from "@/ark-scene/islands/town/cat-walls";

const MODELS = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/talking-models/v1/ark";
const ICONS = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/animals/";

type Raw = (typeof fixture)["animals"][number];
const SPECIES: Record<string, {name: string; zone: string; activity: string | null; sociality: string | null}> = {
    mallard: {name: "Mallard", zone: "grassland", activity: "diurnal", sociality: null},
    "golden-eagle": {name: "Golden Eagle", zone: "grassland", activity: "diurnal", sociality: null},
    "red-deer": {name: "Red Deer", zone: "grassland", activity: "any", sociality: "group"},
    "domestic-goat": {name: "Domestic Goat", zone: "grassland", activity: "diurnal", sociality: "group"},
    "plains-zebra": {name: "Plains Zebra", zone: "grassland", activity: "any", sociality: "group"},
    "african-lion": {name: "African Lion", zone: "grassland", activity: null, sociality: "group"},
    meerkat: {name: "Meerkat", zone: "desert", activity: "diurnal", sociality: "group"},
    "martial-eagle": {name: "Martial Eagle", zone: "grassland", activity: "diurnal", sociality: null}
};
const CAST: Array<[string, string, number]> = [
    ["duck", "mallard", 1],
    ["eagle", "golden-eagle", 1],
    ["deer", "red-deer", 12],
    ["goat", "domestic-goat", 6],
    ["zebra", "plains-zebra", 6],
    ["lion", "african-lion", 1],
    ["meerkat", "meerkat", 6],
    ["meagle", "martial-eagle", 1]
];
/** ANIMATIONS (the swamp eel's trace): per watched animal, its drawn middle's height each frame (`sample` reads and resets it). */
const yTrace = new Map<string, {last: number | null; maxDy: number; below: number; frames: number}>();
let traceIds: string[] = [];
let traceOn = false;
let traceEntries: (() => Array<{animal: {id: string}; middle?: {x: number; y: number; z: number} | null}>) | null = null;
function watchTrace(ids: string[]) {
    traceIds = ids;
    if (traceOn || typeof requestAnimationFrame === "undefined") return;
    traceOn = true;
    const frame = () => {
        const list = traceEntries?.() ?? [];
        for (const id of traceIds) {
            const e = list.find((x) => x.animal.id === id);
            if (!e?.middle) continue;
            const t = yTrace.get(id) ?? {last: null, maxDy: 0, below: 0, frames: 0};
            if (t.last !== null) t.maxDy = Math.max(t.maxDy, Math.abs(e.middle.y - t.last));
            t.last = e.middle.y;
            t.frames++;
            if (e.middle.y < heightAt(e.middle.x, e.middle.z) - 0.01) t.below++;
            yTrace.set(id, t);
        }
        requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
}
// The locomotion course's cast (`?cast=slug:plan,slug:plan`): one of each, prefixed "c<n>".
const COURSE_CAST: Array<{slug: string; plan: string}> = (new URLSearchParams(typeof location === "undefined" ? "" : location.search).get("cast") ?? "")
    .split(",")
    .filter(Boolean)
    .map((item) => {
        const [slug, plan] = item.split(":");
        return {slug, plan: plan ?? "quadruped"};
    });
// With a course cast, only the course's animals (a species also in the scenes' cast would be one of a herd, drawn as
// its representative's figure, and never be found).
if (COURSE_CAST.length) CAST.splice(0, CAST.length);
COURSE_CAST.forEach((c, i) => {
    if (!SPECIES[c.slug]) SPECIES[c.slug] = {name: c.slug.replace(/-/g, " "), zone: "grassland", activity: "any", sociality: null};
    CAST.push([`c${i}`, c.slug, 1]);
});
// `?loco=0`: the locomotion layer off (the baked clips, as before), for before/after recordings.
if (typeof location !== "undefined" && new URLSearchParams(location.search).get("loco") === "0") (globalThis as {__arkLoco?: boolean}).__arkLoco = false;
// `?snaketrail=0`: no snake trail (PETS-RIG stage 9, `l2-drivers.ts` laidOnTrail): the chain as before, for before/after recordings.
if (typeof location !== "undefined" && new URLSearchParams(location.search).get("snaketrail") === "0") (globalThis as {__arkSnakeTrail?: boolean}).__arkSnakeTrail = false;
// `?snakecam=1`: the clips and snake scenes' camera on the snake's body as drawn (`l2-drivers.ts` laidOnTrail).
if (typeof location !== "undefined" && new URLSearchParams(location.search).get("snakecam") === "1") (globalThis as {__arkSnakeCam?: unknown}).__arkSnakeCam = null;
// `?open=1` (PETS-RIG stage 11): the cast species placed on the ground (a ball python, otherwise underground in its burrow).
if (typeof location !== "undefined" && new URLSearchParams(location.search).get("open") === "1") (globalThis as {__arkOpenGround?: Set<string>}).__arkOpenGround = new Set((new URLSearchParams(location.search).get("cast") ?? "").split(",").map((c) => c.split(":")[0]).filter(Boolean));
// `?snakecam=head` (PETS-RIG stage 11): on the snout as drawn, for the tongue's close-ups.
if (typeof location !== "undefined" && new URLSearchParams(location.search).get("snakecam") === "head") (globalThis as {__arkSnoutCam?: unknown}).__arkSnoutCam = null;
// `?posedlie=0`: no posed lie (ARK-ANIM round 3, `locomotion/lie-pose.ts`): the rigs as before it, for before/after recordings.
if (typeof location !== "undefined" && new URLSearchParams(location.search).get("posedlie") === "0") (globalThis as {__arkPosedLie?: boolean}).__arkPosedLie = false;
// `?posegate=0`: no lying gate, no neck caps, the sit's full bow (ARK-POSE, `rig-player.ts` prepareRigPoses), for before/after recordings.
if (typeof location !== "undefined" && new URLSearchParams(location.search).get("posegate") === "0") (globalThis as {__arkPoseGate?: boolean}).__arkPoseGate = false;
// `?paddle=0`: no posed dog paddle (`rig-player.ts` prepareRigPoses, `locomotion/paddle-pose.ts`), for before/after recordings.
if (typeof location !== "undefined" && new URLSearchParams(location.search).get("paddle") === "0") (globalThis as {__arkPosedPaddle?: boolean}).__arkPosedPaddle = false;
// `?skinfix=0`: no load-time skin and clip fixes (`rig-player.ts` skinAndClipFixes), for before/after recordings.
if (typeof location !== "undefined" && new URLSearchParams(location.search).get("skinfix") === "0") (globalThis as {__arkSkinFix?: boolean}).__arkSkinFix = false;
// `?flank=0`: the flank kept on the upper limbs (`skin-fixes.ts` flankOffLegs off), for the lying cervids' before.
if (typeof location !== "undefined" && new URLSearchParams(location.search).get("flank") === "0") (globalThis as {__arkFlankFix?: boolean}).__arkFlankFix = false;

function castId(prefix: string, i: number): string {
    const k = CAST.findIndex((c) => c[0] === prefix);
    return `0000feed-0000-4000-8000-${(k * 256 + i).toString(16).padStart(12, "0")}`;
}

function castAnimals(): Raw[] {
    const template = fixture.animals[0];
    const out: Raw[] = [];
    for (const [prefix, slug, n] of CAST) {
        const sp = SPECIES[slug];
        for (let i = 0; i < n; i++) {
            out.push({
                ...template,
                id: castId(prefix, i),
                name: sp.name,
                scientific_name: sp.name,
                model_slug: slug,
                zone: sp.zone,
                activity: sp.activity,
                sociality: sp.sociality,
                slot: 90 + CAST.findIndex((c) => c[0] === prefix),
                slot_rank: i
            } as Raw);
        }
    }
    return out;
}

type RigSample = {now: {name: string; phase: number}; weight: number; flying: boolean; climb: number; turn: number} | null;
type Debug = {
    entries: () => Array<{animal: {id: string; model_slug: string}; length?: number; rig?: RigSample; reactive?: {headYaw: number; headPitch: number; headWeight: number; action: string} | null; air: number}>;
    pinShared: (id: string, fn: ((epoch: number) => Record<string, unknown>) | null) => void;
    setHome: (id: string, x: number, z: number) => boolean;
    controls: {minDistance: number};
    forceLook: (id: string, look: [number, number, number] | null) => void;
};

const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const smooth = (k: number) => {
    const c = Math.min(Math.max(k, 0), 1);
    return c * c * (3 - 2 * c);
};

async function mountScenes(el: HTMLElement) {
    const params = new URLSearchParams(location.search);
    const rigBase = params.get("norig") ? null : params.get("rig") ? new URL(params.get("rig")!, location.href).href.replace(/\/+$/, "") : undefined;
    const quality = params.get("quality");
    if (quality === "high" || quality === "medium" || quality === "low") (globalThis as {__arkQuality?: string}).__arkQuality = quality;
    // gfx (fauna): `?town=1`: the course cast lives in a town house's garden (both islands mounted, as the archipelago does).
    const onTown = params.get("town") === "1";
    const cast = castAnimals().map((a) => (onTown && a.id.startsWith("0000feed") && COURSE_CAST.length ? ({...a, island: "town", area: "house"} as unknown as Raw) : a));
    const decoded = decodeArkSnapshot({...fixture, animals: cast});
    if (!decoded) throw new Error("fixture did not decode");
    let snapshot = decoded;
    // (C34-ANIM round 3: `?wild=1`: the cast on the wild island as islands mode reads it (every animal `island: "wild"`),
    // so the island is built without its hamlet: no houses, fences, lamp posts or lanes in a wildlife film.)
    if (!onTown && params.get("wild") === "1") snapshot = {...snapshot, animals: snapshot.animals.map((a) => ({...a, island: "wild"}) as typeof a)};
    let islandOptions: Record<string, unknown> = {};
    let townOrigin: {x: number; z: number} | null = null;
    if (onTown) {
        snapshot = {...snapshot, animals: snapshot.animals.map((a) => ({...a, island: (a as {island?: string | null}).island ?? "wild"}) as typeof a)};
        const [{arkIslandSnapshot}, {loadTownScene}] = await Promise.all([import("@/lib/ark-islands"), import("@/ark-scene/islands/scene")]);
        const split = arkIslandSnapshot as unknown as (s: typeof snapshot, island: "wild" | "town") => typeof snapshot;
        const town = await loadTownScene({tier: "high", animals: split(snapshot, "town").animals});
        townOrigin = town.origin;
        islandOptions = {island: town, wildAnimals: split(snapshot, "wild").animals, openIsland: "town"};
    }
    let ready = false;
    // (C34-ANIM: `?pinclock=<epoch s>`: the shared clock run on from there, so the weather, the clouds and the light are the
    // same on every run (before/after comparisons; films in clear weather). Before the mount: the scene reads it from the start.)
    const pinClock = Number(params.get("pinclock") ?? NaN);
    if (Number.isFinite(pinClock)) pinArkClock(pinClock);
    // `?models=` (the harness's `--models`): a local model set (rig pilot); the close-up skins stay the live ones.
    const modelBase = params.get("models") ? new URL(params.get("models")!, location.href).href.replace(/\/+$/, "") : MODELS;
    // (C34-ANIM round 4: `?closeup=0`: no close-up skins, so a local model set's own skins (`--models`: the in-painted
    // atlases, the Tripo stand-ins) are what the close shots show.)
    const closeUpBase = params.get("closeup") === "0" ? null : MODELS.replace(/\/ark$/, "/ark-closeup");
    const handle: ArkSceneHandle = mountArk(el, {snapshot, modelBase, closeUpBase, rigBase, iconUrl: (slug) => ICONS + encodeURIComponent(slug) + ".webp", recording: true, hours: 10, onReady: () => (ready = true), ...islandOptions});
    handle.setEnvironment({seaLevel: 0, wetness: 0, snow: 0, wind: 0.2, storm: 0, windDirection: 0.4});
    const debug = () => (window as unknown as {__arkDebug: Debug}).__arkDebug;
    traceEntries = () => debug().entries() as unknown as Array<{animal: {id: string}; middle?: {x: number; y: number; z: number} | null}>;
    const ids: Record<string, string[]> = Object.fromEntries(CAST.map(([prefix, , n]) => [prefix, Array.from({length: n}, (_, i) => castId(prefix, i))]));
    const settle = async (maxMs = 120_000) => {
        const until = performance.now() + maxMs;
        let quiet = 0;
        while (performance.now() < until) {
            await wait(100);
            if (!ready || handle.loading()) quiet = 0;
            else if (!quiet) quiet = performance.now();
            else if (performance.now() - quiet > 1500) return true;
        }
        return false;
    };
    /** A pinned shared pose (the harness's script), with no behaviour recipe act of the trip under it. */
    const pins = new Map<string, (epoch: number) => Record<string, unknown>>();
    const pinPose = (id: string, fn: ((epoch: number) => Record<string, unknown>) | null) => {
        if (fn) pins.set(id, fn);
        else pins.delete(id);
        return debug().pinShared(id, fn ? (epoch: number) => ({act: null, ...fn(epoch)}) : null);
    };
    /** C34-ANIM: waits (up to `maxMs`) for the watched animals to walk to their pins (the continuity guard won't teleport them). */
    const arrive = async (watch: string[], maxMs = 20_000) => {
        const until = performance.now() + maxMs;
        while (performance.now() < until) {
            const away = watch.some((id) => {
                const fn = pins.get(id);
                if (!fn) return false;
                const p = fn(arkNowMs() / 1000) as {x?: number; z?: number};
                const a = handle.locate(id);
                if (!a || typeof p.x !== "number" || typeof p.z !== "number") return true;
                return Math.hypot(a.x - p.x, a.z - p.z) > Math.max(a.length * 0.4, 0.3);
            });
            if (!away) return true;
            await wait(200);
        }
        return false;
    };
    // (The scene's world clock: the pins, the anim cues and the harness's timeline all read the same one.)
    const nowS = () => arkNowMs() / 1000;
    /** The camera tracks an animal (its middle, as the scene draws it) from a fixed side, every frame, until the next setup. */
    let tracking = 0;
    const track = (id: string, distance: number, polar: number, azimuth: number) => {
        const token = ++tracking;
        debug().controls.minDistance = 0.5;
        const step = () => {
            if (token !== tracking) return;
            const at = handle.locate(id);
            if (at) handle.setView({target: {x: at.x, y: at.y, z: at.z}, distance, polar, azimuth});
            requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
    };
    const ground = (x: number, z: number) => Math.max(heightAt(x, z), 0);
    const site = (zone: keyof typeof ZONE_SITES, dx = 0, dz = 0) => ({x: ZONE_SITES[zone].x + dx, z: ZONE_SITES[zone].z + dz});
    const park = (prefix: string) => ids[prefix].forEach((id, i) => pinPose(id, () => ({x: 400 + i * 3, z: 400 + CAST.findIndex((c) => c[0] === prefix) * 6, y: 0, moving: false, aloft: false, doing: "rest", beat: "rest"})));
    const view = (x: number, z: number, distance: number, azimuth: number, polar = 1.1, lift = 0.6) => {
        debug().controls.minDistance = 0.5;
        handle.setView({target: {x, y: ground(x, z) + lift, z}, distance, polar, azimuth});
    };
    /** Stands still at a spot doing one thing, its beats cycling (bite, chew, scan) from its own offset. */
    const stand = (id: string, x: number, z: number, yaw: number, doing: string, beats: Array<[string, number]>, offset: number) => {
        const total = beats.reduce((sum, [, s]) => sum + s, 0);
        debug().setHome(id, x, z);
        pinPose(id, (epoch: number) => {
            let t = (((epoch + offset) % total) + total) % total;
            let beat = beats[0][0];
            for (const [name, seconds] of beats) {
                if (t < seconds) {
                    beat = name;
                    break;
                }
                t -= seconds;
            }
            return {x, z, y: ground(x, z), yaw, moving: false, aloft: false, doing, beat, nx: 0, ny: 1, nz: 0};
        });
    };
    /**
     * The schedule's air leg, as `behaviour-schedule.ts` legPose makes it: it takes off, climbs to its cruise, flies
     * on, and comes down to land (lift over the first 18% and the last 22%; aloft once 5% up). Before it: standing;
     * after it: a walk on, then standing.
     */
    const flight = (id: string, from: {x: number; z: number}, to: {x: number; z: number}, start: number, wait0: number, seconds: number, cruise: number, walkTo: {x: number; z: number}) => {
        debug().setHome(id, from.x, from.z);
        const yaw = Math.atan2(to.x - from.x, to.z - from.z);
        const walkYaw = Math.atan2(walkTo.x - to.x, walkTo.z - to.z);
        pinPose(id, (epoch: number) => {
            const k = epoch - start;
            if (k < wait0) return {x: from.x, z: from.z, y: ground(from.x, from.z), yaw, moving: false, aloft: false, doing: "rest", beat: "rest"};
            const u = (k - wait0) / seconds;
            if (u < 1) {
                // A bowed route (as alongRoute's three-point curve), so it turns as it goes.
                const bow = Math.sin(Math.PI * u) * 6;
                const nx = -(to.z - from.z);
                const nz = to.x - from.x;
                const nl = Math.hypot(nx, nz) || 1;
                const x = from.x + (to.x - from.x) * u + (nx / nl) * bow;
                const z = from.z + (to.z - from.z) * u + (nz / nl) * bow;
                const lift = smooth(Math.min(u / 0.18, (1 - u) / 0.22, 1));
                const base = ground(from.x, from.z) + (ground(to.x, to.z) - ground(from.x, from.z)) * u;
                const y = Math.max(base + (cruise + Math.max(ground(x, z) - base, 0)) * lift, Math.min(ground(x, z), base) + 0.05 * lift);
                const du = 0.002;
                const bow2 = Math.sin(Math.PI * (u + du)) * 6;
                const x2 = from.x + (to.x - from.x) * (u + du) + (nx / nl) * bow2;
                const z2 = from.z + (to.z - from.z) * (u + du) + (nz / nl) * bow2;
                return {x, z, y, yaw: Math.atan2(x2 - x, z2 - z), moving: true, aloft: lift > 0.05, doing: "fly", beat: lift > 0.9 && u > 0.45 && u < 0.7 ? "glide" : "fly"};
            }
            const w = Math.min((k - wait0 - seconds) / 5, 1);
            const x = to.x + (walkTo.x - to.x) * w;
            const z = to.z + (walkTo.z - to.z) * w;
            return {x, z, y: ground(x, z), yaw: walkYaw, moving: w < 1, aloft: false, doing: "forage", beat: w < 1 ? "walk" : "peck"};
        });
    };

    /**
     * A duck's way into the lake and back out, as the schedule's legs make it (`behaviour-schedule.ts`: a walk to the
     * edge, an "enter" leg of 2.2 s, a swim, an "exit" leg of 2.4 s, then a shake off): the times in seconds from `start`.
     */
    const waterTrip = (id: string, start: number, slow = 1, a0 = 0.9) => {
        const dir = (a: number, r: number) => ({x: LAKE.x + Math.cos(a) * r, z: LAKE.z + Math.sin(a) * r});
        const bank = dir(a0, LAKE.r + 2.6);
        const edge = dir(a0, LAKE.r + 0.2);
        const off = dir(a0, LAKE.r - 2.2);
        const far = dir(a0 + 0.45, LAKE.r - 3.2);
        const off2 = dir(a0 + 0.25, LAKE.r - 2.2);
        const edge2 = dir(a0 + 0.25, LAKE.r + 0.2);
        const bank2 = dir(a0 + 0.32, LAKE.r + 2.2);
        type Seg = {from: {x: number; z: number}; to: {x: number; z: number}; seconds: number; beat: string; doing: string; water: [number, number] | null; moving: boolean};
        const segs: Seg[] = [
            {from: bank, to: bank, seconds: 2, beat: "rest", doing: "rest", water: null, moving: false},
            {from: bank, to: edge, seconds: 2.5, beat: "walk", doing: "swim", water: null, moving: true},
            {from: edge, to: off, seconds: 2.2, beat: "enter_water", doing: "swim", water: [0, 1], moving: true},
            {from: off, to: far, seconds: 3.5, beat: "swim", doing: "swim", water: [1, 1], moving: true},
            {from: far, to: off2, seconds: 3, beat: "swim", doing: "swim", water: [1, 1], moving: true},
            {from: off2, to: edge2, seconds: 2.4, beat: "exit_water", doing: "rest", water: [1, 0], moving: true},
            {from: edge2, to: edge2, seconds: 2.6, beat: "shake", doing: "rest", water: null, moving: false},
            {from: edge2, to: bank2, seconds: 2.2, beat: "walk", doing: "rest", water: null, moving: true},
            {from: bank2, to: bank2, seconds: 6, beat: "peck", doing: "forage", water: null, moving: false}
        ];
        // (PETS-RIG stage 11: a snake's trip at its own pace, every leg `slow` times as long.)
        for (const seg of segs) seg.seconds *= slow;
        debug().setHome(id, bank.x, bank.z);
        pinPose(id, (epoch: number) => {
            let k = Math.max(epoch - start, 0);
            let seg = segs[segs.length - 1];
            let u = 1;
            for (const s of segs) {
                if (k < s.seconds) {
                    seg = s;
                    u = k / s.seconds;
                    break;
                }
                k -= s.seconds;
            }
            const x = seg.from.x + (seg.to.x - seg.from.x) * u;
            const z = seg.from.z + (seg.to.z - seg.from.z) * u;
            const land = ground(x, z);
            // On the water: at its surface (y 0); across an edge, from the bank's height to it (or back).
            const wet = seg.water ? seg.water[0] + (seg.water[1] - seg.water[0]) * u : 0;
            const y = seg.water ? Math.max(land, 0) * (1 - wet) : land;
            // Standing on the bank it faces the lake.
            const yaw = seg.from.x === seg.to.x && seg.from.z === seg.to.z ? Math.atan2(-Math.cos(a0), -Math.sin(a0)) : Math.atan2(seg.to.x - seg.from.x, seg.to.z - seg.from.z);
            return {x, z, y, yaw, moving: seg.moving && u < 1, aloft: false, doing: seg.doing, beat: seg.beat, nx: 0, ny: 1, nz: 0};
        });
    };

    /**
     * The locomotion course (lane L1's golden recordings): on a 9 m circle in the grassland, on its slopes: standing
     * 1.5 s, a walk (from 1.5 s), a trot (4.5 s), a run (5.5-8.5 s), slowing to a stop (10 s), turning on the spot
     * 150 degrees (10-12.5 s), a walk off (12.5-15 s). Speeds by Froude number on the drawn hip height (walk 0.25,
     * trot 0.9, run 2.5), so every size moves at its own natural pace. The camera follows from its side.
     */
    const course = (id: string, plan: string, start: number) => {
        const centre = site("grassland", 8, -12);
        const radius = 9;
        const len = () => Math.max(handle.locate(id)?.length ?? 1, 0.02);
        const hip = () => len() * hipShare(plan);
        const at = (fr: number) => Math.sqrt(fr * G * hip());
        const speedAt = (k: number) => {
            const walk = at(0.25);
            const trot = at(0.9);
            const run = at(2.5);
            if (k < 1.5) return 0;
            if (k < 2.5) return walk * (k - 1.5);
            if (k < 4.5) return walk;
            if (k < 5.5) return walk + (trot - walk) * (k - 4.5);
            if (k < 6.5) return trot + (run - trot) * (k - 5.5);
            if (k < 8.5) return run;
            if (k < 10) return run * (1 - (k - 8.5) / 1.5);
            if (k < 12.5) return 0;
            if (k < 13.5) return walk * (k - 12.5);
            return walk;
        };
        debug().setHome(id, centre.x + radius, centre.z);
        pinPose(id, (epoch: number) => {
            const pose = coursePose(epoch);
            courseYaw.set(id, pose.yaw);
            return pose;
        });
        function coursePose(epoch: number) {
            const k = Math.max(epoch - start, 0);
            // Distance along the circle, then straight off it after the turn.
            let s = 0;
            const h = 1 / 60;
            for (let u = 0; u < Math.min(k, 12.5); u += h) s += speedAt(u) * Math.min(h, k - u);
            const a = s / radius;
            let x = centre.x + Math.cos(a) * radius;
            let z = centre.z + Math.sin(a) * radius;
            let yaw = Math.atan2(-Math.sin(a), Math.cos(a));
            let speed = speedAt(k);
            if (k >= 10) {
                // Turning on the spot, 150 degrees to its left, eased; then off along that heading.
                const turn = (2.62 * Math.min(Math.max(k - 10, 0), 2.5)) / 2.5;
                const e = (1 - Math.cos((Math.PI * turn) / 2.62)) / 2;
                yaw += 2.62 * e;
                if (k >= 12.5) {
                    let d = 0;
                    for (let u = 12.5; u < k; u += h) d += speedAt(u) * Math.min(h, k - u);
                    x += Math.sin(yaw) * d;
                    z += Math.cos(yaw) * d;
                } else speed = 0;
            }
            const moving = speed > 0.02 * len();
            const run = speed > at(1.5);
            return {x, z, y: ground(x, z), yaw, moving, aloft: false, doing: moving ? "wander" : "rest", beat: moving ? (run ? "run" : "walk") : "rest"};
        }
    };
    /** The course's own heading per animal (the camera follows it, not the drawn heading, which turns to look at the camera). */
    const courseYaw = new Map<string, number>();
    /** The camera follows an animal from its left side (its heading + 90 degrees), a little above. */
    const trackSide = (id: string, polar: number) => {
        const token = ++tracking;
        debug().controls.minDistance = 0.1;
        const step = () => {
            if (token !== tracking) return;
            const a = handle.locate(id);
            // (A small animal from higher up: from its side the grass hides it.)
            // (A tiny one, an ant or a spider, nearly from above and close: the plants are trees at its size.)
            if (a) handle.setView({target: {x: a.x, y: a.y, z: a.z}, distance: Math.max(a.length * (a.length < 0.1 ? 9 : 3.2), a.length < 0.1 ? 0.1 : 0.25), polar: a.length < 0.1 ? 0.55 : a.length < 0.4 ? Math.min(polar, 0.9) : polar, azimuth: (courseYaw.get(id) ?? a.yaw) + Math.PI / 2});
            requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
    };
    /**
     * C34-ANIM (the animation audit and reel, docs/ark/anim-foundation.md): per course animal,
     *   idle_<slug>   standing at its idle 12 s, the camera close on its head and shoulders from 3/4 front (idle life,
     *                 breathing, weight shifts, the head's own look);
     *   start_<slug>  standing 2 s, a sharp start to a run, 3 s, a hard stop, 4 s standing (anticipation and settle),
     *                 the camera from its side, held still (not tracking), so the start and stop read against the ground.
     */
    const animScenes = (): Record<string, () => {note: string; watch: string[]; go?: () => void}> => {
        const out: Record<string, () => {note: string; watch: string[]; go?: () => void}> = {};
        // (`?site=<zone>`: where these scenes stand, e.g. rainforest or wetland for the reel; default the course's.)
        const zoneParam = new URLSearchParams(location.search).get("site");
        const where0 = zoneParam && zoneParam in ZONE_SITES ? site(zoneParam as keyof typeof ZONE_SITES, 3, 3) : site("grassland", 8, -12);
        COURSE_CAST.forEach((c, i) => {
            const centre = where0;
            out[`idle_${c.slug}`] = () => {
                const id = ids[`c${i}`][0];
                stand(id, centre.x, centre.z, 0.5, "rest", [["rest", 30]], 0);
                const token = ++tracking;
                debug().controls.minDistance = 0.05;
                const step = () => {
                    if (token !== tracking) return;
                    const a = handle.locate(id);
                    if (a) handle.setView({target: {x: a.x + Math.sin(0.5) * a.length * 0.3, y: a.y + a.length * 0.12, z: a.z + Math.cos(0.5) * a.length * 0.3}, distance: Math.max(a.length * 1.25, 0.18), polar: 1.38, azimuth: 0.5 + 0.7});
                    requestAnimationFrame(step);
                };
                requestAnimationFrame(step);
                return {note: `${c.slug}: idle close-up, 3/4 front (12 s)`, watch: [id]};
            };
            out[`start_${c.slug}`] = () => {
                const id = ids[`c${i}`][0];
                const len = () => Math.max(handle.locate(id)?.length ?? 1, 0.02);
                const run = () => Math.sqrt(2.2 * G * len() * hipShare(c.plan));
                let t0 = nowS() + 1e6;
                const x0 = centre.x - 6;
                debug().setHome(id, x0, centre.z);
                const at = (k: number) => {
                    // 0-2 s stand; 2-2.35 s to full run; run to 5.35; stop over 0.35 s; stand.
                    const v = run();
                    if (k < 2) return 0;
                    if (k < 2.35) return (v * (k - 2) ** 2) / (2 * 0.35);
                    const d1 = (v * 0.35) / 2;
                    if (k < 5.35) return d1 + v * (k - 2.35);
                    const d2 = d1 + v * 3;
                    if (k < 5.7) return d2 + v * (k - 5.35) - (v * (k - 5.35) ** 2) / (2 * 0.35);
                    return d2 + (v * 0.35) / 2;
                };
                pinPose(id, (epoch: number) => {
                    const k = epoch - t0;
                    const d = at(k);
                    const moving = at(k + 0.05) - d > 1e-4;
                    const x = x0 + d;
                    return {x, z: centre.z, y: ground(x, centre.z), yaw: Math.PI / 2, moving, aloft: false, doing: moving ? "flee" : "rest", beat: moving ? "run" : "idle", nx: 0, ny: 1, nz: 0};
                });
                return {
                    note: `${c.slug}: stand, sharp start to a run, hard stop, stand (camera still, side on)`,
                    watch: [id],
                    go: () => {
                        t0 = nowS();
                        // A dolly alongside: the camera keeps level with it at 4 lengths, so the ground streams past.
                        const token = ++tracking;
                        debug().controls.minDistance = 0.05;
                        const step = () => {
                            if (token !== tracking) return;
                            const a = handle.locate(id);
                            if (a) handle.setView({target: {x: a.x, y: a.y, z: a.z}, distance: Math.max(a.length * 4, 0.5), polar: 1.4, azimuth: Math.PI});
                            requestAnimationFrame(step);
                        };
                        requestAnimationFrame(step);
                    }
                };
            };
        });
        // The foundation's cues on the course cast (`?anim=` turns the layers on; without it these are the before).
        type AnimHooks = {
            lookAt: (id: string, target: string | {x: number; y: number; z: number} | null, w?: number) => void;
            hitReact: (id: string, from: {x: number; z: number} | number, strength?: number, at?: number) => void;
            die: (id: string, style?: string, opts?: {at?: number; side?: 1 | -1}) => void;
            pair: (a: string, b: string, kind: string, opts?: {at?: number; seconds?: number; seed?: number}) => {contacts: number[]; ends: number};
            pairSpacing: (a: string, b: string, kind: string) => {distance: number};
            clear: () => void;
            act?: (id: string, kind: string, opts?: {at?: number; seconds?: number}) => void;
            catchOnContact?: (predator: string, prey: string, opts?: {radius?: number; die?: boolean; style?: string}) => void;
            caught?: (predator: string, prey: string) => {at: number; point: {x: number; y: number; z: number}; by: string} | null;
            hold?: (id: string, on?: boolean) => void;
            blood?: (id: string, opts: {spot?: string; point?: {x: number; y: number; z: number}; amount?: number; spray?: boolean; side?: 1 | -1; from?: {x: number; z: number} | number}) => void;
            muzzle?: (id: string, amount?: number, paws?: number) => void;
            events?: (since?: number) => Array<{t: number; kind: string}>;
            burst?: (kind: "dust" | "feathers", point: {x: number; y: number; z: number}, opts?: {size?: number; amount?: number; from?: {x: number; z: number} | number; colors?: number[]; seed?: number; at?: number; a?: string; b?: string | null}) => void;
            event?: (kind: "stoop" | "strike" | "trip" | "dust" | "feathers", a: string, b?: string | null, opts?: {at?: number; strength?: number; point?: {x: number; y: number; z: number} | null}) => void;
        };
        const anim = () => (debug() as unknown as {anim?: AnimHooks}).anim;
        const centre = where0;
        /**
         * C34-ANIM round 2 (the owner: "it doesn't feel cinematic at all"): a shot list. Each shot from `from` seconds
         * after the scene's start frames `width` metres at its subject through a long lens (`fov` degrees), low
         * (`polar` near 1.5 rad: a metre or so off the ground), from `azimuth()` (the direction from the subject to the
         * camera, the heading convention). The aim eases after the subject (a damped follow) and cuts on a new shot.
         * Each shot's start goes to `window.__rigShots` so the edit knows where the cuts and the slow motion go.
         */
        type Shot = {from: number; name: string; subject: () => {x: number; y: number; z: number} | null; width: number; polar: number; azimuth: () => number; fov: number; lift?: number; /** How fast the aim follows the subject (1/s; default 5): quicker for a sprint, so it never runs out of frame. */ follow?: number};
        const lensDefault = {fov: 0};
        const lens = (fov: number) => {
            const cam = (debug() as unknown as {camera?: {fov: number; updateProjectionMatrix: () => void}}).camera;
            if (!cam) return;
            if (!lensDefault.fov) lensDefault.fov = cam.fov;
            if (Math.abs(cam.fov - fov) > 1e-3) {
                cam.fov = fov;
                cam.updateProjectionMatrix();
            }
        };
        const vfit = Number(new URLSearchParams(location.search).get("vfit") ?? NaN) || 0.62;
        const aspect0 = () => window.innerWidth / Math.max(window.innerHeight, 1);
        /**
         * C34-ANIM round 3 (a tree trunk filled the hunt's hold, foliage blacked out the bears' bite): the shot camera keeps
         * a clear line to its subject. At each cut, and every 0.5 s in a shot, a ray from the aim to where the camera
         * would stand (the heading convention: x sin, z cos) against the scenery (not the grass and flowers: instanced
         * fields of thousands; not the animals); when it is blocked the azimuth swings to the nearest clear one
         * (0.3-rad steps, either side, to 1.5). Snapped on a cut, eased in a shot. `?clearview=0` turns it off.
         */
        const clearView = new URLSearchParams(location.search).get("clearview") !== "0";
        /**
         * C34-ANIM round 3 (the bears in a tree's shade against a sunlit slope: "lift the bears and add a warm key"):
         * `?key=<intensity>`: a warm soft spot from just above and beside the lens onto the shot's subject (a film light,
         * harness only; narrow, so the background keeps its light). Off without the parameter.
         */
        const keyPower = Number(new URLSearchParams(location.search).get("key") ?? "0") || 0;
        let keyLight: SpotLight | null = null;
        const keyOn = (aim: {x: number; y: number; z: number}) => {
            if (keyPower <= 0) return;
            const cam = (debug() as unknown as {camera?: {position: Vector3}}).camera;
            const scene = (debug() as unknown as {scene?: Object3D}).scene;
            if (!cam || !scene) return;
            if (!keyLight) {
                keyLight = new SpotLight(0xffd6a0, keyPower, 0, 0.22, 0.75, 2);
                keyLight.castShadow = false;
                scene.add(keyLight);
                scene.add(keyLight.target);
            }
            const dx = aim.x - cam.position.x, dz = aim.z - cam.position.z;
            const d = Math.hypot(dx, dz) || 1;
            // (From the lens's left, a third of the way round, and up: a three-quarter key.)
            keyLight.position.set(cam.position.x - (dz / d) * d * 0.35, cam.position.y + d * 0.25, cam.position.z + (dx / d) * d * 0.35);
            keyLight.target.position.set(aim.x, aim.y, aim.z);
            keyLight.target.updateMatrixWorld();
        };
        const ray = new Raycaster();
        let blockers: Object3D[] = [];
        let blockersAt = -1e9;
        const blockersNow = () => {
            if (performance.now() - blockersAt < 5000) return blockers;
            const scene = (debug() as unknown as {scene?: Object3D}).scene;
            const list: Object3D[] = [];
            scene?.traverseVisible((o) => {
                if (o instanceof SkinnedMesh) return;
                // (Nothing see-through: the mist's volumes, fog and cloud cards, soft decals.)
                if (/mist|fog|cloud|haze/i.test(o.name)) return;
                const mat = (o as {material?: {transparent?: boolean; depthWrite?: boolean} | Array<{transparent?: boolean; depthWrite?: boolean}>}).material;
                const m0 = Array.isArray(mat) ? mat[0] : mat;
                if (m0 && m0.transparent && m0.depthWrite === false) return;
                if (o instanceof InstancedMesh) {
                    if (o.count > 8000) return;
                    list.push(o);
                } else if (o instanceof Mesh) list.push(o);
            });
            blockers = list;
            blockersAt = performance.now();
            return list;
        };
        // (The placed trees' trunks (the climb's own fit), as circles on the ground: the drawn trees are not in the
        // raycast's reach (their own draw path), so a trunk between the lens and the subject is found this way.)
        let trunks: Array<{x: number; z: number; r: number}> | null = null;
        const trunksNow = () => {
            if (trunks) return trunks;
            const list: Array<{x: number; z: number; r: number}> = [];
            for (const p of allAttachPoints()) {
                const wind = (p as {wind?: Parameters<typeof placedTrunk>[1]}).wind;
                if (!p.asset || !wind) continue;
                const t = placedTrunk(p.asset, wind);
                if (t) list.push({x: t.x, z: t.z, r: t.r0});
            }
            trunks = list;
            return list;
        };
        const trunkBetween = (aim: {x: number; z: number}, cx: number, cz: number) => {
            const dx = cx - aim.x, dz = cz - aim.z;
            const len2 = dx * dx + dz * dz;
            if (len2 < 1e-6) return false;
            for (const t of trunksNow()) {
                const u = ((t.x - aim.x) * dx + (t.z - aim.z) * dz) / len2;
                if (u <= 0 || u > 1.08) continue;
                if (u * Math.sqrt(len2) < 0.8) continue;
                const px = aim.x + dx * u - t.x, pz = aim.z + dz * u - t.z;
                if (px * px + pz * pz < (t.r * 1.6 + 0.3) ** 2) return true;
            }
            return false;
        };
        let lastBlock = "";
        const blocked = (aim: {x: number; y: number; z: number}, distance: number, polar: number, azimuth: number, clear = 0.5) => {
            const dir = new Vector3(Math.sin(azimuth) * Math.sin(polar), Math.cos(polar), Math.cos(azimuth) * Math.sin(polar)).normalize();
            if (trunkBetween(aim, aim.x + dir.x * distance, aim.z + dir.z * distance)) {
                lastBlock = "trunk";
                return true;
            }
            ray.set(new Vector3(aim.x, aim.y, aim.z), dir);
            // (From past the subjects themselves: a ray from between two reared bears starts inside their own meshes.)
            ray.near = Math.min(Math.max(clear, 0.5), distance * 0.6);
            ray.far = distance;
            const hit = ray.intersectObjects(blockersNow(), false).find((h) => !(h.object as {isSkinnedMesh?: boolean}).isSkinnedMesh);
            if (hit) lastBlock = `${hit.object.type}:${hit.object.name || "?"}:${(hit.object as {count?: number}).count ?? ""}@${hit.distance.toFixed(1)}`;
            return Boolean(hit);
        };
        /**
         * C34-ANIM round 4: the ground as it is drawn (the terrain's mesh, straight down), not the analytic height: on a
         * sharp peak the mesh lies up to half a metre under it, and an animal standing there stands on the mesh (the
         * stoop's perch: aimed at by its analytic middle, the falcon was under the frame). Big meshes only (the terrain's
         * chunks, not a plant or a stone), cached on a half-metre grid for a second.
         */
        const groundRay = new Raycaster();
        const drawnCache = new Map<string, {y: number; at: number}>();
        const drawnGround = (x: number, z: number) => {
            const key = `${Math.round(x * 2)},${Math.round(z * 2)}`;
            const now = performance.now();
            const hit0 = drawnCache.get(key);
            if (hit0 && now - hit0.at < 1000) return hit0.y;
            const scene = (debug() as unknown as {scene?: Object3D}).scene;
            let y = ground(x, z);
            if (scene) {
                groundRay.set(new Vector3(x, ground(x, z) + 30, z), new Vector3(0, -1, 0));
                groundRay.near = 0;
                groundRay.far = 60;
                const hit = groundRay.intersectObject(scene, true).find((h) => {
                    const o = h.object as Mesh & {isSkinnedMesh?: boolean; isInstancedMesh?: boolean};
                    if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || !o.visible) return false;
                    const g = o.geometry;
                    if (!g.boundingSphere) g.computeBoundingSphere();
                    return (g.boundingSphere?.radius ?? 0) * Math.max(o.scale.x, o.scale.z) > 15;
                });
                if (hit) y = hit.point.y;
            }
            drawnCache.set(key, {y, at: now});
            return y;
        };
        /** `at`, for one standing on the ground: its height moved onto the ground as drawn. */
        const atDrawn = (id: string, ahead = 0, up = 0) => () => {
            const A = handle.locate(id);
            if (!A) return null;
            const dy = A.y - A.ground < A.length ? drawnGround(A.x, A.z) - A.ground : 0;
            return {x: A.x + Math.sin(A.yaw) * A.length * ahead, y: A.y + dy + A.length * up, z: A.z + Math.cos(A.yaw) * A.length * ahead};
        };
        // (Nearer first (the same angle, the lens moved in to 0.75 or 0.55 of the way), then the angle swung.)
        const clearOffset = (aim: {x: number; y: number; z: number}, distance: number, polar: number, azimuth: number, prefer: {off: number; k: number}, clear = 0.5) => {
            const tries: Array<{off: number; k: number}> = [prefer, {off: 0, k: 1}, {off: 0, k: 0.75}, {off: 0, k: 0.55}];
            for (const o of [0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.2, -1.2, 1.5, -1.5]) tries.push({off: o, k: 1}, {off: o, k: 0.7});
            for (const t of tries) if (!blocked(aim, distance * t.k, polar, azimuth + t.off, clear)) return t;
            return prefer;
        };
        const shoot = (shots: Shot[], start: () => number) => {
            const token = ++tracking;
            debug().controls.minDistance = 0.05;
            // (C34-ANIM round 4: the shot's camera as asked. Without this the scene pulls the target 15 % a frame toward
            // the ground (a bird 40 m up left the frame) and holds the polar under 1.36 (no low or from-below angle).
            // The harness's own development-only key, as tales/l2 set it; the ground floor still keeps it out of the rock.)
            (window as unknown as {__arkGoldenCamera?: {free?: boolean; maxPolar?: number}}).__arkGoldenCamera = {free: true, maxPolar: 2.6};
            (debug().controls as unknown as {maxPolarAngle: number}).maxPolarAngle = 2.6;
            let current = -1, logged = -1;
            let aim: {x: number; y: number; z: number} | null = null;
            let prevAt: {x: number; y: number; z: number} | null = null;
            let prevShot = -1;
            let offNow = 0, offWant = 0, kNow = 1, kWant = 1, checkedAt = -1e9;
            let last = performance.now();
            const log: Array<{name: string; at: number; wall: number}> = [];
            (window as unknown as {__rigShots?: Array<{name: string; at: number; wall: number}>}).__rigShots = log;
            const step = () => {
                if (token !== tracking) {
                    if (lensDefault.fov) lens(lensDefault.fov);
                    return;
                }
                const k = nowS() - start();
                let i = 0;
                for (let j = 0; j < shots.length; j++) if (k >= shots[j].from) i = j;
                const shot = shots[i];
                const at0 = shot.subject();
                const t = performance.now();
                const dt = Math.min((t - last) / 1000, 0.1);
                last = t;
                // (One frame ahead: this runs after the scene's frame, so the view set here is drawn with the animals'
                // next positions: at a slow capture's 15 frames a second a bird at 10 m/s is 0.7 m on, a close frame's
                // width, and it sat at the frame's edge. Its last frame's move, once more (not across a cut).)
                const at = at0 && prevAt && prevShot === i && Math.hypot(at0.x - prevAt.x, at0.y - prevAt.y, at0.z - prevAt.z) < 3 ? {x: at0.x * 2 - prevAt.x, y: at0.y * 2 - prevAt.y, z: at0.z * 2 - prevAt.z} : at0;
                prevAt = at0;
                prevShot = i;
                if (at) {
                    const want = {x: at.x, y: at.y + (shot.lift ?? 0), z: at.z};
                    const fresh = i !== current || !aim;
                    if (fresh || !aim) {
                        aim = want;
                        current = i;
                    } else {
                        const e = 1 - Math.exp(-dt * (shot.follow ?? 5));
                        aim = {x: aim.x + (want.x - aim.x) * e, y: aim.y + (want.y - aim.y) * e, z: aim.z + (want.z - aim.z) * e};
                    }
                    // (Logged once the story's clock has started: a shot begun before it (the first, framed during the
                    // lead-in) is logged at its 0, not lost.)
                    if (k >= 0 && logged !== i) {
                        log.push({name: shot.name, at: nowS(), wall: Date.now() / 1000});
                        logged = i;
                    }
                    lens(aspect0() < 1 ? (2 * Math.atan(Math.tan((shot.fov / 2) * (Math.PI / 180)) * 1.8) * 180) / Math.PI : shot.fov);
                    // (`width` across the frame: three's fov is vertical, so through the aspect.)
                    const aspect = window.innerWidth / Math.max(window.innerHeight, 1);
                    // (C34-ANIM: a portrait frame (9:16 socials) frames `width` × `vfit` (default 0.62) so the subjects fill it.)
                    // (And a wider lens in portrait (tan x 1.8): the camera at about its landscape distance, inside the clearing.)
                    const width = aspect < 1 ? shot.width * vfit : shot.width;
                    const fov = aspect < 1 ? (2 * Math.atan(Math.tan((shot.fov / 2) * (Math.PI / 180)) * 1.8) * 180) / Math.PI : shot.fov;
                    const distance = width / (2 * Math.tan(((fov / 2) * Math.PI) / 180) * aspect);
                    const az = shot.azimuth();
                    if (clearView && (fresh || t - checkedAt > 500)) {
                        const got = clearOffset(aim, distance, shot.polar, az, fresh ? {off: 0, k: 1} : {off: offWant, k: kWant}, shot.width * 0.4);
                        offWant = got.off;
                        kWant = got.k;
                        if (fresh) {
                            offNow = offWant;
                            kNow = kWant;
                        }
                        checkedAt = t;
                    }
                    offNow += (offWant - offNow) * (1 - Math.exp(-dt * 2.5));
                    kNow += (kWant - kNow) * (1 - Math.exp(-dt * 2.5));
                    // (Every frame: the scene eases its closest distance back out (5 % a frame) when nothing is chosen.)
                    debug().controls.minDistance = 0.05;
                    handle.setView({target: aim, distance: distance * kNow, polar: shot.polar, azimuth: az + offNow});
                    keyOn(aim);
                    // (The convention check: the camera where the ray assumed it, for the QC log.)
                    const cam = (debug() as unknown as {camera?: {position: {x: number; y: number; z: number}}}).camera;
                    if (cam && checkedAt === t) (window as unknown as {__clearView?: unknown[]}).__clearView = [...((window as unknown as {__clearView?: unknown[]}).__clearView ?? []), {shot: shot.name, block: blocked(aim, distance, shot.polar, az, shot.width * 0.4) ? lastBlock : "", off: offNow, k: kNow, want: {x: aim.x + Math.sin(az + offNow) * Math.sin(shot.polar) * distance * kNow, z: aim.z + Math.cos(az + offNow) * Math.sin(shot.polar) * distance * kNow}, cam: {x: cam.position.x, y: cam.position.y, z: cam.position.z}, aim: {...aim}, subject: at, ndc: (() => { const c = cam as unknown as Camera; const v = new Vector3(aim.x, aim.y, aim.z).project(c); return [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(3), +(c as unknown as {fov: number}).fov.toFixed(1), +(c as unknown as {near: number}).near.toFixed(3)]; })()}];
                }
                requestAnimationFrame(step);
            };
            requestAnimationFrame(step);
        };
        /**
         * C34-ANIM round 4: where the island is open savanna. A cost grid (4 m cells over the island), built once: a placed
         * tree's trunk within a few metres, scenery on anything but the ground (rocks, logs, bushes; far more for anything
         * built), water, sand, snow, rock or mud underfoot, a slope, and a zone that isn't the grassland. `openCircle`
         * scores a run round a circle (its path and the camera's ring outside it) at every centre and turn and gives the
         * cheapest.
         */
        let costGrid: {x0: number; z0: number; cell: number; n: number; cost: Float32Array} | null = null;
        const openCost = () => {
            if (costGrid) return costGrid;
            const cell = 4, half = 180, n = Math.ceil((half * 2) / cell);
            const cost = new Float32Array(n * n);
            const x0 = -half, z0 = -half;
            for (let i = 0; i < n; i++) {
                for (let j = 0; j < n; j++) {
                    const x = x0 + (i + 0.5) * cell, z = z0 + (j + 0.5) * cell;
                    const sf = surfaceAt(x, z);
                    let c = 0;
                    if (sf.waterDepth > 0 || sf.height < 0.5) c += 40;
                    if (sf.surface !== "grass") c += 6;
                    if (sf.zone !== "grassland") c += 12;
                    const hx = ground(x + 2, z) - ground(x - 2, z), hz = ground(x, z + 2) - ground(x, z - 2);
                    c += Math.hypot(hx, hz) * 2;
                    cost[i * n + j] = c;
                }
            }
            const add = (x: number, z: number, r: number, c: number) => {
                const i0 = Math.max(Math.floor((x - r - x0) / cell), 0), i1 = Math.min(Math.floor((x + r - x0) / cell), n - 1);
                const j0 = Math.max(Math.floor((z - r - z0) / cell), 0), j1 = Math.min(Math.floor((z + r - z0) / cell), n - 1);
                for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) cost[i * n + j] += c;
            };
            for (const t of trunksNow()) add(t.x, t.z, t.r + 4, 12);
            for (const p of allAttachPoints()) {
                const host = String((p as {host?: string}).host ?? "");
                if (!host || host === "ground") continue;
                const built = /house|hut|fence|wall|bench|cabin|shed|barn|town|hamlet|farm|hive|pen|gate|post|road|path|boat|dock|pier|bridge|sign|lamp/i.test(host);
                add(p.position.x, p.position.z, built ? 12 : 2.5, built ? 60 : 1.5);
            }
            costGrid = {x0, z0, cell, n, cost};
            return costGrid;
        };
        const costAt = (x: number, z: number) => {
            const g = openCost();
            const i = Math.floor((x - g.x0) / g.cell), j = Math.floor((z - g.z0) / g.cell);
            if (i < 0 || j < 0 || i >= g.n || j >= g.n) return 100;
            return g.cost[i * g.n + j];
        };
        /** The cheapest circle of radius R for a run from arc sMin to sMax (m), the camera `ring` m outside it. */
        const openCircle = (R: number, sMin: number, sMax: number, ring: number) => {
            let best = {x: centre.x, z: centre.z, rot: 0, score: Infinity};
            for (let cx = -160; cx <= 160; cx += 8) {
                for (let cz = -160; cz <= 160; cz += 8) {
                    if (costAt(cx, cz) >= 40) continue;
                    for (let rot = 0; rot < Math.PI * 2; rot += 0.2) {
                        let score = 0;
                        for (let sm = sMin; sm <= sMax && score < best.score; sm += 3) {
                            const th = sm / R + rot;
                            const c = Math.cos(th), sn = Math.sin(th);
                            score += costAt(cx + c * R, cz + sn * R) + 0.6 * costAt(cx + c * (R + ring), cz + sn * (R + ring)) + 0.4 * costAt(cx + c * (R - ring), cz + sn * (R - ring));
                        }
                        if (score < best.score) best = {x: cx, z: cz, rot, score};
                    }
                }
            }
            return best;
        };
        const mid = (p: string, q: string) => () => {
            const A = handle.locate(p), B = handle.locate(q);
            return A && B ? {x: (A.x + B.x) / 2, y: (A.y + B.y) / 2, z: (A.z + B.z) / 2} : A ?? B;
        };
        const at = (id: string, ahead = 0, up = 0) => () => {
            const A = handle.locate(id);
            return A ? {x: A.x + Math.sin(A.yaw) * A.length * ahead, y: A.y + A.length * up, z: A.z + Math.cos(A.yaw) * A.length * ahead} : null;
        };
        const yawOf = (id: string) => handle.locate(id)?.yaw ?? 0;
        /** How long after `go` a story's clock starts (the screencast begins a second or two after it). */
        const STORY_LEAD = 2.5;
        /** Watches one animal side on, close (its length × k), the camera still. */
        const closeOn = (id: string, k: number, azimuth: number, polar = 1.38) => {
            const token = ++tracking;
            debug().controls.minDistance = 0.05;
            const step = () => {
                if (token !== tracking) return;
                const a = handle.locate(id);
                if (a) handle.setView({target: {x: a.x, y: a.y, z: a.z}, distance: Math.max(a.length * k, 0.3), polar, azimuth});
                requestAnimationFrame(step);
            };
            requestAnimationFrame(step);
        };
        if (COURSE_CAST.length >= 1) {
            const id0 = () => ids.c0[0];
            out.hit = () => {
                const id = id0();
                stand(id, centre.x, centre.z, 0, "rest", [["rest", 60]], 0);
                closeOn(id, 3.2, Math.PI / 2 + 0.3);
                return {
                    note: "blows from its right, its left and its front every 2.2 s",
                    watch: [id],
                    go: () => {
                        anim()?.clear();
                        const t = nowS();
                        [Math.PI / 2, -Math.PI / 2, Math.PI, Math.PI / 2, 0.4 - Math.PI].forEach((dir, k) => anim()?.hitReact(id, dir, 0.5 + 0.12 * k, t + 1.5 + k * 2.2));
                    }
                };
            };
            out.acts = () => {
                const id = id0();
                stand(id, centre.x, centre.z, 0, "rest", [["rest", 60]], 0);
                closeOn(id, 3.2, Math.PI / 2 + 0.25, 1.36);
                return {note: "solo moves: a crouch (stalk), a strike, a play bow, a rear", watch: [id], go: () => {
                    const hooks = (debug() as unknown as {anim?: {act: (id: string, kind: string, opts?: {at?: number; seconds?: number}) => void; clear: () => void}}).anim;
                    hooks?.clear();
                    const t = nowS();
                    // (One cue at a time per animal: each set when the last one ends.)
                    const plan: Array<[string, number, number]> = [["crouch", 1, 2.6], ["strike", 4, 1.1], ["bow", 6.5, 2], ["rear", 9.5, 2.6]];
                    for (const [kind, at, seconds] of plan) setTimeout(() => hooks?.act(id, kind, {at: t + at, seconds}), Math.max((at - 0.5) * 1000, 0));
                }};
            };
            out.die = () => {
                const id = id0();
                stand(id, centre.x, centre.z, 0, "rest", [["rest", 60]], 0);
                closeOn(id, 3, Math.PI / 2 + 0.5, 1.3);
                return {note: "standing 2.5 s, then it dies: buckle, fall, still", watch: [id], go: () => {
                    anim()?.clear();
                    anim()?.die(id, "side", {at: nowS() + 2.5, side: 1});
                }};
            };
        }
        if (COURSE_CAST.length >= 2) {
            const a = () => ids.c0[0];
            const b = () => ids.c1[0];
            const facePair = (kind: string, seconds: number) => {
                const la = Math.max(handle.locate(a())?.length ?? 1, 0.1);
                const lb = Math.max(handle.locate(b())?.length ?? 1, 0.1);
                const d = anim()?.pairSpacing(a(), b(), kind).distance ?? (la + lb) * 0.45;
                const across = kind === "pin" || kind === "carry";
                stand(a(), centre.x, centre.z, Math.PI / 2, "rest", [["rest", 60]], 0);
                stand(b(), centre.x + d, centre.z + (across ? 0.05 : 0), across ? 0 : -Math.PI / 2, "rest", [["rest", 60]], 0);
                // From the side of the pair, framing both.
                view(centre.x + d / 2, centre.z, Math.max((la + lb + d) * 1.5, 1.5), Math.PI, 1.38, (la + lb) * 0.12);
                return {
                    note: `${kind}: ${COURSE_CAST[0].slug} and ${COURSE_CAST[1].slug}, ${seconds} s`,
                    watch: [a(), b()],
                    go: () => {
                        anim()?.clear();
                        anim()?.pair(a(), b(), kind, {at: nowS() + 1, seconds, seed: 1});
                    }
                };
            };
            for (const kind of ["nuzzle", "spar", "grapple", "pin", "carry"]) out[`pair_${kind}`] = () => facePair(kind, 12);
            out.chase = () => {
                // c0 (prey) flees round an arc, c1 (predator) runs it down and catches it at 7.5 s; the camera tracks
                // the pair side on. With the layers on: the starts settle, the hunter looks at its quarry, the catch
                // knocks the prey over and it dies.
                const la = Math.max(handle.locate(a())?.length ?? 1, 0.1);
                const lb = Math.max(handle.locate(b())?.length ?? 1, 0.1);
                const R = Math.max(la * 14, 10);
                const v = Math.min(la * 4, lb * 5, 9); // within both runners' paces (the continuity guard caps a pin's speed)
                const lag0 = (lb * 3 + la) / R;
                const catchAt = 7.5;
                let t0 = nowS() + 1e6;
                const angOf = (k: number, speed: number) => {
                    // A one-second launch, then flat out.
                    const d = k < 1 ? (speed * k * k) / 2 : speed / 2 + speed * (k - 1);
                    return d / R;
                };
                const preyAng = (k: number) => angOf(Math.min(Math.max(k, 0), catchAt), v) + (k > catchAt ? Math.min(k - catchAt, 0.3) * (v / R) * 0.5 : 0);
                const hunterAng = (k: number) => {
                    const kk = Math.max(k, 0);
                    const gain = v + (lag0 * R - lb * 0.6) / (catchAt - 0.5);
                    if (kk < catchAt) return angOf(kk, gain) - lag0;
                    const atCatch = angOf(catchAt, gain) - lag0;
                    const brake = Math.min(kk - catchAt, 0.6);
                    return atCatch + (gain * brake - (gain * brake * brake) / 1.2) / R;
                };
                const place = (fn: (k: number) => number, doing: string) => (epoch: number) => {
                    const k = epoch - t0;
                    const ang = fn(k);
                    const moving = Math.abs(fn(k + 0.05) - ang) > 1e-5;
                    const x = centre.x + Math.cos(ang) * R;
                    const z = centre.z + Math.sin(ang) * R;
                    return {x, z, y: ground(x, z), yaw: Math.atan2(-Math.sin(ang), Math.cos(ang)), moving, aloft: false, doing: moving ? doing : "rest", beat: moving ? "run" : "rest", nx: 0, ny: 1, nz: 0};
                };
                pinPose(a(), place(preyAng, "flee"));
                pinPose(b(), place(hunterAng, "hunt"));
                const token = ++tracking;
                debug().controls.minDistance = 0.05;
                const step = () => {
                    if (token !== tracking) return;
                    const p = handle.locate(a());
                    const q = handle.locate(b());
                    if (p && q) {
                        const mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2;
                        const outward = Math.atan2(mx - centre.x, mz - centre.z);
                        handle.setView({target: {x: mx, y: (p.y + q.y) / 2, z: mz}, distance: Math.max(Math.hypot(p.x - q.x, p.z - q.z) * 1.15 + (la + lb) * 1.3, 2.5), polar: 1.36, azimuth: outward});
                    }
                    requestAnimationFrame(step);
                };
                requestAnimationFrame(step);
                return {note: `chase: ${COURSE_CAST[1].slug} runs down ${COURSE_CAST[0].slug} and catches it at ${catchAt} s`, watch: [a(), b()], go: () => {
                    anim()?.clear();
                    t0 = nowS() + 0.5;
                    anim()?.lookAt(b(), a(), 1);
                    anim()?.lookAt(a(), b(), 0.6);
                    const c = t0 + catchAt;
                    const tail = (k: number) => hunterAng(k);
                    const from = {x: centre.x + Math.cos(tail(catchAt)) * R, z: centre.z + Math.sin(tail(catchAt)) * R};
                    anim()?.hitReact(a(), from, 0.95, c);
                    anim()?.die(a(), "side", {at: c + 0.35, side: 1});
                }};
            };
        }
        if (COURSE_CAST.length >= 2) {
            const a = () => ids.c0[0];
            const b = () => ids.c1[0];
            /**
             * The hunt, as a story (story-rules: one want, each beat caused by the one before): c0 grazes; c1 stalks in
             * low; c0 lifts its head and sees it; it bolts; c1 runs it down round an arc; the catch is the frame c1's jaw
             * or paw reaches it (`catchOnContact`, no timer); it goes down; c1 takes it by the throat; c1's bloodied muzzle.
             */
            out.hunt = () => {
                const la = Math.max(handle.locate(a())?.length ?? 1, 0.1);
                const lb = Math.max(handle.locate(b())?.length ?? 1, 0.1);
                const R = Math.max(la * 14, 10);
                // (C34-ANIM round 3: `?huntrot=<rad>`: the chase's circle turned about its centre (its arc off the beach and
                // along the forest edge); 0 as before.)
                const rot = Number(new URLSearchParams(location.search).get("huntrot") ?? "0") || 0;
                const portrait = window.innerWidth < window.innerHeight;
                const v = Math.min(la * 4, lb * 5, 9);
                const stalkFrom = (lb * 3 + la * 5) / R;
                const stalkTo = (lb * 2.5 + la * 3) / R;
                const bolt = 4.5;
                const run = 7.5; // the hunter's gain brings it onto the prey's rump about here (the catch is the contact)
                let t0 = nowS() + 1e6;
                const angOf = (k: number, speed: number) => (k < 1 ? (speed * k * k) / 2 : speed / 2 + speed * (k - 1)) / R;
                const caughtAt = () => anim()?.caught?.(b(), a())?.at ?? null;
                const preyRun = (k: number) => angOf(Math.max(k - bolt, 0), v);
                const preyAng = (k: number) => {
                    const c = caughtAt();
                    if (c !== null) {
                        const kc = c - t0;
                        // (Knocked on, a short slide to a stop.)
                        const slide = Math.min(Math.max(k - kc, 0), 0.35);
                        return preyRun(kc) + (v * slide - (v * slide * slide) / 0.7) / R;
                    }
                    return preyRun(k);
                };
                const gain = v + (stalkTo * R + la * 0.3) / (run - 0.6);
                const hunterRun = (k: number) => (k < bolt ? -stalkFrom + (stalkFrom - stalkTo) * Math.min(k / bolt, 1) : -stalkTo + angOf(k - bolt, gain));
                const hunterAng = (k: number) => {
                    const c = caughtAt();
                    if (c !== null) {
                        const kc = c - t0;
                        const at0 = hunterRun(kc);
                        // It carries on into its catch and brakes over half a second, its jaw at the prey's rump.
                        const brake = Math.min(Math.max(k - kc, 0), 0.5);
                        const end = preyAng(k) - (la * 0.42 + lb * 0.4) / R;
                        return Math.min(at0 + (gain * brake - gain * brake * brake) / R, end);
                    }
                    return hunterRun(k);
                };
                const place = (fn: (k: number) => number, who: "prey" | "hunter") => (epoch: number) => {
                    // (C34-ANIM round 3: before `go` (t0 a million seconds off) each waits at its place 5 s before the
                    // story, not at a far-off angle it ran back from at go, now and then through the prey (an early catch).)
                    const k = Math.max(epoch - t0, -5);
                    const ang = fn(k) + rot;
                    const moving = Math.abs(fn(k + 0.05) + rot - ang) > 1e-5;
                    const x = centre.x + Math.cos(ang) * R;
                    const z = centre.z + Math.sin(ang) * R;
                    const fast = Math.abs(fn(k + 0.05) + rot - ang) * R / 0.05 > lb * 1.2;
                    const doing = who === "prey" ? (moving ? "flee" : k < bolt ? "graze" : "rest") : moving ? (fast ? "hunt" : "stalk") : "rest";
                    const beat = moving ? (fast ? "run" : "walk") : who === "prey" && k < bolt ? "bite" : "rest";
                    return {x, z, y: ground(x, z), yaw: Math.atan2(-Math.sin(ang), Math.cos(ang)), moving, aloft: false, doing, beat, nx: 0, ny: 1, nz: 0};
                };
                pinPose(a(), place(preyAng, "prey"));
                // After the catch it goes round to the throat, on the far side (the camera's is outward), and faces out over it.
                const hunterPlace = place(hunterAng, "hunter");
                pinPose(b(), (epoch: number) => {
                    const p = hunterPlace(epoch) as {x: number; z: number; yaw: number};
                    const c = caughtAt();
                    if (c === null) return p;
                    const u = Math.min(Math.max((epoch - c - 1.3) / 1.8, 0), 1);
                    if (u <= 0) return p;
                    const pa = preyAng(c - t0 + 1) + rot;
                    const fwd = {x: -Math.sin(pa), z: Math.cos(pa)};
                    const outx = Math.cos(pa), outz = Math.sin(pa);
                    const px = centre.x + outx * R, pz = centre.z + outz * R;
                    const nx = px + fwd.x * la * 0.5 - outx * (lb * 0.4), nz = pz + fwd.z * la * 0.5 - outz * (lb * 0.4);
                    const e = u * u * (3 - 2 * u);
                    const x = p.x + (nx - p.x) * e, z = p.z + (nz - p.z) * e;
                    const yaw = u < 1 ? Math.atan2(nx - p.x, nz - p.z) : Math.atan2(outx, outz);
                    return {...p, x, z, y: ground(x, z), yaw: u > 0.85 ? Math.atan2(outx, outz) : yaw, moving: u < 1, doing: u < 1 ? "walk" : "rest", beat: u < 1 ? "walk" : "rest"};
                });
                const after = (dt: number) => () => (caughtAt() ?? 1e12) + dt - t0;
                const side = (id: string, k = 1) => () => yawOf(id) + (Math.PI / 2) * k;
                const shots: Shot[] = [
                    // 1. The hunter, low and head on through grass: it stalks.
                    {from: 0, name: "stalk", subject: at(b(), 0.3, 0.15), width: lb * 2.2, polar: 1.5, azimuth: () => yawOf(b()) + 0.35, fov: 20},
                    // 2. The prey grazing, unaware; its head comes up.
                    {from: 2.2, name: "graze", subject: at(a(), 0.2, 0.2), width: la * 2.0, polar: 1.48, azimuth: side(a(), 1.2), fov: 22},
                    // 3. It bolts: a low tracking two-shot.
                    {from: bolt - 0.2, name: "bolt", subject: portrait ? at(a(), -0.3, 0.1) : mid(a(), b()), width: Math.max(la, lb) * (portrait ? 3.2 : 5.5), polar: 1.48, azimuth: () => Math.atan2(handle.locate(a())!.x - centre.x, handle.locate(a())!.z - centre.z), fov: 26},
                    // 4. Closing: tight from ahead of the prey, the hunter behind it.
                    {from: bolt + 2.0, name: "closing", subject: at(a(), -0.4, 0.05), width: Math.max(la, lb) * (portrait ? 2.3 : 3.2), polar: 1.5, azimuth: () => yawOf(a()) + 0.55, fov: 20}
                ];
                shoot(shots, () => t0);
                // The catch's shots are added when it happens (they follow it, not a clock).
                let caughtShots = false;
                const watchCatch = () => {
                    if (caughtShots) return;
                    const c = caughtAt();
                    if (c === null) {
                        if (nowS() - t0 < 30) setTimeout(watchCatch, 30);
                        return;
                    }
                    caughtShots = true;
                    const kc = c - t0;
                    shots.push(
                        // 5. The contact: low oblique two-shot (the edit slows this one).
                        {from: kc - 0.05, name: "contact", subject: mid(a(), b()), width: Math.max(la, lb) * 2.3, polar: 1.5, azimuth: side(a(), 1), fov: 22},
                        // 6. After the hit: the prey down, the wound and the pool.
                        {from: kc + 1.4, name: "after-hit", subject: at(a(), 0.1, 0.05), width: la * 1.7, polar: 1.42, azimuth: side(a(), 1), fov: 20},
                        // 7. The throat hold: the hunter over the neck, low from the front.
                        {from: kc + 3.4, name: "hold", subject: mid(a(), b()), width: Math.max(la, lb) * 2.0, polar: 1.42, azimuth: () => yawOf(b()) + Math.PI / 2 - 0.25, fov: 20},
                        // 8. The hunter's muzzle: its head up off the kill, from three-quarter front, a little above the antlers.
                        {from: kc + 7.0, name: "muzzle", subject: at(b(), 0.42, 0.3), width: lb * 0.9, polar: 1.36, azimuth: () => yawOf(b()) + 0.75, fov: 18}
                    );
                    // The throat hold: it leans in to the neck (a pin) and bites; the second wound.
                    // The throat hold: it crouches over the neck and its head goes down onto the throat (a look at it).
                    setTimeout(() => {
                        const p = handle.locate(a());
                        if (!p) return;
                        const throat = {x: p.x + Math.sin(p.yaw) * la * 0.5, y: p.y - (p.height ?? la) * 0.3, z: p.z + Math.cos(p.yaw) * la * 0.5};
                        anim()?.lookAt(b(), throat, 1);
                        anim()?.act?.(b(), "crouch", {at: nowS(), seconds: 3.6});
                    }, 3100);
                    // It lifts its head off the kill and looks out (the muzzle shot).
                    setTimeout(() => {
                        const q = handle.locate(b());
                        if (!q) return;
                        // (Away from the lens, about 65° off it: the bloodied muzzle in three-quarter profile.)
                        anim()?.lookAt(b(), {x: q.x + Math.sin(q.yaw - 0.4) * 6, y: q.y + 0.3, z: q.z + Math.cos(q.yaw - 0.4) * 6}, 0.9);
                    }, 6800);
                    const preyAt = handle.locate(a());
                    setTimeout(() => {
                        anim()?.blood?.(a(), {spot: "neck", amount: 0.9, spray: true, from: preyAt ? {x: handle.locate(b())?.x ?? preyAt.x, z: handle.locate(b())?.z ?? preyAt.z} : 0});
                        anim()?.muzzle?.(b(), 1, 0.7);
                    }, 3600);
                    setTimeout(() => anim()?.blood?.(a(), {spot: "neck", amount: 0.6, spray: false}), 5200);
                };
                void after;
                return {note: `hunt: ${COURSE_CAST[1].slug} stalks, runs down and catches ${COURSE_CAST[0].slug} on contact`, watch: [a(), b()], go: () => {
                    anim()?.clear();
                    // (The story starts a little after go: the recording begins a second or two after it.)
                    t0 = nowS() + STORY_LEAD;
                    anim()?.hold?.(a());
                    anim()?.hold?.(b());
                    anim()?.act?.(b(), "crouch", {at: t0, seconds: bolt + 0.3});
                    anim()?.lookAt(b(), a(), 1);
                    setTimeout(() => anim()?.lookAt(a(), b(), 1), (bolt - 1.6 + STORY_LEAD) * 1000);
                    anim()?.catchOnContact?.(b(), a(), {die: true, style: "side"});
                    watchCatch();
                }};
            };
            /**
             * Two bears over one spot (c0 holds it, c1 comes for it): c1 walks in, both stand up and lock (the upright
             * grapple), shove, bite at neck and shoulder; c0's bites draw blood; c1 drops and backs off, bleeding.
             */
            out.bearfight = () => {
                const la = Math.max(handle.locate(a())?.length ?? 1, 0.1);
                const lb = Math.max(handle.locate(b())?.length ?? 1, 0.1);
                const close = (la + lb) * 0.24;
                const startD = (la + lb) * 1.2;
                const walkIn = 2.2;
                const fight = 9.5;
                let t0 = nowS() + 1e6;
                const ax = centre.x, az = centre.z;
                // c0 on its spot facing +x; c1 from +x, walks in, then (after the fight) turns and goes.
                pinPose(a(), () => ({x: ax, z: az, y: ground(ax, az), yaw: Math.PI / 2, moving: false, aloft: false, doing: "rest", beat: "rest", nx: 0, ny: 1, nz: 0}));
                pinPose(b(), (epoch: number) => {
                    const k = epoch - t0;
                    let d = startD, yaw = -Math.PI / 2, moving = false;
                    if (k > 0 && k < walkIn) {
                        const u = k / walkIn;
                        d = startD + (close - startD) * (u * u * (3 - 2 * u));
                        moving = true;
                    } else if (k >= walkIn && k < walkIn + fight + 0.6) d = close;
                    else if (k >= walkIn + fight + 0.6) {
                        const r = k - (walkIn + fight + 0.6);
                        const turn = Math.min(r / 1.2, 1);
                        yaw = -Math.PI / 2 + Math.PI * turn;
                        d = close + Math.max(r - 0.8, 0) * Math.min(lb * 0.45, 1.4);
                        moving = true;
                    }
                    const x = ax + d, z = az;
                    return {x, z, y: ground(x, z), yaw, moving, aloft: false, doing: moving ? "wander" : "rest", beat: moving ? "walk" : "rest", nx: 0, ny: 1, nz: 0};
                });
                const L = Math.max(la, lb);
                // (C34-ANIM round 3: square to the line between the pair, on the given side (+1: the side the old fixed
                // angle looked from), so both faces read in profile however the grapple has turned them.)
                const square = (sideK: number, plus = 0) => () => {
                    const A = handle.locate(a()), B = handle.locate(b());
                    if (!A || !B) return Math.PI + plus;
                    const across = Math.atan2(B.x - A.x, B.z - A.z) + Math.PI / 2;
                    const pick = Math.cos(across - Math.PI) * sideK >= 0 ? across : across + Math.PI;
                    return pick + plus;
                };
                const shots: Shot[] = [
                    {from: 0, name: "approach", subject: mid(a(), b()), width: L * 3.4, polar: 1.48, azimuth: () => Math.PI + 0.25, fov: 24},
                    {from: walkIn + 0.2, name: "stand", subject: mid(a(), b()), width: L * 2.2, polar: 1.56, azimuth: square(-1, 0.3), fov: 22, lift: L * 0.4},
                    // (Low and square side-on to the pair, at their heads: both faces, the jaws and the raised forelimbs in profile.)
                    // (From +z: the side the grapple turns both faces to, and where the bites land.)
                    {from: walkIn + 3.4, name: "profile", subject: mid(a(), b()), width: L * 1.6, polar: 1.67, azimuth: square(-1, -0.35), fov: 20, lift: L * 0.62},
                    {from: walkIn + 6.4, name: "bite", subject: mid(a(), b()), width: L * 1.3, polar: 1.66, azimuth: square(-1, -0.18), fov: 20, lift: L * 0.66},
                    // (Cut as the pair start down from the stand (the grapple's last 0.6 s): the bite shot, framed at
                    // standing head height, would hold on empty ground as they drop out of it.)
                    {from: walkIn + fight - 0.45, name: "retreat", subject: at(a(), 0.2, 0.25), width: L * 3.0, polar: 1.47, azimuth: () => Math.PI - 0.3, fov: 24}
                ];
                shoot(shots, () => t0);
                return {note: `bearfight: two ${COURSE_CAST[0].slug}s stand and grapple; the loser backs off bleeding`, watch: [a(), b()], go: () => {
                    anim()?.clear();
                    t0 = nowS() + STORY_LEAD;
                    anim()?.hold?.(a());
                    anim()?.hold?.(b());
                    anim()?.lookAt(a(), b(), 1);
                    anim()?.lookAt(b(), a(), 1);
                    const g = anim()?.pair(a(), b(), "grapple", {at: t0 + walkIn, seconds: fight, seed: 3});
                    // Each bite c0 lands draws blood on c1 at neck or shoulder (deeper each time); c1 draws a little on c0.
                    // (On the sides the bite shot sees: c1 faces -x, its left (+x mesh) toward +z; c0 its right. The first bite
                    // inside the bite shot is the decisive one: it sprays, and the edit slows it.)
                    let n = 0, sprayed = false;
                    const biteFrom = t0 + walkIn + 6.4;
                    (g?.contacts ?? []).forEach((t, k) => {
                        const byA = k % 2 === 0;
                        const ms = Math.max((t - nowS()) * 1000, 0);
                        setTimeout(() => {
                            const A = handle.locate(a()), B = handle.locate(b());
                            if (byA) {
                                n++;
                                const spray = !sprayed && t >= biteFrom;
                                if (spray) sprayed = true;
                                anim()?.blood?.(b(), {spot: n % 2 ? "neck" : "shoulder", amount: Math.min(0.5 + 0.15 * n, 1), spray, side: 1, from: A ? {x: A.x, z: A.z} : 0});
                                anim()?.muzzle?.(a(), Math.min(0.3 + 0.2 * n, 1), 0.3);
                            } else if (k === 1 || k === 5) anim()?.blood?.(a(), {spot: "shoulder", amount: 0.4, spray: false, side: -1, from: B ? {x: B.x, z: B.z} : 0});
                        }, ms);
                    });
                }};
            };
        }
        if (COURSE_CAST.length >= 2) {
            const a = () => ids.c0[0];
            const b = () => ids.c1[0];
            /**
             * C34-ANIM round 4: the cheetah chase, as its storyboard (`for-approval/round4/cheetah-chase/SCRIPT.md`): c1
             * (the cheetah) lifts its head over the grass; c0 (the impala) grazes far off; c1 steps out tall, c0's head
             * snaps up, c1 drops flat and freezes; c0 grazes again; c1 creeps in low; its hind legs bunch; the explosive
             * start (dust), c0 bolts; flat out side by side, the gap closing; c0 zig-zags in, c1 cuts the corner beside
             * its hind legs; the trip is the frame c1's paw or jaw reaches it (`catchOnContact`, no timer), c0 tumbles in
             * dust; c1 holds it by the throat, its sides heaving.
             *
             * Round a circle like the hunt (camera outside it, side on); the circle turned (`?chaserot=<rad>`, else
             * chosen here) so its run lies over open grass: no trunk within a few metres, no water, sand or snow, the
             * least climb.
             */
            out.cheetahchase = () => {
                const la = Math.max(handle.locate(a())?.length ?? 1.3, 0.1);
                const lb = Math.max(handle.locate(b())?.length ?? 1.2, 0.1);
                const R = Math.max(la * 16, 14);
                const portrait = window.innerWidth < window.innerHeight;
                // Paces (m/s): the impala flat out, the cheetah faster by what closes the gap by the zig-zag.
                const vp = Math.min(la * 7, 12);
                const D0 = la * 6 + lb * 4; // the gap at the first shot (metres of arc)
                const walkTall = [4.4, 5.6], frozen = [6.0, 8.6], creep = [8.6, 11.2];
                const start = 11.8, bolt = 12.15, zig = 15.4;
                const sWalk = 0.7, sCreep = 0.85;
                const gapAtStart = D0 - sWalk * (walkTall[1] - walkTall[0]) - sCreep * (creep[1] - creep[0]);
                const vc = vp + (gapAtStart - lb * 0.9) / (zig + 1.0 - start - 0.6);
                let t0 = nowS() + 1e6;
                const ramp = (k: number, from: number, v: number, rise: number) => {
                    const u = k - from;
                    if (u <= 0) return 0;
                    return u < rise ? (v * u * u) / (2 * rise) : (v * rise) / 2 + v * (u - rise);
                };
                const caughtAt = () => anim()?.caught?.(b(), a())?.at ?? null;
                // Arc distance (m) and the offset in toward the centre (m), before any catch.
                const preyRun = (k: number) => ramp(k, bolt, vp, 0.7) - Math.max(0, Math.min(k - zig, 0.5)) * vp * 0.25;
                const zigIn = (k: number) => {
                    const u = Math.min(Math.max((k - zig) / 0.45, 0), 1);
                    return la * 1.3 * u * u * (3 - 2 * u);
                };
                const hunterRun = (k: number) => {
                    let sc = -D0;
                    sc += sWalk * Math.min(Math.max(k - walkTall[0], 0), walkTall[1] - walkTall[0]);
                    sc += sCreep * Math.min(Math.max(k - creep[0], 0), creep[1] - creep[0]);
                    return sc + ramp(k, start, vc, 1.0);
                };
                // (It cuts the corner: in toward the centre sooner than the impala went, and a little outside its line at
                // the end, beside its hind legs.)
                const hunterIn = (k: number) => zigIn(k + 0.2) - la * 0.18 * Math.min(Math.max((k - zig - 0.2) / 0.4, 0), 1);
                const preyAt = (k: number) => {
                    const c = caughtAt();
                    if (c !== null) {
                        const kc = c - t0;
                        const slide = Math.min(Math.max(k - kc, 0), 0.7);
                        return {s: preyRun(kc) + (vp * slide - (vp * slide * slide) / 1.4), r: zigIn(kc) + la * 0.25 * Math.min(slide / 0.7, 1)};
                    }
                    return {s: preyRun(k), r: zigIn(k)};
                };
                const hunterAt = (k: number) => {
                    const c = caughtAt();
                    if (c !== null) {
                        const kc = c - t0;
                        const brake = Math.min(Math.max(k - kc, 0), 0.6);
                        const end = preyAt(k).s - (la * 0.35 + lb * 0.35);
                        return {s: Math.min(hunterRun(kc) + vc * brake - (vc * brake * brake) / 1.2, Math.max(end, hunterRun(kc))), r: hunterIn(kc)};
                    }
                    return {s: hunterRun(k), r: hunterIn(k)};
                };
                // Where: the cheapest open circle on the island (`openCircle`), unless `?chaserot=<rad>` keeps the site's.
                const q = new URLSearchParams(location.search);
                let rot = Number(q.get("chaserot") ?? NaN);
                let rotScore = -1;
                let cc = {x: centre.x, z: centre.z};
                const sEnd = preyRun(zig + 2) + la * 4;
                if (!Number.isFinite(rot)) {
                    const best = openCircle(R, -D0 - lb * 2, sEnd, 5);
                    rot = best.rot;
                    cc = {x: best.x, z: best.z};
                    rotScore = Math.round(best.score * 10) / 10;
                }
                debug().setHome(a(), cc.x + Math.cos(rot) * R, cc.z + Math.sin(rot) * R);
                debug().setHome(b(), cc.x + Math.cos(rot - D0 / R) * R, cc.z + Math.sin(rot - D0 / R) * R);
                const posOf = (at: {s: number; r: number}) => {
                    const th = at.s / R + rot;
                    const rr = R - at.r;
                    return {x: cc.x + Math.cos(th) * rr, z: cc.z + Math.sin(th) * rr};
                };
                const place = (fn: (k: number) => {s: number; r: number}, who: "prey" | "hunter") => (epoch: number) => {
                    const k = Math.max(epoch - t0, -5);
                    const p = posOf(fn(k)), p2 = posOf(fn(k + 0.05));
                    const step = Math.hypot(p2.x - p.x, p2.z - p.z) / 0.05;
                    const moving = step > 0.05;
                    // (Facing its way of travel; standing, along the circle.)
                    const th = fn(k).s / R + rot;
                    const yaw = moving ? Math.atan2(p2.x - p.x, p2.z - p.z) : Math.atan2(-Math.sin(th), Math.cos(th));
                    const fast = step > lb * 1.5;
                    let doing: string, beat: string;
                    if (who === "prey") {
                        const alert = k >= walkTall[0] + 0.9 && k < frozen[1] - 0.6;
                        doing = moving ? "flee" : alert ? "watch" : "graze";
                        beat = moving ? "run" : alert ? "scan" : "bite";
                    } else {
                        doing = moving ? (fast ? "hunt" : "stalk") : "rest";
                        beat = moving ? (fast ? "run" : "walk") : "rest";
                    }
                    return {x: p.x, z: p.z, y: ground(p.x, p.z), yaw, moving, aloft: false, doing, beat, nx: 0, ny: 1, nz: 0};
                };
                pinPose(a(), place(preyAt, "prey"));
                const hunterPlace = place(hunterAt, "hunter");
                // After the trip it goes round to the throat, on the far side from the camera, facing out over it.
                pinPose(b(), (epoch: number) => {
                    const p = hunterPlace(epoch) as {x: number; z: number; yaw: number};
                    const c = caughtAt();
                    if (c === null) return p;
                    const u = Math.min(Math.max((epoch - c - 1.4) / 1.6, 0), 1);
                    if (u <= 0) return p;
                    const pk = preyAt(c - t0 + 1);
                    const th = pk.s / R + rot;
                    const fwd = {x: -Math.sin(th), z: Math.cos(th)};
                    const outx = Math.cos(th), outz = Math.sin(th);
                    const pp = posOf(pk);
                    const nx = pp.x + fwd.x * la * 0.5 - outx * (lb * 0.42), nz = pp.z + fwd.z * la * 0.5 - outz * (lb * 0.42);
                    const e = u * u * (3 - 2 * u);
                    const x = p.x + (nx - p.x) * e, z = p.z + (nz - p.z) * e;
                    const yaw = u < 0.85 ? Math.atan2(nx - p.x, nz - p.z) : Math.atan2(outx, outz);
                    return {...p, x, z, y: ground(x, z), yaw, moving: u < 1, doing: u < 1 ? "walk" : "rest", beat: u < 1 ? "walk" : "rest"};
                });
                const outward = (id: string) => () => {
                    const p = handle.locate(id);
                    return p ? Math.atan2(p.x - cc.x, p.z - cc.z) : 0;
                };
                const side = (id: string, k = 1) => () => yawOf(id) + (Math.PI / 2) * k;
                const fromHunter = () => {
                    const A = handle.locate(a()), B = handle.locate(b());
                    return A && B ? Math.atan2(B.x - A.x, B.z - A.z) : 0;
                };
                const W = portrait ? 1 : 1.5;
                const shots: Shot[] = [
                    // 1. Its head lifts over the grass (the hook's frame): low, head on, close.
                    {from: 0, name: "rise", subject: at(b(), 0.42, 0.3), width: lb * 0.85 * W, polar: 1.53, azimuth: () => yawOf(b()) + 0.3, fov: 18},
                    // 2. The impala far off, grazing: a long lens from behind the cheetah, its head in the foreground.
                    {from: 2.6, name: "far", subject: at(a(), 0.05, 0.3), width: la * 4 * W, polar: 1.545, azimuth: () => fromHunter() + 0.05, fov: 8},
                    // 3. It steps out, tall.
                    {from: walkTall[0], name: "tall", subject: at(b(), 0.1, 0.25), width: lb * 1.3 * W, polar: 1.5, azimuth: side(b(), 1.25), fov: 18},
                    // 3b. The impala's head snaps up.
                    {from: walkTall[0] + 0.95, name: "alert", subject: at(a(), 0.38, 0.42), width: la * 0.85 * W, polar: 1.5, azimuth: () => yawOf(a()) + 0.9, fov: 16},
                    // 3c. Flat and frozen: low, head on.
                    {from: frozen[0] + 0.3, name: "freeze", subject: at(b(), 0.4, 0.12), width: lb * 0.85 * W, polar: 1.56, azimuth: () => yawOf(b()) + 0.15, fov: 16},
                    // 4. It grazes again.
                    {from: frozen[1] - 0.5, name: "graze", subject: at(a(), 0.2, 0.25), width: la * 1.3 * W, polar: 1.5, azimuth: side(a(), -1.15), fov: 18},
                    // 4b. The creep: low beside its shoulder.
                    {from: creep[0] + 0.6, name: "creep", subject: at(b(), 0.25, 0.12), width: lb * 1.15 * W, polar: 1.55, azimuth: side(b(), 0.75), fov: 16},
                    // 5. Its hind legs bunch.
                    {from: start - 0.9, name: "bunch", subject: at(b(), 0.05, 0.08), width: lb * 1.6 * W, polar: 1.53, azimuth: side(b(), 1.1), fov: 16},
                    // 6. The start: dust, from behind its quarter.
                    {from: start - 0.1, name: "burst", subject: at(b(), 0.2, 0.12), width: lb * 1.5 * W, polar: 1.5, azimuth: () => yawOf(b()) + Math.PI - 0.7, fov: 18, follow: 16},
                    // 7. Flat out, side by side: the camera keeps pace outside the circle (the edit blurs the ground).
                    {from: start + 1.1, name: "track", subject: at(b(), 0.3, 0.1), width: lb * 1.4 * W, polar: 1.52, azimuth: outward(b()), fov: 14, follow: 16},
                    // 7b. The gap closing: from behind the cheetah, the impala ahead of it in the same (portrait) frame.
                    {from: zig - 1.3, name: "gap", subject: mid(a(), b()), width: Math.max(la, lb) * 1.5 * W, polar: 1.48, azimuth: () => yawOf(b()) + Math.PI - 0.3, fov: 12, follow: 16},
                    // 8. The zig-zag: from behind the cheetah, the impala cutting away ahead and its tail swinging out.
                    {from: zig - 0.15, name: "zig", subject: mid(a(), b()), width: Math.max(la, lb) * 1.8 * W, polar: 1.46, azimuth: () => yawOf(b()) + Math.PI - 0.45, fov: 16, follow: 16}
                ];
                shoot(shots, () => t0);
                let caughtShots = false;
                const watchCatch = () => {
                    if (caughtShots) return;
                    const c = caughtAt();
                    if (c === null) {
                        if (nowS() - t0 < 40) setTimeout(watchCatch, 20);
                        return;
                    }
                    caughtShots = true;
                    const kc = c - t0;
                    const P = handle.locate(a()), Q = handle.locate(b());
                    // The trip: it goes down in dust where it was hit, and again where it lands.
                    if (P) {
                        anim()?.event?.("trip", b(), a(), {at: c, point: {x: P.x, y: P.y, z: P.z}});
                        anim()?.burst?.("dust", {x: P.x, y: ground(P.x, P.z), z: P.z}, {size: la * 0.8, amount: 0.8, from: Q ? {x: Q.x, z: Q.z} : 0, seed: 7, at: c + 0.05, a: b(), b: a()});
                        setTimeout(() => {
                            const L = handle.locate(a());
                            if (L) anim()?.burst?.("dust", {x: L.x, y: ground(L.x, L.z), z: L.z}, {size: la * 1.1, amount: 1.2, from: P ? {x: P.x, z: P.z} : 0, seed: 11, a: b(), b: a()});
                        }, 450);
                    }
                    shots.push(
                        // 9. The trip, slowed in the edit: low, side on, the two together.
                        {from: kc - 0.35, name: "trip", subject: mid(a(), b()), width: Math.max(la, lb) * 1.9 * W, polar: 1.53, azimuth: side(a(), 1), fov: 18, follow: 16},
                        // 10. The dust settling, the pair a little way off.
                        {from: kc + 1.6, name: "settle", subject: mid(a(), b()), width: Math.max(la, lb) * 2.0 * W, polar: 1.5, azimuth: side(a(), 1), fov: 16},
                        // 10b. The throat hold, low from the front.
                        {from: kc + 3.6, name: "hold", subject: mid(a(), b()), width: Math.max(la, lb) * 1.6 * W, polar: 1.48, azimuth: () => yawOf(b()) + Math.PI / 2 - 0.3, fov: 18},
                        // 10c. Its sides heaving.
                        {from: kc + 6.4, name: "breath", subject: at(b(), 0.3, 0.1), width: lb * 1.25 * W, polar: 1.5, azimuth: () => yawOf(b()) + 0.85, fov: 16}
                    );
                    setTimeout(() => {
                        const p = handle.locate(a());
                        if (!p) return;
                        const throat = {x: p.x + Math.sin(p.yaw) * la * 0.5, y: p.y - (p.height ?? la) * 0.3, z: p.z + Math.cos(p.yaw) * la * 0.5};
                        anim()?.lookAt(b(), throat, 1);
                        anim()?.act?.(b(), "crouch", {at: nowS(), seconds: 6});
                    }, 3100);
                    setTimeout(() => {
                        anim()?.blood?.(a(), {spot: "neck", amount: 0.8, spray: true, from: Q ? {x: Q.x, z: Q.z} : 0});
                        anim()?.muzzle?.(b(), 0.8, 0.4);
                    }, 3500);
                };
                return {note: `cheetahchase: ${COURSE_CAST[1].slug} stalks, sprints and trips ${COURSE_CAST[0].slug} on contact (centre ${cc.x},${cc.z} R ${R.toFixed(1)}, rot ${rot.toFixed(2)}, open-ground score ${rotScore}, vp ${vp.toFixed(1)}, vc ${vc.toFixed(1)})`, watch: [a(), b()], go: () => {
                    anim()?.clear();
                    t0 = nowS() + STORY_LEAD;
                    anim()?.hold?.(a());
                    anim()?.hold?.(b());
                    // Low in the grass to begin with, its head up over it after a moment; flat from the freeze to the start.
                    anim()?.act?.(b(), "crouch", {at: t0 - 1, seconds: 2.2});
                    setTimeout(() => anim()?.act?.(b(), "crouch", {at: t0 + frozen[0], seconds: start - frozen[0]}), (STORY_LEAD + 1.5) * 1000);
                    anim()?.lookAt(b(), a(), 1);
                    // The impala looks at the cheetah while alert, and again as it bolts.
                    setTimeout(() => anim()?.lookAt(a(), b(), 1), (STORY_LEAD + walkTall[0] + 0.9) * 1000);
                    setTimeout(() => anim()?.lookAt(a(), null, 0), (STORY_LEAD + frozen[1] - 0.6) * 1000);
                    setTimeout(() => anim()?.lookAt(a(), b(), 0.6), (STORY_LEAD + start) * 1000);
                    // The start: dust off its hind feet.
                    setTimeout(() => {
                        const B = handle.locate(b());
                        if (!B) return;
                        const back = {x: B.x - Math.sin(B.yaw) * lb * 0.35, z: B.z - Math.cos(B.yaw) * lb * 0.35};
                        anim()?.burst?.("dust", {x: back.x, y: ground(back.x, back.z), z: back.z}, {size: lb * 0.7, amount: 0.9, from: B.yaw + Math.PI, seed: 3, a: b(), b: null});
                    }, (STORY_LEAD + start + 0.12) * 1000);
                    anim()?.catchOnContact?.(b(), a(), {die: true, style: "side"});
                    watchCatch();
                }};
            };
        }
        if (COURSE_CAST.length >= 2) {
            const f = () => ids.c0[0];
            const g = () => ids.c1[0];
            /**
             * C34-ANIM round 4: the peregrine's stoop, as its storyboard (`for-approval/round4/peregrine-stoop/SCRIPT.md`):
             * c0 (the falcon) perched on a high cliff's edge; c1 (a pigeon) flies past, fast and level with the top; the
             * falcon's eyes lock on; its launch knocks a stone loose, seen straight down the cliff tumbling, bouncing and
             * smashing in dust at the foot; the flat chase fails (the pigeon pulls away; the falcon gives up); the pigeon
             * slows to a glide back along the cliff, below the top; the falcon climbs in circles high over it and looks
             * down; the stoop, straight down the cliff as the stone fell, wings closed, the camera falling with it; the
             * pigeon glides on; the strike (feathers); it binds to the pigeon and carries it off toward the cliff.
             *
             * The cliff: the island's steepest high drop (searched here; `?cliff=x,z,yaw` to give one), the falcon on its
             * edge facing out over it.
             */
            out.stoopstrike = () => {
                const lf = Math.max(handle.locate(f())?.length ?? 0.45, 0.05);
                const lg = Math.max(handle.locate(g())?.length ?? 0.32, 0.05);
                const portrait = window.innerWidth < window.innerHeight;
                const W = portrait ? 1 : 1.5;
                const q = new URLSearchParams(location.search);
                // The cliff: the top of the biggest drop over 9 m out, the way it drops.
                const dropAt = (x: number, z: number, dx: number, dz: number) => ground(x, z) - ground(x + dx * 9, z + dz * 9);
                let cliff = {x: 0, z: 0, yaw: 0, drop: 0, h: 0};
                const given = (q.get("cliff") ?? "").split(",").map(Number);
                if (given.length === 3 && given.every(Number.isFinite)) cliff = {x: given[0], z: given[1], yaw: given[2], drop: 0, h: ground(given[0], given[1])};
                else {
                    let best = -Infinity;
                    for (let x = -200; x <= 200; x += 3) {
                        for (let z = -200; z <= 200; z += 3) {
                            const h = ground(x, z);
                            if (h < 4) continue;
                            for (let i = 0; i < 8; i++) {
                                const yaw = (i / 8) * Math.PI * 2;
                                const dx = Math.sin(yaw), dz = Math.cos(yaw);
                                const drop = dropAt(x, z, dx, dz);
                                // (Steep, high, and a flat top to stand on: the ground behind no higher.)
                                const back = ground(x - dx * 2, z - dz * 2) - h;
                                const score = drop + 0.25 * h - Math.max(back, 0) * 3;
                                if (drop > 6 && score > best) {
                                    best = score;
                                    cliff = {x, z, yaw, drop, h};
                                }
                            }
                        }
                    }
                    // (Onto the edge itself: step out while the next half metre is still near the top.)
                    const dx = Math.sin(cliff.yaw), dz = Math.cos(cliff.yaw);
                    for (let k = 0; k < 12; k++) {
                        const nx = cliff.x + dx * 0.4, nz = cliff.z + dz * 0.4;
                        if (ground(nx, nz) < cliff.h - 0.35) break;
                        cliff.x = nx;
                        cliff.z = nz;
                    }
                    cliff.h = ground(cliff.x, cliff.z);
                }
                const out1 = {x: Math.sin(cliff.yaw), z: Math.cos(cliff.yaw)};
                // Along the cliff (its edge's way, to the falcon's right as it faces out).
                const along = {x: -out1.z, z: out1.x};
                const top = cliff.h;
                const foot = ground(cliff.x + out1.x * 12, cliff.z + out1.z * 12);
                const P = (u: number, o: number, y: number) => ({x: cliff.x + along.x * u + out1.x * o, z: cliff.z + along.z * u + out1.z * o, y});
                // Times (s from the story's start).
                const pass = 2.6, lock = 4.0, launch = 5.0, chase = 6.4, giveUp = 8.6, circle = 9.8, stoopAt = 13.0, strikeAt = 14.6, carryTo = 19.0;
                // The pigeon: past in front at the top's height (right to left in the falcon's view), on, faster than the
                // falcon, a wide turn out over the sea, and back along the cliff below the top, slowing: all within ~35 m
                // of the perch (take 1's straight line ran it 140 m out). By its distance along that path, tabulated.
                const lineO = 6, glideO = 3.2, glideY = top - Math.min(Math.max(cliff.drop * 0.45, 4), 9);
                const uA0 = -10, LA = 34, RT = 10, uC1 = -16;
                const LB = Math.PI * RT, LC = Math.hypot(uA0 + LA - uC1, lineO + 2 * RT - glideO);
                const speed = (k: number) => (k < launch ? 10 : k < giveUp ? Math.min(10 + 1.5 * (k - launch), 14) : Math.max(14 - (k - giveUp) * 2.5, 5));
                const sTab: number[] = [];
                for (let i = 0, sAcc = 0; i <= 3000; i++) {
                    sTab.push(sAcc);
                    sAcc += speed(pass + i * 0.01) * 0.01;
                }
                const sOf = (k: number) => {
                    const x = (k - pass) / 0.01;
                    if (x <= 0) return speed(pass) * (k - pass);
                    const i = Math.min(Math.floor(x), sTab.length - 2);
                    return sTab[i] + (sTab[i + 1] - sTab[i]) * (x - i);
                };
                const pathAt = (sv: number): {u: number; o: number; y: number; hu: number; ho: number} => {
                    if (sv < LA) return {u: uA0 + sv, o: lineO, y: top + 0.8, hu: 1, ho: 0};
                    if (sv < LA + LB) {
                        const a = (sv - LA) / RT;
                        return {u: uA0 + LA + Math.sin(a) * RT, o: lineO + RT - Math.cos(a) * RT, y: top + 0.8, hu: Math.cos(a), ho: Math.sin(a)};
                    }
                    const c0 = {u: uA0 + LA, o: lineO + 2 * RT}, c1 = {u: uC1, o: glideO};
                    const du = (c1.u - c0.u) / LC, dov = (c1.o - c0.o) / LC;
                    if (sv < LA + LB + LC) {
                        const w = (sv - LA - LB) / LC;
                        return {u: c0.u + du * (sv - LA - LB), o: c0.o + dov * (sv - LA - LB), y: top + 0.8 + (glideY - top - 0.8) * (w * w * (3 - 2 * w)), hu: du, ho: dov};
                    }
                    return {u: c1.u - (sv - LA - LB - LC), o: glideO, y: glideY - (sv - LA - LB - LC) * 0.05, hu: -1, ho: 0};
                };
                const pigeonAt = (k: number) => {
                    const sv = sOf(k);
                    const pa = pathAt(sv);
                    const p = P(pa.u, pa.o, pa.y);
                    // (Never into the rock: kept 2.5 m over the ground under it.)
                    p.y = Math.max(p.y, ground(p.x, p.z) + 2.5);
                    const hx = along.x * pa.hu + out1.x * pa.ho, hz = along.z * pa.hu + out1.z * pa.ho;
                    return {...p, yaw: Math.atan2(hx, hz), doing: "fly", beat: k > giveUp + 1.2 ? "glide" : "fly"};
                };
                // Where the stoop meets it: the pigeon at the strike.
                const hit = pigeonAt(strikeAt);
                const H = Math.max(top + 20, hit.y + 26);
                // (Out over the sea, 8 m off the face: under it only water, for the from-below shot; the stoop comes in on a slant.)
                const orbit = {x: hit.x + out1.x * 8, z: hit.z + out1.z * 8};
                const falconAt = (k: number): {x: number; y: number; z: number; yaw: number; doing: string; beat: string; aloft: boolean} => {
                    const perchYaw = cliff.yaw;
                    if (k < launch) return {x: cliff.x, y: top, z: cliff.z, yaw: perchYaw, doing: "rest", beat: "rest", aloft: false};
                    if (k < giveUp) {
                        // Off the edge and after it, flat out but slower: it falls behind.
                        const tt = k - launch;
                        const pg = pigeonAt(Math.max(k - 0.9 - tt * 0.18, pass));
                        const off = Math.min(tt / 0.8, 1);
                        const from = {x: cliff.x, z: cliff.z, y: top};
                        const x = from.x + (pg.x - from.x) * off, z = from.z + (pg.z - from.z) * off, y = top + 0.4 + Math.sin(Math.min(tt, 1) * Math.PI) * 0.5;
                        const ahead = pigeonAt(Math.max(k - 0.85 - tt * 0.18, pass));
                        return {x, y, z, yaw: Math.atan2(ahead.x - x + along.x * 0.01, ahead.z - z + along.z * 0.01), doing: "fly", beat: "fly", aloft: true};
                    }
                    if (k < stoopAt) {
                        // It gives up: out and round, then up in circles over where the pigeon will glide.
                        const tt = k - giveUp;
                        const g0 = falconAt(giveUp - 1e-3);
                        const u = Math.min(tt / (stoopAt - giveUp), 1);
                        const R = 6;
                        const a = tt * 1.6;
                        // (Over 3 s, eased: in 1.6 s the centre moved at 28 m/s and the drawn falcon, kept to a flyer's speed, fell 3 m behind.)
                        const cm = Math.min(tt / 3, 1), ce = cm * cm * (3 - 2 * cm);
                        const cx = g0.x + (orbit.x - g0.x) * ce, cz = g0.z + (orbit.z - g0.z) * ce;
                        const w = Math.min(tt / 1.2, 1);
                        const x = cx + Math.cos(a) * R * w, z = cz + Math.sin(a) * R * w;
                        const y = g0.y + (H - g0.y) * (u * u * (3 - 2 * u));
                        return {x, y, z, yaw: a + Math.PI, doing: "fly", beat: tt < 1.5 ? "fly" : "glide", aloft: true};
                    }
                    if (k < strikeAt) {
                        // The stoop: straight at where the pigeon will be, accelerating, wings closed.
                        const s0 = falconAt(stoopAt - 1e-3);
                        const u = (k - stoopAt) / (strikeAt - stoopAt);
                        const e = u * u * (0.4 + 0.6 * u);
                        return {x: s0.x + (hit.x - s0.x) * e, y: s0.y + (hit.y + lg * 0.15 - s0.y) * e, z: s0.z + (hit.z - s0.z) * e, yaw: Math.atan2(hit.x - s0.x, hit.z - s0.z), doing: "dive", beat: "glide", aloft: true};
                    }
                    // Bound to it: carried on with the stoop's speed, out and round and up to the cliff top; then down on it.
                    if (k >= carryTo) {
                        const land = P(0, 0, top);
                        const sw = {x: hit.x + out1.x * 6, z: hit.z + out1.z * 6};
                        return {x: land.x, y: land.y, z: land.z, yaw: Math.atan2(land.x - sw.x, land.z - sw.z), doing: "rest", beat: "rest", aloft: false};
                    }
                    const tt = k - strikeAt;
                    const u = Math.min(tt / (carryTo - strikeAt), 1);
                    const e = u * u * (3 - 2 * u);
                    // (Home to its own perch, the hook's frame again.)
                    const land = P(0, 0, top);
                    const swoop = {x: hit.x + out1.x * 6, z: hit.z + out1.z * 6};
                    const bx = (1 - e) * (1 - e) * hit.x + 2 * (1 - e) * e * swoop.x + e * e * land.x;
                    const bz = (1 - e) * (1 - e) * hit.z + 2 * (1 - e) * e * swoop.z + e * e * land.z;
                    const by = hit.y + (land.y + 0.25 - hit.y) * e - Math.sin(e * Math.PI) * 1.5;
                    const ahead = Math.min(u + 0.02, 1), ea = ahead * ahead * (3 - 2 * ahead);
                    const ax = (1 - ea) * (1 - ea) * hit.x + 2 * (1 - ea) * ea * swoop.x + ea * ea * land.x;
                    const az = (1 - ea) * (1 - ea) * hit.z + 2 * (1 - ea) * ea * swoop.z + ea * ea * land.z;
                    return {x: bx, y: by, z: bz, yaw: Math.atan2(ax - bx, az - bz), doing: "fly", beat: "fly", aloft: true};
                };
                let t0 = nowS() + 1e6;
                debug().setHome(f(), cliff.x, cliff.z);
                debug().setHome(g(), cliff.x, cliff.z);
                pinPose(f(), (epoch: number) => {
                    const k = Math.max(epoch - t0, -5);
                    const p = falconAt(k);
                    // (The stoop's act, as L2's stoop sets it: the plunge clip (wings closed, the teardrop) and the dive's
                    // pitch, nose down along its line; the rig adds 0.6 of the path's own climb, so 0.4 of it here.)
                    let act: Record<string, unknown> | null = null;
                    if (p.doing === "dive") {
                        const b = falconAt(k + 0.02);
                        const angle = Math.atan2(p.y - b.y, Math.hypot(b.x - p.x, b.z - p.z));
                        act = {episode: "stoop", recipe: "c34", block: "stoop", state: "plunge", u: (k - stoopAt) / (strikeAt - stoopAt), pitch: 0.4 * angle, roll: 0, own: false, carry: null, prey: null, catch: null, fx: null, mark: null, label: "stoop"};
                    }
                    return {x: p.x, z: p.z, y: p.y, yaw: p.yaw, moving: p.aloft, aloft: p.aloft, doing: p.doing, beat: p.beat, act, nx: 0, ny: 1, nz: 0};
                });
                pinPose(g(), (epoch: number) => {
                    const k = Math.max(epoch - t0, -5);
                    if (k >= carryTo) {
                        // Down on the cliff top under its feet.
                        const p = falconAt(k);
                        return {x: p.x + Math.sin(p.yaw) * lf * 0.35, z: p.z + Math.cos(p.yaw) * lf * 0.35, y: top, yaw: p.yaw + 1.2, moving: false, aloft: false, doing: "rest", beat: "rest", nx: 0, ny: 1, nz: 0};
                    }
                    if (k >= strikeAt) {
                        // In the falcon's talons, limp under it.
                        const p = falconAt(k);
                        return {x: p.x, z: p.z, y: p.y - lf * 0.35, yaw: p.yaw, moving: true, aloft: true, doing: "rest", beat: "rest", nx: 0, ny: 1, nz: 0};
                    }
                    // (Before it comes past, well off along the line, out of shot.)
                    const p = pigeonAt(Math.max(k, pass - 0.5));
                    return {x: p.x, z: p.z, y: p.y, yaw: p.yaw, moving: true, aloft: true, doing: p.doing, beat: p.beat, nx: 0, ny: 1, nz: 0};
                });
                // The stone (a harness prop, a weathered rock): knocked off the edge at the launch, down the face, a bounce
                // or two, smashed to dust at the foot.
                const scene = (debug() as unknown as {scene?: Object3D}).scene;
                const stone = new Mesh(new IcosahedronGeometry(Math.max(lf * 0.2, 0.06), 1), new MeshStandardMaterial({color: 0x8d8579, roughness: 1, flatShading: true}));
                stone.visible = false;
                stone.name = "harness-stone";
                scene?.add(stone);
                type StoneState = {x: number; y: number; z: number; vx: number; vy: number; vz: number; at: number; bounces: number; done: boolean};
                let st: StoneState | null = null;
                let lastStone = -1;
                const stoneStep = () => {
                    const k = nowS() - t0;
                    if (k >= launch + 0.15 && !st && k < launch + 8) {
                        st = {x: cliff.x + out1.x * 0.15, y: drawnGround(cliff.x + out1.x * 0.15, cliff.z + out1.z * 0.15) + 0.05, z: cliff.z + out1.z * 0.15, vx: out1.x * 0.7, vy: 0.4, vz: out1.z * 0.7, at: k, bounces: 0, done: false};
                        lastStone = k;
                        stone.visible = true;
                    }
                    if (st && !st.done) {
                        // (Small steps for the bounce test.)
                        let left = Math.min(Math.max(k - lastStone, 0), 0.1);
                        lastStone = k;
                        while (left > 1e-4) {
                            const dt = Math.min(left, 1 / 240);
                            left -= dt;
                            st.vy -= 9.81 * dt;
                            st.x += st.vx * dt;
                            st.y += st.vy * dt;
                            st.z += st.vz * dt;
                            const gy = drawnGround(st.x, st.z);
                            if (st.y <= gy) {
                                if (st.bounces < 2 && st.y > foot + 1.5) {
                                    st.bounces++;
                                    st.y = gy + 0.01;
                                    st.vy = Math.abs(st.vy) * 0.3;
                                    st.vx = out1.x * (1.4 + st.bounces) + along.x * 0.4;
                                    st.vz = out1.z * (1.4 + st.bounces) + along.z * 0.4;
                                    anim()?.event?.("dust", f(), null, {strength: 0.3, point: {x: st.x, y: gy, z: st.z}});
                                } else {
                                    st.done = true;
                                    stone.visible = false;
                                    anim()?.burst?.("dust", {x: st.x, y: gy, z: st.z}, {size: 0.9, amount: 0.7, seed: 5, a: f(), b: null});
                                    break;
                                }
                            }
                        }
                        stone.position.set(st.x, st.y, st.z);
                        stone.rotation.set(k * 9, k * 6, k * 4);
                    }
                    if (k < launch + 12) requestAnimationFrame(stoneStep);
                    else scene?.remove(stone);
                };
                requestAnimationFrame(stoneStep);
                const stoneAt = () => () => (st && !st.done ? {x: st.x, y: st.y, z: st.z} : st ? {x: st.x, y: drawnGround(st.x, st.z), z: st.z} : {x: cliff.x + out1.x * 0.15, y: drawnGround(cliff.x, cliff.z), z: cliff.z + out1.z * 0.15});
                const sideOf = (id: string, k = 1) => () => yawOf(id) + (Math.PI / 2) * k;
                // (In the air the camera aims where the script has the bird, not where `locate` last saw it: one not
                // drawn yet (off the picture) has no place there, and take 1's camera held on the perch.)
                // (Drawn, it lags its pin (0.4 m at speed, more through a takeoff), half a close frame: where `locate` has it, the script's place only while it isn't drawn.)
                const scripted = (id: string, fn: (k: number) => {x: number; y: number; z: number; yaw: number}, len: number, ahead = 0, up = 0) => () => {
                    const p = fn(nowS() - t0);
                    const A = handle.locate(id) as ({x: number; y: number; z: number; yaw: number; shown?: boolean} | null);
                    const use = A && A.shown !== false ? A : p;
                    return {x: use.x + Math.sin(p.yaw) * len * ahead, y: use.y + len * up, z: use.z + Math.cos(p.yaw) * len * ahead};
                };
                const pg = (ahead = 0, up = 0) => scripted(g(), pigeonAt, lg, ahead, up);
                const fc = (ahead = 0, up = 0) => scripted(f(), falconAt, lf, ahead, up);
                // (The cliff face's camera: out over the drop, looking along it.)
                const faceAz = () => cliff.yaw;
                const shots: Shot[] = [
                    // 1. On the edge (the hook's frame): low beside it, the drop and the sky behind.
                    {from: 0, name: "perch", subject: atDrawn(f(), 0.1, 0.35), width: lf * 1.7 * W, polar: 1.5, azimuth: () => cliff.yaw + Math.PI - 0.7, fov: 20},
                    // 2. The pigeon past, fast and level: tracked, the cliff top behind it.
                    {from: pass + 0.6, name: "pass", subject: pg(0, 0), width: lg * 4.2 * W, polar: 1.38, azimuth: () => cliff.yaw + Math.PI - 0.3, fov: 18, follow: 40},
                    // 3. Its eyes lock on: close on the head.
                    {from: lock, name: "lock", subject: atDrawn(f(), 0.3, 0.5), width: lf * 0.95 * W, polar: 1.3, azimuth: () => cliff.yaw - 0.9, fov: 16},
                    // 4. The launch: off the edge.
                    {from: launch + 0.2, name: "launch", subject: atDrawn(f(), 0.2, 0.1), width: lf * 3.6 * W, polar: 1.5, azimuth: () => cliff.yaw + Math.PI / 2 + 0.3, fov: 20, follow: 20},
                    // 4b. The stone: straight down the cliff from its top.
                    {from: launch + 0.6, name: "stone", subject: stoneAt(), width: 1.3 * W, polar: 0.16, azimuth: () => cliff.yaw + Math.PI, fov: 26, follow: 30},
                    // 5. The chase along the cliff: the falcon flapping hard, the pigeon ahead pulling away.
                    {from: chase, name: "chase", subject: fc(1.5, 0), width: lf * 6 * W, polar: 1.25, azimuth: () => cliff.yaw + Math.PI, fov: 18, follow: 40},
                    // 5b. It gives up: off out over the drop.
                    {from: giveUp - 0.2, name: "giveup", subject: fc(0, 0), width: lf * 6.5 * W, polar: 1.6, azimuth: () => cliff.yaw + Math.PI + 0.6, fov: 18, follow: 40},
                    // 6. The falcon circling high over it, looking down: from below, against the sky.
                    {from: circle + 0.6, name: "circle", subject: fc(0, 0), width: lf * 4.5 * W, polar: 2.25, azimuth: () => cliff.yaw + 0.4, fov: 22, follow: 40},
                    // 7. The stoop: from just above it, falling with it, down the cliff as the stone went.
                    {from: stoopAt, name: "stoop", subject: fc(0.6, 0), width: lf * 2.4 * W, polar: 0.42, azimuth: () => cliff.yaw + Math.PI + 0.7, fov: 26, follow: 60},
                    // 8. The pigeon glides on.
                    {from: strikeAt - 0.95, name: "unaware", subject: pg(0.2, 0.1), width: lg * 3.6 * W, polar: 1.52, azimuth: sideOf(g(), 1), fov: 18, follow: 40},
                    // 9. The strike (the edit slows it): side on, close.
                    {from: strikeAt - 0.3, name: "strike", subject: pg(0, 0), width: lf * 5.5 * W, polar: 1.5, azimuth: () => cliff.yaw + Math.PI / 2, fov: 18, follow: 30},
                    // 10. Bound to it, carrying it off toward the cliff.
                    {from: strikeAt + 1.4, name: "carry", subject: fc(0, -0.2), width: lf * 4 * W, polar: 1.95, azimuth: () => cliff.yaw + 0.4, fov: 18, follow: 40},
                    {from: carryTo - 0.4, name: "home", subject: atDrawn(f(), 0.1, 0.3), width: lf * 2.2 * W, polar: 1.5, azimuth: () => cliff.yaw + Math.PI - 0.7, fov: 20, follow: 12}
                ];
                shoot(shots, () => t0);
                return {note: `stoopstrike: ${COURSE_CAST[0].slug} takes ${COURSE_CAST[1].slug} in a stoop (cliff ${cliff.x.toFixed(1)},${cliff.z.toFixed(1)} yaw ${cliff.yaw.toFixed(2)}, top ${top.toFixed(1)}, drop ${cliff.drop.toFixed(1)}, foot ${foot.toFixed(1)}; lengths ${lf.toFixed(2)} ${lg.toFixed(2)})`, watch: [f(), g()], go: () => {
                    anim()?.clear();
                    t0 = nowS() + STORY_LEAD;
                    anim()?.hold?.(f());
                    anim()?.hold?.(g());
                    setTimeout(() => anim()?.lookAt(f(), g(), 1), (STORY_LEAD + lock - 0.3) * 1000);
                    setTimeout(() => anim()?.lookAt(f(), null, 0), (STORY_LEAD + launch + 0.2) * 1000);
                    setTimeout(() => anim()?.lookAt(f(), g(), 1), (STORY_LEAD + circle + 1) * 1000);
                    setTimeout(() => {
                        anim()?.event?.("stoop", f(), g());
                        anim()?.lookAt(f(), null, 0);
                    }, (STORY_LEAD + stoopAt) * 1000);
                    setTimeout(() => {
                        anim()?.event?.("strike", f(), g(), {point: {x: hit.x, y: hit.y, z: hit.z}});
                        anim()?.burst?.("feathers", {x: hit.x, y: hit.y, z: hit.z}, {size: lg, amount: 1, from: falconAt(strikeAt - 0.2), seed: 9, a: f(), b: g()});
                        anim()?.die(g(), "side", {at: nowS() + 0.05, side: 1});
                        // (Documentary: the talons draw a little blood at its back; no spray. Off with the blood layer.)
                        const from = falconAt(strikeAt - 0.2);
                        anim()?.blood?.(g(), {spot: "shoulder", amount: 0.45, spray: false, from: {x: from.x, z: from.z}});
                    }, (STORY_LEAD + strikeAt) * 1000);
                }};
            };
        }
        if (COURSE_CAST.length >= 1) {
            out.stoop = () => {
                // c0 (a flying bird) cruises high, folds and dives at 50° for 2.4 s, pulls out near the ground and flies
                // on. The camera holds side on at a distance. With acts on, the body pitches nose-down by the dive angle.
                const id = ids.c0[0];
                const l = Math.max(handle.locate(id)?.length ?? 0.5, 0.1);
                const g0 = ground(centre.x, centre.z);
                const H = Math.max(l * 30, 14);
                const low = l * 1.6;
                const dive = 50 * (Math.PI / 180);
                const T = 2.4;
                const run = (H - low) / Math.tan(dive);
                const cruise = Math.max(l * 8, 6);
                let t0 = nowS() + 1e6;
                debug().setHome(id, centre.x - cruise * 1.5 - run / 2, centre.z);
                pinPose(id, (epoch: number) => {
                    const k = Math.max(epoch - t0, 0);
                    let d: number, y: number, beat: string;
                    if (k < 1.5) {
                        d = cruise * k; y = H; beat = "glide";
                    } else if (k < 1.5 + T) {
                        const u = (k - 1.5) / T;
                        const s = u * u * (1.6 - 0.6 * u); // accelerating into the stoop
                        d = cruise * 1.5 + run * s; y = H - (H - low) * s; beat = "glide";
                    } else {
                        const u = k - 1.5 - T;
                        d = cruise * 1.5 + run + cruise * 1.6 * u; y = low + Math.min(u, 2) * l * 1.5; beat = u < 0.6 ? "glide" : "fly";
                    }
                    const x = centre.x - cruise * 1.5 - run / 2 + d;
                    return {x, z: centre.z, y: g0 + y, yaw: Math.PI / 2, moving: true, aloft: true, doing: "fly", beat, nx: 0, ny: 1, nz: 0};
                });
                const token = ++tracking;
                debug().controls.minDistance = 0.05;
                const step = () => {
                    if (token !== tracking) return;
                    const p = handle.locate(id);
                    if (p) handle.setView({target: {x: p.x, y: p.y, z: p.z}, distance: Math.max(l * 9, 3), polar: 1.5, azimuth: Math.PI});
                    requestAnimationFrame(step);
                };
                requestAnimationFrame(step);
                return {note: `${COURSE_CAST[0].slug}: cruise, a 50° stoop for ${T} s, pull out`, watch: [id], go: () => {
                    anim()?.clear();
                    t0 = nowS() + 0.3;
                }};
            };
        }
        if (COURSE_CAST.length >= 3) {
            out.group = () => {
                // Everyone but the last stands in a loose herd; the last walks past at six lengths. With look on, heads
                // and chests turn to follow it, one by one; the nearest rears at 6 s and another bows at 8 s.
                const herd = COURSE_CAST.slice(0, -1).map((_, i) => ids[`c${i}`][0]);
                const hunter = ids[`c${COURSE_CAST.length - 1}`][0];
                const lh = Math.max(handle.locate(herd[0])?.length ?? 1, 0.1);
                herd.forEach((id, i) => {
                    const ang = (i / herd.length) * Math.PI * 2 + 0.4;
                    const r = lh * (0.9 + (i % 3) * 0.55);
                    stand(id, centre.x + Math.cos(ang) * r, centre.z + Math.sin(ang) * r, ((i * 2.399) % (Math.PI * 2)) - Math.PI, "rest", [["rest", 60]], i * 0.37);
                });
                const r = lh * 3.5;
                let t0 = nowS() + 1e6;
                const walkV = Math.max(lh * 0.9, 0.8);
                pinPose(hunter, (epoch: number) => {
                    const k = Math.max(epoch - t0, 0);
                    const x = centre.x - r * 1.6 + walkV * k;
                    const z = centre.z + r;
                    return {x, z, y: ground(x, z), yaw: Math.PI / 2, moving: k > 0, aloft: false, doing: "wander", beat: k > 0 ? "walk" : "rest", nx: 0, ny: 1, nz: 0};
                });
                {
                    // A still wide shot, held every frame (the follow camera would drift after the first animal).
                    const token = ++tracking;
                    const tx = centre.x, tz = centre.z + r * 0.4, ty = ground(centre.x, centre.z) + lh * 0.3;
                    const hold = () => {
                        if (token !== tracking) return;
                        handle.setView({target: {x: tx, y: ty, z: tz}, distance: r * 1.9, polar: 1.25, azimuth: Math.PI + 0.35});
                        requestAnimationFrame(hold);
                    };
                    requestAnimationFrame(hold);
                }
                return {note: `group: ${herd.length} animals watch a ${COURSE_CAST[COURSE_CAST.length - 1].slug} walk past`, watch: [...herd, hunter], go: () => {
                    anim()?.clear();
                    t0 = nowS();
                    herd.forEach((id, i) => setTimeout(() => anim()?.lookAt(id, hunter, 1), 600 + i * 380));
                    const hooks = anim() as unknown as {act?: (id: string, kind: string, opts?: {at?: number; seconds?: number}) => void};
                    if (herd[0]) hooks.act?.(herd[0], "rear", {at: t0 + 6, seconds: 2.2});
                    if (herd[2]) hooks.act?.(herd[2], "bow", {at: t0 + 8, seconds: 1.8});
                }};
            };
        }
        if (COURSE_CAST.length >= 2) {
            const a = () => ids.c0[0];
            const b = () => ids.c1[0];
            out.look = () => {
                // c1 walks a ring round c0, which looks at it the whole way: head first, the chest after, then the body.
                const la = Math.max(handle.locate(a())?.length ?? 1, 0.1);
                const r = la * 2.6;
                stand(a(), centre.x, centre.z, 0, "rest", [["rest", 60]], 0);
                let t0 = nowS() + 1e6;
                debug().setHome(b(), centre.x, centre.z + r);
                pinPose(b(), (epoch: number) => {
                    const k = Math.max(epoch - t0, 0);
                    const ang = Math.PI / 2 - k * 0.42;
                    const x = centre.x + Math.cos(ang) * r;
                    const z = centre.z + Math.sin(ang) * r;
                    return {x, z, y: ground(x, z), yaw: Math.atan2(Math.sin(ang), -Math.cos(ang)), moving: k > 0, aloft: false, doing: "wander", beat: k > 0 ? "walk" : "rest", nx: 0, ny: 1, nz: 0};
                });
                closeOn(a(), 3.4, 0.9, 1.25);
                return {note: `${COURSE_CAST[0].slug} watches ${COURSE_CAST[1].slug} walk round it`, watch: [a(), b()], go: () => {
                    anim()?.clear();
                    t0 = nowS();
                    anim()?.lookAt(a(), b(), 1);
                }};
            };
        }
        return out;
    };
    const courseScenes: Record<string, () => {note: string; watch: string[]; go?: () => void}> = Object.fromEntries(
        COURSE_CAST.map((c, i) => [
            `loco_${c.slug}`,
            () => {
                const id = ids[`c${i}`][0];
                course(id, c.plan, nowS() + 1e6);
                trackSide(id, 1.22);
                return {note: `${c.slug}: stand, walk, trot, run, stop, turn on the spot, walk off (15 s)`, watch: [id], go: () => course(id, c.plan, nowS())};
            }
        ])
    );

    /**
     * ARK-ANIM round 3 (the owner's "bats not hanging upside down"): one course animal at rest at its roost by day, as the
     * schedule draws a hanger's stay there (`behaviour-recipes.ts` hangsAtRoost): at the island's nearest roost under a
     * limb (`canopy_hang`), head down from its feet. The camera beside it (`?camfit=` times its length, default 5).
     */
    const roostScenes: Record<string, () => {note: string; watch: string[]; go?: () => void}> = Object.fromEntries(
        COURSE_CAST.map((c, i) => [
            `roost_${c.slug}`,
            () => {
                const id = ids[`c${i}`][0];
                const from = site("woodland");
                // (The most open one near the wood, so the camera sees it from outside its tree's crown.)
                const points = attachPoints({tag: "canopy_hang", near: {x: from.x, z: from.z, radius: 40}}).sort((a, b) => (b.open ?? 0) - (a.open ?? 0));
                const point = points[0];
                const at = point ? point.position : {x: from.x, y: ground(from.x, from.z) + 3, z: from.z};
                const yaw = point?.yaw ?? 0;
                debug().setHome(id, at.x, at.z);
                pinPose(id, () => roostPosture(c.slug, {x: at.x, z: at.z, y: at.y, yaw, moving: false, aloft: false, doing: "rest", beat: "rest", nx: 0, ny: 1, nz: 0} as unknown as Parameters<typeof roostPosture>[1]));
                const fit = Number(new URLSearchParams(location.search).get("camfit") ?? "8");
                const token = ++tracking;
                const step = () => {
                    if (token !== tracking) return;
                    debug().controls.minDistance = 0.1;
                    const a = handle.locate(id);
                    const len = Math.max(a?.length ?? 0.3, 0.05);
                    // (From outside its tree and a little below the limb, the way it is seen from the ground.)
                    const azimuth = Number(new URLSearchParams(location.search).get("camaz") ?? String(yaw + Math.PI / 2));
                    handle.setView({target: {x: at.x, y: at.y - len * 0.5, z: at.z}, distance: fit * len, polar: Number(new URLSearchParams(location.search).get("campolar") ?? "1.75"), azimuth});
                    requestAnimationFrame(step);
                };
                requestAnimationFrame(step);
                return {note: `${c.slug}: at its roost by day (${point?.id ?? "no canopy_hang point"})`, watch: [id]};
            }
        ])
    );

    /**
     * Lane TURKEY: one course animal's flight up into a roost tree at dusk, as the schedule draws a burst flyer's
     * (`roostFlightClip`: its air leg's time share `air.u` phases the rig's own `fly_up`): standing 3 s in the open
     * `?out=` m (default 7) from the roost tree nearest the grassland, then up to that tree's most open limb at a roost's
     * height (`?roostm=`, default 6-9 m) in `?upsec=` s (default 3.5), then asleep on the limb. The island's hour pinned
     * at `?hour=` (default 17.6, the low sun before dusk: 19.6 is dark in the recordings); the camera still, out in the open (`?camd=`, `?camaz=`, `?campolar=`).
     */
    const flyUpScenes: Record<string, () => {note: string; watch: string[]; go?: () => void}> = Object.fromEntries(
        COURSE_CAST.map((c, i) => [
            `flyup_${c.slug}`,
            () => {
                const q = new URLSearchParams(location.search);
                const id = ids[`c${i}`][0];
                // (A roost tree at the wood's edge, seen from the open: the tree with a limb at a roost's height nearest the
                // grassland (`?roostm=` m above the ground, default 6-9, the lower limbs, in sight under the crown: poults' first roosts
                // 6.7 m, roost trees 9.6-21.4 m tall, burst-flyers.ts; else any limb over 5 m), its most open such limb; it comes from the open side,
                // `?out=` m out (default 7), as a turkey walks in off its feeding ground at dusk.)
                const grass = site("grassland");
                const [lo, hi] = (q.get("roostm") ?? "6,9").split(",").map(Number);
                const heightOf = (p: {position: {x: number; y: number; z: number}}) => p.position.y - ground(p.position.x, p.position.z);
                const limbs = attachPoints({tag: "branch", near: {x: grass.x, z: grass.z, radius: 90}}).filter((p) => heightOf(p) > 5);
                const inBand = limbs.filter((p) => heightOf(p) >= lo && heightOf(p) <= hi);
                const pool = inBand.length ? inBand : limbs;
                const nearest = pool.reduce<(typeof pool)[number] | null>((m, p) => (!m || Math.hypot(p.position.x - grass.x, p.position.z - grass.z) < Math.hypot(m.position.x - grass.x, m.position.z - grass.z) ? p : m), null);
                const point = nearest ? pool.filter((p) => p.host === nearest.host).sort((a, b) => (b.open ?? 0) - (a.open ?? 0))[0] : null;
                const wood = site("woodland");
                const to = point ? point.position : {x: wood.x, y: ground(wood.x, wood.z) + 10, z: wood.z};
                const toOpen = Math.atan2(grass.x - to.x, grass.z - to.z);
                const out = Number(q.get("out") ?? "7");
                const from = {x: to.x + Math.sin(toOpen) * out, z: to.z + Math.cos(toOpen) * out};
                // (It faces the tree as it goes.)
                const yaw = toOpen + Math.PI;
                const up = Number(q.get("upsec") ?? "3.5");
                const wait0 = 3;
                const g0 = ground(from.x, from.z);
                const pose = (start: number) => (epoch: number) => {
                    const k = epoch - start;
                    if (k < wait0) return {x: from.x, z: from.z, y: g0, yaw, moving: false, aloft: false, doing: "rest", beat: "rest"};
                    const u = (k - wait0) / up;
                    if (u < 1) {
                        // (Up steeply first, then in over the limb: its height ahead of its way along.)
                        const along = smooth(u);
                        const rise = 1 - (1 - u) * (1 - u);
                        const y = g0 + (to.y - g0) * rise;
                        return {x: from.x + (to.x - from.x) * along, z: from.z + (to.z - from.z) * along, y, yaw, moving: true, aloft: u > 0.05, doing: "to_roost", beat: "fly", air: {stage: u < 0.85 ? "climb" : "descend", speed: Math.hypot(to.x - from.x, to.z - from.z) / up, from: g0, to: to.y, u, seconds: up}};
                    }
                    return {x: to.x, z: to.z, y: to.y, yaw, moving: false, aloft: false, doing: "sleep", beat: "sleep"};
                };
                debug().setHome(id, from.x, from.z);
                handle.setHours(Number(q.get("hour") ?? "17.6"));
                pinPose(id, pose(nowS() + 1e6));
                // The camera still, out in the open beside the flight line (`?camd=` m, default 12; `?camaz=` its azimuth,
                // default 0.6 rad off the line toward the open; `?campolar=`, default 1.57, level), framing the ground it
                // leaves and the limb it lands on.
                const mid = {x: (from.x + to.x) / 2, y: (g0 + to.y) / 2, z: (from.z + to.z) / 2};
                const camD = Number(q.get("camd") ?? "12");
                const camPolar = Number(q.get("campolar") ?? "1.57");
                const camAz = q.get("camaz") !== null ? Number(q.get("camaz")) : toOpen + 0.6;
                const token = ++tracking;
                const hold = () => {
                    if (token !== tracking) return;
                    debug().controls.minDistance = 0.1;
                    handle.setView({target: mid, distance: camD, polar: camPolar, azimuth: camAz});
                    requestAnimationFrame(hold);
                };
                requestAnimationFrame(hold);
                return {note: `${c.slug}: 3 s under its tree, up ${(to.y - g0).toFixed(1)} m in ${up} s to ${point?.id ?? "no branch point"}, then asleep there (hour ${q.get("hour") ?? "17.6"})`, watch: [id], go: () => pinPose(id, pose(nowS()))};
            }
        ])
    );

    /**
     * gfx (fauna): a close look at one course animal's everyday postures at one spot: standing and looking about
     * (0-4 s), a short walk (4-10 s), at rest (10-17 s), asleep (17-28 s), standing again. The camera from its side.
     */
    const postureScenes: Record<string, () => {note: string; watch: string[]; go?: () => void}> = Object.fromEntries(
        COURSE_CAST.map((c, i) => [
            `pose_${c.slug}`,
            () => {
                const id = ids[`c${i}`][0];
                const from = site("grassland", Number(new URLSearchParams(location.search).get("posx") ?? "-6"), Number(new URLSearchParams(location.search).get("posz") ?? "6"));
                const yaw = Math.PI / 2;
                const posture = (start: number) => {
                    debug().setHome(id, from.x, from.z);
                    pinPose(id, (epoch: number) => {
                        const k = Math.max(epoch - start, 0);
                        const len = Math.max(handle.locate(id)?.length ?? 0.5, 0.05);
                        const walked = Math.min(Math.max(k - 4, 0), 6) * len * 0.9;
                        const x = from.x + Math.sin(yaw) * walked;
                        const z = from.z + Math.cos(yaw) * walked;
                        const moving = k >= 4 && k < 10;
                        const doing = moving ? "wander" : k >= 17 && k < 28 ? "sleep" : k >= 10 && k < 28 ? "rest" : "watch";
                        const beat = moving ? "walk" : doing === "sleep" ? "sleep" : doing === "rest" ? "rest" : "scan";
                        courseYaw.set(id, yaw);
                        return {x, z, y: ground(x, z), yaw, moving, aloft: false, doing, beat, nx: 0, ny: 1, nz: 0};
                    });
                };
                posture(nowS() + 1e6);
                let startedAt = Infinity;
                // Close, from its side and a little in front (`?camd=` metres, default 1.6).
                const distance = Number(new URLSearchParams(location.search).get("camd") ?? "1.6");
                const token = ++tracking;
                debug().controls.minDistance = 0.1;
                const step = () => {
                    if (token !== tracking) return;
                    debug().controls.minDistance = 0.1;
                    const a = handle.locate(id);
                    const tx = a ? a.x : from.x, tz = a ? a.z : from.z;
                    // (`?camfit=k`: k times its own length off, for a small animal.)
                    const fit = Number(new URLSearchParams(location.search).get("camfit") ?? "0");
                    // (ARK-POSE: `?camaz=` degrees round from its side view, `?campolar=` radians from straight above, for several sides of one pose.)
                    // (`?orbit=a,b`: the camera goes once round it between a and b seconds of the scene: one pose from every side.)
                    const q = new URLSearchParams(location.search);
                    const [o0, o1] = (q.get("orbit") ?? "").split(",").map(Number);
                    const k = nowS() - startedAt;
                    const round = Number.isFinite(o0) && Number.isFinite(o1) && o1 > o0 ? Math.min(Math.max((k - o0) / (o1 - o0), 0), 1) * Math.PI * 2 : 0;
                    handle.setView({target: {x: tx, y: (a ? a.y : ground(tx, tz)) + 0.1, z: tz}, distance: fit > 0 && a ? fit * Math.max(a.length ?? 0.5, 0.05) : distance, polar: Number(q.get("campolar") ?? "1.2"), azimuth: yaw + Math.PI / 2 - 0.5 + (Number(q.get("camaz") ?? "0") * Math.PI) / 180 + round});
                    (window as unknown as {__arkCatLoc?: unknown}).__arkCatLoc = a;
                    requestAnimationFrame(step);
                };
                requestAnimationFrame(step);
                return {
                    note: `${c.slug}: stand and look, walk, rest, sleep, stand (30 s)`,
                    watch: [id],
                    go: () => {
                        startedAt = nowS();
                        posture(startedAt);
                    }
                };
            }
        ])
    );

    /**
     * ARK-POSE: one course animal's head turned as far as its look goes, standing (1-7 s: to its left, then its right,
     * a little up), then asleep where it stands (8 s on; a primate sits) with the same look asked of it (11-17 s): what
     * the rig's limits and the clip's share of the look leave of it. The camera in front of it and to its side.
     */
    const lookScenes: Record<string, () => {note: string; watch: string[]; go?: () => void}> = Object.fromEntries(
        COURSE_CAST.map((c, i) => [
            `look_${c.slug}`,
            () => {
                const id = ids[`c${i}`][0];
                const q = new URLSearchParams(location.search);
                const from = site("grassland", Number(q.get("posx") ?? "-6"), Number(q.get("posz") ?? "6"));
                const yaw = Math.PI / 2;
                let startedAt = Infinity;
                debug().setHome(id, from.x, from.z);
                const pin = (start: number) =>
                    pinPose(id, (epoch: number) => {
                        const k = epoch - start;
                        const asleep = k >= 8;
                        return {x: from.x, z: from.z, y: ground(from.x, from.z), yaw, moving: false, aloft: false, doing: asleep ? "sleep" : "watch", beat: asleep ? "sleep" : "rest", nx: 0, ny: 1, nz: 0};
                    });
                pin(nowS() + 1e6);
                const token = ++tracking;
                const step = () => {
                    if (token !== tracking) return;
                    debug().controls.minDistance = 0.1;
                    const a = handle.locate(id);
                    const k = nowS() - startedAt;
                    // Its look: a slow swing either way to past any limit (the shader clamps it to the rig's own).
                    const swing = k >= 1 && k < 7 ? Math.sin(((k - 1) / 6) * Math.PI * 2) : k >= 11 && k < 17 ? Math.sin(((k - 11) / 6) * Math.PI * 2) : 0;
                    debug().forceLook(id, k > 0 && k < 18 ? [swing * 1.6, Math.abs(swing) * 0.5, swing ? 1 : 0] : null);
                    const fit = Number(q.get("camfit") ?? "3");
                    handle.setView({target: {x: a ? a.x : from.x, y: (a ? a.y : ground(from.x, from.z)) + 0.05, z: a ? a.z : from.z}, distance: fit * Math.max(a?.length ?? 0.5, 0.05), polar: Number(q.get("campolar") ?? "1.25"), azimuth: yaw + (Number(q.get("camaz") ?? "35") * Math.PI) / 180});
                    requestAnimationFrame(step);
                };
                requestAnimationFrame(step);
                return {
                    note: `${c.slug}: its head turned as far as it goes, standing then asleep (18 s)`,
                    watch: [id],
                    go: () => {
                        startedAt = nowS();
                        pin(startedAt);
                    }
                };
            }
        ])
    );

    /**
     * gfx (fauna), with `?town=1`: a course cat's trip up a garden wall, the real module's (`islands/town/cat-walls.ts`
     * `wallTrip`, `wallPose`) from a garden spot near a wall, started now; the camera beside it (`?camd=`, default 3).
     */
    const wallScenes: Record<string, () => {note: string; watch: string[]; go?: () => void}> = Object.fromEntries(
        COURSE_CAST.map((c, i) => [
            `wall_${c.slug}`,
            () => {
                const id = ids[`c${i}`][0];
                const origin = townOrigin!;
                const plan = townPlan();
                const set = townColliderSet(launchEnclosures(), origin);
                const water = townWater(plan);
                const host = {index: new WallIndex(wallStretches(plan, origin, set, water)), set, groundAt: (x: number, z: number) => Math.max(townHeight(x - origin.x, z - origin.z), 0), dry: (x: number, z: number) => dryAt(water, x - origin.x, z - origin.z)};
                const pick = Number(new URLSearchParams(location.search).get("pick") ?? "0");
                let trip: WallTrip | null = null;
                let at: SchedAt | null = null;
                let found = 0;
                for (const spot of townAreas().spots) {
                    if (spot.area !== "house" || spot.where === "indoor" || spot.where === "window") continue;
                    const here: SchedAt = {x: spot.x + origin.x, y: townHeight(spot.x, spot.z), z: spot.z + origin.z, yaw: 0, moving: false, aloft: false, doing: "rest"};
                    for (let slot = 1000; slot < 1040 && !trip; slot++) {
                        const t = wallTrip(id, slot, 0.6, () => here, host);
                        if (t && t.wall.includes(new URLSearchParams(location.search).get("wall") ?? "") && (!new URLSearchParams(location.search).get("doze") || t.phases.some((p) => p.kind === "doze")) && found++ === pick) {
                            trip = t;
                            at = here;
                        }
                    }
                    if (trip) break;
                }
                if (!trip || !at) throw new Error("no wall trip found");
                const tripNow = trip;
                const from = at;
                const run = (start: number) => {
                    debug().setHome(id, from.x, from.z);
                    pinPose(id, (epoch: number) => wallPose(tripNow, Math.min(Math.max(epoch - start, 0) + tripNow.t0, tripNow.t1 - 1e-3)) as unknown as Record<string, unknown>);
                };
                run(nowS() + 1e6);
                const distance = Number(new URLSearchParams(location.search).get("camd") ?? "3");
                const token = ++tracking;
                const wall = host.index.list.find((w) => w.id === tripNow.wall)!;
                const step = () => {
                    if (token !== tracking) return;
                    debug().controls.minDistance = 0.1;
                    const a = handle.locate(id);
                    const tx = a ? a.x : from.x, tz = a ? a.z : from.z;
                    // (From the side the cat starts on, square to the wall, a little above.)
                    const side = (from.x - (wall.ax + wall.bx) / 2) * wall.nx + (from.z - (wall.az + wall.bz) / 2) * wall.nz >= 0 ? 1 : -1;
                    handle.setView({target: {x: tx, y: (a ? a.y : from.y) + 0.2, z: tz}, distance, polar: 1.15, azimuth: Math.atan2(wall.nx * side, wall.nz * side) + 0.35});
                    requestAnimationFrame(step);
                };
                requestAnimationFrame(step);
                return {note: `${c.slug}: a trip up a garden wall (${tripNow.wall}, ${(tripNow.t1 - tripNow.t0).toFixed(0)} s); the scene's own cat walls ${(debug() as unknown as {catWalls?: () => unknown}).catWalls?.() ? "on" : "off"}`, watch: [id], go: () => run(nowS())};
            }
        ])
    );

    /**
     * Rig pilot: one course animal standing at a spot playing a named list of its rig clips in turn (`?clips=idle,walk,..`,
     * each `?clipsec=` seconds, default 4; forced through `__arkRigForce`, in time, in place), the camera from its side and
     * a little in front at `?camd=` metres (default 1.6; ~12 for the island's default view distance), or at `?camfit=` times
     * its own drawn length, on its middle (tiny animals). `?camout=a,b`: from a to b seconds in, the camera 40 times
     * as far (the animal goes to its far level and its rig lets go), then back: the near model handing over to the rig.
     */
    const clipScenes: Record<string, () => {note: string; watch: string[]; go?: () => void}> = Object.fromEntries(
        COURSE_CAST.map((c, i) => [
            `clips_${c.slug}`,
            () => {
                const q = new URLSearchParams(location.search);
                const id = ids[`c${i}`][0];
                const list = (q.get("clips") ?? "idle,walk,run").split(",").filter(Boolean);
                const each = Number(q.get("clipsec") ?? "4");
                const from = site("grassland", Number(q.get("posx") ?? "-6"), Number(q.get("posz") ?? "6"));
                const yaw = Math.PI / 2;
                const force = ((globalThis as {__arkRigForce?: Record<string, string>}).__arkRigForce ??= {});
                debug().setHome(id, from.x, from.z);
                // (`?doing=rest|sleep`: what it is doing while its clips play, default "watch"; a lying clip's stills want it
                // not turning round to watch the camera.)
                const doing = q.get("doing") ?? "watch";
                pinPose(id, () => ({x: from.x, z: from.z, y: ground(from.x, from.z), yaw, moving: false, aloft: false, doing, beat: doing === "watch" ? "pause" : doing, nx: 0, ny: 1, nz: 0}));
                let timer = 0;
                let began = 0;
                const out = (q.get("camout") ?? "").split(",").map(Number);
                const away = () => (began && out.length === 2 && (performance.now() - began) / 1000 >= out[0] && (performance.now() - began) / 1000 < out[1] ? 40 : 1);
                const run = () => {
                    const start = performance.now();
                    began = start;
                    clearInterval(timer);
                    force[id] = list[0];
                    timer = window.setInterval(() => {
                        const k = Math.floor((performance.now() - start) / 1000 / each);
                        if (k >= list.length) {
                            delete force[id];
                            clearInterval(timer);
                        } else force[id] = list[k];
                    }, 50);
                };
                const distance = Number(q.get("camd") ?? "1.6");
                const polar = Number(q.get("polar") ?? "1.2");
                const az = Number(q.get("az") ?? "-0.5");
                const token = ++tracking;
                const step = () => {
                    if (token !== tracking) return;
                    debug().controls.minDistance = 0.1;
                    // `?camfit=k`: k times its own drawn length off, on its middle as drawn (an 11 cm gecko fills the frame).
                    const fit = Number(q.get("camfit") ?? "0");
                    const drawn = fit > 0 ? debug().entries().find((e) => e.animal.id === id) : null;
                    const at = fit > 0 ? handle.locate(id) : null;
                    const body = (globalThis as {__arkSnoutCam?: {x: number; y: number; z: number} | null}).__arkSnoutCam ?? (globalThis as {__arkSnakeCam?: {x: number; y: number; z: number} | null}).__arkSnakeCam;
                    if (body && drawn?.length) {
                        debug().controls.minDistance = 0.01;
                        handle.setView({target: body, distance: fit * drawn.length * away(), polar, azimuth: yaw + Math.PI / 2 + az});
                    } else if (drawn?.length && at) {
                        debug().controls.minDistance = 0.01;
                        handle.setView({target: {x: at.x, y: at.y, z: at.z}, distance: fit * drawn.length * away(), polar, azimuth: yaw + Math.PI / 2 + az});
                    } else handle.setView({target: {x: from.x, y: ground(from.x, from.z) + Number(q.get("lift") ?? "0.15"), z: from.z}, distance: distance * away(), polar, azimuth: yaw + Math.PI / 2 + az});
                    requestAnimationFrame(step);
                };
                requestAnimationFrame(step);
                return {note: `${c.slug}: ${list.join(", ")}, ${each} s each, camera ${distance} m`, watch: [id], go: run};
            }
        ])
    );

    /**
     * PETS-RIG lean stage 8 (the cranes): one course animal's schedule flight, as `duck_flight` (standing 2 s, take-off,
     * a 12 s flight at `?cruise=` m, default 3.2, a landing, a 5 s walk), the camera following from its side at `?camd=` m.
     */
    const flyScenes: Record<string, () => {note: string; watch: string[]; go?: () => void}> = Object.fromEntries(
        COURSE_CAST.map((c, i) => [
            `fly_${c.slug}`,
            () => {
                const q = new URLSearchParams(location.search);
                const id = ids[`c${i}`][0];
                const at = site("grassland", 4, 2);
                const from = {x: at.x - 9, z: at.z};
                const to = {x: at.x + 9, z: at.z + 1};
                const cruise = Number(q.get("cruise") ?? "3.2");
                const walkTo = {x: to.x + 1.6, z: to.z + 0.6};
                flight(id, from, to, nowS() + 1e6, 2, 12, cruise, walkTo);
                track(id, Number(q.get("camd") ?? "4.2"), Number(q.get("polar") ?? "1.32"), Number(q.get("az") ?? "0.35"));
                return {note: `${c.slug}: standing 2 s, a 12 s flight at ${cruise} m, a landing, a 5 s walk`, watch: [id], go: () => flight(id, from, to, nowS(), 2, 12, cruise, walkTo)};
            }
        ])
    );

    /**
     * PETS-RIG stage 9 (the snakes): one course snake's crawl, seen from above. Lying still 2 s; a creep straight on
     * (8 s) at the rectilinear speed Marvi et al. 2013 measured (0.0275 body lengths a second); a crawl (`?crawl=`
     * lengths a second, default 0.2: Hu et al. 2009's milk snakes' bursts) 3 s straight, a 120 degree turn to its left
     * on a radius of `?turnr=` lengths (default 0.6), on straight; a stop. The camera above its middle at `?camfit=`
     * lengths (default 1.8), `?polar=` (default 0.55) from straight down.
     */
    const snakeScenes: Record<string, () => {note: string; watch: string[]; go?: () => void}> = Object.fromEntries(
        COURSE_CAST.map((c, i) => [
            `snake_${c.slug}`,
            () => {
                const q = new URLSearchParams(location.search);
                const id = ids[`c${i}`][0];
                const from = site("grassland", Number(q.get("posx") ?? "-6"), Number(q.get("posz") ?? "6"));
                const len = () => Math.max(handle.locate(id)?.length ?? 1, 0.05);
                const crawl = Number(q.get("crawl") ?? "0.2");
                const turnR = Number(q.get("turnr") ?? "0.6");
                const creep = 0.0275;
                const yaw0 = Math.PI / 2;
                debug().setHome(id, from.x, from.z);
                const pose = (k: number) => {
                    const L = len();
                    // Distance along: the creep 2-10 s, the crawl 10-?; eased starts and stops.
                    const vCreep = creep * L;
                    const vCrawl = crawl * L;
                    let s = 0;
                    let v = 0;
                    if (k > 2) s += vCreep * Math.min(k - 2, 8);
                    if (k > 2 && k < 10) v = vCreep;
                    const turnLen = (2.094 * turnR) * L;
                    const crawlLen = 3 * vCrawl + turnLen + 3 * vCrawl;
                    const crawlT = crawlLen / vCrawl;
                    if (k > 10) {
                        const u = Math.min(k - 10, crawlT + 1.0);
                        // A 0.5 s ease in and out.
                        const ease = (t: number) => (t < 0.5 ? (t * t) : t - 0.25);
                        s += vCrawl * Math.min(ease(u), crawlLen / vCrawl);
                        v = u < crawlT ? vCrawl : 0;
                    }
                    // Along the way: straight (the creep and 3 s of crawl), the arc, straight on.
                    const straight1 = vCreep * 8 + 3 * vCrawl;
                    let x = from.x;
                    let z = from.z;
                    let yaw = yaw0;
                    const fx = Math.sin(yaw0);
                    const fz = Math.cos(yaw0);
                    if (s <= straight1) {
                        x += fx * s;
                        z += fz * s;
                    } else {
                        x += fx * straight1;
                        z += fz * straight1;
                        const R = turnR * L;
                        const a = Math.min(s - straight1, turnLen) / R;
                        // On a circle P(yaw) = C + R (cos yaw, -sin yaw), the yaw falling: dP = R · forward.
                        const Cx = x - Math.cos(yaw0) * R;
                        const Cz = z + Math.sin(yaw0) * R;
                        yaw = yaw0 - a;
                        x = Cx + Math.cos(yaw) * R;
                        z = Cz - Math.sin(yaw) * R;
                        const rest = Math.max(s - straight1 - turnLen, 0);
                        x += Math.sin(yaw) * rest;
                        z += Math.cos(yaw) * rest;
                    }
                    const moving = v > 0;
                    return {x, z, y: ground(x, z), yaw, moving, aloft: false, doing: moving ? "wander" : "rest", beat: moving ? "walk" : "rest", nx: 0, ny: 1, nz: 0};
                };
                const start = {t: nowS() + 1e6};
                let dbgAt = 0;
                pinPose(id, (epoch: number) => {
                    const p = pose(Math.max(epoch - start.t, 0));
                    courseYaw.set(id, p.yaw);
                    if (q.get("dbg") && epoch - dbgAt > 1) {
                        dbgAt = epoch;
                        const a = handle.locate(id);
                        console.log(`[ark] rig dbg k=${(epoch - start.t).toFixed(1)} pose=${p.x.toFixed(2)},${p.z.toFixed(2)} at=${a ? `${a.x.toFixed(2)},${a.z.toFixed(2)} L=${a.length.toFixed(2)}` : "none"}`);
                    }
                    return p;
                });
                const fit = Number(q.get("camfit") ?? "1.8");
                const polar = Number(q.get("polar") ?? "0.55");
                const token = ++tracking;
                const step = () => {
                    if (token !== tracking) return;
                    debug().controls.minDistance = 0.01;
                    const a = handle.locate(id);
                    const body = (globalThis as {__arkSnoutCam?: {x: number; y: number; z: number} | null}).__arkSnoutCam ?? (globalThis as {__arkSnakeCam?: {x: number; y: number; z: number} | null}).__arkSnakeCam;
                    const target = body ?? (a ? {x: a.x, y: a.y, z: a.z} : null);
                    if (target) handle.setView({target, distance: fit * len(), polar, azimuth: yaw0 + Math.PI / 2 + Number(q.get("az") ?? "0")});
                    requestAnimationFrame(step);
                };
                requestAnimationFrame(step);
                return {note: `${c.slug}: still 2 s, a creep 8 s at 0.0275 L/s, a crawl at ${crawl} L/s with a 120 degree turn, a stop`, watch: [id], go: () => (start.t = nowS())};
            }
        ])
    );

    /**
     * PETS-RIG stage 11: a course snake's way into the lake, a swim and back out (the duck's trip, each leg `?slow=` times
     * as long, default 2: about 0.55 m/s in the water, Fosseries et al. 2025's rat snake at 0.67 SVL/s on a 1 m snake).
     */
    const snakeSwimScenes: Record<string, () => {note: string; watch: string[]; go?: () => void}> = Object.fromEntries(
        COURSE_CAST.map((c, i) => [
            `snakeswim_${c.slug}`,
            () => {
                const q = new URLSearchParams(location.search);
                const id = ids[`c${i}`][0];
                const slow = Number(q.get("slow") ?? "2");
                const a0 = Number(q.get("lakea") ?? "0.9");
                waterTrip(id, nowS() + 1e6, slow, a0);
                track(id, Number(q.get("camd") ?? "2.4"), Number(q.get("polar") ?? "1.15"), Number(q.get("az") ?? "2.2"));
                return {note: `${c.slug}: bank, into the lake, a swim, out (the duck's trip x${slow})`, watch: [id], go: () => waterTrip(id, nowS(), slow, a0)};
            }
        ])
    );

    /**
     * PETS-RIG stage 11: a course snake up a tree's trunk, by the scene's own climb (`tree-climb.ts`): the placed tree
     * nearest the grassland site, 2 s still 3 m off, along the ground to its foot and up the bark to 2.5 m at `?climbv=`
     * m/s (default 0.12, a harness pace: the schedule sets the real one), held there.
     */
    const snakeClimbScenes: Record<string, () => {note: string; watch: string[]; go?: () => void}> = Object.fromEntries(
        COURSE_CAST.map((c, i) => [
            `snakeclimb_${c.slug}`,
            () => {
                const q = new URLSearchParams(location.search);
                const id = ids[`c${i}`][0];
                const at = site("grassland", Number(q.get("posx") ?? "0"), Number(q.get("posz") ?? "0"));
                let trunk: Trunk | null = null;
                let best = Infinity;
                for (const p of allAttachPoints()) {
                    const wind = (p as {wind?: Parameters<typeof placedTrunk>[1]}).wind;
                    if (!p.asset || !wind) continue;
                    const d = Math.hypot(p.position.x - at.x, p.position.z - at.z);
                    if (d >= best) continue;
                    const t = placedTrunk(p.asset, wind);
                    if (t && t.r0 > 0.05) {
                        trunk = t;
                        best = d;
                    }
                }
                if (!trunk) return {note: "no placed tree found", watch: [id]};
                const T = trunk;
                const az = Number(q.get("trunkaz") ?? "0.6");
                const foot = ground(T.x, T.z);
                const top = trunkFrame(T, foot + 2.5, az);
                const from = {x: T.x + Math.sin(az) * 3.2, z: T.z + Math.cos(az) * 3.2, y: 0, nx: 0, ny: 1, nz: 0};
                from.y = ground(from.x, from.z);
                const climb = treeClimb(from, {x: top.p.x, y: top.p.y, z: top.p.z, nx: top.n.x, ny: top.n.y, nz: top.n.z}, null, T, ground, true);
                if (!climb) return {note: "no climb", watch: [id]};
                const v = Number(q.get("climbv") ?? "0.12");
                const go = (start: number) => {
                    debug().setHome(id, from.x, from.z);
                    pinPose(id, (epoch: number) => {
                        const k = Math.max(epoch - start - 2, 0);
                        const u = Math.min((k * v) / climb.total, 1);
                        const p = treeClimbAt(climb, u, ground);
                        const moving = epoch - start > 2 && u < 1;
                        return {x: p.x, y: p.y, z: p.z, yaw: p.yaw, moving, aloft: false, nx: p.nx, ny: p.ny, nz: p.nz, beat: p.onTree ? "climb" : "walk", doing: "wander", forward: {x: p.fx, y: p.fy, z: p.fz}, ...(p.trunkR > 0 && q.get("wrap") !== "0" ? {trunkR: p.trunkR} : {})};
                    });
                };
                go(nowS() + 1e6);
                track(id, Number(q.get("camd") ?? "2.2"), Number(q.get("polar") ?? "1.35"), Number(q.get("az") ?? `${az}`));
                return {note: `${c.slug}: up a ${T.r0.toFixed(2)} m trunk (${best.toFixed(0)} m from the site), ${climb.total.toFixed(1)} m at ${v} m/s`, watch: [id], go: () => go(nowS())};
            }
        ])
    );

    const SCENES: Record<string, () => {note: string; watch: string[]; go?: () => void}> = {
        ...courseScenes,
        ...animScenes(),
        ...snakeScenes,
        ...snakeSwimScenes,
        ...snakeClimbScenes,
        ...flyScenes,
        ...clipScenes,
        ...postureScenes,
        ...lookScenes,
        ...roostScenes,
        ...flyUpScenes,
        ...wallScenes,
        /** The same flight seen from 36 m (past the near level's 25 m): a flying rig is still drawn near, flapping. */
        duck_flight_far: () => {
            const at = site("grassland", 4, 2);
            const from = {x: at.x - 9, z: at.z};
            const to = {x: at.x + 9, z: at.z + 1};
            flight(ids.duck[0], from, to, nowS() + 1e6, 2, 12, 3.2, {x: to.x + 1.6, z: to.z + 0.6});
            track(ids.duck[0], 36, 1.32, 0.35);
            return {note: "the duck flight, the camera 36 m off", watch: ids.duck, go: () => flight(ids.duck[0], from, to, nowS(), 2, 12, 3.2, {x: to.x + 1.6, z: to.z + 0.6})};
        },
        /** A mallard walks from the bank into the lake, swims a little loop, climbs out, shakes off and pecks on. */
        duck_water: () => {
            waterTrip(ids.duck[0], nowS() + 1e6);
            track(ids.duck[0], 4.6, 1.2, 2.2);
            return {note: "bank 2 s, walk 2.5 s, enter 2.2 s, swim 6.5 s, exit 2.4 s, shake 2.6 s, walk 2.2 s, peck", watch: ids.duck, go: () => waterTrip(ids.duck[0], nowS())};
        },
        /** A mallard takes off, flaps across open ground (gliding a while), banks round, lands and walks on with its wings closed. */
        duck_flight: () => {
            const at = site("grassland", 4, 2);
            const from = {x: at.x - 9, z: at.z};
            const to = {x: at.x + 9, z: at.z + 1};
            flight(ids.duck[0], from, to, nowS() + 1e6, 2, 12, 3.2, {x: to.x + 1.6, z: to.z + 0.6});
            track(ids.duck[0], 4.2, 1.32, 0.35);
            return {note: "standing 2 s, then a 12 s flight at 3.2 m, a landing, a 5 s walk", watch: ids.duck, go: () => flight(ids.duck[0], from, to, nowS(), 2, 12, 3.2, {x: to.x + 1.6, z: to.z + 0.6})};
        },
        /** Three red deer grazing: head down to bite and chew, now and then the head up to look round, each on its own time. */
        deer_graze: () => {
            const at = site("grassland", -6, 8);
            ids.deer.slice(0, 3).forEach((id, i) => stand(id, at.x + i * 1.9 - 1.9, at.z + (i % 2) * 1.3, 0.6 + i * 1.9, "graze", [["bite", 5], ["chew", 2.5], ["scan", 3.5]], i * 3.7));
            // From past 14 m: nearer, the reactive layer has them watch the camera (heads up) instead of grazing.
            view(at.x, at.z + 0.5, 15.5, 1.2, 1.28, 0.7);
            return {note: "bite 5 s, chew 2.5 s, scan 3.5 s, each deer offset; the camera 15.5 m off", watch: ids.deer.slice(0, 3)};
        },
        /** A red deer at rest near the camera: the reactive layer turns its head (to the camera, round, to its kin). */
        deer_look: () => {
            const at = site("grassland", -6, 8);
            stand(ids.deer[0], at.x, at.z, 0.3, "rest", [["rest", 60]], 0);
            ids.deer.slice(1, 3).forEach((id, i) => stand(id, at.x + 3 + i * 1.5, at.z - 2.5, 2.4, "graze", [["bite", 6], ["scan", 3]], i * 2));
            view(at.x, at.z, 4.2, 0.9, 1.2, 0.9);
            return {note: "the camera 4 m from a resting deer; two more grazing behind it", watch: ids.deer.slice(0, 3)};
        },
        /** A lion walks past a grazing zebra herd 3 s in: they notice, call, bunch and run (the reactive layer's flee), on their run clips. */
        herd_flee: () => {
            const at = site("grassland", 6, 4);
            ids.zebra.forEach((id, i) => {
                const a = i * 2.39996;
                const r = i === 0 ? 0 : 5 * Math.sqrt(i / ids.zebra.length);
                stand(id, at.x + Math.cos(a) * r, at.z + Math.sin(a) * r, ((i * 1.7) % (Math.PI * 2)) - Math.PI, "graze", [["bite", 6], ["chew", 2], ["scan", 2]], i * 1.3);
            });
            const lion = (start: number) =>
                pinPose(ids.lion[0], (epoch: number) => {
                    const u = Math.min(Math.max((epoch - start) / 24, 0), 1);
                    const x = at.x - 40 + 70 * u;
                    const z = at.z + 9.5;
                    return {x, z, y: ground(x, z), yaw: Math.PI / 2, moving: u > 0 && u < 1, aloft: false, doing: "wander", beat: "walk"};
                });
            lion(nowS() + 1e6);
            view(at.x - 3, at.z + 2, 17, -0.35, 1.12);
            return {note: "the lion walks past from the left 3 s in", watch: [...ids.zebra, ...ids.lion], go: () => lion(nowS() + 3)};
        },
        /** Meerkats foraging, one on watch; a martial eagle comes over 8 s in: the sentinel calls and the mob runs. */
        meerkat_sentinel: () => {
            const at = site("desert", 0, 0);
            ids.meerkat.forEach((id, i) => {
                const a = i * 2.39996;
                const r = i === 0 ? 0 : 2.2 * Math.sqrt(i / ids.meerkat.length);
                stand(id, at.x + Math.cos(a) * r, at.z + Math.sin(a) * r, ((i * 1.7) % (Math.PI * 2)) - Math.PI, "forage", [["peck", 5], ["scan", 2]], i * 1.1);
            });
            const eagle = (start: number) =>
                pinPose(ids.meagle[0], (epoch: number) => {
                    // Out of sight until it comes over (parked far off, so nobody runs before it shows).
                    if (epoch < start) return {x: 400, z: 380, y: 30, yaw: 0, moving: false, aloft: true, doing: "soar", beat: "glide"};
                    const u = Math.min(Math.max((epoch - start) / 10, 0), 1);
                    const x = at.x + 60 - 100 * u;
                    return {x, z: at.z + 3, y: ground(x, at.z) + 12, yaw: -Math.PI / 2, moving: true, aloft: true, doing: "soar", beat: "glide"};
                });
            eagle(nowS() + 1e6);
            view(at.x, at.z, 7, 0.5, 1.15, 0.3);
            return {note: "the martial eagle comes over 8 s in", watch: [...ids.meerkat, ...ids.meagle], go: () => eagle(nowS() + 8)};
        },
        /** The perf scene: 24 grazers of 3 species round the camera, all within the rig distance (the caps decide how many rig). */
        crowd: () => {
            const at = site("grassland", -6, 8);
            const all = [...ids.deer, ...ids.goat, ...ids.zebra];
            all.forEach((id, i) => {
                const a = i * 2.39996;
                const r = 2 + 7 * Math.sqrt(i / all.length);
                stand(id, at.x + Math.cos(a) * r, at.z + Math.sin(a) * r, a * 1.3, "graze", [["bite", 5], ["chew", 2.5], ["scan", 3.5], ["walk", 1]], i * 1.7);
            });
            view(at.x, at.z, 11, 0.8, 1.15, 0.6);
            return {note: "24 grazers (12 red deer, 6 goats, 6 zebras) within 9 m, the camera 11 m off", watch: all};
        },
        /**
         * BIG-CATS perf: the course cast (`?cast=`, one animal an entry) going round one spot in rings, every other one
         * at a trot's pace, all within the rig distance: what a rig's own gaits cost against the legged driver's.
         */
        catcrowd: () => {
            const at = site("grassland", -6, 8);
            const all = COURSE_CAST.map((_, i) => ids[`c${i}`][0]);
            const t0 = nowS();
            all.forEach((id, i) => {
                const r = 3 + 1.2 * i;
                pinPose(id, (epoch: number) => {
                    const len = Math.max(handle.locate(id)?.length ?? 1, 0.05);
                    const a = i * 1.1 + ((epoch - t0) * (i % 2 ? 1.3 : 0.5) * len) / r;
                    const x = at.x + Math.cos(a) * r;
                    const z = at.z + Math.sin(a) * r;
                    const yaw = Math.atan2(-Math.sin(a), Math.cos(a));
                    courseYaw.set(id, yaw);
                    return {x, z, y: ground(x, z), yaw, moving: true, aloft: false, doing: "wander", beat: "walk", nx: 0, ny: 1, nz: 0};
                });
            });
            view(at.x, at.z, 9 + 1.4 * all.length, 0.8, 1.1, 0.6);
            return {note: `${all.length} course animals walking and trotting in rings`, watch: all};
        }
    };

    let deferredGo: (() => void) | null = null;
    return {
        scenes: Object.keys(SCENES),
        ids,
        prepare: async () => {
            await settle();
            await handle.preload(Array.from(new Set(cast.map((a) => a.model_slug))));
            return {settled: await settle(), stats: handle.stats()};
        },
        // (C34-ANIM round 3: `defer`: the story's `go` waits for `start()`, so the harness can start its screencast and
        // see frames flowing first.)
        start: () => {
            const go = deferredGo;
            deferredGo = null;
            go?.();
        },
        setup: async (name: string, defer = false) => {
            tracking++;
            for (const [prefix] of CAST) park(prefix);
            const run = SCENES[name];
            if (!run) throw new Error(`no scene ${name}`);
            const result = run();
            // C34-ANIM: `?follow=1`: the scene's first watched animal is the followed one (it pays the camera no
            // attention, as the viewer's chosen animal does), and `?month=6` pins the season (no winter snow).
            if (params.get("follow") === "1") handle.follow(result.watch[0] ?? null);
            if (params.get("month")) (debug() as unknown as {forceMonth: (m: number | null) => void}).forceMonth(Number(params.get("month")));
            for (let i = 0; i < 20; i++) await nextFrame();
            await settle(20_000);
            await arrive(result.watch);
            await wait(2500);
            if (defer) deferredGo = result.go ?? null;
            else result.go?.();
            return {note: result.note, watch: result.watch};
        },
        sample: (watch: string[]) => {
            const entries = debug().entries();
            watchTrace(watch);
            return watch.map((id) => {
                const e = entries.find((x) => x.animal.id === id);
                const rig = e?.rig ?? null;
                const tr = yTrace.get(id);
                const middle = (e as {middle?: {x: number; y: number; z: number} | null} | undefined)?.middle ?? null;
                yTrace.set(id, {last: tr?.last ?? null, maxDy: 0, below: 0, frames: 0});
                return {
                    id,
                    // (ANIMATIONS, the swamp eel's trace: its drawn middle's height, the ground under it, and per frame since
                    // the last sample the largest height step and the frames its middle was under the ground.)
                    y: middle ? Math.round(middle.y * 1000) / 1000 : null,
                    // (C34-ANIM: where it is drawn and where its pin has it, to see a trailing runner.)
                    x: middle ? Math.round(middle.x * 100) / 100 : null,
                    z: middle ? Math.round(middle.z * 100) / 100 : null,
                    pin: (() => {
                        const p = pins.get(id)?.(nowS()) as {x?: number; z?: number} | undefined;
                        return p && typeof p.x === "number" && typeof p.z === "number" ? [Math.round(p.x * 100) / 100, Math.round(p.z * 100) / 100] : null;
                    })(),
                    ground: middle ? Math.round(heightAt(middle.x, middle.z) * 1000) / 1000 : null,
                    maxDyFrame: tr ? Math.round(tr.maxDy * 1000) / 1000 : null,
                    belowFrames: tr?.below ?? null,
                    frames: tr?.frames ?? null,
                    slug: e?.animal.model_slug,
                    air: e ? Math.round(e.air * 100) / 100 : null,
                    clip: rig?.now.name ?? null,
                    phase: rig ? Math.round(rig.now.phase * 100) / 100 : null,
                    weight: rig ? Math.round(rig.weight * 100) / 100 : null,
                    flying: rig?.flying ?? null,
                    climb: rig ? Math.round(rig.climb * 100) / 100 : null,
                    turn: rig ? Math.round(rig.turn * 100) / 100 : null,
                    headYaw: e?.reactive ? Math.round(e.reactive.headYaw * 100) / 100 : null,
                    headPitch: e?.reactive ? Math.round(e.reactive.headPitch * 100) / 100 : null,
                    headWeight: e?.reactive ? Math.round(e.reactive.headWeight * 100) / 100 : null,
                    action: e?.reactive?.action ?? null,
                    // (ARK-ANIM: its sleep and its base pose, for the rest-pose shots.)
                    sleep: ((sn) => (sn ? {down: sn.down, posture: sn.posture} : null))((e as unknown as {sleepNow?: {down: boolean; posture: string} | null} | undefined)?.sleepNow),
                    base: (rig as {base?: string} | undefined)?.base ?? null,
                    act: Boolean((e as {act?: unknown} | undefined)?.act)
                };
            });
        },
        stats: () => handle.stats(),
        /** Frame intervals over `ms` (the frame clock) and the scene's own counts. */
        measure: async (ms: number) => {
            const gaps: number[] = [];
            let last = await nextFrame();
            const until = last + ms;
            while (last < until) {
                const now = await nextFrame();
                gaps.push(now - last);
                last = now;
            }
            gaps.sort((a, b) => a - b);
            const at = (q: number) => Math.round(gaps[Math.min(gaps.length - 1, Math.floor(q * gaps.length))] * 10) / 10;
            const mean = gaps.reduce((sum, g) => sum + g, 0) / Math.max(gaps.length, 1);
            const stats = handle.stats() as unknown as Record<string, unknown>;
            return {frames: gaps.length, fps: Math.round((1000 / mean) * 10) / 10, p50: at(0.5), p95: at(0.95), p99: at(0.99), tier: stats.tier, lite: stats.lite, rigged: stats.rigged, rigsLoaded: stats.rigsLoaded, near: stats.near, drawCalls: stats.drawCalls, triangles: stats.triangles, frameMs: stats.frameMs, behaviourMs: stats.behaviourMs};
        },
        /** Every frame from now: each watched animal's clip changes (and its head look's turns), with the time since the start. */
        trace: (watch: string[]) => {
            const log: Array<{t: number; id: string; clip: string | null; flying: boolean | null; weight: number | null; headYaw: number | null; action: string | null}> = [];
            const last = new Map<string, string>();
            const t0 = performance.now();
            const epoch0 = Date.now() / 1000;
            let on = true;
            const step = () => {
                if (!on) return;
                const entries = debug().entries();
                for (const id of watch) {
                    const e = entries.find((x) => x.animal.id === id);
                    const clip = e?.rig?.now.name ?? null;
                    const yaw = e?.reactive ? Math.round(e.reactive.headYaw * 10) / 10 : null;
                    const action = e?.reactive?.action ?? null;
                    const key = `${clip}|${e?.rig?.flying}|${yaw}|${action}`;
                    if (last.get(id) !== key) {
                        last.set(id, key);
                        log.push({t: Math.round(performance.now() - t0) / 1000, id, clip, flying: e?.rig?.flying ?? null, weight: e?.rig ? Math.round(e.rig.weight * 100) / 100 : null, headYaw: yaw, action});
                    }
                }
                requestAnimationFrame(step);
            };
            requestAnimationFrame(step);
            (window as unknown as {__arkRigTrace: () => {epoch0: number; log: typeof log}}).__arkRigTrace = () => {
                on = false;
                return {epoch0, log};
            };
        }
    };
}

const el = new URLSearchParams(location.search).get("island") ? null : document.getElementById("ark");
if (el) {
    mountScenes(el)
        .then((api) => ((window as unknown as {__arkRig: unknown}).__arkRig = api))
        .catch((error) => ((window as unknown as {__arkRigError: string}).__arkRigError = String(error instanceof Error ? error.stack || error.message : error)));
}

/**
 * `?island=1`: the owner's view (`/ark?fixture=1`): the whole v2 fixture, the default island camera, live models and
 * rigs, nothing pinned. `window.__arkIsland.motion(seconds)` samples every animal every frame: where it is drawn
 * (`locate`), which way it faces, its level and its rig (clip, weight, pace ratio), and sums per animal the time it
 * moves facing more than 90 degrees from its way, the time it moves without a rig (gliding), and how much its way turns.
 */
async function mountIsland(el: HTMLElement) {
    const params = new URLSearchParams(location.search);
    const quality = params.get("quality");
    if (quality === "high" || quality === "medium" || quality === "low") (globalThis as {__arkQuality?: string}).__arkQuality = quality;
    if (params.get("moverGait") === "0") (globalThis as {__arkMoverGait?: boolean}).__arkMoverGait = false;
    // (`collide=0`: the collisions' layer off, the schedule's poses as they come: L5's floor for the turns measure.)
    if (params.get("collide") === "0") (globalThis as {__arkCollideOff?: boolean}).__arkCollideOff = true;
    const snapshot = decodeArkSnapshot(fixture);
    if (!snapshot) throw new Error("fixture did not decode");
    let ready = false;
    const handle: ArkSceneHandle = mountArk(el, {snapshot, modelBase: MODELS, iconUrl: (slug) => ICONS + encodeURIComponent(slug) + ".webp", onReady: () => (ready = true)});
    // `view=x,z,distance,polar,azimuth`: a view of the island other than its home view (a mid-distance look at movers).
    const view = params.get("view")?.split(",").map(Number);
    type E = {animal: {id: string; model_slug: string}; level?: string; middle?: unknown; air: number; yawNow?: number; rig?: RigSample & {ratio?: number}; sched?: {pose?: {moving?: boolean; doing?: string; x: number; z: number; act?: unknown} | null; trip?: unknown; profile?: {walkPace?: number | null; runPace?: number | null}} | null; reactive?: {dx: number; dz: number; action: string} | null};
    const entries = () => (window as unknown as {__arkDebug: {entries: () => E[]}}).__arkDebug.entries();
    const settle = async (maxMs = 180_000) => {
        const until = performance.now() + maxMs;
        let quiet = 0;
        while (performance.now() < until) {
            await wait(100);
            if (!ready || handle.loading()) quiet = 0;
            else if (!quiet) quiet = performance.now();
            else if (performance.now() - quiet > 2000) return true;
        }
        return false;
    };
    return {
        prepare: async () => {
            const settled = await settle();
            if (view && view.length === 5 && view.every(Number.isFinite)) {
                handle.setView({target: {x: view[0], y: 0.5, z: view[1]}, distance: view[2], polar: view[3], azimuth: view[4]});
                await wait(4000);
                await settle(60_000);
            }
            return {settled, stats: handle.stats()};
        },
        stats: () => handle.stats(),
        motion: async (seconds: number, startAt?: number) => {
            // (A wall-clock start shared by two runs, so a run with the layer and one without sample the same moment of
            // the schedule: `--start-at`.)
            while (startAt && Date.now() < startAt) await wait(50);
            type Track = {ratiosBaked?: number[]; ratioWhy?: Map<string, number[]>; backVisible?: number; byRecipe?: Map<string, {turn: number; moving: number}>; lastTrip?: unknown; wasMoving?: boolean; settleUntil?: number; schedLast?: {x: number; z: number; way?: number}; schedTurn?: number; schedDist?: number; offsetMax?: number; actions?: Set<string>; slug: string; last: {x: number; z: number; t: number} | null; moving: number; backwards: number; backRun: number; backRunMax: number; glide: number; glideNear: number; rigged: number; turn: number; dist: number; ratios: number[]; clips: Set<string>; levels: Set<string>; doing: Set<string>};
            const tracks = new Map<string, Track>();
            const t0 = performance.now();
            let last = t0;
            while (performance.now() - t0 < seconds * 1000) {
                await nextFrame();
                const now = performance.now();
                const dt = (now - last) / 1000;
                last = now;
                for (const e of entries()) {
                    // Not drawn this frame (hidden, down in the water seen from above, still waiting for its schedule):
                    // `locate` then gives its home, which read as a 10 m jump and a turn (a turtle's "16.9 turns a
                    // minute"). The frame is skipped, and its way starts afresh when it shows again.
                    if (!e.middle) {
                        const gone = tracks.get(e.animal.id) as (Track & {way?: number}) | undefined;
                        if (gone) {
                            gone.last = null;
                            gone.way = undefined;
                            gone.backRun = 0;
                        }
                        continue;
                    }
                    const at = handle.locate(e.animal.id);
                    if (!at) continue;
                    const tr = tracks.get(e.animal.id) ?? {slug: e.animal.model_slug, last: null, moving: 0, backwards: 0, backRun: 0, backRunMax: 0, glide: 0, glideNear: 0, rigged: 0, turn: 0, dist: 0, ratios: [], clips: new Set(), levels: new Set(), doing: new Set()};
                    tracks.set(e.animal.id, tr);
                    if (e.level) tr.levels.add(e.level);
                    // A stay's first 0.25 s (its trip just changed, or its walk just ended): the walk-in heading settling to
                    // the stay's, counted apart as "settle" (behaviour's own tests leave it out).
                    if (e.sched?.trip !== tr.lastTrip) {
                        tr.lastTrip = e.sched?.trip;
                        tr.settleUntil = now + 250;
                    }
                    const movingNow = Boolean(e.sched?.pose?.moving);
                    if (tr.wasMoving && !movingNow) tr.settleUntil = now + 250;
                    tr.wasMoving = movingNow;
                    if (e.sched?.pose?.doing) tr.doing.add(e.sched.pose.doing);
                    // The schedule's own path (before the reactive offset), to tell which one turns.
                    const sp = e.sched?.pose;
                    if (sp && (now - (tr.last?.t ?? now)) / 1000 >= 0.25) {
                        if (tr.schedLast) {
                            const sdx = sp.x - tr.schedLast.x;
                            const sdz = sp.z - tr.schedLast.z;
                            const sd = Math.hypot(sdx, sdz);
                            if (sd > 0.02) {
                                const sway = Math.atan2(sdx, sdz);
                                if (tr.schedLast.way !== undefined) {
                                    let st = sway - tr.schedLast.way;
                                    while (st > Math.PI) st -= Math.PI * 2;
                                    while (st < -Math.PI) st += Math.PI * 2;
                                    tr.schedTurn = (tr.schedTurn ?? 0) + Math.abs(st);
                                }
                                tr.schedDist = (tr.schedDist ?? 0) + sd;
                                tr.schedLast = {x: sp.x, z: sp.z, way: sway};
                            }
                        } else tr.schedLast = {x: sp.x, z: sp.z};
                    }
                    if (e.reactive) {
                        tr.offsetMax = Math.max(tr.offsetMax ?? 0, Math.hypot(e.reactive.dx, e.reactive.dz));
                        (tr.actions ??= new Set()).add(e.reactive.action);
                    }
                    // Its way: over at least 0.25 s, so a frame's jitter is no heading.
                    if (!tr.last) tr.last = {x: at.x, z: at.z, t: now};
                    const span = (now - tr.last.t) / 1000;
                    if (span >= 0.25) {
                        const dx = at.x - tr.last.x;
                        const dz = at.z - tr.last.z;
                        const d = Math.hypot(dx, dz);
                        const speed = d / span;
                        if (speed > Math.max(0.05, 0.15 * at.length) && e.air < 0.5) {
                            tr.moving += span;
                            tr.dist += d;
                            const way = Math.atan2(dx, dz);
                            let off = way - (e.yawNow ?? at.yaw);
                            while (off > Math.PI) off -= Math.PI * 2;
                            while (off < -Math.PI) off += Math.PI * 2;
                            // The body as drawn: the locomotion layer's own turn (it lags the heading by at most 35
                            // degrees while it steps round), when the legged driver poses it.
                            const loco = (e.rig as unknown as {loco?: {driver?: string | null; share?: number; states?: Map<string, {state: {bodyYaw?: number}}>}} | undefined)?.loco;
                            // (Only while its rig is drawn: a rig let go keeps its last state, from minutes ago.)
                            const drawn = (e.rig?.weight ?? 0) > 0.5 && e.rig?.now && ["walk", "run", "hop", "idle"].includes(e.rig.now.name);
                            // (MA4: a frog's hop driver turns its body too, between hops.)
                            const bodyYaw = drawn && (loco?.driver === "legged" || loco?.driver === "saltation") && (loco.share ?? 0) > 0.5 ? loco.states?.get(loco.driver)?.state.bodyYaw : undefined;
                            if (bodyYaw !== undefined) {
                                let seen = way - bodyYaw;
                                while (seen > Math.PI) seen -= Math.PI * 2;
                                while (seen < -Math.PI) seen += Math.PI * 2;
                                if (Math.abs(seen) > Math.PI / 2) tr.backVisible = (tr.backVisible ?? 0) + span;
                            } else if (Math.abs(off) > Math.PI / 2) tr.backVisible = (tr.backVisible ?? 0) + span;
                            if (Math.abs(off) > Math.PI / 2) {
                                tr.backwards += span;
                                tr.backRun += span;
                                tr.backRunMax = Math.max(tr.backRunMax, tr.backRun);
                            } else tr.backRun = 0;
                            const rigged = (e.rig?.weight ?? 0) > 0.5;
                            if (rigged) {
                                tr.rigged += span;
                                if (e.rig?.now) tr.clips.add(e.rig.now.name);
                                if (e.rig?.ratio) {
                                    // Whether its feet are the baked clip's (played by distance: the pace ratio is what the
                                    // eye sees) or the locomotion layer's (stride and cadence from the speed: the clip's own
                                    // pace no longer matters), and what moved it (its schedule beat, a recipe act, the
                                    // reactive layer's action).
                                    const lc = (e.rig as unknown as {loco?: {driver?: string | null; share?: number}}).loco;
                                    // (MA4: a true seal's galumph and a frog's hops follow the speed too.)
                                    const layered = (lc?.driver === "legged" || lc?.driver === "galumph" || lc?.driver === "saltation") && (lc.share ?? 0) > 0.5;
                                    // Under the layer, against the pace it is driven at: its schedule's walk (its run's on
                                    // the run clip), in body lengths a second (`behaviours.json`, decision 202's natural
                                    // paces). The baked clip's ground speed (`rig.ratio`) is the reach-limited clip's: a
                                    // bullfrog at its natural walk read 7 times it (the integrator's default view, 2026-11-12).
                                    const prof = e.sched?.profile;
                                    const own = prof?.walkPace ? (e.rig.now?.name === "run" && prof.runPace ? prof.runPace : prof.walkPace) * Math.max(at.length, 0.01) : 0;
                                    const ratio = layered && own > 0 ? speed / own : e.rig.ratio;
                                    tr.ratios.push(ratio);
                                    if (!layered) (tr.ratiosBaked ??= []).push(ratio);
                                    const act = (e.sched?.pose?.act as {state?: string} | null | undefined)?.state;
                                    const why = `${layered ? "layer" : "baked"}:${e.rig.now?.name ?? "?"}:${act ? `act ${act}` : e.reactive?.action && e.reactive.action !== "none" ? `reactive ${e.reactive.action}` : `sched ${(e.sched?.pose as {beat?: string} | null | undefined)?.beat ?? "?"}`}`;
                                    const list = (tr.ratioWhy ??= new Map()).get(why) ?? [];
                                    list.push(ratio);
                                    tr.ratioWhy.set(why, list);
                                }
                            } else {
                                tr.glide += span;
                                if (e.level === "near") tr.glideNear += span;
                            }
                            const prevWay = (tr as Track & {way?: number}).way;
                            if (prevWay !== undefined) {
                                let turn = way - prevWay;
                                while (turn > Math.PI) turn -= Math.PI * 2;
                                while (turn < -Math.PI) turn += Math.PI * 2;
                                tr.turn += Math.abs(turn);
                                // Whose turning: a recipe episode laid over the schedule (its pose acts), or the schedule's own steps.
                                const act = e.sched?.pose?.act as {recipe?: string; block?: string} | null | undefined;
                                const source = now < (tr.settleUntil ?? 0) ? "settle" : act ? `recipe:${act.recipe ?? "?"}/${act.block ?? "?"}` : `schedule:${(e.sched?.pose as {beat?: string} | null | undefined)?.beat ?? "?"}`;
                                const by = (tr.byRecipe ??= new Map()).get(source) ?? {turn: 0, moving: 0};
                                by.turn += Math.abs(turn);
                                tr.byRecipe.set(source, by);
                            }
                            {
                                const act = e.sched?.pose?.act as {recipe?: string; block?: string} | null | undefined;
                                const source = now < (tr.settleUntil ?? 0) ? "settle" : act ? `recipe:${act.recipe ?? "?"}/${act.block ?? "?"}` : `schedule:${(e.sched?.pose as {beat?: string} | null | undefined)?.beat ?? "?"}`;
                                const by = (tr.byRecipe ??= new Map()).get(source) ?? {turn: 0, moving: 0};
                                by.moving += span;
                                tr.byRecipe.set(source, by);
                            }
                            (tr as Track & {way?: number}).way = way;
                        } else tr.backRun = 0;
                        tr.last = {x: at.x, z: at.z, t: now};
                    }
                }
                void dt;
            }
            const rows = Array.from(tracks.entries()).map(([id, t]) => {
                const sorted = t.ratios.slice().sort((a, b) => a - b);
                return {
                    id: id.slice(-6),
                    slug: t.slug,
                    levels: Array.from(t.levels).join(","),
                    doing: Array.from(t.doing).join(","),
                    moving: Math.round(t.moving * 10) / 10,
                    backwards: Math.round(t.backwards * 10) / 10,
                    backwardsVisible: Math.round((t.backVisible ?? 0) * 10) / 10,
                    backRunMax: Math.round(t.backRunMax * 10) / 10,
                    glide: Math.round(t.glide * 10) / 10,
                    glideNear: Math.round(t.glideNear * 10) / 10,
                    rigged: Math.round(t.rigged * 10) / 10,
                    clips: Array.from(t.clips).join(","),
                    ratioMedian: sorted.length ? Math.round(sorted[Math.floor(sorted.length / 2)] * 100) / 100 : null,
                    ratioBakedMedian: t.ratiosBaked?.length ? Math.round(t.ratiosBaked.slice().sort((a, b) => a - b)[t.ratiosBaked.length >> 1] * 100) / 100 : null,
                    ratioWhy: Object.fromEntries(Array.from(t.ratioWhy ?? new Map<string, number[]>()).map(([k, v]) => [k, {n: v.length, median: Math.round(v.slice().sort((a, b) => a - b)[v.length >> 1] * 100) / 100}])),
                    ratioMax: sorted.length ? Math.round(sorted[sorted.length - 1] * 100) / 100 : null,
                    turnsPerMinute: t.moving > 0 ? Math.round(((t.turn / (Math.PI * 2)) / t.moving) * 60 * 10) / 10 : 0,
                    turnPerMetre: t.dist > 0 ? Math.round((t.turn / t.dist) * 100) / 100 : 0,
                    schedTurnPerMetre: t.schedDist ? Math.round(((t.schedTurn ?? 0) / t.schedDist) * 100) / 100 : null,
                    schedDist: Math.round((t.schedDist ?? 0) * 10) / 10,
                    drawnDist: Math.round(t.dist * 10) / 10,
                    reactiveOffsetMax: Math.round((t.offsetMax ?? 0) * 100) / 100,
                    actions: Array.from(t.actions ?? []).join(","),
                    // Turns a minute of movement by source: each recipe episode, and the schedule's own steps.
                    turnsBySource: Object.fromEntries(Array.from(t.byRecipe ?? new Map<string, {turn: number; moving: number}>()).map(([key, v]) => [key, {moving: Math.round(v.moving * 10) / 10, turnsPerMinute: v.moving > 0 ? Math.round(((v.turn / (Math.PI * 2)) / v.moving) * 60 * 10) / 10 : 0}]))
                };
            });
            return {rows, stats: handle.stats()};
        }
    };
}

if (new URLSearchParams(location.search).get("island")) {
    const island = document.getElementById("ark");
    if (island) {
        mountIsland(island)
            .then((api) => ((window as unknown as {__arkIsland: unknown}).__arkIsland = api))
            .catch((error) => ((window as unknown as {__arkRigError: string}).__arkRigError = String(error instanceof Error ? error.stack || error.message : error)));
    }
}
