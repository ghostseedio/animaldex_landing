/**
 * TELEPORT-WATCH (owner 2026-11-30: "we need to accurately depict animal positions and ensure they don't teleport,
 * change, move weirdly in view"): the measurement before the fix. Development only (`?teleports=1` shows its panel;
 * `__arkDebug.teleports()` reads it anywhere in development).
 *
 * 1. **Jumps on screen.** Each frame, every animal drawn on screen both this frame and the last: how far its drawn
 *    middle moved. Faster than its kind can go (`abilitiesOf`'s fastest pace × 1.5, at least 3 m/s, plus 3 cm) is a
 *    jump, counted under its likeliest cause, read from what changed with it that frame:
 *    relayout (homes laid out again), snapshot (a new roster read), warm (its first step after waiting), act (an act
 *    began or ended: a hunt, a meal, a birth), recipe (a recipe act began or ended), steered, visitor, held,
 *    air (took off or landed), trip (a new trip began), unknown.
 * 2. **Two windows, one world.** Every 2 s a window posts where its on-screen animals are at its world time
 *    (BroadcastChannel, same browser); another window compares with where it drew the same animals at that world time
 *    (its own history, interpolated): the gap's median, 95th percentile and largest, and the worst animals. Open
 *    `/ark?teleports=1` in two windows side by side, looking at the same place.
 *
 * Costs nothing in production: the scene makes it only in development.
 */

export const TELEPORT_CAUSES = ["relayout", "snapshot", "warm", "act", "recipe", "steered", "visitor", "held", "air", "trip", "lod", "collide", "select", "unknown"] as const;
export type TeleportCause = (typeof TELEPORT_CAUSES)[number];

/** What the scene knows about one drawn animal this frame. */
export type TeleportSeen = {
    id: string;
    slug: string;
    x: number;
    y: number;
    z: number;
    /** On screen this frame (in the view, drawn as a model or its stand-in). */
    onScreen: boolean;
    /** Its fastest pace (m/s), its kind's. */
    fastest: number;
    act: unknown;
    recipe: unknown;
    steered: boolean;
    visitor: boolean;
    held: boolean;
    aloft: boolean;
    trip: unknown;
    warm: boolean;
    /** Its detail level (near, far, token…): a change swaps how it is posed (collisions, the far model's steps). */
    level?: string;
    /** How far the collisions push it off its schedule now (m). */
    pushed?: number;
    /** The animal selected now (a click), or null. */
    selected?: string | null;
    /** CROWD (the glitch log, `glitchLog(true)`): what it is drawn doing this frame, for the offline count. */
    glitch?: GlitchSeen;
};

/** CROWD: one drawn animal's frame for the glitch log (development only). */
export type GlitchSeen = {
    /** Its drawn heading (forward is sin/cos of it). */
    yaw: number;
    /** Metres from the camera. */
    distance: number;
    /** The rig's clip playing and its weight (none: null / 0). */
    clip: string | null;
    rigWeight: number;
    /** Its rig state's weight whether or not this frame draws its rig. */
    rigHeld: number;
    /** LOCATION: the seat's offset drawn this frame (m) and half the level's drawn height (its middle over its base). */
    seatX?: number;
    seatY?: number;
    seatZ?: number;
    half?: number;
    /** The rig plays its walk backwards (`stepReverses`). */
    reverse: boolean;
    /** The cheap no-rig gait is stepping (`gaitMoving`). */
    gait: boolean;
    /** The pose path this frame (`posePath`: full, kept, follow, warm-wait, trip-hold). */
    path: string | null;
    /** The collisions' drawn push and keepApart's (m). */
    pushX: number;
    pushZ: number;
    apartX: number;
    apartZ: number;
    /** Its schedule's pose says it is moving. */
    moving: boolean;
    /** Was given a rig slot this frame (`rigOn`), and its rig fading out. */
    rigOn: boolean;
    /** The reactive layer's action and its offset (m); the rig wander's offset (m) and whether it is walking. */
    react: string | null;
    reactX: number;
    reactZ: number;
    wanderX: number;
    wanderZ: number;
    wandering: boolean;
    /** Its act's state (and role, partner), heading and speed. */
    actState: string | null;
    actYaw: number | null;
    actSpeed: number | null;
    /** In or on the water (a swimmer has no feet to step). */
    water: boolean;
};

export type TeleportIncident = {at: number; id: string; slug: string; distance: number; speed: number; limit: number; cause: TeleportCause; dy?: number; level?: string; was?: string; aloft?: boolean; pushed?: number};

