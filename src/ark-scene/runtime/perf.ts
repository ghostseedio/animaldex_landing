/**
 * The Ark's frame profiler and its real-phone overlay (mobile performance lane, docs/ark/perf-audit-mobile-2026-11.md).
 *
 * Off unless asked: `?perf=1` on /ark, `/ark/embed.html` or the measurement page (or `window.__arkPerf = true` before
 * the mount), for that page only (the owner's UI clean-up, coordinator 70, 12-05: no longer remembered on the device,
 * and no five-tap corner a player could hit by accident; a key left from before is cleared). Off, every call is one
 * early return and nothing is drawn or kept. On:
 *
 * - **Sections**: the frame loop marks where its time goes (`lap`: the time since the last mark goes to that section;
 *   `carve`: time measured inside a later section, moved out of it), summed over the last 120 drawn frames.
 * - **Frames**: the interval between drawn frames and each frame's own main-thread time, the last 240, as p50 / p95 /
 *   p99 and the share over 16.7 and 33 ms.
 * - **The overlay**: a small block in the world's top-left corner, rewritten twice a second, that a reader can read
 *   numbers off on their own phone (fps, frame-time p95, draw calls, triangles, heap, tier, DPR, animals drawn and
 *   rigged, and the costliest sections). Plain DOM, no dependency.
 * - **Drawn against ticked** (lane perf-ark-frame, 12-18): the display's animation frames a second, the frames that
 *   reached the end of their render a second, and the errors the frame loop caught a second (`frame-errors.ts`). The
 *   fps above times frames from their start, so a frame that threw before its render still counted as drawn: live
 *   /ark drew 9 a second for 13 days while this said ~59. The line turns red when a frame throws.
 * - `window.__arkPerfReport()`: the same numbers as data (the measurement harness reads it).
 * - `window.__arkPerfSlow()`: the last slow frames (their own work over `SLOW_FRAME_MS`), each with when it was drawn
 *   and its sections: which part of the frame a hitch was in (the interaction scenarios read it).
 */

/** Where a frame's main-thread time goes. */
export const ARK_PERF_SECTIONS = [
    "world",
    "town",
    "camera",
    "stream",
    "scenery",
    "resting",
    "schedule",
    "collide",
    "animals",
    "reactive",
    "apart",
    "rigs",
    "locomotion",
    "seat",
    "continuity",
    "instances",
    "herds",
    "particles",
    "recipes",
    "broods",
    "plants",
    "render",
    "status",
    "labels",
    "runtime"
] as const;
export type ArkPerfSection = (typeof ARK_PERF_SECTIONS)[number];

const WINDOW = 120;
const FRAMES = 240;
/** A frame whose own main-thread time is over this is kept, with its sections (two 60 Hz frames). */
const SLOW_FRAME_MS = 33;
const SLOW_KEPT = 2000;

/** One slow frame: when it began (ms from the navigation), its main-thread time and where that went. */
export type ArkPerfSlowFrame = {at: number; ms: number; sections: Partial<Record<ArkPerfSection, number>>};

export type ArkPerfGpu = {calls: number; triangles: number; programs: number; textures: number; geometries: number};

export type ArkPerfReport = {
    frames: number;
    fps: number;
    interval: {p50: number; p95: number; p99: number; over16: number; over33: number};
    cpu: {p50: number; p95: number; p99: number; mean: number};
    sections: Partial<Record<ArkPerfSection, number>>;
    gpu: ArkPerfGpu;
    heapMB: number | null;
    tier: string;
    dpr: number;
    scale: number;
    /** How the tier was come by (the main thread's benchmark, a tier on trial): a touch device's line on the overlay. */
    device: string | null;
    drawn: number;
    rigged: number;
    mode: string;
    /** Renders of the page's React overlay (the /ark page counts them: `arkPerfCountRender`). */
    hudRenders: number;
    /** When (ms from the navigation) the view was first complete: the behaviour world built and the view's models in. */
    inViewAt: number | null;
    /** The display's animation frames a second (the loop's ticks, drawn or not), over the last ~2 s. */
    rafFps: number;
    /** Frames whose render ran to its end, a second, over the last ~2 s. */
    drawnFps: number;
    /** The frame loop's caught errors (`frame-errors.ts`): a second over the last ~2 s, and since the mount. */
    errors: {perSecond: number; total: number; frames: number; sections: Record<string, number>; first: string | null};
};

/** What the scene hands the overlay each time it is rewritten. */
export type ArkPerfScene = {
    gpu: ArkPerfGpu;
    tier: string;
    dpr: number;
    scale: number;
    device?: string | null;
    drawn: number;
    rigged: number;
    mode: string;
    inView: boolean;
    /** The frame loop's caught errors since the mount (`ArkFrameErrors.summary`). */
    errors?: {total: number; frames: number; sections: Record<string, number>; first: string | null};
};

