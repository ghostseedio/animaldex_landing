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
import {orderDrawn} from "@/ark-scene/control/scene-watch";
import type {ArkPuppet, ArkSceneHandle, ArkSnapshot} from "@/ark-scene/types";

/** The kinds the order shots need that the v2 fixture lacks: cloned from a row of the zone they live in. */
const EXTRA: ReadonlyArray<{slug: string; name: string; zone: string; id: string}> = [
    {slug: "european-otter", name: "European Otter", zone: "river_lake", id: "0000aa00-0000-4000-8000-00000000a701"},
    {slug: "bornean-orangutan", name: "Bornean Orangutan", zone: "rainforest", id: "0000aa00-0000-4000-8000-00000000a702"}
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
    const frameAt = () => track[Math.min(track.length - 1, Math.max(0, Math.floor((performance.now() / 1000 - t0) / AUTO_DT)))];
    const puppet: ArkPuppet = {
        id,
        live: true,
        at: () => {
            const f = frameAt();
            // (The track's beats are on its own clock from 0: the same ages a viewer reads on the shared clock.)
            const drawn = orderDrawn(f.wire, slug, f.t * 1000);
            const x = at.x + f.x;
            const z = at.z + f.z;
            return {x, z, yaw: f.yaw, base: handle.heightAt(x, z), moving: f.speed > 0.05, roll: drawn.lean.roll, pitch: drawn.lean.pitch};
        },
        clips: () => {
            const f = frameAt();
            return orderDrawn(f.wire, slug, f.t * 1000).clips;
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
