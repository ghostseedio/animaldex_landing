/**
 * The Ark's shared clock for everything that moves on its own (water, wind, caustics, foliage sway, sea life,
 * particles): epoch seconds, the same for every viewer, so two people see the same wave and the same sway, and an
 * animal on a leaf (`attachPointAt`) sways the same on every screen. (Before: seconds since the page opened, a
 * different phase for every viewer.) docs/ark/graphics-interface.md, "The shared clock".
 *
 * Shaders cannot take epoch seconds as they are (float32: 1.7e9 s leaves no fraction), so the shader time
 * (`ARK_TIME.value`) is epoch seconds from an origin that is a whole number of `ARK_TIME_PERIOD`s (600 s):
 *
 * - every term that makes whole cycles in 600 s (`arkWholeCycles`) has the same phase for every viewer, whenever
 *   they opened the page;
 * - the number never wraps while anyone is looking (no seam): it starts under 600 and grows with the visit, as the
 *   old per-page clock did; it is brought back down (`rebase`) only at a moment nobody sees, the scene being hidden
 *   or paused, once it has passed an hour (float precision in the noise hashes).
 *
 * Terms that are not periodic in 600 s (a noise pattern scrolled by the wind) still move smoothly, but their offset
 * differs by whole windows between viewers who opened in different windows; graphics-interface.md lists them.
 */

/** The window every shared periodic motion makes whole cycles in (s). The reef lane's sea clock uses the same. */
export const ARK_TIME_PERIOD = 600;
/** Past this (s), the shader time is brought back down at the next unseen moment. */
export const ARK_TIME_REBASE_AFTER = 3600;
/** The animals' own idle clock (`ARK_CLOCK`, animal-material.ts) wraps at this (s). */
export const ARK_CLOCK_PERIOD = 3600;

let pinned: {epoch: number; at: number} | null = null;

function monotonicMs(): number {
    return typeof performance !== "undefined" ? performance.now() : Date.now();
}

// MARK: The server's time (LOCATION lane, 2026-12-01)
//
// Every viewer must draw every animal at the same moment, so "now" is the server's time, not the device's: a phone
// whose clock is 3 s off would otherwise draw the whole world 3 s ahead (every walker 3 s further along its path), and
// the OS correcting that clock would jump the world. The device's offset from the server is measured (`arkSyncClock`:
// a few round trips to `/api/ark/now`, the quickest kept, as NTP does) and every later correction is slewed: the shared
// clock runs at most `ARK_CLOCK_SLEW` fast or slow until it is in, so the world never steps while anyone looks. Only
// before the scene is first shown, or while the page is hidden, does a correction land at once (nobody sees it).
// The device side runs on the monotonic clock from one anchor, so an OS clock change mid-visit moves nothing either.

/** A correction is slewed at this fraction of real time (10%: a 3 s correction takes 30 s, and nothing races). */
export const ARK_CLOCK_SLEW = 0.1;
/** A correction this large (ms) is no drift but a broken clock (a laptop woken from sleep): it lands at once. */
export const ARK_CLOCK_STEP_OVER_MS = 15_000;
/** Corrections under this (ms) are the measurement's own noise: ignored. */
export const ARK_CLOCK_DEADBAND_MS = 12;

/**
 * The device's offset from the server, slewed. Pure apart from the two clocks it is given (tests pass their own).
 * `nowMs()` = the device's monotonic epoch ms + the offset at that moment.
 */
export class ArkServerClock {
    private anchor: {date: number; mono: number} | null = null;
    private slew: {from: number; to: number; at: number} = {from: 0, to: 0, at: 0};
    private shown = false;
    private measured = false;

    constructor(
        private readonly deviceDate: () => number = () => Date.now(),
        private readonly mono: () => number = monotonicMs,
        private readonly hidden: () => boolean = () => typeof document !== "undefined" && document.hidden
    ) {}

    /** The device's epoch ms, on the monotonic clock from its first reading (an OS clock change moves nothing). */
    deviceMs(mono = this.mono()): number {
        this.anchor ??= {date: this.deviceDate(), mono};
        return this.anchor.date + (mono - this.anchor.mono);
    }

    /** The offset (server − device, ms) applied at this monotonic moment: moving toward the last measure at the slew rate. */
    offsetAt(mono = this.mono()): number {
        const {from, to, at} = this.slew;
        if (from === to) return to;
        const moved = Math.max(0, mono - at) * ARK_CLOCK_SLEW;
        const gap = to - from;
        return Math.abs(gap) <= moved ? to : from + Math.sign(gap) * moved;
    }

    /** The server's epoch ms now. */
    nowMs(): number {
        const mono = this.mono();
        return this.deviceMs(mono) + this.offsetAt(mono);
    }

    /** The world has been drawn to someone: from now on a correction is slewed (unless the page is hidden). */
    markShown(): void {
        this.shown = true;
    }

    /** True once a measure came in. */
    synced(): boolean {
        return this.measured;
    }

    /**
     * A new measure of the offset (server − device, ms). The first lands at once (the page has had no truer clock; the
     * scene measures on open, long before its animals are in); later ones land at once only while nobody sees, else slew.
     */
    setOffset(offset: number): "step" | "slew" | "same" {
        if (!Number.isFinite(offset)) return "same";
        const mono = this.mono();
        const current = this.offsetAt(mono);
        const first = !this.measured;
        this.measured = true;
        if (!first && Math.abs(offset - this.slew.to) < ARK_CLOCK_DEADBAND_MS) return "same";
        if (first || !this.shown || this.hidden() || Math.abs(offset - current) > ARK_CLOCK_STEP_OVER_MS) {
            this.slew = {from: offset, to: offset, at: mono};
            return "step";
        }
        this.slew = {from: current, to: offset, at: mono};
        return "slew";
    }