/** Ticks, drawn frames and errors counted since the profiler came on; a mark of them every `RATE_MARK_MS`. */
const RATE_MARK_MS = 250;
const RATE_MARKS = 12;
/** The rates are over at least this much of the marks (ms). */
const RATE_WINDOW_MS = 2000;

/** Where it was once remembered on the device: cleared when read (12-05). */
const STORAGE_KEY = "ark:perf";

/** Whether the profiler is on for this page: `?perf=1`, or `window.__arkPerf = true`. Never remembered. */
export function arkPerfAsked(): boolean {
    if (typeof window === "undefined") return false;
    try {
        window.localStorage.removeItem(STORAGE_KEY);
    } catch {
        // No storage (a private window): nothing was kept.
    }
    const g = globalThis as {__arkPerf?: unknown};
    if (g.__arkPerf === true) return true;
    try {
        return new URLSearchParams(window.location?.search ?? "").get("perf") === "1";
    } catch {
        return false;
    }
}

/** The /ark page's React overlay counts its renders (`perf-count.ts`, apart so the page's first JavaScript stays small). */
export {arkPerfCountRender} from "@/ark-scene/runtime/perf-count";

const percentile = (sorted: Float64Array, q: number) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : 0);
const round1 = (value: number) => Math.round(value * 10) / 10;

export class ArkPerf {
    on: boolean;
    private last = 0;
    private debt = 0;
    private readonly now = new Float64Array(ARK_PERF_SECTIONS.length);
    private readonly ring = new Float64Array(ARK_PERF_SECTIONS.length * WINDOW);
    private ringAt = 0;
    private ringFilled = 0;
    private readonly intervals = new Float64Array(FRAMES);
    private readonly cpu = new Float64Array(FRAMES);
    private frameAt = 0;
    private frameFilled = 0;
    private lastStart = 0;
    private readonly slow: ArkPerfSlowFrame[] = [];
    private overlay: HTMLDivElement | null = null;
    private overlayAt = 0;
    private scene: (() => ArkPerfScene) | null = null;
    private inViewAt: number | null = null;
    private rendersAt = {t: 0, n: 0, rate: 0};
    private readonly index = new Map<ArkPerfSection, number>(ARK_PERF_SECTIONS.map((name, i) => [name, i]));
    private el: HTMLElement | null = null;
    /** Cumulative: animation-frame ticks, frames drawn to the end of their render, errors caught. */
    private ticks = 0;
    private drawnCount = 0;
    private errorCount = 0;
    /** (t, ticks, drawn, errors) marks, the oldest first, for the rates. */
    private readonly marks: Array<[number, number, number, number]> = [];

    constructor(on: boolean) {
        this.on = on;
    }

    /** The overlay inside the world's element (when on); `scene` is asked for its numbers when it is rewritten. */
    attach(el: HTMLElement, scene: () => ArkPerfScene) {
        this.el = el;
        this.scene = scene;
        if (this.on) this.show();
    }

    /** On or off from now. */
    setOn(on: boolean) {
        if (on === this.on) return;
        this.on = on;
        if (on) {
            this.ringFilled = 0;
            this.frameFilled = 0;
            this.lastStart = 0;
            this.marks.length = 0;
            this.show();
        } else {
            this.overlay?.remove();
            this.overlay = null;
        }
    }

    private show() {
        const el = this.el;
        if (!el || this.overlay) return;
        const box = document.createElement("div");
        box.setAttribute("aria-hidden", "true");
        box.dataset.arkPerf = "1";
        Object.assign(box.style, {
            position: "absolute",
            left: "calc(6px + env(safe-area-inset-left, 0px))",
            top: "calc(6px + env(safe-area-inset-top, 0px) + var(--ark-inset-top, 0px))",
            zIndex: "40",
            pointerEvents: "none",
            font: "10px/1.35 ui-monospace, SFMono-Regular, Menlo, monospace",
            color: "#fff",
            background: "rgba(0, 0, 0, 0.62)",
            padding: "4px 6px",
            borderRadius: "4px",
            whiteSpace: "pre",
            maxWidth: "calc(100% - 64px)",
            overflow: "hidden"
        });
        el.appendChild(box);
        this.overlay = box;
        (globalThis as {__arkPerfReport?: () => ArkPerfReport}).__arkPerfReport = () => this.report();
        (globalThis as {__arkPerfSlow?: () => ArkPerfSlowFrame[]}).__arkPerfSlow = () => this.slow.slice();
    }

