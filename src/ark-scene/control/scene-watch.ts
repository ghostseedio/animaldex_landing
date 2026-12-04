/**
 * PC-FEEL (coordinator 70, launch blocker 12-04): other players' steered animals drawn live on every viewer's screen.
 *
 * ark-control already feeds watchers: a socket that says hello and asks for no control is one. Its area of interest
 * is its view (`aoi.ts`: a watcher's camera, 200 m), and it gets each controlled animal in that area at its tier's rate
 * (10 Hz on high and medium): pose, roll, mode, clip, speed (contract §6–7, `protocol.ts` SNAPSHOT). The page had that
 * feed (`net.ts` remotePose: interpolated behind the server and smoothed, `SmoothTrack`) but nothing drew it, so a
 * steered animal moved only on its own player's screen.
 *
 * Here: one watcher socket for the island the camera is over (moved with it), its view sent once a second, and each
 * controlled animal in it, other than the viewer's own, handed to the scene as a puppet (`setRemotePuppet`), drawn by
 * the same pose path as the viewer's own steered one: walking, running, swimming, flying, climbing, a jump's leap, a
 * strike's or a plunge's clip, a bat hanging under its branch (`bat-hang.ts`), a dolphin's leap (its height on the
 * wire). Gone from the feed (released, out of view), it is let go where it was and walks back to its own day.
 *
 * Loaded as its own chunk once the page's live-config read says the room is reachable and on. It sends nothing but
 * hello, view and ping: it never controls anything.
 */

import {abilitiesOf} from "@/ark-control/species";
import type {IslandId} from "@/ark-control/islands";
import type {Tier} from "@/ark-control/protocol";
import type {Drawn} from "@/ark-control/interp";
import {ControlNet, type NetOptions} from "@/ark-scene/control/net";
import {puppetAt} from "@/ark-scene/control/mover";
import {hangFromBranch, hangSeed, hangsWhereItLands, HangTurn} from "@/ark-scene/locomotion/bat-hang";
import type {ArkPuppet} from "@/ark-scene/types";

/** The parts of the scene the watcher uses. */
export type SceneForWatch = {
    setRemotePuppet: (id: string, puppet: ArkPuppet | null) => void;
    /** Where the camera looks (the world frame), the island it is over, and the town's origin (its island frame's). */
    watchView: () => {island: IslandId; x: number; z: number; townOrigin: {x: number; z: number} | null} | null;
    /** The viewer's own steered animal (drawn by its own session), or null. */
    controlling: () => string | null;
};

export type SceneWatchOptions = {url: string; tier: Tier; appVersion?: string; socket?: NetOptions["socket"]; visibility?: NetOptions["visibility"]; timers?: NetOptions["timers"]; now?: () => number};

export type SceneWatch = {stop: () => void; /** For tests and the probe: the ids drawn from the feed now. */ drawn: () => string[]};

/** The clips a remote's puppet plays as its act (a strike's lunge, a plunge, a shake): the gait clips are the scene's own. */
const ACT_CLIPS: ReadonlySet<string> = new Set(["strike", "plunge", "shake_off", "lie", "rest", "dig", "burrow", "emerge"]);

/** How often the view goes to the room, and the island is checked (ms). */
export const WATCH_VIEW_MS = 1000;

/** A remote's puppet pose from its drawn sample (its island's frame), in the world frame. */
export function remoteAt(d: Drawn, origin: {x: number; z: number}): NonNullable<ReturnType<ArkPuppet["at"]>> {
    const grounded = d.mode === "ground" || d.mode === "wade";
    return {...puppetAt({x: d.x + origin.x, y: d.y, z: d.z + origin.z, yaw: d.yaw, pitch: 0, roll: d.roll, mode: d.mode, moving: d.speed > 0.05, grounded, clip: d.clip}), aloft: d.mode === "air"};
}

export function startSceneWatch(scene: SceneForWatch, o: SceneWatchOptions): SceneWatch {
    let net: ControlNet | null = null;
    let island: IslandId | null = null;
    let origin = {x: 0, z: 0};
    let stopped = false;
    const drawn = new Map<string, {slug: string; pose: Drawn | null; turn: HangTurn; seed: number; hangs: boolean}>();

    const letGo = (id: string) => {
        drawn.delete(id);
        scene.setRemotePuppet(id, null);
    };
    const open = (next: IslandId) => {
        net?.dispose();
        for (const id of Array.from(drawn.keys())) letGo(id);
        island = next;
        net = new ControlNet({url: o.url, island: next, tier: o.tier, client: "web", appVersion: o.appVersion, socket: o.socket, visibility: o.visibility ?? (typeof document === "undefined" ? null : document), timers: o.timers, now: o.now});
    };
    const viewTick = () => {
        const v = scene.watchView();
        if (!v) return;
        origin = v.island === "town" && v.townOrigin ? v.townOrigin : {x: 0, z: 0};
        if (v.island !== island) open(v.island);
        net?.setView(v.x - origin.x, v.z - origin.z);
    };
    const step = () => {
        if (!net) return;
        const own = scene.controlling();
        const seen = new Set<string>();
        net.controlled().forEach((who, id) => {
            if (id === own) return;
            const pose = net!.remotePose(id);
            if (!pose) return;
            seen.add(id);
            let rec = drawn.get(id);
            if (!rec) {
                rec = {slug: who.slug, pose, turn: new HangTurn(), seed: hangSeed(id), hangs: hangsWhereItLands(who.slug, abilitiesOf(who.slug).canFly)};
                drawn.set(id, rec);
                const r = rec;
                const length = Math.max(abilitiesOf(who.slug).D, 0.03);
                scene.setRemotePuppet(id, {
                    id,
                    live: true,
                    at: () => {
                        if (!r.pose) return null;
                        const at = remoteAt(r.pose, origin);
                        if (!r.hangs) return at;
                        const nowS = performance.now() / 1000;
                        return hangFromBranch(at, r.turn.step(r.pose.mode === "climb" && r.pose.clip === "hang", nowS), length, nowS, r.seed);
                    },
                    clips: () => (r.pose && ACT_CLIPS.has(r.pose.clip) ? [r.pose.clip] : null)
                });
            }
            rec.pose = pose;
        });
        for (const id of Array.from(drawn.keys())) if (!seen.has(id)) letGo(id);
    };

    viewTick();
    const viewTimer = setInterval(viewTick, WATCH_VIEW_MS);
    let raf = 0;
    const frame = () => {
        if (stopped) return;
        step();
        raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return {
        stop: () => {
            if (stopped) return;
            stopped = true;
            clearInterval(viewTimer);
            cancelAnimationFrame(raf);
            for (const id of Array.from(drawn.keys())) letGo(id);
            net?.dispose();
            net = null;
        },
        drawn: () => Array.from(drawn.keys())
    };
}
