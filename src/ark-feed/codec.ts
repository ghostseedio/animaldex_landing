/**
 * ROBLOX-SYNC: the Roblox feed's wire format (`GET /live/v1/feed`, docs/ark/roblox-feed.md). JSON, because a Roblox game
 * server reads HTTP bodies with `HttpService:JSONDecode`; compact, because every Roblox server polls it once a second.
 *
 *   {"v":1, "t":<epoch s, 2 decimals>, "w":"v3", "r":<roster version>, "k":0|1, "full":0|1,
 *    "a":[[i, x, y, z, yaw, clip, doing, speed, flags], ...],      rows that changed since `since` (all when full)
 *    "gone":[i, ...],                                               delta only: rows no longer in the frame
 *    "roster":{"v":n, "id":[...], "slug":[...], "name":[...], "zone":[...], "sex":[...], "home":[...], "age":[...],
 *              "clock":[t0, daySeconds]}   only when the asked one differs; home: "" wild island, else the town's
 *             "zoo:<enclosure id>" | "pet" | "farm" | "town"; age: [born Ark day, grow days, birth scale] for an animal
 *             born aboard, null for one that came aboard grown (`ark-feed/age.ts`); clock: the voyage's Ark day 0 in
 *             epoch seconds and an Ark day's length, so ageDays = (t - t0) / daySeconds - born at any frame's `t` }
 *
 * - `i` is the animal's index in the roster (the roster's arrays are parallel); a new roster version renumbers.
 * - x, y, z: decimetres in the web island frame (x east, y up, z south, island centre at 0); yaw: centiradians, 0 = +z.
 * - clip: index into `FEED_CLIPS` (the schedule's beats and the steered clips, one list); doing: index into `FEED_DOINGS`.
 * - speed: dm/s. flags: `FEED_FLAG` bits.
 * - `k`: whether the external kill path is on (the engine's switch as the feed last read it); 0 means caught Ark animals escape.
 *
 * Pure: no Node, no DOM. The Roblox side's copy of the lists is src/shared/Sync/Protocol.luau (animaldex-roblox); the
 * test in src/lib/ark-feed-codec.test.ts pins them.
 */

export const FEED_VERSION = 1;

/** The schedule's beats first (`ArkBeat`), then ark-control's steered clips (`CLIPS`) not already in it. Append only. */
export const FEED_CLIPS = [
    "walk", "run", "fly", "glide", "swim", "enter_water", "exit_water", "climb", "pause", "shake",
    "bite", "chew", "step", "scan", "peck", "drink", "preen", "rest", "sleep", "play",
    "stalk", "idle", "sprint", "paddle", "dive", "surface", "takeoff", "flap", "soar", "hover",
    "bank_l", "bank_r", "land", "perch", "leap", "hang", "burrow", "emerge", "slither", "hop",
    "shake_off", "lie", "strike", "plunge"
] as const;
export type FeedClip = (typeof FEED_CLIPS)[number];

/** `ArkDoing`, plus "steered" for an animal a person is steering now. Append only. */
export const FEED_DOINGS = [
    "sleep", "to_roost", "watch", "rest", "wander", "forage", "graze", "browse", "drink", "perch",
    "fly", "soar", "swim", "breathe", "dive", "bask", "burrow", "climb", "groom", "hide",
    "visit_flowers", "circle_light", "crawl", "stalk", "play", "idle", "steered"
] as const;

export const FEED_FLAG = {MOVING: 1, ALOFT: 2, ASLEEP: 4, STEERED: 8} as const;

export type FeedRow = {
    id: string;
    x: number;
    y: number;
    z: number;
    yaw: number;
    clip: string;
    doing: string;
    speed: number;
    flags: number;
};

/** `home`: "" on the wild island; a town animal's "zoo:<enclosure id>" | "pet" | "farm" | "town" (protected on Roblox). */
export type FeedRoster = {v: number; id: string[]; slug: string[]; name: string[]; zone: string[]; sex: (string | null)[]; home: string[]; age: ([number, number, number] | null)[]; clock: [number, number] | null};

const clipIndex = new Map<string, number>(FEED_CLIPS.map((c, i) => [c, i]));
const doingIndex = new Map<string, number>(FEED_DOINGS.map((d, i) => [d, i]));