    /** The debug view: the applied offset, the target, and how long the slew has left (s). */
    state(): {offset: number; target: number; slewLeft: number; synced: boolean; shown: boolean} {
        const offset = this.offsetAt();
        return {offset, target: this.slew.to, slewLeft: Math.abs(this.slew.to - offset) / ARK_CLOCK_SLEW / 1000, synced: this.measured, shown: this.shown};
    }
}

/**
 * One round trip's measure (NTP's): the server's time against the midpoint of the device's send and receive.
 * Of several, the quickest round trip is the truest (its midpoint guess is the tightest).
 */
export function arkClockOffsetOf(samples: Array<{sent: number; received: number; server: number}>): {offset: number; rtt: number} | null {
    let best: {offset: number; rtt: number} | null = null;
    for (const s of samples) {
        if (!Number.isFinite(s.server) || !(s.received >= s.sent)) continue;
        const rtt = s.received - s.sent;
        if (!best || rtt < best.rtt) best = {offset: s.server - (s.sent + s.received) / 2, rtt};
    }
    return best;
}

/** The page's server clock (one per page: every scene and layer on it shares it). */
export const arkServerClock = new ArkServerClock();

let syncing: Promise<void> | null = null;

/**
 * Measure the offset now: `samples` round trips to the server's time, the quickest kept. Safe to call often (one at a
 * time); a failure leaves the clock as it was (the device's own, or the last measure, slewing on).
 */
export function arkSyncClock(options: {url?: string; samples?: number; fetch?: typeof fetch; clock?: ArkServerClock} = {}): Promise<void> {
    if (syncing) return syncing;
    const clock = options.clock ?? arkServerClock;
    const get = options.fetch ?? (typeof fetch !== "undefined" ? fetch.bind(globalThis) : null);
    if (!get) return Promise.resolve();
    const run = async () => {
        const samples: Array<{sent: number; received: number; server: number}> = [];
        for (let i = 0; i < (options.samples ?? 5); i++) {
            try {
                const sent = clock.deviceMs();
                const response = await get(`${options.url ?? "/api/ark/now"}?n=${i}`, {cache: "no-store"});
                const body = (await response.json()) as {now?: unknown};
                const received = clock.deviceMs();
                if (response.ok && typeof body.now === "number") samples.push({sent, received, server: body.now});
            } catch {
                // (Offline, or the route missing: keep what we have.)
            }
        }
        const best = arkClockOffsetOf(samples);
        if (best) clock.setOffset(best.offset);
    };
    syncing = run().finally(() => {
        syncing = null;
    });
    return syncing;
}

/** The shared world's time now (ms since 1970): the server's, slewed; or the pinned clock's. */
export function arkNowMs(): number {
    return pinned ? pinned.epoch * 1000 + (monotonicMs() - pinned.at) : arkServerClock.nowMs();
}

/** Epoch seconds now: the same for every viewer (or, pinned, running on from the pin). */
export function arkEpochSeconds(): number {
    return arkNowMs() / 1000;
}

/**
 * Run the shared clock from this epoch second, or (null) the real clock again: golden shots, recordings, and a recorded
 * event replayed at its own time (`replay/README.md`): the scene's world clock (schedules, the live layers, the light)
 * follows the pin too.
 */
export function pinArkClock(epochSeconds: number | null): void {
    pinned = epochSeconds === null || !Number.isFinite(epochSeconds) ? null : {epoch: epochSeconds, at: monotonicMs()};
}

/** The pinned clock's time now (ms since 1970), or null on the real clock: the scene's world clock follows a pin (a replay at an event's own time). */
export function arkPinnedMs(): number | null {
    return pinned ? pinned.epoch * 1000 + (monotonicMs() - pinned.at) : null;
}

/** The nearest angular frequency (rad/s) that makes a whole number of cycles in the window: the same phase for everyone. */
export function arkWholeCycles(angular: number, period = ARK_TIME_PERIOD): number {
    const step = (2 * Math.PI) / period;
    return Math.round(angular / step) * step;
}

/** A per-second rate (a `fract(t * rate)` loop) rounded to whole loops in the window. */
export function arkWholeLoops(rate: number, period = ARK_TIME_PERIOD): number {
    return Math.round(rate * period) / period;
}

/** Epoch seconds mod the window (CPU twins that only need the phase: fish schools, sway). */
export function arkWindowSeconds(epochSeconds = arkEpochSeconds(), period = ARK_TIME_PERIOD): number {
    const t = epochSeconds % period;
    return t < 0 ? t + period : t;
}

/** The animals' idle clock, shared: epoch seconds mod an hour. */
export function arkAnimalClock(epochSeconds = arkEpochSeconds()): number {
    return arkWindowSeconds(epochSeconds, ARK_CLOCK_PERIOD);
}

/** The shader time for one page: epoch seconds from a whole-window origin (see the file's comment). */
export class ArkShaderClock {
    private origin: number;

    constructor(epochSeconds = arkEpochSeconds()) {
        this.origin = ArkShaderClock.originFor(epochSeconds);
    }

    static originFor(epochSeconds: number): number {
        return Math.floor(epochSeconds / ARK_TIME_PERIOD) * ARK_TIME_PERIOD;
    }

    /** `ARK_TIME.value` now. */
    seconds(epochSeconds = arkEpochSeconds()): number {
        return epochSeconds - this.origin;
    }

    /** A moment nobody sees the scene: bring the number back under a window if it has grown past an hour. True if it moved. */
    rebase(epochSeconds = arkEpochSeconds()): boolean {
        if (epochSeconds - this.origin <= ARK_TIME_REBASE_AFTER) return false;
        this.origin = ArkShaderClock.originFor(epochSeconds);
        return true;
    }
}
