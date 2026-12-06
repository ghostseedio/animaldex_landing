/**
 * ROBLOX-SYNC: the Roblox feed's schedule worker (a worker thread of `feed.mts`). It holds the page's schedule for the
 * wild island's animals (`src/ark-feed/poses.ts`) and the town's (`src/ark-feed/town.ts`: zoo, pets, farm, the town's
 * wildlife; owner 12-06), one roster (the wild island's, then the town's), and works out every animal's row for each whole second AHEAD of the
 * clock, so a re-wire after the roster changes (a cold pass of every animal's trips: seconds to a minute) never leaves
 * the feed without a frame: the main thread serves from what is already worked out.
 *
 * Messages in:  {type: "roster", animals: ArkAnimal[], town?: ArkAnimal[]}   (each island's; the first one builds the worlds)
 *               {type: "horizon", seconds: number}       (how far ahead to keep; default 60)
 * Messages out: {type: "ready", rosterVersion, roster, buildMs, townOrigin?, townOpen?}
 *               {type: "frames", rosterVersion, frames: [{t, rows: string[]}]}   (rows by roster index; "" = none)
 *               {type: "error", message}
 */

import {parentPort, workerData} from "node:worker_threads";

// The town's layout is fixed when its modules load (`islands/town/layout.ts`): chosen here with the world, before any.
const chosen = (workerData as {world?: string} | null)?.world === "v2" ? "v2" : "v3";
(globalThis as {__ARK_WORLD__?: string}).__ARK_WORLD__ = chosen;
if (chosen === "v3") (globalThis as {__ARK_TOWN_LAYOUT__?: string}).__ARK_TOWN_LAYOUT__ = "v3";

import {loadFeedPoses, type FeedPose, type FeedPoses, type FeedRosterEntry, type FeedWorld} from "@/ark-feed/poses";
import {loadTownPoses, type TownPoses} from "@/ark-feed/town";
import {encodeRow, FEED_FLAG} from "@/ark-feed/codec";
import type {ArkAnimal} from "@/ark-scene/types";

const port = parentPort;
if (!port) throw new Error("feed-worker runs as a worker thread");

const world = ((workerData as {world?: string} | null)?.world === "v2" ? "v2" : "v3") as FeedWorld;
let horizon = 60;
let make: ((animals: ArkAnimal[]) => FeedPoses) | null = null;
let makeTown: ((animals: ArkAnimal[]) => Promise<TownPoses>) | null = null;
let feed: FeedPoses | null = null;
let town: TownPoses | null = null;
let roster: FeedRosterEntry[] = [];
let index = new Map<string, number>();
let version = 0;
let next = 0;
let pendingRoster: {animals: ArkAnimal[]; town: ArkAnimal[] | null} | null = null;
let busy = false;

async function rebuild(animals: ArkAnimal[], townAnimals: ArkAnimal[] | null): Promise<void> {
    const started = Date.now();
    if (!make) make = await loadFeedPoses(world);
    feed = make(animals);
    if (townAnimals) {
        if (!makeTown) makeTown = await loadTownPoses();
        town = await makeTown(townAnimals);
    } else town = null;
    roster = [...feed.roster.map((r) => ({...r, home: null})), ...(town?.roster ?? [])];
    index = new Map(roster.map((r, i) => [r.id, i]));
    version++;
    port!.postMessage({type: "ready", rosterVersion: version, roster, buildMs: Date.now() - started, ...(town ? {townOrigin: town.origin, townOpen: town.open} : {})});
    // (A new roster starts its frames from now: the old roster's frames ahead still serve until these catch up.)
    next = Math.floor(Date.now() / 1000);
}

function frameRows(t: number): string[] {
    const poses: FeedPose[] = feed!.poseAll(t);
    if (town) for (const p of town.poseAll(t)) poses.push(p);
    const rows: string[] = new Array(roster.length).fill("");
    for (const p of poses) {
        const i = index.get(p.id);
        if (i === undefined) continue;
        const flags = (p.moving ? FEED_FLAG.MOVING : 0) | (p.aloft ? FEED_FLAG.ALOFT : 0) | (p.asleep ? FEED_FLAG.ASLEEP : 0);
        rows[i] = encodeRow(i, {id: p.id, x: p.x, y: p.y, z: p.z, yaw: p.yaw, clip: p.beat, doing: p.doing, speed: p.speed, flags});
    }
    return rows;
}

async function pump(): Promise<void> {
    if (busy) return;
    busy = true;
    try {
        if (pendingRoster) {
            const next = pendingRoster;
            pendingRoster = null;
            await rebuild(next.animals, next.town);
        }
        if (!feed) return;
        const now = Math.floor(Date.now() / 1000);
        if (next < now) next = now;
        const frames: Array<{t: number; rows: string[]}> = [];
        const started = Date.now();
        // Work ahead in short bursts (at most ~250 ms of work a turn), posting as it goes, so a roster message is read soon.
        while (next <= now + horizon && Date.now() - started < 250) {
            frames.push({t: next, rows: frameRows(next)});
            next++;
            if (frames.length >= 5) {
                port!.postMessage({type: "frames", rosterVersion: version, frames: frames.splice(0)});
            }
        }
        if (frames.length) port!.postMessage({type: "frames", rosterVersion: version, frames});
    } catch (error) {
        port!.postMessage({type: "error", message: (error as Error).message?.slice(0, 300) ?? "error"});
    } finally {
        busy = false;
    }
}

port.on("message", (m: {type: string; animals?: ArkAnimal[]; town?: ArkAnimal[]; seconds?: number}) => {
    if (m.type === "roster" && Array.isArray(m.animals)) pendingRoster = {animals: m.animals, town: Array.isArray(m.town) ? m.town : null};
    if (m.type === "horizon" && typeof m.seconds === "number") horizon = Math.max(5, Math.min(300, m.seconds));
    void pump();
});
setInterval(() => void pump(), 200);
