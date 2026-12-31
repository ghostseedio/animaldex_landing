import type {CSSProperties} from "react";

/**
 * "Last one standing" as a picture: the island from above, and the pool where it ends, the same two pictures as in the apps. A small grey
 * picture says how deep each spot of the water is: whatever is less deep than the water has fallen shows its dry ground.
 *
 * Where a picture lies is worked out twice, with the same result: in the style sheet's own sums, so that it stands right before a script
 * runs, and here, for the canvas over it.
 */

const ART = "/images/ark/week";

export type WeekView = "island" | "pool";
/** Point (px, py) of the picture lies at (x + px * scale, y + py * scale) on the stage. */
export type WeekCamera = {scale: number; x: number; y: number};
export type Spot = readonly [number, number];
/** Left, top, right, bottom, in pixels of the picture. */
type Area = readonly [number, number, number, number];
type Box = {left: number; top: number; width: number; height: number};

export const WEEK_PICTURES = {
    island: {
        src: `${ART}/island.webp`, ground: `${ART}/island-dry.webp`, depth: `${ART}/island-water.png`, width: 2200, height: 2100,
        /** Where the water is, and its deepest spot: the last pool. */
        box: [820, 1136, 1224, 1372], water: [1103, 1307], lowest: 0.817
    },
    pool: {
        src: `${ART}/pool.webp`, ground: `${ART}/pool-dry.webp`, depth: `${ART}/pool-water.png`, width: 1920, height: 1800,
        box: [632, 744, 1376, 1224], water: [1004, 984], lowest: 0.8
    }
} as const;

/** What of the island's picture has to be seen: the wild island alone, or the town above it as well. */
export const WEEK_AREAS = {wild: [496, 937, 1645, 1770], both: [496, 288, 1645, 1784]} as const satisfies Record<string, Area>;
/** In the sea right under the town: how many wait there. */
export const TOWN_SPOT: Spot = [864, 772];

/** The sea at both sides of the picture, from its upper edge to its lower one. */
export const SEA = "linear-gradient(#57738d,#315273,#183d64,#0d345d,#08315a,#052e56,#032b53,#022c54)";
export const SEA_DEEP = "#022c54";

/** `--u`: how long one pixel of the picture is; `--x`, `--y`: where the picture begins. For what lies in a box with `[container-type:size]`. */
type Lies = CSSProperties & Record<"--u" | "--x" | "--y", string>;
const lies = (u: string, [px, py]: Spot, x: string, y: string): Lies => ({"--u": u, "--x": `calc(${x} - ${px} * ${u})`, "--y": `calc(${y} - ${py} * ${u})`});

/** The place of a spot of the picture, inside such a box. */
export const on = ([x, y]: Spot): CSSProperties => ({left: `calc(var(--x) + ${x} * var(--u))`, top: `calc(var(--y) + ${y} * var(--u))`});
/** The place and size of the whole picture. */
export const whole = (view: WeekView): CSSProperties => ({
    left: "var(--x)", top: "var(--y)", width: `calc(${WEEK_PICTURES[view].width} * var(--u))`, height: `calc(${WEEK_PICTURES[view].height} * var(--u))`, maxWidth: "none"
});

/** All of `area` in the box, as large as it goes, in its middle. */
export function islandLies([left, top, right, bottom]: Area, pad: number): Lies {
    const u = `min((100cqw - ${pad * 2}px) / ${right - left}, (100cqh - ${pad * 2}px) / ${bottom - top})`;
    return lies(u, [(left + right) / 2, (top + bottom) / 2], "50cqw", "50cqh");
}

export function islandCamera([left, top, right, bottom]: Area, pad: number, box: Box): WeekCamera {
    const scale = Math.max(0.05, Math.min((box.width - pad * 2) / (right - left), (box.height - pad * 2) / (bottom - top)));
    return {scale, x: box.left + box.width / 2 - ((left + right) / 2) * scale, y: box.top + box.height / 2 - ((top + bottom) / 2) * scale};
}

