/**
 * Orders picture check (lane orders-scene; development only, the golden-shot page `golden.html?orders=1`,
 * scripts/ark-order-shots.mjs). An order acted on the real scene and rigs exactly as a viewer's page draws an order
 * session: the room's own script (`order-plans.ts` orderScript / orderInput) through the page's mover, its poses as the
 * puppet's track, its beats' clips and lean from the wire (`scene-watch.ts` orderDrawn), and the herd's bunch from the
 * scene (`orderBunch`). The only stand-in is the ground the mover walks on (flat here: a spin, a stagger, a turn and an
 * alarm don't depend on it); heights come from the scene's own ground.
 */

import {AUTO_DT} from "@/ark-control/autopilot";
import {startMover, stepMover} from "@/ark-control/movement";
import {beatOf, newOrderRun, orderInput, orderScript, wireOrder, type OrderDecision, type OrderPlan} from "@/ark-control/order-plans";
import type {OrderWire} from "@/ark-control/order-wire";
import type {AnimalFacts} from "@/ark-control/rules";
import {abilitiesOf} from "@/ark-control/species";
import {CELL, WATER_KIND, type Terrain, type TerrainCell} from "@/ark-control/terrain";
import {orderDrawn, withOrderLean} from "@/ark-scene/control/scene-watch";
import {ABANDON_S, abandonClips, abandonPose, walkPace} from "@/ark-scene/order-beats";
import type {ArkPuppet, ArkSceneHandle, ArkSnapshot} from "@/ark-scene/types";

/** The kinds the order shots need that the v2 fixture lacks: cloned from a row of the zone they live in. */
const EXTRA: ReadonlyArray<{slug: string; name: string; zone: string; id: string}> = [
    {slug: "european-otter", name: "European Otter", zone: "river_lake", id: "0000aa00-0000-4000-8000-00000000a701"},
    {slug: "bornean-orangutan", name: "Bornean Orangutan", zone: "rainforest", id: "0000aa00-0000-4000-8000-00000000a702"},
    // (Lane orders-polish: a hunter for the zebras' herd, the one that backs off.)
    {slug: "african-lion", name: "African Lion", zone: "grassland", id: "0000aa00-0000-4000-8000-00000000a703"}
];

/** The v2 fixture with an otter and an orangutan aboard (`?orders=1`). */
export function ordersFixture(snapshot: ArkSnapshot): ArkSnapshot {
    const animals = [...snapshot.animals];
    for (const extra of EXTRA) {
        const like = snapshot.animals.find((row) => row.zone === extra.zone);
        if (!like || animals.some((row) => row.model_slug === extra.slug)) continue;
        animals.push({...like, id: extra.id, model_slug: extra.slug, name: extra.name, species_profile_id: extra.id, slot_rank: (like.slot_rank ?? 0) + 7} as typeof like);
    }
    return {...snapshot, animals};
}

/** Flat ground it can stand on everywhere (its own zone): the mover's stand-in for the island's terrain. */
function flatTerrain(zone: string): Terrain {
    const cell: TerrainCell = {height: 0, flags: CELL.WALK | CELL.SOIL, zone: zone as TerrainCell["zone"], depth: 0, water: WATER_KIND.NONE, slope: 0, pen: 0, climbTop: 0};
    return {island: "wild", half: 4000, cell: () => cell, height: () => 0};
}

export type OrderFrame = {t: number; x: number; z: number; yaw: number; speed: number; clip: string; wire: OrderWire};

