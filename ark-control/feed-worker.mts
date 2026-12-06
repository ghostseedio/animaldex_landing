/**
 * ROBLOX-SYNC: the Roblox feed's schedule worker (a worker thread of `feed.mts`). It holds the page's schedule for the
 * wild island's animals (`src/ark-feed/poses.ts`) and works out every animal's row for each whole second AHEAD of the
 * clock, so a re-wire after the roster changes (a cold pass of every animal's trips: seconds to a minute) never leaves
 * the feed without a frame: the main thread serves from what is already worked out.
 *
 * Messages in:  {type: "roster", animals: ArkAnimal[]}   (the wild island's; the first one builds the world)
 *               {type: "horizon", seconds: number}       (how far ahead to keep; default 60)
 * Messages out: {type: "ready", rosterVersion, roster, buildMs}
 *               {type: "frames", rosterVersion, frames: [{t, rows: string[]}]}   (rows by roster index; "" = none)
 *               {type: "error", message}
 */

import {parentPort, workerData} from "node:worker_threads";
import {loadFeedPoses, type FeedPoses, type FeedWorld} from "@/ark-feed/poses";
import {encodeRow, FEED_FLAG} from "@/ark-feed/codec";
import type {ArkAnimal} from "@/ark-scene/types";

const port = parentPort;
if (!port) throw new Error("feed-worker runs as a worker thread");

const world = ((workerData as {world?: string} | null)?.world === "v2" ? "v2" : "v3") as FeedWorld;
let horizon = 60;
let make: ((animals: ArkAnimal[]) => FeedPoses) | null = null;
let feed: FeedPoses | null = null;
let version = 0;
let next = 0;
let pendingRoster: ArkAnimal[] | null = null;
let busy = false;

async function rebuild(animals: ArkAnimal[]): Promise<void> {
    if (!make) make = await loadFeedPoses(world);
    feed = make(animals);
    version++;
    port!.postMessage({type: "ready", rosterVersion: version, roster: feed.roster, buildMs: feed.buildMs});
    // (A new roster starts its frames from now: the old roster's frames ahead still serve until these catch up.)
    next = Math.floor(Date.now() / 1000);
}

function frameRows(t: number): string[] {
    const poses = feed!.poseAll(t);
    const index = new Map(feed!.roster.map((r, i) => [r.id, i]));
    const rows: string[] = new Array(feed!.roster.length).fill("");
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
            const animals = pendingRoster;
            pendingRoster = null;
            await rebuild(animals);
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

port.on("message", (m: {type: string; animals?: ArkAnimal[]; seconds?: number}) => {
    if (m.type === "roster" && Array.isArray(m.animals)) pendingRoster = m.animals;
    if (m.type === "horizon" && typeof m.seconds === "number") horizon = Math.max(5, Math.min(300, m.seconds));
    void pump();
});
setInterval(() => void pump(), 200);
