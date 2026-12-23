/**
 * First Story stage 1, Ark Lite: what one animal is doing under its order, read from the room that acts it (the same
 * frames the 3D Ark's watcher reads, `control/scene-watch.ts`), for Lite's small stage (`arrival-stage.ts`). Lite has no
 * world, so where it goes is not drawn: its act's clips, its legs going while it moves or turns, its turn and its rise.
 */

import {orderClipsAt, orderLeanAt, type OrderLean} from "@/ark-control/order-plans";
import {isIslandId, type IslandId} from "@/ark-control/islands";
import {ControlNet, type NetOptions} from "@/ark-scene/control/net";
import {arkNowMs} from "@/ark-scene/shared-clock";

export type LiteActNow = {
    /** The order's id and how long its beat has run (s). */
    id: string;
    age: number;
    /** Its beat's clips, best first; null: its own gait says it (a walk, a turn). */
    clips: readonly string[] | null;
    /** Moving or turning: the gait its legs go at. */
    gait: "walk" | "run" | null;
    /** Turned since the order began (rad) and how high over where it began (m). */
    turn: number;
    up: number;
    lean: OrderLean;
};

/** Faster than this it runs (its own lengths a second); slower than the other it stands (m/s, rad/s). */
const RUN_LENGTHS = 1.6;
const STILL_M_S = 0.08;
const STILL_RAD_S = 0.35;

export type LiteOrderPose = {x: number; y: number; z: number; yaw: number; speed: number};

/** One order's frames, followed: how it has turned and risen since it began, and whether its legs go. Pure but for its memory. */
export function liteOrderTrack(slug: string, length: number) {
    let first: {id: string; y: number} | null = null;
    let before: {yaw: number; at: number} | null = null;
    let turn = 0;
    let spun = 0;
    return (order: {id: string; beat: Parameters<typeof orderClipsAt>[0]["beat"]; act: string; at: number; s?: number; n?: number; a?: string}, pose: LiteOrderPose, now: number): LiteActNow => {
        if (first?.id !== order.id) {
            first = {id: order.id, y: pose.y};
            before = null;
            turn = 0;
            spun = 0;
        }
        if (before) {
            const d = Math.atan2(Math.sin(pose.yaw - before.yaw), Math.cos(pose.yaw - before.yaw));
            const dt = (now - before.at) / 1000;
            turn += d;
            if (dt > 0) spun += (Math.abs(d) / dt - spun) * Math.min(dt * 8, 1);
        }
        before = {yaw: pose.yaw, at: now};
        const age = Math.max((now - order.at) / 1000, 0);
        const gait = pose.speed > RUN_LENGTHS * length && pose.speed > STILL_M_S ? "run" : pose.speed > STILL_M_S || spun > STILL_RAD_S ? "walk" : null;
        return {id: order.id, age, clips: orderClipsAt(order, slug, age), gait, turn, up: pose.y - first.y, lean: orderLeanAt(order, age)};
    };
}

export type LiteOrderWatch = {now: () => LiteActNow | null; stop: () => void};

export function startLiteOrder(o: {url: string; island: string | null | undefined; animalId: string; slug: string; length: number; socket?: NetOptions["socket"]; timers?: NetOptions["timers"]; now?: () => number}): LiteOrderWatch {
    const island: IslandId = isIslandId(o.island) ? o.island : "wild";
    const net = new ControlNet({url: o.url, island, tier: "low", client: "web", visibility: typeof document === "undefined" ? null : document, socket: o.socket, timers: o.timers, now: o.now});
    // (The whole island: Lite has no camera. Said again, as a socket made anew has forgotten it.)
    const view = () => net.setView(0, 0, 1000);
    const every = setInterval(view, 1000);
    const track = liteOrderTrack(o.slug, o.length);
    return {
        now: () => {
            const who = net.controlled().get(o.animalId);
            const pose = who?.order ? net.remotePose(o.animalId) : null;
            return who?.order && pose ? track(who.order, pose, arkNowMs()) : null;
        },
        stop: () => {
            clearInterval(every);
            net.dispose();
        }
    };
}