/** The order run as the room runs it, from (0, 0) facing `yaw`: a pose and its beat every tick. Null: nothing to act. */
export function orderTrack(slug: string, zone: string, plan: OrderPlan, decision: OrderDecision, yaw: number, orderId: string): OrderFrame[] | null {
    const a = abilitiesOf(slug);
    const facts: AnimalFacts = {id: "golden", slug, zone: zone as AnimalFacts["zone"], area: null, enclosure: null, pen: null};
    const terrain = flatTerrain(zone);
    const start = {x: 0, y: 0, z: 0, yaw, mode: "ground" as const};
    const steps = orderScript(plan, {terrain, a, facts, from: start, home: {x: 0, z: 0, r: 20}, slug, orderId, decision, yaw});
    if (!steps) return null;
    const ctx = {a, facts, terrain, sig: null};
    let mover = startMover(start, ctx);
    let run = newOrderRun(orderId, plan, steps, start);
    let beatAt = 0;
    const out: OrderFrame[] = [];
    for (let i = 0; i < 1800 && run.phase !== "done"; i++) {
        const step = orderInput(run, mover, mover.blocked !== null);
        run = step.run;
        if (run.changed) beatAt = i * AUTO_DT * 1000;
        mover = stepMover(mover, step.input, AUTO_DT, ctx);
        out.push({t: i * AUTO_DT, x: mover.x, z: mover.z, yaw: mover.yaw, speed: mover.speed, clip: mover.clip, wire: {...wireOrder(run, beatAt), beat: beatOf(run).beat}});
    }
    return out;
}

/**
 * Acts an order on a drawn animal as a viewer's page draws an order session (a remote puppet), from where it stands,
 * in real time. Answers the track's length (s) and when its beats begin, or null (not drawn, nothing to act).
 */
export function playOrder(handle: ArkSceneHandle, id: string, slug: string, zone: string, plan: OrderPlan, decision: OrderDecision, orderId: string): {seconds: number; beats: Array<{t: number; beat: string}>} | null {
    const at = handle.locate(id);
    if (!at || !handle.setRemotePuppet) return null;
    const track = orderTrack(slug, zone, plan, decision, at.yaw, orderId);
    if (!track || !track.length) return null;
    const t0 = performance.now() / 1000;
    const length = Math.max(abilitiesOf(slug).D, 0.03);
    const frameAt = () => track[Math.min(track.length - 1, Math.max(0, Math.floor((performance.now() / 1000 - t0) / AUTO_DT)))];
    const puppet: ArkPuppet = {
        id,
        live: true,
        at: () => {
            const f = frameAt();
            // (The track's beats are on its own clock from 0: the same ages a viewer reads on the shared clock. The lean
            // and the head as a viewer's page puts them on: `withOrderLean`, scene-watch's own.)
            const t = performance.now() / 1000 - t0;
            const drawn = orderDrawn(f.wire, slug, t * 1000);
            const x = at.x + f.x;
            const z = at.z + f.z;
            return withOrderLean({x, z, yaw: f.yaw, moving: f.speed > 0.05}, drawn.lean, length);
        },
        clips: () => {
            const f = frameAt();
            return orderDrawn(f.wire, slug, (performance.now() / 1000 - t0) * 1000).clips;
        }
    };
    handle.setRemotePuppet(id, puppet);
    const seconds = track[track.length - 1].t;
    setTimeout(() => handle.setRemotePuppet?.(id, null), (seconds + 0.5) * 1000);
    const beats: Array<{t: number; beat: string}> = [];
    for (const f of track) if (!beats.length || beats[beats.length - 1].beat !== f.wire.beat) beats.push({t: Math.round(f.t * 10) / 10, beat: f.wire.beat});
    // (The alarm call: the herd's bunch, as a viewer's page asks it (scene-watch: once, keyed on the order).)
    const call = beats.find((b) => b.beat === "alarm_call");
    if (call) setTimeout(() => handle.orderBunch?.(id, `order:${orderId}`, handle.worldNow?.() ?? Date.now()), call.t * 1000);
    return {seconds, beats};
}

type DebugEntries = {entries: () => Array<{animal: {id: string; model_slug: string}; middle?: {x: number; y: number; z: number} | null}>};
const debugEntries = () => (window as unknown as {__arkDebug?: DebugEntries}).__arkDebug?.entries() ?? [];

/** The herd round an animal as drawn now: the middle of its own kind within `reach` m (it included), and how many. */
export function herdOf(handle: ArkSceneHandle, id: string, slug: string, reach = 40): {x: number; y: number; z: number; n: number} | null {
    const at = handle.locate(id);
    if (!at) return null;
    const near = debugEntries().filter((e) => e.animal.model_slug === slug && e.middle && Math.hypot(e.middle.x - at.x, e.middle.z - at.z) <= reach);
    if (!near.length) return {x: at.x, y: at.y, z: at.z, n: 1};
    const n = near.length;
    return {x: near.reduce((s, e) => s + e.middle!.x, 0) / n, y: near.reduce((s, e) => s + e.middle!.y, 0) / n, z: near.reduce((s, e) => s + e.middle!.z, 0) / n, n};
}