type Track = {x: number; y: number; z: number; seenAt: number; onScreen: boolean; act: unknown; recipe: unknown; steered: boolean; visitor: boolean; held: boolean; aloft: boolean; trip: unknown; warm: boolean; level?: string; pushed?: number; history: Float64Array; head: number; filled: number};

/** Positions kept per animal for the two-window check: 4 numbers (world ms, x, y, z) × HISTORY frames. */
const HISTORY = 240;
const SYNC_EVERY_MS = 2000;
const SYNC_MOST = 300;

export class TeleportWatch {
    private readonly tracks = new Map<string, Track>();
    private readonly counts = Object.fromEntries(TELEPORT_CAUSES.map((c) => [c, 0])) as Record<TeleportCause, number>;
    private readonly recent: TeleportIncident[] = [];
    private frameMarks = new Set<TeleportCause>();
    private nowS = 0;
    private worldMs = 0;
    private frames = 0;
    private observed = 0;
    private startedAt = 0;
    private readonly channel: BroadcastChannel | null;
    private readonly self = Math.random().toString(36).slice(2, 8);
    private lastSync = 0;
    private gaps: number[] = [];
    private worst: Array<{id: string; slug: string; gap: number}> = [];
    private compared = 0;
    private panel: HTMLDivElement | null = null;
    private panelAt = 0;
    private selectedWas: string | null = null;
    private selectChangedAt = -1;
    /** CROWD: the raw glitch log (one row per drawn animal per frame, `glitchLog(true)`), drained by `glitchRows()`. */
    private glitchOn = false;
    private glitchRowsNow: Array<Array<number | string | null>> = [];
    private readonly glitchIds = new WeakMap<object, number>();
    private glitchNext = 1;

    constructor(showPanel: boolean) {
        this.channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("ark-teleport-watch");
        if (this.channel) this.channel.onmessage = (event) => this.compare(event.data);
        if (showPanel && typeof document !== "undefined") {
            const panel = document.createElement("div");
            panel.style.cssText = "position:fixed;left:8px;top:72px;z-index:2147483647;max-width:340px;padding:8px 10px;border-radius:8px;background:rgba(0,0,0,0.78);color:#e8f5e0;font:11px/1.45 ui-monospace,Menlo,monospace;white-space:pre;pointer-events:none";
            document.body.appendChild(panel);
            this.panel = panel;
        }
    }

    /** Before the frame's animals: the scene's clock (s), the world's (ms). */
    beginFrame(nowS: number, worldMs: number) {
        if (!this.startedAt) this.startedAt = nowS;
        this.nowS = nowS;
        this.worldMs = worldMs;
        this.frames++;
    }

    /** Something this frame that moves many at once (a re-layout, a new roster). */
    mark(cause: TeleportCause) {
        this.frameMarks.add(cause);
    }

    /** CROWD: an object's number for the log (a trip, an act), so a new one shows as a new number. */
    private refOf(value: unknown): number {
        if (!value || typeof value !== "object") return 0;
        let n = this.glitchIds.get(value);
        if (!n) this.glitchIds.set(value, (n = this.glitchNext++));
        return n;
    }

    glitchLog(on: boolean) {
        this.glitchOn = on;
        this.glitchRowsNow = [];
    }

    /** The rows since the last call: [t, id, slug, x, y, z, onScreen, level, yaw, distance, clip, rigWeight, reverse, gait, path, pushX, pushZ, apartX, apartZ, moving, rigOn, warm, trip, act, aloft, selected, marks, fastest, react, reactX, reactZ, wanderX, wanderZ, wandering, actState, actYaw, actSpeed, water, rigHeld, seatX, seatY, seatZ, half]. */
    glitchRows() {
        const rows = this.glitchRowsNow;
        this.glitchRowsNow = [];
        return rows;
    }