    /** Every animation frame the loop is called for, drawn or not (hidden, idle-capped, warming): the display's ticks. */
    tick(t: number) {
        if (!this.on) return;
        this.ticks++;
        const last = this.marks[this.marks.length - 1];
        if (!last || t - last[0] >= RATE_MARK_MS) {
            this.marks.push([t, this.ticks, this.drawnCount, this.errorCount]);
            if (this.marks.length > RATE_MARKS) this.marks.shift();
        }
    }

    /** This frame's render ran to its end. */
    drawn() {
        if (!this.on) return;
        this.drawnCount++;
    }

    /** Errors this frame's loop caught (`ArkFrameErrors.end`). */
    errors(n: number) {
        if (!this.on || !(n > 0)) return;
        this.errorCount += n;
    }

    /** Ticks, drawn frames and errors a second since the oldest mark at least `RATE_WINDOW_MS` back (or the oldest kept). */
    private rates(): {raf: number; drawn: number; errors: number} {
        const t = performance.now();
        let from = this.marks[0];
        for (const mark of this.marks) {
            if (t - mark[0] >= RATE_WINDOW_MS) from = mark;
            else break;
        }
        const seconds = from ? (t - from[0]) / 1000 : 0;
        if (!from || seconds <= 0.2) return {raf: 0, drawn: 0, errors: 0};
        return {raf: round1((this.ticks - from[1]) / seconds), drawn: round1((this.drawnCount - from[2]) / seconds), errors: round1((this.errorCount - from[3]) / seconds)};
    }

    /** The top of a drawn frame. */
    begin(startedAt: number) {
        if (!this.on) return;
        this.now.fill(0);
        this.last = startedAt;
        this.debt = 0;
        if (this.lastStart) {
            const interval = startedAt - this.lastStart;
            if (interval < 2000) this.intervals[this.frameAt] = interval;
            else this.intervals[this.frameAt] = NaN;
        } else this.intervals[this.frameAt] = NaN;
        this.lastStart = startedAt;
    }

    /** The time since the last mark goes to `section` (less any time carved out of it meanwhile). */
    lap(section: ArkPerfSection) {
        if (!this.on) return;
        const t = performance.now();
        this.now[this.index.get(section)!] += Math.max(t - this.last - this.debt, 0);
        this.last = t;
        this.debt = 0;
    }

    /** `ms` measured inside the section the next `lap` closes, given to `section` instead. */
    carve(section: ArkPerfSection, ms: number) {
        if (!this.on || !(ms > 0)) return;
        this.now[this.index.get(section)!] += ms;
        this.debt += ms;
    }

    /** The bottom of a drawn frame: its main-thread time (`spent`). */
    end(spent: number) {
        if (!this.on) return;
        this.ring.set(this.now, this.ringAt * ARK_PERF_SECTIONS.length);
        this.ringAt = (this.ringAt + 1) % WINDOW;
        this.ringFilled = Math.min(this.ringFilled + 1, WINDOW);
        this.cpu[this.frameAt] = spent;
        if (spent > SLOW_FRAME_MS) {
            const sections: Partial<Record<ArkPerfSection, number>> = {};
            ARK_PERF_SECTIONS.forEach((name, i) => {
                if (this.now[i] >= 0.5) sections[name] = Math.round(this.now[i] * 10) / 10;
            });
            this.slow.push({at: Math.round(this.lastStart), ms: Math.round(spent * 10) / 10, sections});
            if (this.slow.length > SLOW_KEPT) this.slow.shift();
        }
        this.frameAt = (this.frameAt + 1) % FRAMES;
        this.frameFilled = Math.min(this.frameFilled + 1, FRAMES);
        const t = performance.now();
        if (this.overlay && t - this.overlayAt > 500) {
            this.overlayAt = t;
            const report = this.report();
            this.overlay.textContent = this.text(report);
            // (A frame that threw: the block turns red, so a stall is never read as a slow frame again.)
            this.overlay.style.background = report.errors.perSecond > 0 ? "rgba(170, 0, 0, 0.8)" : "rgba(0, 0, 0, 0.62)";
        }
    }

