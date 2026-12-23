/**
 * The world's own builds as data (PERF audit 12-05, coordinator 70: the phone's first animal). Some of what the page and
 * its places worker build before the first animal depends on the world alone, never on who is aboard: the jungle's trees
 * (`islands/wild/jungle.ts`, ~5.5 s of a mid Android's main thread, and again in the places worker) and, on the v3
 * island, the walk grid's answers placement asks (`map/walk-mask.ts`: the whole behaviour world built inside the places
 * worker for them). The image's build works them out once, in headless Chromium, with the very places worker the
 * pages run (`scripts/ark-world-data.mjs`), and ships them as one file per world beside the scripts
 * (`/ark/ark-world-<world>-<islands|hamlet>-<math>.json`). A page and its places worker fetch it while they start and prime
 * the modules with it, so the mount finds them built.
 *
 * The same to the bit, or not used: the file names its code version (the scripts' `?v=`), its world (world, town,
 * islands mode) and the engine's math (`arkMathFingerprint`: Chromium rounds its transcendental functions correctly,
 * other engines differ in the last bit, and the builds with them). A page whose code, world or math is another's
 * (Safari, an old Chrome, a page of another build) ignores the file and builds as before.
 */

import {arkWildWorld, arkWorld} from "@/ark-scene/world";
import {noHamlet} from "@/ark-scene/no-hamlet";
import {townLayoutQuery} from "@/ark-scene/islands/town/layout";
import {wildV3} from "@/ark-scene/islands/wild/layout";
import {primeWildJungle, wildJungle} from "@/ark-scene/islands/wild/jungle";
import {primeWalkMask, type PrimedWalkMask} from "@/ark-scene/map/walk-mask";
import {extentOf, navGrid, NAV_CELL, WALK_MASK_SLOPES, type NavCells} from "@/ark-scene/behaviour-nav";
import {scheduleSamplerKey, worldSampler, type ScheduleSamplerPoints} from "@/ark-scene/world-sampler";

/** The file's format; a file of another is ignored. */
export const ARK_WORLD_DATA_FORMAT = 1;

/** The products, by name, as the file carries them. */
export type ArkWorldProducts = {
    jungle?: ReturnType<typeof wildJungle>;
    walkMask?: PrimedWalkMask;
};

export type ArkWorldData = {format: number; version: string; math: string; world: string; products: ArkWorldProducts};

/** The world the builds are of: the world, its town, the wild island with or without its hamlet. */
export function arkWorldDataWorld(): string {
    return `${arkWorld()}|${townLayoutQuery() || "-"}|${noHamlet() ? "islands" : "hamlet"}`;
}

/**
 * The wild island's part of it (the world, islands mode): all the jungle is built from. (The page sets its town only as
 * it mounts, after the file is read; its places worker has it from its URL.)
 */
function wildPart(world: string): string {
    const [layout, , mode] = world.split("|");
    return `${layout}|${mode}`;
}

/**
 * The file's name for the world in use and this engine's math (beside the scripts), or null where there is none to make
 * (not the wild island). An engine of other math asks for a file that is not there (a 404, not 0.55 MB to throw away).
 */
export function arkWorldDataFile(math: string = arkMathFingerprint()): string | null {
    if (!arkWildWorld()) return null;
    return `ark-world-${arkWorld()}-${noHamlet() ? "islands" : "hamlet"}-${math}.json`;
}