/** The pool's picture fills the box, with its water at `at` (parts of the box). */
export function poolLies(at: {x: number; y: number}): Lies {
    const {width, height, water: [px, py]} = WEEK_PICTURES.pool, x = `${at.x * 100}cqw`, y = `${at.y * 100}cqh`;
    return lies(`max(${x} / ${px}, (100cqw - ${x}) / ${width - px}, ${y} / ${py}, (100cqh - ${y}) / ${height - py})`, [px, py], x, y);
}

export function poolCamera(at: {x: number; y: number}, box: Box): WeekCamera {
    const {width, height, water: [px, py]} = WEEK_PICTURES.pool, x = box.width * at.x, y = box.height * at.y;
    const scale = Math.max(x / px, (box.width - x) / (width - px), y / py, (box.height - y) / (height - py));
    return {scale, x: box.left + x - px * scale, y: box.top + y - py * scale};
}

export const between = (a: number, b: number, share: number) => a + (b - a) * share;
/** How far `x` is on its way from one to the other: 0 to 1. */
export const part = (from: number, to: number, x: number) => Math.min(Math.max((x - from) / (to - from), 0), 1);
export const eased = (x: number) => x * x * (3 - 2 * x);

/** The camera walks up to a spot of the picture: it goes from where it is to `to`, and everything grows by the same share in each step. */
export function cameraTowards(from: WeekCamera, [px, py]: Spot, to: {x: number; y: number}, times: number, share: number): WeekCamera {
    const scale = from.scale * Math.pow(times, share);
    return {scale, x: between(from.x + px * from.scale, to.x, share) - px * scale, y: between(from.y + py * from.scale, to.y, share) - py * scale};
}

/** How far the water of the pool has fallen when so many of ten are left. */
export const poolDry = (left: number, of = 10): number => (0.58 * (1 - (Math.max(left, 1) - 1) / Math.max(of - 1, 1))) / WEEK_PICTURES.pool.lowest;

/** Where ten of them stand around the pool, from the topmost on the right all the way round, as in the apps: parts of the ring's half width and half height. */
export const RING: readonly Spot[] = [[0.29, -1], [0.86, -0.7], [1, 0], [0.86, 0.7], [0.29, 1], [-0.29, 1], [-0.86, 0.7], [-1, 0], [-0.86, -0.7], [-0.29, -1]];

// The dots ----------------------------------------------------------------------------------------------------------------------------------

/** Two numbers of twelve bits in three bytes: a spot of the island's picture, whose width is 4,096 steps. */
const STEP = WEEK_PICTURES.island.width / 4096;
export const DOT_BYTES = 3;

export function readDot(bytes: Uint8Array, at: number, into: Float32Array, to: number) {
    into[to] = ((bytes[at] << 4) | (bytes[at + 1] >> 4)) * STEP;
    into[to + 1] = (((bytes[at + 1] & 15) << 8) | bytes[at + 2]) * STEP;
}

/** Everybody still in, as our server sends it: as text. */
export function readDots(text: string | null): Float32Array {
    if (!text) return new Float32Array(0);
    const bytes = Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0)), dots = new Float32Array(Math.floor(bytes.length / DOT_BYTES) * 2);
    for (let i = 0; i * 2 < dots.length; i += 1) readDot(bytes, i * DOT_BYTES, dots, i * 2);
    return dots;
}

export function writeDots(dots: Float32Array, count = dots.length / 2): Uint8Array {
    const bytes = new Uint8Array(count * DOT_BYTES);
    for (let i = 0; i < count; i += 1) {
        const x = Math.round(dots[i * 2] / STEP), y = Math.round(dots[i * 2 + 1] / STEP);
        bytes.set([x >> 4, ((x & 15) << 4) | (y >> 8), y & 255], i * DOT_BYTES);
    }
    return bytes;
}