    observe(s: TeleportSeen) {
        this.observed++;
        const g = s.glitch;
        if (this.glitchOn && g && s.onScreen && g.distance < 80 && this.glitchRowsNow.length < 400_000) {
            const r = (v: number) => Math.round(v * 1000) / 1000;
            this.glitchRowsNow.push([r(this.nowS), s.id, s.slug, r(s.x), r(s.y), r(s.z), 1, s.level ?? null, r(g.yaw), r(g.distance), g.clip, r(g.rigWeight), g.reverse ? 1 : 0, g.gait ? 1 : 0, g.path, r(g.pushX), r(g.pushZ), r(g.apartX), r(g.apartZ), g.moving ? 1 : 0, g.rigOn ? 1 : 0, s.warm ? 1 : 0, this.refOf(s.trip), this.refOf(s.act), s.aloft ? 1 : 0, s.selected ?? null, Array.from(this.frameMarks).join(",") || null, r(s.fastest), g.react, r(g.reactX), r(g.reactZ), r(g.wanderX), r(g.wanderZ), g.wandering ? 1 : 0, g.actState, g.actYaw === null ? null : r(g.actYaw), g.actSpeed === null ? null : r(g.actSpeed), g.water ? 1 : 0, r(g.rigHeld), r(g.seatX ?? 0), r(g.seatY ?? 0), r(g.seatZ ?? 0), r(g.half ?? 0)]);
        }
        let t = this.tracks.get(s.id);
        if (!t) {
            t = {x: s.x, y: s.y, z: s.z, seenAt: this.nowS, onScreen: s.onScreen, act: s.act, recipe: s.recipe, steered: s.steered, visitor: s.visitor, held: s.held, aloft: s.aloft, trip: s.trip, warm: s.warm, history: new Float64Array(HISTORY * 4), head: 0, filled: 0};
            this.tracks.set(s.id, t);
        } else {
            const dt = this.nowS - t.seenAt;
            // (Both frames on screen and back to back: a tab in the background, or one not drawn for a while, is no jump.)
            if (s.onScreen && t.onScreen && dt > 0 && dt < 0.25) {
                const distance = Math.hypot(s.x - t.x, s.y - t.y, s.z - t.z);
                const limit = Math.max(s.fastest * 1.5, 3) * dt + 0.03;
                if (distance > limit) this.incident(s, t, distance, dt, limit);
            }
        }
        t.x = s.x;
        t.y = s.y;
        t.z = s.z;
        t.seenAt = this.nowS;
        t.onScreen = s.onScreen;
        t.act = s.act;
        t.recipe = s.recipe;
        t.steered = s.steered;
        t.visitor = s.visitor;
        t.held = s.held;
        t.aloft = s.aloft;
        t.trip = s.trip;
        t.warm = s.warm;
        t.level = s.level;
        t.pushed = s.pushed;
        if (s.selected !== this.selectedWas) this.selectChangedAt = this.nowS;
        this.selectedWas = s.selected ?? null;
        if (s.onScreen) {
            const i = t.head * 4;
            t.history[i] = this.worldMs;
            t.history[i + 1] = s.x;
            t.history[i + 2] = s.y;
            t.history[i + 3] = s.z;
            t.head = (t.head + 1) % HISTORY;
            t.filled = Math.min(t.filled + 1, HISTORY);
        }
    }

    /** After the frame's animals: the marks cleared, the two-window post, the panel. */
    endFrame() {
        this.frameMarks.clear();
        if (this.tracks.size > 4000) {
            this.tracks.forEach((t, id) => {
                if (this.nowS - t.seenAt > 30) this.tracks.delete(id);
            });
        }
        if (this.channel && this.worldMs - this.lastSync > SYNC_EVERY_MS) {
            this.lastSync = this.worldMs;
            const ps: Array<[string, string, number, number, number]> = [];
            this.tracks.forEach((t, id) => {
                if (ps.length < SYNC_MOST && t.onScreen && this.nowS - t.seenAt < 0.1) ps.push([id, "", t.x, t.y, t.z]);
            });
            this.channel.postMessage({from: this.self, worldMs: this.worldMs, ps});
        }
        if (this.panel && this.nowS - this.panelAt > 0.5) {
            this.panelAt = this.nowS;
            this.panel.textContent = this.text();
        }
    }

    private incident(s: TeleportSeen, t: Track, distance: number, dt: number, limit: number) {
        const cause = this.causeOf(s, t);
        this.counts[cause]++;
        this.recent.push({at: Math.round((this.nowS - this.startedAt) * 10) / 10, id: s.id, slug: s.slug, distance: Math.round(distance * 100) / 100, speed: Math.round((distance / dt) * 10) / 10, limit: Math.round(limit * 100) / 100, cause, dy: Math.round((s.y - t.y) * 100) / 100, level: s.level, was: t.level, aloft: s.aloft, pushed: s.pushed});
        if (this.recent.length > 60) this.recent.shift();
    }