export function clipOf(name: string | null | undefined): number {
    return clipIndex.get(name ?? "") ?? clipIndex.get("idle")!;
}

export function doingOf(name: string | null | undefined): number {
    return doingIndex.get(name ?? "") ?? doingIndex.get("idle")!;
}

const PI2 = Math.PI * 2;
/** Yaw folded into (-π, π]. */
export function foldYaw(yaw: number): number {
    if (!Number.isFinite(yaw)) return 0;
    let y = yaw % PI2;
    if (y > Math.PI) y -= PI2;
    if (y <= -Math.PI) y += PI2;
    return y;
}

/** One row as sent, after its roster index. Numbers are whole (dm, crad, dm/s), so a row's text is its identity. */
export function encodeRow(i: number, r: FeedRow): string {
    const q = (v: number) => (Number.isFinite(v) ? Math.round(v * 10) : 0);
    return `[${i},${q(r.x)},${q(r.y)},${q(r.z)},${Math.round(foldYaw(r.yaw) * 100)},${clipOf(r.clip)},${doingOf(r.doing)},${Math.min(q(r.speed), 9999)},${r.flags | 0}]`;
}

export type FeedFrame = {
    /** Epoch seconds the poses are for. */
    t: number;
    /** Roster index → encoded row. */
    rows: Map<number, string>;
};

/** `island`: the rows of one island only (`?island=`), said in the body as `"i"`; absent: every island. */
export type FrameHeader = {world: string; roster: number; kills: boolean; island?: "wild" | "town"};

/**
 * The body for one request: the whole frame (`since` absent, unknown or too old) or the rows changed since the frame at
 * `since` with the indices gone from it. The roster rides along only when `rosterAsked` is not the current one.
 */
export function feedBody(head: FrameHeader, now: FeedFrame, since: FeedFrame | null, roster: FeedRoster | null, rosterAsked: number | null): string {
    const parts: string[] = [`"v":${FEED_VERSION}`, `"t":${now.t.toFixed(2)}`, `"w":${JSON.stringify(head.world)}`, `"r":${head.roster}`, `"k":${head.kills ? 1 : 0}`];
    if (head.island) parts.push(`"i":${JSON.stringify(head.island)}`);
    // A roster change renumbers: a delta across it would mean nothing.
    const full = !since || rosterAsked !== head.roster;
    parts.push(`"full":${full ? 1 : 0}`);
    const rows: string[] = [];
    if (full) {
        now.rows.forEach((row) => rows.push(row));
    } else {
        now.rows.forEach((row, i) => {
            if (since!.rows.get(i) !== row) rows.push(row);
        });
        const gone: number[] = [];
        since!.rows.forEach((_row, i) => {
            if (!now.rows.has(i)) gone.push(i);
        });
        parts.push(`"gone":[${gone.join(",")}]`);
    }
    parts.push(`"a":[${rows.join(",")}]`);
    if (roster && rosterAsked !== head.roster) parts.push(`"roster":${JSON.stringify(roster)}`);
    return `{${parts.join(",")}}`;
}

/** Rows that moved less than this (dm) and turned less than this (crad) keep their last sent text (fewer delta rows). */
export const STILL_DM = 2;
export const STILL_CRAD = 3;

/**
 * The row to put in the new frame: the previous frame's text when the animal is still (same clip, doing and flags, and
 * moved and turned less than the thresholds), else the new text. Keeps a resting animal's jitter out of the deltas.
 */
export function steadyRow(prev: string | undefined, next: string): string {
    if (!prev) return next;
    const a = prev.slice(1, -1).split(",").map(Number);
    const b = next.slice(1, -1).split(",").map(Number);
    if (a[5] !== b[5] || a[6] !== b[6] || a[8] !== b[8]) return next;
    if (Math.abs(a[1] - b[1]) > STILL_DM || Math.abs(a[2] - b[2]) > STILL_DM || Math.abs(a[3] - b[3]) > STILL_DM) return next;
    let dy = Math.abs(a[4] - b[4]);
    if (dy > 314) dy = 628 - dy;
    if (dy > STILL_CRAD) return next;
    if ((b[7] === 0) !== (a[7] === 0)) return next;
    return prev;
}