/** The animal of a kind with the most of its kind within `reach` m (ties by id): the middle of its biggest herd. */
export function herdLeader(slug: string, reach = 25): string | null {
    const kin = debugEntries().filter((e) => e.animal.model_slug === slug && e.middle);
    let best: {id: string; n: number} | null = null;
    for (const e of kin) {
        const n = kin.filter((o) => Math.hypot(o.middle!.x - e.middle!.x, o.middle!.z - e.middle!.z) <= reach).length;
        if (!best || n > best.n || (n === best.n && e.animal.id < best.id)) best = {id: e.animal.id, n};
    }
    return best?.id ?? null;
}

/**
 * The hunter that backs off, as a viewer's page draws it (lane orders-polish): the herd round `groupId` bunches with the
 * hunter as its known danger (`orderBunch`, as the scene's `huntAbandoned` asks it), the hunter stalks in from
 * `fromM` m off on `bearing` for `stalkS` s, then gives up (`abandonPose`, `abandonClips`: the scene's own): it stops,
 * stares at the faced-out herd, turns and walks away unhurried, looking back once. Answers its length (s), or null.
 */
export function playHunt(handle: ArkSceneHandle, hunterId: string, hunterSlug: string, groupId: string, groupSlug: string, bearing: number, fromM = 24, stalkS = 5): {seconds: number; beats: Array<{t: number; beat: string}>; start: {x: number; z: number}; herd: {x: number; z: number}} | null {
    const herd = herdOf(handle, groupId, groupSlug);
    if (!herd || !handle.setRemotePuppet) return null;
    const start = {x: herd.x + Math.sin(bearing) * fromM, z: herd.z + Math.cos(bearing) * fromM};
    const inYaw = Math.atan2(herd.x - start.x, herd.z - start.z);
    const stalk = 1.4;
    const length = Math.max(abilitiesOf(hunterSlug).D, 0.3);
    const key = "golden-hunt";
    const t0 = performance.now() / 1000;
    const end = {x: start.x + Math.sin(inYaw) * stalk * stalkS, z: start.z + Math.cos(inYaw) * stalk * stalkS};
    const puppet: ArkPuppet = {
        id: hunterId,
        live: true,
        at: () => {
            const t = performance.now() / 1000 - t0;
            if (t < stalkS) {
                const x = start.x + Math.sin(inYaw) * stalk * t;
                const z = start.z + Math.cos(inYaw) * stalk * t;
                return {x, z, yaw: inYaw, base: handle.heightAt(x, z), moving: true, pitch: 0.04};
            }
            const p = abandonPose({x: end.x, z: end.z, yaw: inYaw, speed: stalk}, {x: herd.x, z: herd.z}, t - stalkS, key, walkPace(length));
            return {x: p.x, z: p.z, yaw: p.yaw, pitch: p.pitch, base: handle.heightAt(p.x, p.z), moving: p.moving, head: p.head ?? null};
        },
        clips: () => {
            const t = performance.now() / 1000 - t0;
            return t < stalkS ? ["stalk"] : abandonClips(t - stalkS);
        }
    };
    handle.setRemotePuppet(hunterId, puppet);
    // (The herd hears it coming: it bunches with the hunter as its danger, as the scene does on hunt_abandoned.)
    handle.orderBunch?.(groupId, `order:${key}`, handle.worldNow?.() ?? Date.now(), {x: start.x, z: start.z});
    const seconds = stalkS + ABANDON_S;
    setTimeout(() => handle.setRemotePuppet?.(hunterId, null), (seconds + 0.5) * 1000);
    const beats = [{t: 0, beat: "stalk"}, {t: stalkS, beat: "stop"}, {t: stalkS + 2, beat: "stare"}, {t: stalkS + 5, beat: "turn_away"}, {t: stalkS + 6.6, beat: "walk_off"}, {t: stalkS + 10.6, beat: "look_back"}, {t: stalkS + 12.4, beat: "walk_off"}];
    return {seconds, beats, start, herd: {x: herd.x, z: herd.z}};
}