    report(): ArkPerfReport {
        const n = this.frameFilled;
        const intervals = Array.from(this.intervals.subarray(0, n)).filter((v) => Number.isFinite(v));
        const sortedIntervals = Float64Array.from(intervals).sort();
        const sortedCpu = Float64Array.from(this.cpu.subarray(0, n)).sort();
        const meanInterval = intervals.length ? intervals.reduce((s, v) => s + v, 0) / intervals.length : 0;
        const sections: Partial<Record<ArkPerfSection, number>> = {};
        const frames = this.ringFilled;
        ARK_PERF_SECTIONS.forEach((name, i) => {
            let sum = 0;
            for (let k = 0; k < frames; k++) sum += this.ring[k * ARK_PERF_SECTIONS.length + i];
            const ms = frames ? sum / frames : 0;
            if (ms >= 0.005) sections[name] = Math.round(ms * 100) / 100;
        });
        const scene = this.scene?.() ?? {gpu: {calls: 0, triangles: 0, programs: 0, textures: 0, geometries: 0}, tier: "-", dpr: 0, scale: 1, drawn: 0, rigged: 0, mode: "-", inView: false};
        if (scene.inView && this.inViewAt === null) this.inViewAt = Math.round(performance.now());
        const rates = this.rates();
        const caught = scene.errors ?? {total: 0, frames: 0, sections: {}, first: null};
        const heap = (performance as Performance & {memory?: {usedJSHeapSize?: number}}).memory?.usedJSHeapSize;
        return {
            frames: n,
            fps: meanInterval ? round1(1000 / meanInterval) : 0,
            interval: {
                p50: round1(percentile(sortedIntervals, 0.5)),
                p95: round1(percentile(sortedIntervals, 0.95)),
                p99: round1(percentile(sortedIntervals, 0.99)),
                over16: intervals.length ? round1((intervals.filter((v) => v > 16.7 + 1).length / intervals.length) * 100) : 0,
                over33: intervals.length ? round1((intervals.filter((v) => v > 33.4 + 1).length / intervals.length) * 100) : 0
            },
            cpu: {p50: round1(percentile(sortedCpu, 0.5)), p95: round1(percentile(sortedCpu, 0.95)), p99: round1(percentile(sortedCpu, 0.99)), mean: n ? round1(sortedCpu.reduce((s, v) => s + v, 0) / n) : 0},
            sections,
            gpu: scene.gpu,
            heapMB: typeof heap === "number" ? Math.round(heap / 2 ** 20) : null,
            tier: scene.tier,
            dpr: Math.round(scene.dpr * 100) / 100,
            scale: Math.round(scene.scale * 100) / 100,
            device: scene.device ?? null,
            drawn: scene.drawn,
            rigged: scene.rigged,
            mode: scene.mode,
            hudRenders: (globalThis as {__arkPerfRenders?: number}).__arkPerfRenders ?? 0,
            inViewAt: this.inViewAt,
            rafFps: rates.raf,
            drawnFps: rates.drawn,
            errors: {perSecond: rates.errors, ...caught}
        };
    }

    private text(r: ArkPerfReport): string {
        // (Short lines, clear of the sound button at the top's other end: read off a phone held upright.)
        const top = Object.entries(r.sections).sort((a, b) => b[1] - a[1]).slice(0, 6);
        const tris = r.gpu.triangles >= 1e6 ? `${(r.gpu.triangles / 1e6).toFixed(2)}M` : `${Math.round(r.gpu.triangles / 1000)}k`;
        const lines = [
            `${r.fps} fps  p95 ${r.interval.p95} ms`,
            `drawn ${r.drawnFps}/s  raf ${r.rafFps}/s`,
            `errors ${r.errors.perSecond}/s  (${r.errors.total})`,
            ...(r.errors.first ? [r.errors.first.slice(0, 44)] : []),
            `>16ms ${r.interval.over16}%  >33ms ${r.interval.over33}%`,
            `cpu ${r.cpu.p50}/${r.cpu.p95} ms  ${r.mode}`,
            `${r.tier}  dpr ${r.dpr}${Math.abs(r.scale - 1) > 0.001 ? ` (x${r.scale})` : ""}`,
            ...(r.device ? [r.device] : []),
            `calls ${r.gpu.calls}  tris ${tris}`,
            `prog ${r.gpu.programs}  tex ${r.gpu.textures}`,
            `heap ${r.heapMB ?? "n/a"} MB`,
            `animals ${r.drawn}  rigged ${r.rigged}`,
            `hud ${this.renderRate(r.hudRenders)}/s`
        ];
        for (let i = 0; i < top.length; i += 2) lines.push(top.slice(i, i + 2).map(([name, ms]) => `${name} ${ms.toFixed(1)}`).join("  "));
        return lines.join("\n");
    }

    /** The React overlay's renders a second, between two rewrites of the overlay. */
    private renderRate(count: number): number {
        const t = performance.now();
        const dt = (t - this.rendersAt.t) / 1000;
        if (dt >= 0.4) {
            this.rendersAt = {t, n: count, rate: this.rendersAt.t ? Math.round(((count - this.rendersAt.n) / dt) * 10) / 10 : 0};
        }
        return this.rendersAt.rate;
    }

    dispose() {
        this.el = null;
        this.overlay?.remove();
        this.overlay = null;
        this.scene = null;
    }
}