    private causeOf(s: TeleportSeen, t: Track): TeleportCause {
        if (this.frameMarks.has("relayout")) return "relayout";
        if (this.frameMarks.has("snapshot")) return "snapshot";
        if (s.steered !== t.steered) return "steered";
        if (s.act !== t.act) return "act";
        if (s.recipe !== t.recipe) return "recipe";
        if (s.visitor !== t.visitor) return "visitor";
        if (s.held !== t.held) return "held";
        if (s.warm !== t.warm) return "warm";
        if (s.aloft !== t.aloft) return "air";
        if (s.trip !== t.trip) return "trip";
        if (s.level !== t.level) return "lod";
        if (Math.abs((s.pushed ?? 0) - (t.pushed ?? 0)) > 0.05) return "collide";
        if (this.nowS - this.selectChangedAt < 1.5) return "select";
        return "unknown";
    }

    /** Where this window drew an animal at a world time (ms), from its own history; null when it did not near then. */
    private drawnAt(id: string, worldMs: number): [number, number, number] | null {
        const t = this.tracks.get(id);
        if (!t || t.filled < 2) return null;
        let before = -1;
        let after = -1;
        for (let k = 0; k < t.filled; k++) {
            const i = ((t.head - 1 - k + HISTORY) % HISTORY) * 4;
            const at = t.history[i];
            if (at >= worldMs) after = i;
            else {
                before = i;
                break;
            }
        }
        if (before < 0 || after < 0) return null;
        const h = t.history;
        if (h[after] - h[before] > 250) return null;
        const u = (worldMs - h[before]) / Math.max(h[after] - h[before], 1e-6);
        return [h[before + 1] + (h[after + 1] - h[before + 1]) * u, h[before + 2] + (h[after + 2] - h[before + 2]) * u, h[before + 3] + (h[after + 3] - h[before + 3]) * u];
    }

    private compare(data: {from: string; worldMs: number; ps: Array<[string, string, number, number, number]>}) {
        if (!data || data.from === this.self) return;
        const gaps: number[] = [];
        const worst: Array<{id: string; slug: string; gap: number}> = [];
        for (const [id, , x, y, z] of data.ps) {
            const mine = this.drawnAt(id, data.worldMs);
            if (!mine) continue;
            const gap = Math.hypot(mine[0] - x, mine[1] - y, mine[2] - z);
            gaps.push(gap);
            worst.push({id, slug: "", gap: Math.round(gap * 100) / 100});
        }
        if (!gaps.length) return;
        this.compared++;
        this.gaps = gaps.sort((a, b) => a - b);
        this.worst = worst.sort((a, b) => b.gap - a.gap).slice(0, 8);
    }

    report() {
        const n = this.gaps.length;
        const pct = (p: number) => (n ? Math.round(this.gaps[Math.min(n - 1, Math.floor(p * n))] * 100) / 100 : null);
        const minutes = Math.max((this.nowS - this.startedAt) / 60, 1e-6);
        const total = TELEPORT_CAUSES.reduce((sum, c) => sum + this.counts[c], 0);
        return {
            minutes: Math.round(minutes * 10) / 10,
            frames: this.frames,
            animalFramesOnScreen: this.observed,
            jumps: total,
            jumpsPerMinute: Math.round((total / minutes) * 10) / 10,
            byCause: {...this.counts},
            recent: this.recent.slice(-20),
            twoWindows: {comparisons: this.compared, animals: n, medianGapM: pct(0.5), p95GapM: pct(0.95), largestGapM: n ? Math.round(this.gaps[n - 1] * 100) / 100 : null, worst: this.worst}
        };
    }

    reset() {
        for (const c of TELEPORT_CAUSES) this.counts[c] = 0;
        this.recent.length = 0;
        this.startedAt = this.nowS;
        this.frames = 0;
        this.observed = 0;
        this.gaps = [];
        this.worst = [];
        this.compared = 0;
    }

    private text(): string {
        const r = this.report();
        const causes = TELEPORT_CAUSES.filter((c) => r.byCause[c] > 0).map((c) => `  ${c.padEnd(9)} ${r.byCause[c]}`).join("\n") || "  (none yet)";
        const last = r.recent.slice(-4).map((i) => `  ${i.slug.slice(0, 18).padEnd(18)} ${String(i.distance).padStart(5)} m  ${i.cause}`).join("\n") || "  -";
        const w = r.twoWindows;
        const two = w.animals ? `  ${w.animals} animals  median ${w.medianGapM} m  p95 ${w.p95GapM} m  max ${w.largestGapM} m` : "  open /ark?teleports=1 in a 2nd window";
        return `TELEPORT WATCH  ${r.minutes} min\njumps on screen: ${r.jumps}  (${r.jumpsPerMinute}/min)\n${causes}\nlast:\n${last}\ntwo windows, same world time:\n${two}`;
    }

    dispose() {
        this.channel?.close();
        this.panel?.remove();
    }
}