/** 53 bits of a string (cyrb53), seeded. */
function hash53(text: string, seed: number): number {
    let h1 = 0xdeadbeef ^ seed;
    let h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < text.length; i++) {
        const c = text.charCodeAt(i);
        h1 = Math.imul(h1 ^ c, 2654435761);
        h2 = Math.imul(h2 ^ c, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

let mathPrint: string | null = null;

/**
 * The engine's math, as a short fingerprint: the bits of the transcendental functions the world's builds call, at fixed
 * arguments (measured 12-04: Chrome 153 and 158 agree, and round correctly; Node 22–25 and WebKit differ from it and
 * from each other in ~5% of `sin` and ~18% of `atan2` results).
 */
export function arkMathFingerprint(): string {
    if (mathPrint !== null) return mathPrint;
    const unary = [Math.sin, Math.cos, Math.tan, Math.atan, Math.exp, Math.log, Math.log2, Math.log10, Math.cbrt, Math.sinh, Math.cosh, Math.tanh, Math.expm1, Math.log1p];
    const bits = new Float64Array(1);
    const words = new Uint32Array(bits.buffer);
    let text = "";
    const put = (value: number) => {
        bits[0] = value;
        text += `${words[0].toString(36)},${words[1].toString(36)};`;
    };
    let seed = 0x2545f491;
    const next = () => {
        seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
        return seed / 4294967296;
    };
    for (let i = 0; i < 256; i++) {
        const x = (next() - 0.5) * 40;
        const y = (next() - 0.5) * 40;
        const unit = next() * 2 - 1;
        const positive = next() * 1000 + 1e-3;
        for (const f of unary) put(f(f === Math.log || f === Math.log2 || f === Math.log10 || f === Math.log1p ? positive : x));
        put(Math.asin(unit));
        put(Math.acos(unit));
        put(Math.atan2(x, y));
        put(Math.hypot(x, y));
        put(Math.hypot(x, y, unit));
        put(Math.pow(positive, y / 8));
    }
    mathPrint = hash53(text, 7).toString(16).padStart(14, "0");
    return mathPrint;
}

// MARK: The file's text: JSON as a worker's structured clone carries it (-0, NaN, the infinities, typed arrays, sets).

const MARK = "\u0000ark:";
const MARKS: Record<string, unknown> = {[`${MARK}u`]: undefined, [`${MARK}-0`]: -0, [`${MARK}nan`]: NaN, [`${MARK}inf`]: Infinity, [`${MARK}-inf`]: -Infinity};
const TYPED = ["Float32Array", "Float64Array", "Int8Array", "Int16Array", "Int32Array", "Uint8Array", "Uint16Array", "Uint32Array", "Uint8ClampedArray"] as const;

export function arkWorldDataEncode(value: unknown): string {
    return JSON.stringify(value, (_key, v: unknown) => {
        if (v === undefined) return `${MARK}u`;
        if (v instanceof Set) return {[`${MARK}set`]: Array.from(v)};
        if (v instanceof Map) return {[`${MARK}map`]: Array.from(v.entries())};
        if (ArrayBuffer.isView(v) && !(v instanceof DataView)) {
            const name = v.constructor.name;
            if ((TYPED as readonly string[]).includes(name)) return {[`${MARK}${name}`]: Array.from(v as unknown as ArrayLike<number>)};
        }
        if (typeof v !== "number") return v;
        if (Object.is(v, -0)) return `${MARK}-0`;
        if (Number.isNaN(v)) return `${MARK}nan`;
        if (v === Infinity) return `${MARK}inf`;
        if (v === -Infinity) return `${MARK}-inf`;
        return v;
    });
}

export function arkWorldDataDecode(text: string): unknown {
    const restore = (node: unknown): unknown => {
        if (typeof node === "string") return node.startsWith(MARK) && node in MARKS ? MARKS[node] : node;
        if (!node || typeof node !== "object") return node;
        const into = node as Record<string, unknown>;
        const keys = Object.keys(into);
        if (keys.length === 1 && keys[0].startsWith(MARK)) {
            const kind = keys[0].slice(MARK.length);
            const items = (into[keys[0]] as unknown[]).map(restore);
            if (kind === "set") return new Set(items);
            if (kind === "map") return new Map(items as Array<[unknown, unknown]>);
            const Typed = (globalThis as unknown as Record<string, {from(list: unknown[]): unknown}>)[kind];
            if ((TYPED as readonly string[]).includes(kind) && Typed) return Typed.from(items);
        }
        for (const k of keys) into[k] = restore(into[k]);
        return node;
    };
    return restore(JSON.parse(text));
}

// MARK: The device's cache (PERF 12-18): where the engine has no file (a 404: most visitors' browsers, 12-18 census),
// the world's builds are kept on the device, as the file's text, for the next visit. The key names the code version, the
// world and the math, so a cached text is only ever read by the page that wrote it (`primeArkWorldData` checks it again).

const CACHE_DB = "animaldex-ark";
const CACHE_STORE = "world-data";

function cacheKey(version: string): string {
    return `${version}|${arkWorldDataWorld()}|${arkMathFingerprint()}`;
}

function openCache(): Promise<IDBDatabase | null> {
    return new Promise((resolve) => {
        if (typeof indexedDB === "undefined") return resolve(null);
        try {
            const request = indexedDB.open(CACHE_DB, 1);
            request.onupgradeneeded = () => request.result.createObjectStore(CACHE_STORE);
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => resolve(null);
            request.onblocked = () => resolve(null);
        } catch {
            resolve(null);
        }
    });
}

/** One value kept under a key; null where there is none (or no storage). */
async function cacheGet(key: string): Promise<unknown> {
    const db = await openCache();
    if (!db) return null;
    return new Promise((resolve) => {
        const finish = (value: unknown) => {
            db.close();
            resolve(value ?? null);
        };
        try {
            const get = db.transaction(CACHE_STORE, "readonly").objectStore(CACHE_STORE).get(key);
            get.onsuccess = () => finish(get.result);
            get.onerror = () => finish(null);
        } catch {
            finish(null);
        }
    });
}

/** Keeps one value, and lets go of every other code version's; never throws. */
async function cachePut(version: string, key: string, value: unknown): Promise<void> {
    const db = await openCache();
    if (!db) return;
    await new Promise<void>((resolve) => {
        const finish = () => {
            db.close();
            resolve();
        };
        try {
            const tx = db.transaction(CACHE_STORE, "readwrite");
            tx.oncomplete = finish;
            tx.onerror = finish;
            tx.onabort = finish;
            const store = tx.objectStore(CACHE_STORE);
            const keys = store.getAllKeys();
            keys.onsuccess = () => {
                for (const old of keys.result) if (!String(old).startsWith(`${version}|`)) store.delete(old);
            };
            store.put(value, key);
        } catch {
            finish();
        }
    });
}

/** The cached file's text for this version, world and math; null where there is none (or no storage). */
export async function arkWorldDataCacheGet(version: string): Promise<string | null> {
    const kept = await cacheGet(cacheKey(version));
    return typeof kept === "string" ? kept : null;
}

/** Keeps one text on the device (this build's world and engine); never throws. */
export async function arkWorldDataCachePut(version: string, text: string): Promise<void> {
    await cachePut(version, cacheKey(version), text);
}

// NIGHT-5 (12-23): and the schedule world the places worker works out for the page (the behaviour sampler's points, the
// walk grid's cells: ~11 s of an M3's worker before the first frame, on every visit). They hang on the code, the world,
// the engine's math and the sampler's key alone, never on who is aboard, so a returning visitor reads last visit's.

export type ArkScheduleWorld = {points: ScheduleSamplerPoints; cells: NavCells};

function scheduleCacheKey(version: string): string {
    return `${cacheKey(version)}|schedule|${scheduleSamplerKey()}`;
}

/** The schedule world kept on this device for this code, world, engine and sampler; null where there is none. */
export async function arkScheduleCacheGet(version: string): Promise<ArkScheduleWorld | null> {
    if (!version) return null;
    const kept = (await cacheGet(scheduleCacheKey(version))) as Partial<ArkScheduleWorld> | null;
    const {points, cells} = kept ?? {};
    if (!points || !cells || points.key !== scheduleSamplerKey() || points.version !== cells.version) return null;
    const count = cells.size * cells.size;
    return [cells.walk, cells.steep, cells.depth, cells.height].every((list) => list?.length === count) ? {points, cells} : null;
}

export async function arkScheduleCachePut(version: string, world: ArkScheduleWorld): Promise<void> {
    if (version) await cachePut(version, scheduleCacheKey(version), world);
}

// MARK: Making and priming

/** The v3 island's walk grid answers placement asks (`map/walk-mask.ts`), a bit a cell per slope. */
function walkMaskProduct(): PrimedWalkMask {
    const sampler = worldSampler();
    const {size, walk, steep} = navGrid(sampler).cells;
    const {x0, z0} = extentOf(sampler);
    const slopes: Record<string, Uint8Array> = {};
    for (const slope of WALK_MASK_SLOPES) {
        const out = new Uint8Array(Math.ceil((size * size) / 8));
        for (let k = 0; k < size * size; k++) if (walk[k] === 1 && steep[k] <= slope) out[k >> 3] |= 1 << (k & 7);
        slopes[String(slope)] = out;
    }
    return {x0, z0, cell: NAV_CELL, size, slopes};
}

/** The world's builds as the file carries them (`version`: the code's, the scripts' `?v=` value). */
export function produceArkWorldData(version: string): ArkWorldData {
    const products: ArkWorldProducts = {jungle: wildJungle()};
    if (wildV3()) products.walkMask = walkMaskProduct();
    return {format: ARK_WORLD_DATA_FORMAT, version, math: arkMathFingerprint(), world: arkWorldDataWorld(), products};
}

/**
 * Prime the modules with a file's builds when they are this page's: its format, code version, world and math. Returns
 * the products primed, or why none were.
 */
export function primeArkWorldData(data: unknown, version: string): {primed: string[]; skipped?: string} {
    const file = data as Partial<ArkWorldData> | null;
    if (!file || typeof file !== "object" || !file.products) return {primed: [], skipped: "no data"};
    if (file.format !== ARK_WORLD_DATA_FORMAT) return {primed: [], skipped: "format"};
    if (!version || file.version !== version) return {primed: [], skipped: "version"};
    const world = arkWorldDataWorld();
    if (typeof file.world !== "string" || wildPart(file.world) !== wildPart(world)) return {primed: [], skipped: `world ${world}`};
    if (file.math !== arkMathFingerprint()) return {primed: [], skipped: "math"};
    const primed: string[] = [];
    if (file.products.jungle) {
        primeWildJungle(file.products.jungle);
        primed.push("jungle");
    }
    // (The walk grid's answers only for the very world, its town too.)
    if (file.products.walkMask && file.world === world) {
        primeWalkMask(file.products.walkMask, () => arkWorldDataWorld() === world);
        primed.push("walkMask");
    }
    return {primed};
}

/** The code version as the file names it: the scripts' `?v=` value ("" without one). */
export function arkWorldDataVersion(suffix: string): string {
    const match = /[?&]v=([^&]+)/.exec(suffix);
    return match ? decodeURIComponent(match[1]) : "";
}

/**
 * Fetch and prime this world's file from beside `scriptUrl` (a script of this build: its `?v=` names the version).
 * Resolves (never rejects) with what was primed; gives up after `timeoutMs`.
 */
export async function loadArkWorldData(scriptUrl: string, timeoutMs = 8000): Promise<{primed: string[]; skipped?: string; ms: number}> {
    const started = Date.now();
    const name = arkWorldDataFile();
    const version = arkWorldDataVersion(scriptUrl.includes("?") ? scriptUrl.slice(scriptUrl.indexOf("?")) : "");
    if (!name) return {primed: [], skipped: "no file for this world", ms: 0};
    if (!version) return {primed: [], skipped: "unversioned", ms: 0};
    if (typeof fetch !== "function") return {primed: [], skipped: "no fetch", ms: 0};
    // PERF 12-18: the device's own copy first (`arkWorldDataCacheGet`), then the file.
    try {
        const cached = await arkWorldDataCacheGet(version);
        if (cached !== null) {
            const primed = primeArkWorldData(arkWorldDataDecode(cached), version);
            if (primed.primed.length) return {...primed, ms: Date.now() - started};
        }
    } catch {
        // (A copy that will not read is ignored: the file, or the builds as before.)
    }
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = setTimeout(() => controller?.abort(), timeoutMs);
    try {
        const url = new URL(`${name}?v=${encodeURIComponent(version)}`, new URL(scriptUrl, (globalThis as {location?: {href: string}}).location?.href ?? "http://localhost/")).toString();
        const response = await fetch(url, controller ? {signal: controller.signal} : undefined);
        if (!response.ok) return {primed: [], skipped: `HTTP ${response.status}`, ms: Date.now() - started};
        const text = await response.text();
        return {...primeArkWorldData(arkWorldDataDecode(text), version), ms: Date.now() - started};
    } catch (error) {
        return {primed: [], skipped: String(error instanceof Error ? error.message : error), ms: Date.now() - started};
    } finally {
        clearTimeout(timer);
    }
}

/**
 * What `loadArkWorldData` came to, as the counts name it (`ark_world_data`'s detail, `src/lib/ark-measure.ts`): null
 * where this world has no file to ask for (not reported).
 */
export function arkWorldDataOutcome(result: {primed: string[]; skipped?: string}): "primed" | "skipped_math" | "skipped_version" | "skipped_world" | "skipped_format" | "missing" | "failed" | null {
    if (result.primed.length) return "primed";
    const why = result.skipped ?? "";
    if (why === "no file for this world" || why === "no fetch") return null;
    if (why === "math") return "skipped_math";
    if (why === "version" || why === "unversioned") return "skipped_version";
    if (why.startsWith("world")) return "skipped_world";
    if (why === "format" || why === "no data") return "skipped_format";
    if (why === "HTTP 404") return "missing";
    return "failed";
}

/**
 * Coordinator 70, 12-05: which engines' files the visitors need. Once a browser session, a count to the site's Ark
 * events (`/api/ark-events`, `ark_world_data`): the outcome and this engine's math fingerprint (14 hex digits, the
 * same for every browser of one engine build), no visitor id; the server adds only the platform's family. Production
 * pages over http(s) only, never an automated browser; never throws.
 */
export function reportArkWorldData(result: {primed: string[]; skipped?: string}): void {
    try {
        if (process.env.NODE_ENV !== "production" || typeof window === "undefined" || typeof navigator === "undefined") return;
        if (navigator.webdriver || !/^https?:$/.test(window.location.protocol)) return;
        const detail = arkWorldDataOutcome(result);
        if (!detail) return;
        const KEY = "animaldex:ark:world-data-reported";
        if (window.sessionStorage.getItem(KEY)) return;
        window.sessionStorage.setItem(KEY, "1");
        const body = JSON.stringify({event: "ark_world_data", props: {detail, math: arkMathFingerprint()}});
        const url = new URL("/api/ark-events", window.location.href).toString();
        if (typeof navigator.sendBeacon === "function" && navigator.sendBeacon(url, new Blob([body], {type: "application/json"}))) return;
        void fetch(url, {method: "POST", headers: {"Content-Type": "application/json"}, body, keepalive: true}).catch(() => undefined);
    } catch {
        // (Counts never break the Ark: storage blocked, no beacon.)
    }
}
