/**
 * The Ark moment clips' page (lane C34R3-CLIPS, development only: `record.mjs` builds it with esbuild and serves it; it
 * is never part of the site's bundle). The live Ark exactly as the site mounts it (`mountArchipelago`, the server's own
 * read of who is aboard, saved by `record.mjs` from production's `/api/ark/voyage` at recording time), on the
 * recorder's frame clock (`record-clock.ts`), the world clock pinned to the real time of the recording. Camera moves
 * only: nothing is added to the Ark, nothing is acted. The engine decides; the clip shows the place.
 *
 *   __clips.counts()            the read's size, whether the town is in, whether models are still loading
 *   __clips.resolve(target)     who/where to film: the moment's animal if it is in the scene, else one of its kind, else
 *                               the zone (the honest fallbacks; nothing stands in for anyone)
 *   __clips.prepare(shot)       the camera brought there, the models in, a second or two of world time unrecorded
 *   __clips.frame()             1/30 s on; that frame as a JPEG data URL and whether the subject is in it
 */

import {decodeArkSnapshot} from "@/ark-scene";
import {mountArchipelago, type ArkArchipelagoHandle} from "@/ark-scene/islands/archipelago";
import {installRecordClock} from "@/ark-scene/record-clock";
import {pinArkClock, arkEpochSeconds} from "@/ark-scene/shared-clock";
import {arkBodiesSpan, arkFillScale} from "@/ark-scene/replay/fill";
import {steadyDistance, steadyScale} from "@/ark-scene/replay/steady-zoom";
import {arkBody} from "@/ark-scene/stats";
import {islandHours} from "@/lib/ark-clock";
import {arkIsHuman} from "@/lib/ark-human";
import {isArkPlaceholderSlug} from "@/ark-scene/placeholder-icon";
import {daylightAt} from "@/lib/ark-daylight";
import {meterGain, STILL_NIGHT, STILL_ROOM, stillLook, type LightReading} from "@/lib/ark-snaps/night-light";
import type {ArkAnimal, ArkCameraView, ArkLocated, ArkSnapshot} from "@/ark-scene/types";
import {Vector3, type PerspectiveCamera} from "three";
import {attachArkCast, type ArkCast} from "@/ark-scene/replay/cast";
import {recordOfAboard} from "@/ark-scene/replay/event-replay";
import {arkNowMs} from "@/ark-scene/shared-clock";
import {planTogetherFilm, togetherBeatAt, type TogetherBeat, type TogetherBody, type TogetherFacts, type TogetherPlan, type TogetherRole} from "@/ark-scene/together-film";
import {abilitiesOf} from "@/ark-control/species";

const MODELS = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/talking-models/v1/ark";
const ICONS = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/animals/";
const FPS = 30;
/** The replay shot's own lift of the dark (`replay/shot.ts`): the camera's exposure and fill, never the world's hour. */
const NIGHT_EXPOSURE = 2.6;
const NIGHT_FILL = 3.2;
/**
 * CLIP-MACRO (2026-12-19; ARK-CLIPS and SNAP-ROBUST found ants, spiders, beetles, flies and small frogs mostly sent as
 * "Where I am", grass): an animal under this true body length (m, its species data: `arkBody`) is shot at its own scale,
 * a macro view: the camera low and a few of its lengths off (not held 6 cm back and a hand over the ground), the near
 * plane brought in short of it (the scene's close-up, `setNearCut(null, closest)`), the lens focused that close, and it
 * drawn a little bigger in the picture. Then the same checks as every still.
 */
export const MACRO_BELOW = 0.1;
/** CLIP-MACRO: its size in the picture in a macro view (a share of the picture, as `arkFillScale` measures). */
const MACRO_FILL = {least: 0.34, most: 0.46};

/**
 * NIGHT-LIGHT: what a still's meter reads (`night-light.ts`), on a 135×169 copy: the middle tone of the subject's box
 * (its middle part, where the animal is; the picture's middle without a box) and the picture's 98th percentile.
 */
function readLight(source: HTMLCanvasElement, span: number[] | null): LightReading {
    const w = 135;
    const h = 169;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d", {willReadFrequently: true})!;
    g.drawImage(source, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h).data;
    const [l, r, b, t] = span ?? [-0.6, 0.6, -0.6, 0.6];
    const inside = (from: number, to: number, at: number) => Math.abs(at - (from + to) / 2) <= Math.max(((to - from) / 2) * 0.65, 0.03);
    const all: number[] = [];
    const own: number[] = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const lum = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
        all.push(lum);
        if (inside(l, r, ((x + 0.5) / w) * 2 - 1) && inside(b, t, 1 - ((y + 0.5) / h) * 2)) own.push(lum);
    }
    const at = (values: number[], q: number) => values.sort((a, z) => a - z)[Math.floor((values.length - 1) * q)] ?? 0;
    return {subject: at(own.length ? own : all.slice(), 0.5), whole: at(all, 0.5), high: at(all, 0.98)};
}

export type ClipTarget = {
    /** The moment's animal (`ark_moments.subject_animal_id`), when it has one. */
    animalId: string | null;
    /** Others to keep in the picture with it (a parent's young). */
    withIds: string[];
    speciesProfileId: string | null;
    zone: string | null;
    /** Only the zone: a wide establishing shot (an extinction, an Ark milestone). */
    wide: boolean;
};

export type ClipShot = {
    mode: "animal" | "kind" | "zone";
    subject: string | null;
    with: string[];
    zone: string | null;
    island: "wild" | "town";
    why: string;
};

type Point = {x: number; y: number; z: number};
/** SNAP-ROBUST: a still's options (the ladder's rungs): the angle set, extra light, the cutaway open. */
type SnapOptions = {angles?: "default" | "low" | "close" | "under"; stops?: number; cutaway?: boolean; /** The checks as before the ladder (no "dark"): a measurement's "before". */ legacy?: boolean; /** CLIP-MACRO: false shoots a tiny one as before (a measurement's "before"). */ macro?: boolean};
const clamp01 = (k: number) => Math.min(Math.max(k, 0), 1);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (k: number) => k * k * (3 - 2 * k);

/** CLIP-MACRO: which cells of the picture (rows from the top) have something drawn in front of the animal. */
type FrontMask = {cols: number; rows: number; cells: boolean[]};

/**
 * Ark snaps' picture check, on a 270×338 copy of the still: a near-black band along an edge (`bars`: top, bottom, left,
 * right); the share of 6×6 blocks that are one flat saturated colour (`flat`: a leaf or a stone at the lens, drawn as
 * flat triangles); the sharpness inside the animal's box (`sharp`: the Laplacian's spread), and the picture's light.
 */
function pictureCheck(source: HTMLCanvasElement, span: number[] | null, front: FrontMask | null = null) {
    const w = 270;
    const h = 338;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d", {willReadFrequently: true})!;
    g.drawImage(source, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h).data;
    const lum = new Float32Array(w * h);
    let total = 0;
    for (let i = 0; i < w * h; i++) {
        lum[i] = 0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2];
        total += lum[i];
    }
    const band = (x0: number, y0: number, x1: number, y1: number) => {
        let sum = 0;
        let sq = 0;
        let n = 0;
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
            const v = lum[y * w + x];
            sum += v;
            sq += v * v;
            n += 1;
        }
        const mean = sum / n;
        return {mean, sd: Math.sqrt(Math.max(sq / n - mean * mean, 0))};
    };
    const bars: string[] = [];
    const edges: Array<[string, number, number, number, number]> = [["top", 0, 0, w, 8], ["bottom", 0, h - 8, w, h], ["left", 0, 0, 8, h], ["right", w - 8, 0, w, h]];
    // SNAP-FIX (2026-12-19): a band is a black edge in a picture that is lit elsewhere (a lens in the ground or a wall);
    // a picture dark all over (the sea at night) has no band, only its dark.
    const lit = total / (w * h) > 30;
    for (const [name, x0, y0, x1, y1] of edges) {
        const b = band(x0, y0, x1, y1);
        if (lit && b.mean < 14 && b.sd < 6) bars.push(name);
    }
    let flat = 0;
    let blocks = 0;
    // SNAP-ROBUST (a beetle, a bee-fly, a skink: flat 0.05-0.4 from every angle and in its portrait): the animal's own
    // body, drawn in flat bright colours on a small model, is not geometry at the lens: blocks inside its box (a
    // little wider) are not counted.
    const own = span ? {x0: ((span[0] + 1) / 2) * w - 6, x1: ((span[1] + 1) / 2) * w + 6, y0: ((1 - span[3]) / 2) * h - 6, y1: ((1 - span[2]) / 2) * h + 6} : null;
    for (let by = 0; by + 6 <= h; by += 6) for (let bx = 0; bx + 6 <= w; bx += 6) {
        if (own && bx + 3 >= own.x0 && bx + 3 <= own.x1 && by + 3 >= own.y0 && by + 3 <= own.y1) continue;
        blocks += 1;
        // CLIP-MACRO: in a macro view only what is drawn in front of the animal counts (the land behind it is the lens's
        // blur, smooth by nature, as in any macro photo).
        if (front && !front.cells[Math.min(front.rows - 1, Math.floor(((by + 3) / h) * front.rows)) * front.cols + Math.min(front.cols - 1, Math.floor(((bx + 3) / w) * front.cols))]) continue;
        let r = 0, gg = 0, b = 0, sd = 0;
        const b0 = band(bx, by, bx + 6, by + 6);
        sd = b0.sd;
        for (let y = by; y < by + 6; y++) for (let x = bx; x < bx + 6; x++) {
            const i = (y * w + x) * 4;
            r += px[i];
            gg += px[i + 1];
            b += px[i + 2];
        }
        const max = Math.max(r, gg, b) / 36;
        const min = Math.min(r, gg, b) / 36;
        const sat = max > 0 ? (max - min) / max : 0;
        // SNAP-FIX (2026-12-19): open sky and open water are smooth blue by nature, not geometry at the lens (the
        // baseline failed every sea animal and every blue-sky view on them): a blue or cyan block is not counted.
        const blue = b >= r && b >= gg * 0.85 && b > r * 1.25;
        if (sd < 3 && sat > 0.5 && max > 60 && !blue) flat += 1;
    }
    // Sharpness inside the animal's box (the whole picture without one).
    const [sx0, sx1, sy0, sy1] = span ? [span[0], span[1], span[2], span[3]] : [-1, 1, -1, 1];
    const x0 = Math.max(1, Math.floor(((sx0 + 1) / 2) * w));
    const x1 = Math.min(w - 1, Math.ceil(((sx1 + 1) / 2) * w));
    const y0 = Math.max(1, Math.floor(((1 - sy1) / 2) * h));
    const y1 = Math.min(h - 1, Math.ceil(((1 - sy0) / 2) * h));
    let ls = 0, lq = 0, ln = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const i = y * w + x;
        const l = 4 * lum[i] - lum[i - 1] - lum[i + 1] - lum[i - w] - lum[i + w];
        ls += l;
        lq += l * l;
        ln += 1;
    }
    const sharp = ln ? Math.sqrt(Math.max(lq / ln - (ls / ln) ** 2, 0)) : 0;
    let red = 0;
    for (let i = 0; i < w * h; i++) if (px[i * 4] > 150 && px[i * 4 + 1] < 70 && px[i * 4 + 2] < 70) red += 1;
    return {bars, flat: Math.round((flat / Math.max(blocks, 1)) * 1000) / 1000, sharp: Math.round(sharp * 10) / 10, light: Math.round(total / (w * h)), red: Math.round((red / (w * h)) * 10000) / 10000};
}

async function main() {
    const params = new URLSearchParams(location.search);
    (globalThis as {__arkQuality?: string}).__arkQuality = params.get("quality") ?? "high";
    const read = (await (await fetch("/data/voyage.json")).json()) as {snapshot?: unknown};
    const decoded = decodeArkSnapshot((read.snapshot ?? read) as never);
    if (!decoded) throw new Error("the saved read did not decode");
    // Nobody's own: an anonymous viewer's Ark (no "mine" rings), as the public page shows it.
    const anonymous = (read: ArkSnapshot): ArkSnapshot => ({...read, animals: read.animals.map((animal) => ({...animal, mine: false}))});
    let snapshot = anonymous(decoded);
    const byId = new Map(snapshot.animals.map((animal) => [animal.id, animal]));
    const el = document.getElementById("ark")!;
    const clock = installRecordClock(window);
    // SNAP-ROBUST (2026-12-19): `?at=<epoch ms>` runs this page's world at that time instead of now (a measurement's
    // night and day from one read; development only, like the whole page). The clock still moves on from there.
    const atParam = Number(params.get("at") ?? "");
    const pageOffset = Number.isFinite(atParam) && atParam > 0 ? atParam - Date.now() : 0;
    let offset = pageOffset;
    const realNow = () => Date.now() + offset;
    let ready = false;
    const handle: ArkArchipelagoHandle = mountArchipelago(el, {
        snapshot,
        modelBase: MODELS,
        iconUrl: (slug: string) => ICONS + encodeURIComponent(slug) + ".webp",
        recording: true,
        onReady: () => (ready = true)
    } as never);
    const debug = () => (window as unknown as {__arkDebug?: {camera: PerspectiveCamera; controls: {minDistance: number; maxDistance: number}}}).__arkDebug ?? null;
    // (The page's frames run only on the recorder's ticks: while the Ark loads, a frame every 40 ms of real time, the
    // world at the real time.)
    pinArkClock(realNow() / 1000);
    let mounted = false;
    void handle.mounted().then(() => (mounted = true));
    const until = realNow() + 420_000;
    let quietSince = 0;
    while (realNow() < until) {
        clock.tick(40);
        await new Promise((resolve) => setTimeout(resolve, 40));
        const busy = !mounted || !ready || handle.loading() || (handle.twoIslands() && !handle.attached());
        if (busy) quietSince = 0;
        else if (!quietSince) quietSince = realNow();
        else if (realNow() - quietSince > 2500) break;
    }
    console.log(`[clips] loaded mounted=${mounted} ready=${ready} attached=${handle.attached()} loading=${handle.loading()} animals=${snapshot.animals.length}`);

    const canvas = () => el.querySelector("canvas");
    const aspect = () => {
        const c = canvas();
        return c && c.height ? c.width / c.height : 9 / 16;
    };
    const fov = () => debug()?.camera.fov ?? 45;
    const islandOf = (animal: ArkAnimal | undefined): "wild" | "town" => (animal?.island === "town" ? "town" : "wild");
    const middle = (at: ArkLocated): Point => ({x: at.x, y: at.y + at.height * 0.45, z: at.z});
    /** CLIP-MACRO: its true body length (m) when it is shot at its own scale (under `MACRO_BELOW`), else null. */
    const macroOf = (id: string | null): number | null => {
        const animal = id ? byId.get(id) : undefined;
        if (!animal) return null;
        let metres: number;
        try {
            metres = arkBody(animal).metres;
        } catch {
            return null;
        }
        return Number.isFinite(metres) && metres > 0 && metres < MACRO_BELOW ? metres : null;
    };
    /** CLIP-MACRO: the macro view under way (its true length), or null: the scene's close-up held to it (`setNearCut`). */
    let macro: number | null = null;
    const setMacro = (metres: number | null) => {
        macro = metres;
        // (The nearest the camera comes: a little under its own length; the scene then keeps its floor and near plane at
        // its scale, `fitCloseUp`.)
        handle.setNearCut?.(null, metres === null ? null : Math.max(metres * 0.9, 0.003));
    };
    /**
     * CLIP-MACRO, from the last drawn frame's own depth (`drawnHidden`, one point at a time): which cells of the picture
     * have something drawn in front of the animal (nearer than its middle by most of its size), for the flat-shapes check.
     */
    const frontMask = (at: ArkLocated, metres: number): FrontMask | null => {
        const cam = debug()?.camera;
        if (!cam || !handle.drawnHidden) return null;
        cam.updateMatrixWorld();
        const mid = new Vector3(at.x, at.y + at.height * 0.45, at.z).applyMatrix4(cam.matrixWorldInverse);
        const depth = -mid.z - Math.max(at.length, at.height, metres) * 0.75;
        if (depth <= cam.near) return null;
        const forward = new Vector3();
        cam.getWorldDirection(forward);
        const cols = 6;
        const rows = 8;
        const cells: boolean[] = [];
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
            const ray = new Vector3(((c + 0.5) / cols) * 2 - 1, 1 - ((r + 0.5) / rows) * 2, 0.5).unproject(cam).sub(cam.position).normalize();
            const p = cam.position.clone().addScaledVector(ray, depth / Math.max(ray.dot(forward), 1e-3));
            cells.push((handle.drawnHidden([{x: p.x, y: p.y, z: p.z, slack: 0}]) ?? 0) > 0.5);
        }
        return {cols, rows, cells};
    };
    /**
     * CLIP-MACRO: whether a drawn surface is at its feet in the picture (the ground, a wall, a leaf it stands on), from
     * the frame's own depth: points just under its feet, along and across its body, each with something drawn no further
     * than a couple of its lengths past it. One drawn in the air has the land metres behind it there. Null without depth.
     */
    const footing = (at: ArkLocated, metres: number): number | null => {
        if (!handle.drawnHidden) return null;
        const tol = Math.max(metres * 2, 0.01);
        const feet = at.y - at.height * 0.5 - Math.max(at.height * 0.3, 0.001);
        const s = Math.sin(at.yaw);
        const c = Math.cos(at.yaw);
        const L = Math.max(at.length, metres);
        const points = [[0, 0], [0.35, 0], [-0.35, 0], [0, 0.3], [0, -0.3]].map(([a, b]) => ({x: at.x + s * L * a + c * L * b, y: feet, z: at.z + c * L * a - s * L * b, slack: -tol}));
        let on = 0;
        for (const point of points) on += (handle.drawnHidden([point]) ?? 0) > 0.5 ? 1 : 0;
        return on / points.length;
    };
    /**
     * How far in front of a body point a drawn surface counts as hiding it (`drawnHidden`'s slack past its own half): 2 cm,
     * or in a macro view a share of its length; in a film's frames (the world moving: a tick on its walking host, a fly)
     * a body length, at least 4 mm, as the place it is drawn at and the one `locate` gives are a frame apart.
     */
    const hideSlack = (at: ArkLocated, film = false) => Math.min(at.length, at.height) * 0.5 + (macro === null ? 0.02 : film ? Math.max(macro, 0.004) : Math.max(macro * 0.3, 0.001));

    /**
     * Who to film, best first (the honest fallbacks): the moment's animal (with its young), else ones of its kind aboard
     * (its zone's first, the wild island's first), else its zone. Nothing stands in for anyone: a fallback is filmed as
     * itself, and the moment's words (drawn by the apps) still say what happened.
     */
    const candidates = (target: ClipTarget): ClipShot[] => {
        const own = target.animalId ? byId.get(target.animalId) : undefined;
        const out: ClipShot[] = [];
        if (!target.wide && own) out.push({mode: "animal", subject: own.id, with: target.withIds.filter((id) => byId.has(id)), zone: own.zone, island: islandOf(own), why: "the moment's animal"});
        if (!target.wide && target.speciesProfileId) {
            const kind = own?.kind_species_profile_id ?? null;
            const zone = target.zone ?? own?.zone ?? null;
            const same = snapshot.animals.filter((animal) => animal.id !== own?.id && (animal.species_profile_id === target.speciesProfileId || (kind && (animal.kind_species_profile_id === kind || animal.species_profile_id === kind))));
            same.sort((a, b) => Number(b.zone === zone) - Number(a.zone === zone) || Number(islandOf(b) === "wild") - Number(islandOf(a) === "wild") || a.id.localeCompare(b.id));
            for (const pick of same.slice(0, 3)) out.push({mode: "kind", subject: pick.id, with: [], zone: pick.zone, island: islandOf(pick), why: own ? "its animal could not be brought into view: one of its kind" : "one of its kind (its animal is no longer aboard)"});
        }
        const zone = target.zone ?? own?.zone ?? null;
        const inZone = snapshot.animals.filter((animal) => zone && animal.zone === zone);
        const wildCount = inZone.filter((animal) => islandOf(animal) === "wild").length;
        out.push({mode: "zone", subject: null, with: [], zone, island: wildCount >= inZone.length / 2 ? "wild" : "town", why: target.wide ? "a wide shot of its zone" : "nothing of its kind could be filmed: its zone"});
        return out;
    };
    const resolve = (target: ClipTarget): ClipShot => candidates(target)[0];

    /** The scene's own way to an animal anywhere (either island): selected, its camera flown there, until it is drawn. */
    // SNAP-ROBUST (the owner's Manta Ray, 45 m down in the open ocean): `locate` also answers for one not drawn (where
    // its loop has it), so only a drawn one counts as in view; the others are flown to like any other.
    const bringIntoView = async (id: string): Promise<ArkLocated | null> => {
        if (handle.locate(id)?.shown === true) return handle.locate(id);
        handle.select(id, true);
        let at: ArkLocated | null = null;
        for (let i = 0; i < 12 * FPS && at?.shown !== true; i++) {
            clock.tick(1000 / FPS);
            if (i % 10 === 0) await new Promise((resolve) => setTimeout(resolve, 15));
            at = handle.locate(id);
        }
        handle.select(null);
        return at ?? handle.locate(id);
    };

    // The shot under way.
    /** STORY-DIRECTOR: a beat's size in the picture (a wide shot small, a close-up big); null: the clip's own 30-50%. */
    let lookFill: {least: number; most: number} | null = null;
    let shot: ClipShot | null = null;
    let tracked: Point | null = null;
    let base: ArkCameraView | null = null;
    let distance = 10;
    let index = 0;
    let total = 240;
    let zonePlaces: Point[] = [];
    /**
     * FRIENDS-TOGETHER (2026-12-19): a cooperation moment under way (`together`): the plan (`together-film.ts`), who plays each
     * role, the film's start on the shared clock (null during the unrecorded settle: the poses hold their first moment), the
     * beat the camera is on and its fixed angle for that beat.
     */
    let film: {plan: TogetherPlan; ids: Record<TogetherRole, string | null>; startMs: number | null; beat: TogetherBeat | null; angle: {azimuth: number; polar: number} | null} | null = null;
    let cast: ArkCast | null = null;
    const filmT = () => (film?.startMs == null ? 0 : Math.max(0, (arkNowMs() - film.startMs) / 1000));

    const exposure = () => {
        const dark = clamp01((1 - daylightAt(islandHours(arkEpochSeconds() * 1000)).daylight) / 0.75);
        handle.setExposure?.(1 + (NIGHT_EXPOSURE - 1) * dark, 1 + (NIGHT_FILL - 1) * dark);
        return dark;
    };
    /**
     * NIGHT-LIGHT: a still's own light (`night-light.ts`), never the clips' lift above: the Ark's night with a little of
     * its sky, then metered on what the picture shows (`metered`). `stops`: the ladder's brighter try. By day: as it is.
     */
    let oldLight = false;
    const stillLight = (gain = 1, stops = 0, night = STILL_NIGHT) => {
        if (oldLight) return exposure();
        const dark = clamp01((1 - daylightAt(islandHours(arkEpochSeconds() * 1000)).daylight) / 0.75);
        const look = stillLook(dark, night);
        handle.setExposure?.(look.exposure * gain * 2 ** stops, look.fill);
        return dark;
    };
    /** The picture taken, metered after dark (up to three more looks: each corrects the filmic curve). */
    const metered = (take: () => HTMLCanvasElement, span: number[] | null, stops = 0, night = STILL_NIGHT) => {
        let gain = 1;
        const dark = stillLight(gain, stops, night);
        let picture = take();
        for (let look = 0; look < 3 && dark > 0 && !oldLight; look++) {
            const next = meterGain(readLight(picture, span), gain, dark);
            if (Math.abs(Math.log2(next / gain)) < 0.12) break;
            gain = next;
            stillLight(gain, stops, night);
            picture = take();
        }
        return {picture, gain: Math.round(gain * 100) / 100};
    };
    const bodies = () => (shot ? [shot.subject, ...shot.with].filter((id): id is string => Boolean(id)).map((id) => handle.locate(id)).filter((at): at is ArkLocated => Boolean(at)) : []);
    const zoneCentre = (): Point | null => {
        if (!shot?.zone) return null;
        const points = snapshot.animals.filter((animal) => animal.zone === shot!.zone && islandOf(animal) === shot!.island).map((animal) => handle.locate(animal.id)).filter((at): at is ArkLocated => Boolean(at)).map((at) => ({x: at.x, y: at.ground, z: at.z}));
        if (!points.length) return null;
        // (The middle of the zone's animals, by the median: one far stray does not drag the shot to open sea.)
        const xs = points.map((p) => p.x).sort((a, b) => a - b);
        const zs = points.map((p) => p.z).sort((a, b) => a - b);
        const mx = xs[Math.floor(xs.length / 2)];
        const mz = zs[Math.floor(zs.length / 2)];
        zonePlaces = points.filter((p) => Math.hypot(p.x - mx, p.z - mz) < 40).slice(0, 24);
        const ys = zonePlaces.map((p) => p.y).sort((a, b) => a - b);
        return {x: mx, y: ys.length ? ys[Math.floor(ys.length / 2)] : 0, z: mz};
    };

    /** The view at a moment of the shot (u: 0..1 through it). */
    const viewAt = (u: number): ArkCameraView | null => {
        if (!shot || !base) return null;
        if (shot.mode === "zone") {
            return {target: base.target, distance: lerp(base.distance, base.distance * 0.88, ease(u)), polar: lerp(base.polar, base.polar + 0.03, ease(u)), azimuth: base.azimuth + 0.2 * u};
        }
        const all = bodies();
        const subject = shot.subject ? handle.locate(shot.subject) : null;
        if (subject) {
            // The middle of who is framed (the subject weighed double), followed softly.
            const parts = all.length ? all : [subject];
            const w = parts.map((at, i) => (i === 0 ? 2 : 1));
            const sum = w.reduce((a, b) => a + b, 0);
            const want = {x: parts.reduce((s, at, i) => s + middle(at).x * w[i], 0) / sum, y: parts.reduce((s, at, i) => s + middle(at).y * w[i], 0) / sum, z: parts.reduce((s, at, i) => s + middle(at).z * w[i], 0) / sum};
            // (CLIP-MACRO: a tiny one crosses its own picture in a moment: followed more tightly.)
            const follow = macro !== null ? 0.45 : 0.18;
            tracked = tracked ? {x: lerp(tracked.x, want.x, follow), y: lerp(tracked.y, want.y, follow), z: lerp(tracked.z, want.z, follow)} : want;
            // Its size in the picture held at 30–50% (measured through the lens, `replay/fill.ts`), the others kept in.
            const view: ArkCameraView = {target: tracked, distance, polar: base.polar, azimuth: base.azimuth + 0.045 * u * (total / FPS)};
            // (CLIP-MACRO: a tiny one as big in the film as in its macro still.)
            const fill = arkFillScale(view, subject, all.length ? all : [subject], aspect(), fov(), macro !== null ? MACRO_FILL : lookFill ?? undefined);
            // (Everyone framed in the picture, with a margin: further back while any of them is outside it.)
            const span = arkBodiesSpan(view, all.length ? all : [subject], aspect(), fov());
            // CLIP-VOICES (owner 12-20, "no shaking"): the fill and the margin no longer fight (in, in, then a fixed 1.25
            // out: a zoom pumping at 10 Hz); the margin asks for just enough, small changes are let be, the step is eased.
            // (A macro view keeps its quicker fit: a speck crosses its own picture in a moment.)
            distance = steadyDistance(distance, steadyScale(fill, span, {x: 0.8, y: 0.75}), macro !== null ? {rate: 0.1, maxStep: 0.012, dead: 0.03} : {});
        }
        const target = tracked ?? base.target;
        return {target, distance: distance * (1 - 0.05 * ease(u)), polar: base.polar, azimuth: base.azimuth + 0.045 * u * (total / FPS)};
    };

    /**
     * FRIENDS-TOGETHER: the camera of a cooperation film at its beat (`together-film.ts`): `notice` looks from the lookout's
     * side toward the hunter (the hunter beyond it in the picture), `react` holds the helped one and the hunter side on, and
     * `together` both friends. Each beat is a cut: its angle is chosen once (clear of trunks and hills, the scene's
     * `clearView`), then held while the camera follows and keeps everyone of the beat in the picture.
     */
    const filmView = (): ArkCameraView | null => {
        if (!film) return null;
        const t = filmT();
        const beat = togetherBeatAt(film.plan, t);
        const ats = beat.focus.map((role) => film!.ids[role]).filter((id): id is string => Boolean(id)).map((id) => handle.locate(id)).filter((at): at is ArkLocated => Boolean(at));
        if (!ats.length) return null;
        const main = ats[0];
        const cut = film.beat !== beat;
        const mids = ats.map(middle);
        const towardId = beat.toward ? film.ids[beat.toward] : null;
        const towardAt = towardId ? handle.locate(towardId) : null;
        const toward = towardAt ? middle(towardAt) : null;
        const want: Point = {x: mids.reduce((s, p) => s + p.x, 0) / mids.length, y: mids.reduce((s, p) => s + p.y, 0) / mids.length, z: mids.reduce((s, p) => s + p.z, 0) / mids.length};
        if (cut || !film.angle) {
            film.beat = beat;
            tracked = want;
            let azimuth: number;
            let polar: number;
            if (beat.from_side && toward) {
                // Looking from it toward the hunter: the camera behind it, a little to the side; down from above for a high one.
                const dx = toward.x - mids[0].x;
                const dz = toward.z - mids[0].z;
                azimuth = Math.atan2(-dx, -dz) + 0.35;
                const up = mids[0].y - main.ground;
                polar = up > 3 ? 1.0 : up > 1 ? 1.12 : 1.25;
            } else if (ats.length > 1) {
                // Side on to the two (the line between them across the picture's height in a tall frame: a three-quarter angle).
                const dx = mids[1].x - mids[0].x;
                const dz = mids[1].z - mids[0].z;
                azimuth = Math.atan2(dx, dz) + Math.PI / 2 - 0.5;
                polar = 1.18;
            } else {
                azimuth = main.yaw + 0.6;
                polar = 1.2;
            }
            const spread = Math.max(...mids.map((p) => Math.hypot(p.x - want.x, p.y - want.y, p.z - want.z)), 0);
            distance = Math.min(Math.max(spread * 2.4 + Math.max(...ats.map((a) => a.length)) * 3, 0.8), 90);
            const clear = handle.clearView?.(want, distance, polar, azimuth, ats.map((a) => ({x: a.x, y: a.y, z: a.z}))) ?? {polar, azimuth};
            film.angle = {azimuth: clear.azimuth, polar: Math.min(Math.max(clear.polar, 0.85), 1.35)};
            // (A cut lands framed: the fit is run to its end at once, not eased in.)
            for (let k = 0; k < 6; k++) {
                const v: ArkCameraView = {target: want, distance, polar: film.angle.polar, azimuth: film.angle.azimuth};
                const scale = steadyScale(arkFillScale(v, main, ats, aspect(), fov()), arkBodiesSpan(v, ats, aspect(), fov()), {x: 0.8, y: 0.72});
                distance = Math.min(Math.max(distance * scale, 0.5), 120);
            }
        }
        tracked = tracked ? {x: lerp(tracked.x, want.x, 0.2), y: lerp(tracked.y, want.y, 0.2), z: lerp(tracked.z, want.z, 0.2)} : want;
        const drift = (t - beat.from) * 0.03;
        const view: ArkCameraView = {target: tracked, distance, polar: film.angle!.polar, azimuth: film.angle!.azimuth + drift};
        // (CLIP-VOICES: steady, as `viewAt`: no fixed 1.25 push out against the fill's pull in.)
        const scale = steadyScale(arkFillScale(view, main, ats, aspect(), fov()), arkBodiesSpan(view, ats, aspect(), fov()), {x: 0.8, y: 0.72});
        distance = Math.min(Math.max(steadyDistance(distance, scale), 0.5), 120);
        return {...view, distance};
    };

    const onScreen = (id: string | null) => {
        const cam = debug()?.camera;
        const at = id ? handle.locate(id) : null;
        if (!cam || !at) return {in: false, shown: false, x: NaN, y: NaN, at: null as Point | null};
        const v = new Vector3(at.x, at.y + at.height * 0.45, at.z).project(cam);
        return {in: Math.abs(v.x) <= 0.92 && Math.abs(v.y) <= 0.92 && v.z < 1, shown: at.shown !== false, x: v.x, y: v.y, at: {x: at.x, y: at.y, z: at.z}};
    };
    /** Where the camera really is (the scene may hold it off the ground or out of a trunk): for the log. */
    const eye = () => {
        const cam = debug()?.camera;
        const view = handle.view();
        if (!cam) return null;
        const r = (n: number) => Math.round(n * 100) / 100;
        return {eye: [r(cam.position.x), r(cam.position.y), r(cam.position.z)], target: [r(view.target.x), r(view.target.y), r(view.target.z)], distance: r(cam.position.distanceTo(new Vector3(view.target.x, view.target.y, view.target.z))), asked: r(view.distance)};
    };

    const set = (view: ArkCameraView | null) => {
        if (!view) return;
        const d = debug();
        if (d) {
            // (CLIP-MACRO: a macro view comes to within millimetres.)
            d.controls.minDistance = macro !== null ? 0.002 : 0.05;
            d.controls.maxDistance = 100000;
        }
        handle.setView(view);
        cone(view);
        // The recorder's lens (GROWTH moments v2): focused on who is filmed, a shallow depth of field; its depth pass is
        // also what tells whether the subject was really seen. (CLIP-MACRO: less in a macro view, where the depth across
        // the animal is a large share of the distance: shallow, the animal itself sharp.)
        handle.filmFocus?.(shot?.mode === "zone" ? null : {distance: view.distance, aperture: macro !== null ? 0.3 : 0.55});
    };

    /** The leaves and ground plants between the camera and who is filmed dissolve (the replay shot's own way, `near-fade.ts`); the animals never do. */
    // Ark snaps: no dissolving cone of leaves in a snap film (it reads as a hole in the plants; the stills have none).
    let snapMode = false;
    /** STORY-DIRECTOR: a story shot dissolves the leaves across more of the picture (near leaf cards crossed the frame). */
    let coneTan = 0.24;
    const cone = (view: ArkCameraView) => {
        const all = shot?.mode === "zone" || snapMode ? [] : bodies();
        if (!all.length) {
            handle.setNearCone?.(null);
            handle.setGroundClear?.(null);
            return;
        }
        const far = Math.max(...all.map((at) => Math.hypot(at.x - view.target.x, at.y - view.target.y, at.z - view.target.z) + Math.max(at.length, at.height) * 0.8));
        handle.setNearCone?.({tan: coneTan, end: view.distance + far});
        handle.setGroundClear?.(all.map((at) => ({x: at.x, z: at.z, r: Math.min(Math.max(at.length, 0.25) * 0.9 + 0.25, 2.5)})));
    };

    /** What the scene draws an animal doing now: its reactive action, its day's behaviour and rest, and whether a sleep clip
     *  of its rig is what is drawn (and at what weight), for the words beside a still or a film. */
    const drawnOf = (id: string) => {
        const reactive = handle.reactive?.(id) ?? null;
        const t = (window as unknown as {__arkDebug?: {traceOf?: (id: string) => Record<string, unknown> | null}}).__arkDebug?.traceOf?.(id) ?? null;
        return {
            reactive: reactive ? {action: reactive.action, crouch: reactive.crouch} : null,
            behaviour: handle.behaviour?.(id) ?? null,
            rest: handle.rest?.(id) ?? null,
            act: handle.locate(id)?.act ?? null,
            awake: handle.locate(id)?.awake ?? null,
            sleepClip: t ? {rigged: t.rigged === true, sleepClipped: t.sleepClipped === true, rigWeight: typeof t.rigWeight === "number" ? Math.round(t.rigWeight * 100) / 100 : null} : null
        };
    };
    const api = {
        drawn: (id: string) => drawnOf(id),
        /** SNAP-ROBUST: the model it is drawn with (for its portrait). */
        slugOf: (id: string) => byId.get(id)?.model_slug ?? null,
        /** SNAP-NEW: whether this animal is in the page's world (one that arrived after its read is not). */
        has: (id: string) => byId.has(id),
        /**
         * SNAP-NEW (Ark snaps, `ark-snaps/catch-up.mjs`): a fresh read of who is aboard handed to the page as it is, by the
         * scene's own `update` (as /ark's refresh does), no remount. The world then runs on until their models are in and
         * an arrival's entrance has played, so the still is of it standing where it is. (Not until `locate` knows it: a
         * herd's other members and people never are, until the shot itself brings the one asked forward.)
         */
        update: async (read: unknown, ids: string[] = []) => {
            const next = decodeArkSnapshot(((read as {snapshot?: unknown}).snapshot ?? read) as never);
            if (!next) throw new Error("the fresh read did not decode");
            snapshot = anonymous(next);
            byId.clear();
            for (const animal of snapshot.animals) byId.set(animal.id, animal);
            pinArkClock(realNow() / 1000);
            // (The page's own clock is the recorder's: the real time taken is counted on the world's.)
            const began = realNow();
            handle.update(snapshot);
            const wanted = ids.filter((id) => byId.has(id));
            const slugs = Array.from(new Set(wanted.map((id) => byId.get(id)!.model_slug).filter((slug): slug is string => Boolean(slug))));
            if (slugs.length) await handle.preload(slugs);
            const from = realNow();
            let frames = 0;
            // (The entrance plays on world time: that many frames of it, then until each is laid out and the models in.)
            while (realNow() - from < 30_000) {
                clock.tick(1000 / FPS);
                frames += 1;
                await new Promise((resolve) => setTimeout(resolve, 5));
                if (frames >= 2 * FPS && !handle.loading()) break;
            }
            console.log(`[clips] fresh read taken: ${snapshot.animals.length} animals, ${realNow() - began} ms`);
            return {animals: snapshot.animals.length};
        },
        /** SNAP-ROBUST (measurement only): the next shot's world at this time (epoch ms), or null: the page's own. */
        setClock: (at: number | null) => {
            offset = typeof at === "number" && Number.isFinite(at) && at > 0 ? at - Date.now() : pageOffset;
        },
        /** NIGHT-LIGHT (measurement only): stills with the light they had before (a "before"). */
        setOldLight: (on: boolean) => {
            oldLight = on;
        },
        snapMode: (on: boolean) => {
            snapMode = on;
        },
        /** The drawn surfaces under it and its gap over the drawn ground (`__arkDebug.under`): a float or a missing shadow. */
        under: (id: string) => (window as unknown as {__arkDebug?: {under?: (id: string) => unknown}}).__arkDebug?.under?.(id) ?? null,
        ready: true,
        counts: () => ({animals: snapshot.animals.length, attached: handle.attached(), loading: handle.loading(), island: handle.island(), asOf: snapshot.as_of ?? null}),
        resolve,
        darkNow: () => Math.round(clamp01((1 - daylightAt(islandHours(realNow())).daylight) / 0.75) * 100) / 100,
        /**
         * STORY-DIRECTOR (2026-12-19): the page's world at this time (epoch ms) from the next `prepare` on (a story beat filmed
         * at its own moment, as `together` does); null: back to the page's own time. Returns the world time it set.
         */
        /** STORY-DIRECTOR: the last drawn frame's share of flat blocks (a leaf or a stone at the lens: `pictureCheck`). */
        clutter: () => {
            const c = canvas();
            return c ? pictureCheck(c, null).flat : 0;
        },
        /**
         * STORY-DIRECTOR: the share of the last frame that is smooth and not water or sky (16 px blocks of a 180x320 copy,
         * luminance spread under 2.5): a leaf or a bank out of focus at the lens. A clear picture is mostly texture.
         */
        smooth: () => {
            const src = canvas();
            if (!src) return 0;
            const w = 180;
            const h = 320;
            const c = document.createElement("canvas");
            c.width = w;
            c.height = h;
            const g = c.getContext("2d", {willReadFrequently: true})!;
            g.drawImage(src, 0, 0, w, h);
            const px = g.getImageData(0, 0, w, h).data;
            let smooth = 0;
            let blocks = 0;
            for (let by = 0; by + 16 <= h; by += 16) for (let bx = 0; bx + 16 <= w; bx += 16) {
                let s1 = 0, s2 = 0, r = 0, gg = 0, b = 0;
                for (let y = by; y < by + 16; y++) for (let x = bx; x < bx + 16; x++) {
                    const i = (y * w + x) * 4;
                    const l = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
                    s1 += l;
                    s2 += l * l;
                    r += px[i];
                    gg += px[i + 1];
                    b += px[i + 2];
                }
                blocks += 1;
                const mean = s1 / 256;
                const sd = Math.sqrt(Math.max(s2 / 256 - mean * mean, 0));
                const blue = b >= r && b >= gg * 0.85 && b > r * 1.25;
                // (a dim block is the light's, at dawn or dusk, not a leaf at the lens)
                if (sd < 2.5 && mean > 40 && !blue) smooth += 1;
            }
            return blocks ? smooth / blocks : 0;
        },
        /** STORY-DIRECTOR: where these animals are now (world x, z), for a scene's side of the action. */
        positions: (ids: string[]) => Object.fromEntries(ids.map((id) => {
            const at = handle.locate(id);
            return [id, at ? {x: at.x, z: at.z} : null];
        })),
        worldAt: (ms: number | null) => {
            offset = ms === null ? pageOffset : ms - Date.now();
            return new Date(realNow()).toISOString();
        },
        prepare: async (target: ClipTarget, seconds: number, opts: {shownWait?: number; look?: {azimuth?: number; azimuthAbs?: number; polar?: number; scale?: number; fill?: {least: number; most: number}; cone?: number}} = {}) => {
            total = Math.round(seconds * FPS);
            lookFill = null;
            coneTan = opts.look?.cone ?? 0.24;
            // (STORY-DIRECTOR: a story film's camera is unseen: no animal backs off from it, swimming backwards)
            handle.setCameraUnseen?.(Boolean(opts.look));
            // The world at the real time of the recording.
            pinArkClock(realNow() / 1000);
            handle.setHours(null);
            handle.follow(null);
            handle.setWatchedCut?.(null);
            handle.setNearCone?.(null);
            handle.setGroundClear?.(null);
            let next: ClipShot | null = null;
            const tried: string[] = [];
            for (const candidate of candidates(target)) {
                shot = candidate;
                tracked = null;
                index = 0;
                if (handle.twoIslands() && handle.island() !== candidate.island) {
                    // (Across the strait first: the near island is the one drawn in full.)
                    const flown = handle.crossTo(candidate.island);
                    let done = false;
                    void flown.then(() => (done = true), () => (done = true));
                    for (let i = 0; i < 400 && !done; i++) {
                        clock.tick(1000 / FPS);
                        await new Promise((resolve) => setTimeout(resolve, 5));
                    }
                }
                if (candidate.mode === "zone") {
                    next = candidate;
                    break;
                }
                const slugs = Array.from(new Set([candidate.subject, ...candidate.with].filter((id): id is string => Boolean(id)).map((id) => byId.get(id)?.model_slug).filter((slug): slug is string => Boolean(slug))));
                if (slugs.length) await handle.preload(slugs);
                if (await bringIntoView(candidate.subject!)) {
                    // Its young: those drawn near it once the camera is there (a young one far off is left out of the picture).
                    const here = handle.locate(candidate.subject!)!;
                    candidate.with = candidate.with.filter((id) => {
                        const at = handle.locate(id);
                        return at && Math.hypot(at.x - here.x, at.y - here.y, at.z - here.z) < Math.max(2.5, here.length * 6);
                    });
                    next = candidate;
                    break;
                }
                tried.push(`${candidate.mode} ${candidate.subject?.slice(0, 8)} not drawn`);
            }
            if (!next) throw new Error("nothing to film");
            shot = next;
            if (tried.length) next.why = `${next.why} (${tried.join("; ")})`;
            let first: ArkLocated | null = next.subject ? handle.locate(next.subject) : null;
            if (next.mode === "zone") {
                // From well above the trees, looking out over the zone's ground (an establishing shot, not a close-up).
                const centre = zoneCentre() ?? handle.islandView?.(next.island).target ?? handle.homeView().target;
                const azimuth = Math.hypot(centre.x, centre.z) > 1 ? Math.atan2(centre.x, centre.z) : 0;
                // (About 140 m of the zone across an upright picture: the distance from the lens's own width.)
                const across = 2 * Math.atan(Math.tan((fov() * Math.PI) / 360) * aspect());
                const far = Math.min(Math.max(70 / Math.tan(across / 2), 90), 420);
                const clear = handle.clearView?.(centre, far, 1.12, azimuth, zonePlaces) ?? {polar: 1.12, azimuth};
                base = {target: centre, distance: far, polar: Math.min(Math.max(clear.polar, 1.0), 1.16), azimuth: clear.azimuth};
            } else {
                if (!first) throw new Error(`the subject ${next.subject} is not in the scene`);
                const length = Math.max(first.length, 0.05);
                distance = Math.min(Math.max(length * 3.2 + 0.3, 0.45), 60);
                // From in front and to one side of it (its face, not its back), clear of trunks and hills.
                // (STORY-DIRECTOR: a scene keeps one side of the action, the 180-degree rule: its own azimuth, turned a little)
                const want = opts.look?.azimuthAbs !== undefined ? opts.look.azimuthAbs + (opts.look.azimuth ?? 0) : first.yaw + 0.6;
                const places = bodies().map((at) => ({x: at.x, y: at.y, z: at.z}));
                const clear = handle.clearView?.(middle(first), distance, 1.2, want, places) ?? {polar: 1.2, azimuth: want};
                base = {target: middle(first), distance, polar: Math.min(Math.max(clear.polar, 1.0), 1.32), azimuth: clear.azimuth};
                // STORY-DIRECTOR: a beat's own angle (wide, close, low, from the side): turned, tilted and pushed from there.
                lookFill = opts.look?.fill ?? null;
                if (opts.look) {
                    distance = Math.min(Math.max(distance * (opts.look.scale ?? 1), 0.4), 90);
                    base = {...base, distance, polar: Math.min(Math.max(opts.look.polar ?? base.polar, 0.9), 1.5), azimuth: base.azimuth + (opts.look.azimuthAbs !== undefined ? 0 : opts.look.azimuth ?? 0)};
                }
                // The scene's own follow keeps its detail and height (a flyer); the town's walls between are not drawn.
                handle.follow(next.subject);
                if (next.island === "town") handle.setWatchedCut?.(next.subject);
            }
            set(base);
            // Frames without time passing until its models are in (two minutes at most).
            const until = realNow() + 120_000;
            let quiet = 0;
            // SNAP-ROBUST: a snap waits for its subject to be drawn only so long once the models are in (`shownWait`): one
            // the scene keeps undrawn (a tiny one under the leaf litter) was two minutes of nothing before its ladder.
            let loadedAt = 0;
            while (realNow() < until) {
                set(base);
                clock.tick(0);
                const seen = next.subject ? handle.locate(next.subject) : null;
                const loading = handle.loading();
                if (loading) loadedAt = 0;
                else if (!loadedAt) loadedAt = realNow();
                if (loading || (next.subject && seen?.shown === false)) quiet = 0;
                else if (!quiet) quiet = realNow();
                else if (realNow() - quiet > 1200) break;
                if (opts.shownWait && loadedAt && realNow() - loadedAt > opts.shownWait) break;
                await new Promise((resolve) => setTimeout(resolve, 60));
            }
            // Two seconds of the world unrecorded, the camera already on it (its smoothing settled), then the clip.
            for (let i = 0; i < 2 * FPS; i++) {
                set(viewAt(0));
                exposure();
                clock.tick(1000 / FPS);
            }
            index = 0;
            first = next.subject ? handle.locate(next.subject) : null;
            return {fov: Math.round(fov() * 10) / 10, shot: {mode: next.mode, subject: next.subject, with: next.with, zone: next.zone, island: next.island, why: next.why}, subject: first ? {x: first.x, y: first.y, z: first.z, length: first.length, height: first.height, act: first.act ?? null, shown: first.shown ?? null} : null, base, hour: Math.round(islandHours(arkEpochSeconds() * 1000) * 100) / 100, dark: Math.round(exposure() * 100) / 100, world: new Date(arkEpochSeconds() * 1000).toISOString()};
        },
        frame: (quality = 0.9) => {
            const u = total > 1 ? index / (total - 1) : 0;
            set(film ? filmView() : viewAt(u));
            exposure();
            clock.tick(1000 / FPS);
            const c = canvas();
            const image = c ? c.toDataURL("image/jpeg", quality) : "";
            // CLIP-VOICES (owner 12-20, "no shaking"): where the camera really was in this frame (after the scene's own
            // ground and trunk guards), and the distance it was asked for: LONGFORM-1's shake check (`camera-shake.mjs`).
            const lens = debug()?.camera;
            const forward = lens ? lens.getWorldDirection(new Vector3()) : null;
            const cam = lens && forward ? [lens.position.x, lens.position.y, lens.position.z, forward.x, forward.y, forward.z, handle.view().distance] : null;
            if (film) {
                // FRIENDS-TOGETHER: the beat's lead in the picture (the lookout, then the helped one, then both), and
                // which of the three were in it (the log's account of the film).
                const beat = togetherBeatAt(film.plan, filmT());
                const roles = (["helper", "helped", "hunter"] as const).filter((role) => film!.ids[role]);
                const inPicture: Record<string, boolean> = {};
                for (const role of roles) {
                    const s = onScreen(film.ids[role]);
                    inPicture[role] = s.in && s.shown;
                }
                const lead = film.ids[beat.focus[0]];
                let hidden: number | null = null;
                if (lead && index % 6 === 0 && handle.drawnHidden) {
                    const star = handle.locate(lead);
                    if (star) {
                        const slack = hideSlack(star, true);
                        hidden = handle.drawnHidden([0, 0.3, -0.3].map((k) => ({x: star.x + Math.sin(star.yaw) * star.length * k, z: star.z + Math.cos(star.yaw) * star.length * k, y: star.y + star.height * 0.2, slack})));
                    }
                }
                index += 1;
                return {index: index - 1, done: index >= total, image, seen: Boolean(lead && inPicture[beat.focus[0]]), hidden: hidden === null ? null : Math.round(hidden * 100) / 100, act: beat.name, roles: inPicture, probe: null, cam};
            }
            // (The picture's own depth, five times a second: how much of the subject's body the drawn frame hid, off the
            // picture or behind a plant or a trunk (`drawnHidden`, the GROWTH recorder's test). Null without the depth.)
            let hidden: number | null = null;
            if (shot?.subject && (index % 6 === 0) && handle.drawnHidden) {
                const star = handle.locate(shot.subject);
                if (star) {
                    const along = (k: number) => ({x: star.x + Math.sin(star.yaw) * star.length * k, z: star.z + Math.cos(star.yaw) * star.length * k});
                    const slack = hideSlack(star, true);
                    const points = [0, 0.3, -0.3, 0.42, -0.42].map((k) => ({...along(k), y: star.y + star.height * 0.15, slack}));
                    points.push({x: star.x, y: star.y + star.height * 0.4, z: star.z, slack});
                    hidden = handle.drawnHidden(points);
                }
            }
            const seen = shot?.subject ? onScreen(shot.subject) : {in: true, shown: true, x: 0, y: 0, at: null};
            const at = shot?.subject ? handle.locate(shot.subject) : null;
            index += 1;
            const probe = (index - 1) % FPS === 0 ? {screen: [Math.round(seen.x * 100) / 100, Math.round(seen.y * 100) / 100], shown: seen.shown, at: seen.at, camera: eye()} : null;
            return {index: index - 1, done: index >= total, image, seen: seen.in && seen.shown, hidden: hidden === null ? null : Math.round(hidden * 100) / 100, act: at?.act ?? null, probe, cam,
                // STORY-DIRECTOR: where the subject is drawn and which way it faces (the renderer's backwards-motion check), and
                // where it and its first companion are in the picture (-1..1; the name tags of the film's first seconds)
                pose: at ? {x: at.x, z: at.z, yaw: at.yaw, length: at.length} : null,
                screen: seen.in ? [Math.round(seen.x * 1000) / 1000, Math.round(seen.y * 1000) / 1000] : null,
                screen2: (() => {
                    const o = shot?.with?.[0] ? onScreen(shot.with[0]) : null;
                    return o && o.in && o.shown ? [Math.round(o.x * 1000) / 1000, Math.round(o.y * 1000) / 1000] : null;
                })()};
        },
        /**
         * Ark snaps (`scripts/ark-snaps/shoot.mjs`): what the scene itself says of an animal now, for the words beside its
         * still. Read only, nothing is acted: awake or asleep and its doing (the tap card's state), how it rests, who is
         * drawn near it (their kinds), the hour. Null when it is not in the scene.
         */
        about: (id: string, withIds: string[] = []) => {
            const at = handle.locate(id);
            const animal = byId.get(id);
            if (!at || !animal) return null;
            const behaviour = handle.behaviour?.(id) ?? null;
            const rest = handle.rest?.(id) ?? null;
            const reach = Math.max(6, at.length * 10);
            const skip = new Set([id, ...withIds]);
            const near: Array<{name: string; d: number}> = [];
            for (const other of snapshot.animals) {
                if (skip.has(other.id) || islandOf(other) !== islandOf(animal) || other.zone !== animal.zone) continue;
                const there = handle.locate(other.id);
                if (!there || there.shown === false) continue;
                const d = Math.hypot(there.x - at.x, there.y - at.y, there.z - at.z);
                if (d <= reach) near.push({name: other.kind_name || other.name, d});
            }
            near.sort((a, b) => a.d - b.d);
            // What is in its sight: the animals drawn ahead of it (within 70° of where it faces), the nearest first, on
            // its island, as far as an animal of its size sees well on the Ark (15 m, more for a big one).
            const sightReach = Math.max(15, at.length * 25);
            const ahead: Array<{id: string; name: string; species: string; d: number}> = [];
            for (const other of snapshot.animals) {
                if (other.id === id || islandOf(other) !== islandOf(animal)) continue;
                const there = handle.locate(other.id);
                if (!there || there.shown === false) continue;
                const dx = there.x - at.x;
                const dz = there.z - at.z;
                const d = Math.hypot(dx, there.y - at.y, dz);
                if (d > sightReach || d < 0.05) continue;
                const turn = Math.abs(((Math.atan2(dx, dz) - at.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
                if (turn > (70 * Math.PI) / 180) continue;
                ahead.push({id: other.id, name: other.kind_name || other.name, species: other.kind_species_profile_id || other.species_profile_id, d: Math.round(d * 10) / 10});
            }
            ahead.sort((a, b) => a.d - b.d);
            return {
                species: animal.kind_species_profile_id || animal.species_profile_id,
                height_m: Math.round(Math.max(at.y + at.height * 0.25 - at.ground, 0) * 100) / 100,
                ahead: ahead.slice(0, 6),
                in_water: (at.under ?? 0) > 0.05,
                awake: at.awake,
                act: at.act ?? null,
                asleep: behaviour?.asleep ?? !at.awake,
                doing: behaviour?.doing ?? null,
                airborne: behaviour?.airborne ?? false,
                rest,
                under: at.under ?? 0,
                near: Array.from(new Set(near.map((n) => n.name))).slice(0, 3),
                zone: animal.zone,
                island: islandOf(animal),
                area: animal.area ?? null,
                enclosure: animal.enclosure ?? null,
                hour: Math.round(islandHours(arkEpochSeconds() * 1000) * 100) / 100
            };
        },
        /**
         * Ark snaps: one phone-photo still of an animal already brought into view (`prepare`), through the scene's own
         * photo mode (no labels or rings, its depth of field and look): up to three low, three-quarter camera angles, each
         * checked (the animal in the picture and not hidden, its size, no dark band at an edge, no flat shapes from
         * geometry at the lens, sharp), the best kept. Also what the scene draws it doing (its reactive action, its rest,
         * its behaviour), so the words stored with the still are what the picture shows.
         */
        snap: async (id: string, withIds: string[] = [], opts: SnapOptions = {}) => {
            const photoApi = (handle as unknown as {photo?: () => {enter: () => void; exit: () => void; set: (s: Record<string, unknown>) => void; pick: (x: number, y: number) => unknown; capture: (o: {aspect: number | null; scale: number}) => HTMLCanvasElement}}).photo?.();
            const first = handle.locate(id);
            if (!first) return {error: "not in the scene"};
            const all = () => [id, ...withIds].map((other) => handle.locate(other)).filter((at): at is ArkLocated => Boolean(at));
            const dark = stillLight();
            // SNAP-ROBUST: the cutaway (the scene's own, as the tap card opens it for an underground animal) shows one down
            // in its burrow; it is closed again at the end.
            if (opts.cutaway) handle.setCutaway?.(true);
            // SNAP-ROBUST (the owner's Manta Ray on a call, 2026-12-19: all 8 angles "soft 1.0–2.0"): under the water the
            // scene's own murk softens every picture, so there the lens keeps all in focus (no depth of field) and the
            // sharpness floor is the water's (it still rejects a true blur); at night the haze lowers it a little too.
            const wet = (first.under ?? 0) > 0.05;
            const softFloor = opts.legacy ? 6 : wet ? 0.8 : dark > 0.5 ? 4 : 6;
            // CLIP-MACRO: a tiny one at its own scale (not under the water, where the murk is the picture's limit).
            const tiny = opts.legacy || opts.macro === false || wet ? null : macroOf(id);
            setMacro(tiny);
            photoApi?.enter();
            photoApi?.set({stops: oldLight ? Math.round((dark * 1.6 + (opts.stops ?? 0)) * 10) / 10 : 0, aperture: wet && !opts.legacy ? 0 : 0.35, filter: "natural"});
            // On a wall or a perch (well off the ground under it): the camera level with it, from the side.
            const lifted = first.y - first.height * 0.5 - first.ground > Math.max(first.height * 1.5, 0.15);
            // On something drawn: a surface under it, or (on a wall) beside it, within its own size. An animal drawn in
            // the air with nothing there (no wall, no branch) is not photographed.
            const dbg = (window as unknown as {__arkDebug?: {under?: (id: string, n?: {x: number; y: number; z: number}) => {hits: Array<{gap: number}>; drawnGround: number} | null; traceOf?: (id: string) => Record<string, unknown> | null}}).__arkDebug;
            const near = Math.max(first.height, first.length * 0.5, 0.08);
            const touching = (n?: {x: number; y: number; z: number}) => {
                const u = dbg?.under?.(id, n);
                return u ? u.hits.some((hit) => Math.abs(hit.gap) <= near) || (!n && Math.abs(u.drawnGround) <= near) : null;
            };
            const probes = [touching(), ...(lifted ? [{x: 1, y: 0, z: 0}, {x: -1, y: 0, z: 0}, {x: 0, y: 0, z: 1}, {x: 0, y: 0, z: -1}].map((n) => touching(n)) : [])];
            // SNAP-FIX (2026-12-19): a swimmer is held by the water (the probe leaves water out), and an animal the scene
            // rests on a perch is on a branch the probe cannot meet (the trees are instanced, left out with the animals):
            // neither is "in the air". Every other animal still needs something drawn under or beside it.
            const restNow = String(handle.rest?.(id) ?? "");
            // CLIP-MACRO (an orb weaver asleep in its web 43 cm up a wall, every angle "not on anything drawn"): a spider at
            // its own web, which the scene draws (`spider-webs-draw.ts`, threads the probe's ray does not meet), is held by it.
            const web = (window as unknown as {__arkWebs?: {web?: (id: string) => {hub: Point; radius: number} | null}}).__arkWebs?.web?.(id) ?? null;
            const onWeb = Boolean(web && Math.hypot(first.x - web.hub.x, first.y - web.hub.y, first.z - web.hub.z) <= web.radius + Math.max(first.length, 0.02));
            const held = (first.under ?? 0) > 0.05 || /water|swim|float/.test(restNow) || /perch|roost|branch|tree/.test(restNow) || onWeb;
            const grounded = held || probes.every((p) => p === null) || probes.some((p) => p === true);
            const polarLow = lifted ? 1.52 : 1.36;
            const tries: Array<Record<string, unknown>> = [];
            let best: {score: number; image: string; index: number} | null = null;
            // Three low three-quarter angles; if none passes (a wall or a fence close by), three from higher up.
            // SNAP-FIX (2026-12-19): and if still none (a small animal under leaves), two from well above, either side.
            // SNAP-ROBUST (owner 2026-12-19, "make this more robust"): "close" is the ladder's next try for one hidden by
            // plants: lower and nearer (under a bush's leaves), all round it, then straight down from close above it.
            const close = opts.angles === "close";
            // SNAP-ROBUST: "under" is the ladder's try for one under the water: the camera down at its depth, a little
            // below it looking up (the scene's own camera never goes under 1.36 rad on its own: the golden hook lets it).
            const underSet = opts.angles === "under";
            const goldenHook = window as unknown as {__arkGoldenCamera?: {maxPolar?: number; free?: boolean}};
            const goldenBefore = goldenHook.__arkGoldenCamera;
            if (underSet) goldenHook.__arkGoldenCamera = {maxPolar: 2.9, free: true};
            const yaws = close
                ? [first.yaw + 0.75, first.yaw - 0.75, first.yaw + Math.PI / 2, first.yaw - Math.PI / 2, first.yaw + Math.PI, first.yaw + 0.3]
                : opts.angles === "low" || underSet
                ? [first.yaw + 0.75, first.yaw - 0.75, first.yaw + Math.PI / 2 + 0.6]
                : [first.yaw + 0.75, first.yaw - 0.75, first.yaw + Math.PI / 2 + 0.6, first.yaw + 0.75, first.yaw - 0.75, first.yaw + Math.PI, first.yaw + 0.4, first.yaw - 2.4];
            for (let index = 0; index < yaws.length; index++) {
                if (!close && (index === 3 || index === 6) && best) break;
                const polar = underSet ? 1.72 : close ? (index < 5 ? 1.5 : 0.35) : index < 3 ? polarLow : index < 6 ? 1.12 : 0.8;
                const at = handle.locate(id);
                if (!at) break;
                const focus = middle(at);
                // (CLIP-MACRO: a few of its lengths, not a quarter of a metre more: the fill below brings it in from there.)
                let distance = tiny !== null ? Math.max(Math.max(at.length, tiny) * (close ? 2.2 : 3), 0.008) : Math.min(Math.max(at.length * (close ? 1.8 : 3) + (close ? 0.12 : 0.25), 0.1), 40);
                const clear = handle.clearView?.(focus, distance, polar, yaws[index], all().map((b) => ({x: b.x, y: b.y, z: b.z}))) ?? {polar, azimuth: yaws[index]};
                const fixed = close || underSet || index >= 6;
                const view: ArkCameraView = {target: focus, distance, polar: fixed ? polar : Math.min(Math.max(clear.polar, 1.15), 1.55), azimuth: fixed ? yaws[index] : clear.azimuth};
                // Its size held at about a third of the picture (the lens's own measure, `replay/fill.ts`); closer in the
                // close set (a little bigger in the picture, under the leaves).
                for (let k = 0; k < 4; k++) {
                    const scale = arkFillScale(view, at, all().length ? all() : [at], aspect(), fov(), tiny !== null ? MACRO_FILL : close ? {least: 0.38, most: 0.5} : {least: 0.3, most: 0.4});
                    distance = Math.min(Math.max(distance * scale, tiny !== null ? Math.max(tiny * 0.9, 0.003) : 0.06), 60);
                    view.distance = distance;
                }
                for (let k = 0; k < 14; k++) {
                    set(view);
                    // (No dissolving cone of leaves: in a still it reads as a round hole in the plants.)
                    handle.setNearCone?.(null);
                    clock.tick(1000 / FPS);
                }
                handle.filmFocus?.(null);
                const now = handle.locate(id) ?? at;
                const seen = onScreen(id);
                let hidden: number | null = null;
                if (handle.drawnHidden) {
                    const along = (k: number) => ({x: now.x + Math.sin(now.yaw) * now.length * k, z: now.z + Math.cos(now.yaw) * now.length * k});
                    const slack = hideSlack(now);
                    const points = [0, 0.3, -0.3, 0.42, -0.42].map((k) => ({...along(k), y: now.y + now.height * 0.15, slack}));
                    points.push({x: now.x, y: now.y + now.height * 0.4, z: now.z, slack});
                    hidden = handle.drawnHidden(points);
                }
                // CLIP-MACRO: what is drawn in front of it, and whether something drawn is at its feet (the frame's depth).
                const front = tiny !== null && seen.in ? frontMask(now, tiny) : null;
                const feet = tiny !== null && seen.in && !grounded ? footing(now, tiny) : null;
                const span = arkBodiesSpan(view, all().length ? all() : [now], aspect(), fov());
                // CLIP-MACRO: its size through the lens where the camera really is (the scene may have held it back or
                // lifted it): in a macro view that is the size checked.
                const realView = handle.view();
                const realSpan = arkBodiesSpan(realView, all().length ? all() : [now], aspect(), fov());
                const realFill = realSpan ? Math.max((realSpan[1] - realSpan[0]) / 2, (realSpan[3] - realSpan[2]) / 2) : 0;
                const fill = tiny !== null ? realFill : span ? Math.max((span[1] - span[0]) / 2, (span[3] - span[2]) / 2) : 0;
                // The photo through the scene's photo mode, its focus on the animal.
                const c = canvas();
                if (photoApi && c && seen.in) {
                    const rect = c.getBoundingClientRect();
                    photoApi.pick(rect.left + ((seen.x + 1) / 2) * rect.width, rect.top + ((1 - seen.y) / 2) * rect.height);
                }
                const {picture: shot, gain} = metered(() => (photoApi ? photoApi.capture({aspect: 1080 / 1350, scale: 1}) : c!), tiny !== null ? realSpan : span, opts.stops ?? 0);
                const check = pictureCheck(shot, tiny !== null ? realSpan : span, front);
                const why: string[] = [];
                // (SNAP-ROBUST: drawn this frame, strictly: one `locate` places without drawing it is not in the picture.)
                if (!seen.in || !seen.shown || (!opts.legacy && now.shown !== true)) why.push("not in the picture");
                if (hidden !== null && hidden > 0.35) why.push(`hidden ${hidden.toFixed(2)}`);
                // SNAP-ROBUST (the Manta Ray at night: a photo of the sea's top, it under it): the water's surface is not
                // in the depth the hidden test reads, so a camera above the water of one under it does not see it.
                const cam = debug()?.camera;
                const top = (now.under ?? 0) > 0.05 ? now.y + (now.under ?? 0) : now.y < -0.3 ? 0 : null;
                if (!opts.legacy && cam && top !== null && now.y + now.height * 0.5 < top - 0.05 && cam.position.y > top + 0.02) why.push("under the surface");
                if (fill < 0.2) why.push(`small ${fill.toFixed(2)}`);
                if (fill > 0.75) why.push(`too close ${fill.toFixed(2)}`);
                if (check.bars.length) why.push(`dark band ${check.bars.join(",")}`);
                if (check.flat > 0.04) why.push(`flat shapes ${check.flat.toFixed(3)}`);
                if (check.sharp < softFloor) why.push(`soft ${check.sharp.toFixed(1)}`);
                // SNAP-ROBUST: a picture too dark to see anything in (the night's own lift was not enough) is tried
                // again brighter (the ladder's "bright" rung), never sent as a black square.
                if (check.light < 12 && !opts.legacy) why.push(`dark ${check.light}`);
                if (!grounded && !(feet !== null && feet >= 0.6)) why.push("not on anything drawn");
                // (A big flat red shape in frame: the zoo's food item reads oddly up close; another angle is preferred.)
                const oddRed = check.red > 0.004 ? 0.8 : 0;
                const score = why.length ? -1 : (1 - (hidden ?? 0.2)) * 2 + (1 - Math.abs(fill - 0.38) * 2) + Math.min(check.sharp, 60) / 60 - (close ? index * 0.1 : index >= 6 ? 0.8 : index >= 3 ? 0.5 : 0) - oddRed;
                const image = shot.toDataURL("image/jpeg", 0.95);
                tries.push({index, polar: view.polar, azimuth: view.azimuth, distance: tiny !== null ? Math.round(view.distance * 10000) / 10000 : Math.round(view.distance * 100) / 100, real: Math.round(realView.distance * 10000) / 10000, realFill: Math.round(realFill * 100) / 100, macro: tiny, feet, front: front ? front.cells.filter(Boolean).length : null, hidden, fill: Math.round(fill * 100) / 100, ...check, gain, box: tiny !== null ? realSpan : span, why, score: Math.round(score * 100) / 100, image});
                if (score > 0 && (!best || score > best.score)) best = {score, image, index};
            }
            photoApi?.exit();
            setMacro(null);
            if (opts.cutaway) handle.setCutaway?.(null);
            if (underSet) goldenHook.__arkGoldenCamera = goldenBefore;
            return {
                best: best ? {index: best.index, image: best.image} : null,
                tries,
                lifted,
                dark,
                drawn: drawnOf(id)
            };
        },
        /**
         * SNAP-ROBUST (owner 2026-12-19: a promised picture always arrives, and is honest): where it is, when it cannot be
         * seen there. Not a picture of it; the words say so (`shown` in the stored state):
         *   den    the way into its burrow or den, where it is (it has gone in: the scene draws it under the ground);
         *   water  the water's surface over it (it is under);
         *   spot   its spot from a little way back (it is there, behind the leaves or the rocks);
         * A few angles round the place, each checked like a still (no dark band, no flat shapes at the lens, sharp, not
         * black), never for the animal itself; the best kept.
         */
        place: async (id: string, rung: "den" | "water" | "spot", stops = 0) => {
            const photoApi = (handle as unknown as {photo?: () => {enter: () => void; exit: () => void; set: (s: Record<string, unknown>) => void; pick: (x: number, y: number) => unknown; capture: (o: {aspect: number | null; scale: number}) => HTMLCanvasElement}}).photo?.();
            const at = handle.locate(id);
            if (!at) return {error: "not in the scene"};
            const dark = stillLight();
            photoApi?.enter();
            const wet = rung === "water" || (at.under ?? 0) > 0.05;
            photoApi?.set({stops: oldLight ? Math.round((dark * 1.6 + stops) * 10) / 10 : 0, aperture: wet ? 0 : rung === "spot" ? 0.2 : 0.3, filter: "natural"});
            const ground = Number.isFinite(at.ground) ? at.ground : at.y - at.height * 0.5;
            const size = Math.max(at.length, at.height, 0.15);
            // The point the picture is of: the ground where it is (a den's way in is there), or the water's top over it.
            const depth = at.under ?? (at.y < -0.5 ? -at.y : 0);
            // (Up a tree or on a roof, its spot is up there, not the ground under it: the owner's eagle, pipit and macaque
            // "spots" were bare grass.)
            const raised = rung === "spot" && at.y - ground > Math.max(size, 0.8);
            const focus = rung === "water" ? {x: at.x, y: at.y + depth, z: at.z} : raised ? {x: at.x, y: at.y, z: at.z} : {x: at.x, y: ground + Math.min(size * 0.15, 0.3), z: at.z};
            const distance = rung === "den" ? Math.min(Math.max(size * 3.2, 1.1), 12) : rung === "water" ? Math.min(Math.max(size * 4, 2.2), 20) : Math.min(Math.max(size * 6, raised ? 5 : 3), 30);
            const polars = rung === "den" ? [1.12, 1.12, 1.0, 0.85] : rung === "water" ? [1.0, 1.0, 0.8, 0.6] : raised ? [1.3, 1.3, 1.2, 1.1] : [1.08, 1.08, 0.95, 0.8];
            const yaws = [at.yaw + 0.75, at.yaw - 0.75, at.yaw + Math.PI, at.yaw + Math.PI / 2];
            const tries: Array<Record<string, unknown>> = [];
            let best: {score: number; image: string; index: number} | null = null;
            for (let index = 0; index < yaws.length; index++) {
                const clear = handle.clearView?.(focus, distance, polars[index], yaws[index], [{x: at.x, y: at.y, z: at.z}]) ?? {polar: polars[index], azimuth: yaws[index]};
                const view: ArkCameraView = {target: focus, distance, polar: Math.min(Math.max(clear.polar, polars[index] - 0.15), polars[index] + 0.2), azimuth: clear.azimuth};
                for (let k = 0; k < 14; k++) {
                    set(view);
                    handle.setNearCone?.(null);
                    clock.tick(1000 / FPS);
                }
                handle.filmFocus?.(null);
                const cam = debug()?.camera;
                const c = canvas();
                let onScreenNow = true;
                if (cam && c) {
                    const v = new Vector3(focus.x, focus.y, focus.z).project(cam);
                    onScreenNow = Math.abs(v.x) <= 0.9 && Math.abs(v.y) <= 0.9 && v.z < 1;
                    if (photoApi && onScreenNow) {
                        const rect = c.getBoundingClientRect();
                        photoApi.pick(rect.left + ((v.x + 1) / 2) * rect.width, rect.top + ((1 - v.y) / 2) * rect.height);
                    }
                }
                const {picture: shot, gain} = metered(() => (photoApi ? photoApi.capture({aspect: 1080 / 1350, scale: 1}) : c!), rung === "spot" ? arkBodiesSpan(handle.view(), [handle.locate(id) ?? at], aspect(), fov()) : null, stops);
                const check = pictureCheck(shot, null);
                const why: string[] = [];
                if (!onScreenNow) why.push("not in the picture");
                if (check.bars.length) why.push(`dark band ${check.bars.join(",")}`);
                if (check.flat > 0.04) why.push(`flat shapes ${check.flat.toFixed(3)}`);
                if (check.sharp < (wet ? 0.8 : 4)) why.push(`soft ${check.sharp.toFixed(1)}`);
                if (check.light < 12) why.push(`dark ${check.light}`);
                const score = why.length ? -1 : 1 + Math.min(check.sharp, 60) / 60 - index * 0.15;
                const image = shot.toDataURL("image/jpeg", 0.95);
                tries.push({index, rung, polar: view.polar, azimuth: view.azimuth, distance: Math.round(distance * 100) / 100, ...check, gain, box: null, why, score: Math.round(score * 100) / 100, image});
                if (score > 0 && (!best || score > best.score)) best = {score, image, index};
                if (best && index >= 1) break;
            }
            photoApi?.exit();
            return {best: best ? {index: best.index, image: best.image} : null, tries, dark, drawn: drawnOf(id)};
        },
        /**
         * SNAP-ROBUST: how the scene has it now, for the ladder's choice: drawn under its ground (gone into its burrow or
         * den, or down in an underground one's tunnel), under the water, its rest words. Read only.
         */
        whereabouts: (id: string) => {
            const at = handle.locate(id);
            if (!at) return null;
            const t = (window as unknown as {__arkDebug?: {traceOf?: (id: string) => {drawn?: {y: number} | null; ground?: number | null} | null}}).__arkDebug?.traceOf?.(id) ?? null;
            const ground = typeof t?.ground === "number" ? t.ground : at.ground;
            const base = typeof t?.drawn?.y === "number" ? t.drawn.y : at.y - at.height * 0.5;
            const sunk = Math.round((ground - base) * 100) / 100;
            const rest = String(handle.rest?.(id) ?? "");
            // (One out in the open ocean not drawn has no `under`: its depth is below the sea's top.)
            const under = at.under ?? (at.y < -0.5 ? -at.y : 0);
            return {sunk, below: sunk > Math.max(at.height * 0.3, 0.05) || /_den$|_burrow$/.test(rest), under: Math.round(under * 100) / 100, rest: rest || null, height: Math.round(at.height * 100) / 100, shown: at.shown !== false};
        },
        /**
         * Ark snaps, a photo from its eyes ("pov"): the camera at its own eye height and place for its size (a mouse's at
         * the ground, a giraffe's high, a bird's on its perch), a little ahead of its head so its body is behind the lens,
         * looking where it faces (or at `lookAt`, a thing in its sight), tilted a little down, a wide lens. Up to three
         * headings (where it faces, a little left, a little right), each checked like a still; the best kept.
         */
        pov: async (id: string, lookAt: string | null = null) => {
            const photoApi = (handle as unknown as {photo?: () => {enter: () => void; exit: () => void; set: (s: Record<string, unknown>) => void; capture: (o: {aspect: number | null; scale: number}) => HTMLCanvasElement}}).photo?.();
            const at = handle.locate(id);
            if (!at) return {error: "not in the scene"};
            handle.filmFocus?.(null);
            handle.setNearCone?.(null);
            handle.setGroundClear?.(null);
            // (Not following it: the follow keeps the camera off its body, a metre or two away.)
            handle.follow(null);
            handle.setWatchedCut?.(null);
            const dark = stillLight();
            photoApi?.enter();
            photoApi?.set({stops: oldLight ? Math.round(dark * 1.6 * 10) / 10 : 0, aperture: 0, lensMm: 24, filter: "natural"});
            const ahead = {x: Math.sin(at.yaw), z: Math.cos(at.yaw)};
            const eye = {x: at.x + ahead.x * at.length * 0.6, y: at.y + at.height * 0.3, z: at.z + ahead.z * at.length * 0.6};
            const target = lookAt ? handle.locate(lookAt) : null;
            const base = target ? Math.atan2(target.x - eye.x, target.z - eye.z) : at.yaw;
            // The point it looks at stays above the ground (the scene keeps the view's target out of the ground, which would
            // move the camera off its eyes): close ahead and level for a low animal, farther and a little down for a high one.
            const eyeUp = Math.max(eye.y - at.ground, 0.02);
            const reach = target ? Math.max(Math.hypot(target.x - eye.x, target.z - eye.z), 1) : Math.min(Math.max(eyeUp * 12, 2), 25);
            const down = target ? Math.atan2(eye.y - (target.y + target.height * 0.4), reach) : Math.min(0.14, Math.atan2(eyeUp * 0.5, reach));
            // SNAP-FIX (2026-12-19, every pov failed "camera moved ~1 m"): the scene lifts its camera off the ground by a
            // quarter of its distance to what it looks at (up to 1.2 m), and holds it under 1.36 rad of polar angle (no
            // looking level or up). The view's point is put just ahead of the eye instead (the same direction: only the
            // direction makes the picture), and the golden hook (development only) lets this one view look level or up.
            const far = Math.min(Math.max(eyeUp * 0.3, 0.08), 0.5);
            const tries: Array<Record<string, unknown>> = [];
            let best: {score: number; image: string; index: number} | null = null;
            const headings = [base, base + 0.35, base - 0.35];
            const goldenHook = window as unknown as {__arkGoldenCamera?: {maxPolar?: number; free?: boolean}};
            const goldenBefore = goldenHook.__arkGoldenCamera;
            goldenHook.__arkGoldenCamera = {maxPolar: 2.9, free: true};
            for (let index = 0; index < headings.length; index++) {
                const h = headings[index];
                const dir = {x: Math.sin(h) * Math.cos(down), y: -Math.sin(down), z: Math.cos(h) * Math.cos(down)};
                // The view looks at a point ahead; the camera sits at the eye (azimuth and polar from that point back to it).
                const look = {x: eye.x + dir.x * far, y: eye.y + dir.y * far, z: eye.z + dir.z * far};
                const view: ArkCameraView = {target: look, distance: far, polar: Math.acos(Math.min(Math.max(-dir.y, -1), 1)), azimuth: Math.atan2(-dir.x, -dir.z)};
                for (let k = 0; k < 14; k++) {
                    const d = debug() as {controls: {minDistance: number; maxDistance: number; maxPolarAngle?: number}} | null;
                    if (d) {
                        d.controls.minDistance = 0.01;
                        d.controls.maxDistance = 100000;
                        d.controls.maxPolarAngle = 2.9;
                    }
                    handle.setView(view);
                    clock.tick(1000 / FPS);
                }
                const c = canvas();
                const {picture: shot, gain} = metered(() => (photoApi ? photoApi.capture({aspect: 1080 / 1350, scale: 1}) : c!), null);
                const check = pictureCheck(shot, null);
                const cam = debug()?.camera;
                const moved = cam ? Math.hypot(cam.position.x - eye.x, cam.position.y - eye.y, cam.position.z - eye.z) : null;
                const why: string[] = [];
                if (check.bars.length) why.push(`dark band ${check.bars.join(",")}`);
                if (check.flat > 0.04) why.push(`flat shapes ${check.flat.toFixed(3)}`);
                if (check.sharp < 4) why.push(`soft ${check.sharp.toFixed(1)}`);
                if (check.light < 18) why.push(`dark ${check.light}`);
                // (The scene keeps a camera out of the ground and trunks: moved far from the eye, it is not its view.)
                if (moved !== null && moved > Math.max(at.height * 2, 0.6)) why.push(`camera moved ${moved.toFixed(2)} m`);
                const score = why.length ? -1 : 1 + Math.min(check.sharp, 60) / 60 - index * 0.1;
                const image = shot.toDataURL("image/jpeg", 0.95);
                tries.push({index, heading: Math.round(h * 100) / 100, moved: moved === null ? null : Math.round(moved * 100) / 100, ...check, gain, box: null, why, score: Math.round(score * 100) / 100, image});
                if (score > 0 && (!best || score > best.score)) best = {score, image, index};
            }
            goldenHook.__arkGoldenCamera = goldenBefore;
            photoApi?.exit();
            return {best: best ? {index: best.index, image: best.image} : null, tries, eye: {height_m: Math.round(Math.max(eye.y - at.ground, 0) * 100) / 100}, lookAt: target ? lookAt : null, dark};
        },
        /**
         * SNAP-ROBUST, the ladder's last rung: a portrait of its kind (its own rig, the model every one of its kind is
         * drawn with), standing at the Ark's landing as the chat's visitor stands there (`setVisitor`): clearly a
         * portrait, never "now" (`shown: portrait`). Taken like a still (the low angles, every check); the visitor goes.
         */
        portrait: async (slug: string) => {
            // SNAP-NEW: no portrait without a model: a person's slug ("human") and a placeholder kind are drawn as the
            // scene's plain white figure, never sent as a picture of anyone.
            if (slug === "human" || isArkPlaceholderSlug(slug)) return {error: `no model to portray (${slug})`, tries: []};
            handle.follow(null);
            handle.setWatchedCut?.(null);
            if (handle.twoIslands() && handle.island() !== "wild") {
                const flown = handle.crossTo("wild");
                let done = false;
                void flown.then(() => (done = true), () => (done = true));
                for (let i = 0; i < 400 && !done; i++) {
                    clock.tick(1000 / FPS);
                    await new Promise((resolve) => setTimeout(resolve, 5));
                }
            }
            await handle.preload([slug]);
            const id = handle.setVisitor?.({slug, name: "", label: ""} as never) ?? null;
            if (!id) return {error: "no visitor"};
            try {
                // (The visitor always has a place, so `bringIntoView` would not fly: selected, the scene's own flight takes
                // the camera to it at the landing, and its models load there.)
                handle.select(id, true);
                handle.follow(id);
                const until = realNow() + 25_000;
                let quiet = 0;
                while (realNow() < until) {
                    clock.tick(1000 / FPS);
                    const seen = handle.locate(id);
                    if (handle.loading() || seen?.shown !== true) quiet = 0;
                    else if (!quiet) quiet = realNow();
                    else if (realNow() - quiet > 1200) break;
                    await new Promise((resolve) => setTimeout(resolve, 20));
                }
                handle.select(null);
                if (handle.locate(id)?.shown !== true) return {error: "the portrait was not drawn at the landing", tries: []};
                // (The page's own still, through the window: `api` is still being built here.)
                return await (window as unknown as {__clips: {snap: (id: string, withIds: string[], opts: SnapOptions) => Promise<unknown>}}).__clips.snap(id, [], {angles: "low"});
            } finally {
                handle.follow(null);
                handle.setVisitor?.(null);
            }
        },
        /**
         * SNAP-NEW, a person (owner 2026-12-24, caught a human and was promised a photo): people are never scene entries
         * (`locate` knows nothing of them; the town draws them as its own figures, a look by a hash of their id, never a
         * likeness), so their photo is of that figure where the town has it now: at home, out walking, on the beach. The
         * scene's own selection flies there; the camera in front of them (indoors, through their room's open front).
         * `error` when they are not drawn (at work, away): there is no model of them to stand in.
         */
        person: async (id: string) => {
            if (!byId.has(id)) return {error: "not in the page's world", tries: []};
            type Person = {id: string; what: string; pose: string; x: number; y: number; z: number; yaw: number; face?: number};
            const find = () => (window as unknown as {__arkDebug?: {people?: () => {out: Person[]}}}).__arkDebug?.people?.().out.find((h) => h.id === id) ?? null;
            const step = async (frames: number) => {
                for (let i = 0; i < frames; i++) {
                    clock.tick(1000 / FPS);
                    if (i % 5 === 0) await new Promise((resolve) => setTimeout(resolve, 5));
                }
            };
            shot = null;
            // (The town at this moment, as `prepare` has it: the page's world otherwise stands where its last shot left it.)
            pinArkClock(realNow() / 1000);
            handle.setHours(null);
            handle.follow(null);
            handle.setWatchedCut?.(null);
            if (handle.twoIslands() && handle.island() !== "town") {
                const flown = handle.crossTo("town");
                let done = false;
                void flown.then(() => (done = true), () => (done = true));
                for (let i = 0; i < 400 && !done; i++) await step(1);
            }
            handle.select(id, true);
            const until = realNow() + 20_000;
            await step(3 * FPS);
            while (realNow() < until && (!find() || handle.loading())) await step(5);
            handle.select(null);
            const first = find();
            if (!first) return {error: "indoors or away: not drawn in the town now", tries: []};
            const photoApi = (handle as unknown as {photo?: () => {enter: () => void; exit: () => void; set: (s: Record<string, unknown>) => void; capture: (o: {aspect: number | null; scale: number}) => HTMLCanvasElement}}).photo?.();
            const dark = stillLight();
            const lying = first.pose === "lie" || first.pose === "sleep" || first.what === "sleep";
            // (Lying, the figure is tipped back from its feet: it lies behind `yaw` from the point it is placed at, `along`
            // metres that way. A sleeper's head is down in the pillow, so the picture is of them in their room, the bed
            // whole, without the night's lift that burns the bed white; never a close-up.)
            const spot = (h: Person, along: number, up: number) => ({x: h.x - Math.sin(h.yaw) * along, y: h.y + up, z: h.z - Math.cos(h.yaw) * along});
            const aim = (h: Person) => (lying ? spot(h, 0.8, 0.6) : spot(h, 0, 0.95));
            photoApi?.enter();
            photoApi?.set({stops: !oldLight ? 0 : lying ? -0.5 : Math.round(dark * 1.6 * 10) / 10, aperture: 0.2, filter: "natural"});
            const front = first.face ?? first.yaw;
            const tries: Array<Record<string, unknown>> = [];
            let best: {score: number; image: string; index: number} | null = null;
            // (Indoors: from their room's front only. Out of doors: round them, then from higher up.)
            const turns = first.face !== undefined ? [0, 0.3, -0.3, 0.55, -0.55] : [0.5, -0.5, 0, 1.4, -1.4, Math.PI, 0.5, -0.5];
            for (let index = 0; index < turns.length; index++) {
                if (index >= 3 && best && best.score > 3) break;
                const at = find();
                if (!at) break;
                const view: ArkCameraView = {target: aim(at), distance: lying ? (index >= 3 ? 4.4 : 5.4) : index >= 3 ? 3.4 : 4.6, polar: lying ? 1.12 : index >= 6 ? 1.05 : 1.38, azimuth: front + turns[index]};
                for (let k = 0; k < 14; k++) {
                    set(view);
                    handle.setNearCone?.(null);
                    clock.tick(1000 / FPS);
                }
                handle.filmFocus?.(null);
                const now = find() ?? at;
                // (Across the body too, as the camera sees it: a sign's post a hand to one side of the middle hid half of them.)
                const points = lying
                    ? [1.1, 1.3].map((along) => ({...spot(now, along, 0.35), slack: 0.35}))
                    : [0.5, 1.0, 1.45].flatMap((h) => [-0.2, 0, 0.2].map((across) => ({x: now.x + Math.cos(view.azimuth) * across, y: now.y + h, z: now.z - Math.sin(view.azimuth) * across, slack: 0.4})));
                const hidden = handle.drawnHidden ? handle.drawnHidden(points) : null;
                const cam = debug()?.camera;
                cam?.updateMatrixWorld();
                const middleOf = aim(now);
                const v = cam ? new Vector3(middleOf.x, middleOf.y, middleOf.z).project(cam) : null;
                const c = canvas()!;
                // (The meter's box: from their middle, about a person's half width and height as this camera has them.)
                const half = v && cam ? (lying ? 0.7 : 0.6) / (view.distance * Math.tan((fov() * Math.PI) / 360)) : 0;
                const own = v ? [v.x - (half * 0.4) / aspect(), v.x + (half * 0.4) / aspect(), v.y - half * 0.5, v.y + half * 0.8] : null;
                const {picture: image, gain} = metered(() => (photoApi ? photoApi.capture({aspect: 1080 / 1350, scale: 1}) : c), own, 0, lying ? STILL_ROOM : STILL_NIGHT);
                const check = pictureCheck(image, null);
                const why: string[] = [];
                if (!v || Math.abs(v.x) > 0.6 || Math.abs(v.y) > 0.6 || v.z >= 1) why.push("not in the picture");
                if (hidden !== null && hidden > 0.25) why.push(`hidden ${hidden.toFixed(2)}`);
                if (check.bars.length) why.push(`dark band ${check.bars.join(",")}`);
                if (check.flat > 0.2) why.push(`flat shapes ${check.flat.toFixed(3)}`);
                if (check.light < 12) why.push(`dark ${check.light}`);
                const score = why.length ? -1 : (1 - (hidden ?? 0.2)) * 3 + Math.min(check.sharp, 60) / 60 - (index >= 3 ? 0.3 : 0);
                const jpeg = image.toDataURL("image/jpeg", 0.95);
                tries.push({index, distance: view.distance, hidden, ...check, gain, box: own, why, score: Math.round(score * 100) / 100, image: jpeg});
                if (score > 0 && (!best || score > best.score)) best = {score, image: jpeg, index};
            }
            photoApi?.exit();
            handle.filmFocus?.(null);
            return {best, tries, what: first.what, pose: first.pose};
        },
        /** The hour and the night's darkness at the page's world now (a person's words). */
        hourNow: () => ({hour: Math.round(islandHours(arkEpochSeconds() * 1000) * 100) / 100, dark: Math.round(exposure() * 100) / 100}),
        /** SNAP-NEW: whether this one is a person (no animal model: never the portrait rung). */
        isPerson: (id: string) => {
            const animal = byId.get(id);
            return animal ? arkIsHuman(animal) : null;
        },
        /** Of these, the ones the scene draws as young (not yet adult): a parent's still has only its young in it. */
        juvenile: (ids: string[]) => ids.filter((id) => handle.lifeOf?.(id)?.adult === false),
        /**
         * ARK-CLIPS (owner 2026-12-19, "start the clips now"): a live film from the very view a still just passed its
         * checks from (`snap`, or `place` for its spot): after `prepare` (+ `snap` / `place`), the camera set there and
         * then `frame()` until done. The animal: followed softly from that angle and distance (the moment clips' own
         * follow, its size held in the picture). Its place (`place`: den, water, spot, when it cannot be seen): held on
         * the place the still was of, a slow push in; the frames then never ask whether it is seen. Two seconds of the
         * world unrecorded first, the camera settled. Nothing is added or acted.
         */
        aim: (view: {polar: number; azimuth: number; distance: number}, seconds: number, opts: {place?: "den" | "water" | "spot" | null; macro?: boolean} = {}) => {
            if (!shot || !base) return {error: "nothing prepared"};
            total = Math.max(Math.round(seconds * FPS), 2);
            tracked = null;
            index = 0;
            if (opts.place && shot.subject) {
                const at = handle.locate(shot.subject);
                if (!at) return {error: "not in the scene"};
                // (The point `place` takes its picture of, as it reckons it: the ground where it is, its spot up a tree or
                // on a roof, or the water's top over it.)
                const ground = Number.isFinite(at.ground) ? at.ground : at.y - at.height * 0.5;
                const size = Math.max(at.length, at.height, 0.15);
                const depth = at.under ?? (at.y < -0.5 ? -at.y : 0);
                const raised = opts.place === "spot" && at.y - ground > Math.max(size, 0.8);
                const target = opts.place === "water" ? {x: at.x, y: at.y + depth, z: at.z} : raised ? {x: at.x, y: at.y, z: at.z} : {x: at.x, y: ground + Math.min(size * 0.15, 0.3), z: at.z};
                handle.follow(null);
                handle.setWatchedCut?.(null);
                shot = {...shot, mode: "zone", subject: null, with: []};
                base = {target, distance: view.distance, polar: view.polar, azimuth: view.azimuth};
            } else {
                base = {...base, polar: view.polar, azimuth: view.azimuth};
                distance = view.distance;
                // CLIP-MACRO: a tiny one filmed at its own scale, as its still was.
                setMacro(opts.macro === false ? null : macroOf(shot.subject));
            }
            // (Two seconds: the scene's camera smoothing has come all the way from the still's last angle.)
            for (let i = 0; i < 2 * FPS; i++) {
                set(viewAt(0));
                exposure();
                clock.tick(1000 / FPS);
            }
            index = 0;
            return {ok: true, dark: Math.round(exposure() * 100) / 100};
        },
        /**
         * FRIENDS-TOGETHER (owner 2026-12-19): a cooperation moment of the engine (`friend_warned` with its chain, a friendship
         * a save made, fleeing together, settling near a friend), filmed at its own time: the world clock at the event, the
         * three pinned so they are drawn (`replay/cast.ts`), and from where the scene draws them then, the plan of
         * `together-film.ts` played through the scene's own puppets (each motion one fact of the chain) while the camera takes
         * its beats. Then `frame()` until done, and `end()`. Nothing is caught: the engine said nobody was.
         */
        together: async (spec: {at: number; helper: string; helped: string; hunter: string | null; facts: TogetherFacts; seconds: number}) => {
            const roles: Record<TogetherRole, string | null> = {helper: spec.helper, helped: spec.helped, hunter: spec.hunter && byId.has(spec.hunter) ? spec.hunter : null};
            for (const role of ["helper", "helped"] as const) if (!byId.has(roles[role]!)) throw new Error(`the ${role} ${roles[role]} is not aboard now`);
            total = Math.round(Math.min(Math.max(spec.seconds, 6), 12) * FPS);
            // The world at the moment it happened (a few seconds before the warning).
            offset = spec.at - 3000 - Date.now();
            pinArkClock(realNow() / 1000);
            handle.setHours(null);
            handle.follow(null);
            handle.setWatchedCut?.(null);
            const ids = [roles.helper, roles.helped, roles.hunter].filter((id): id is string => Boolean(id));
            cast ??= attachArkCast(handle as never);
            cast.bring("together", ids.map((id) => recordOfAboard(byId.get(id)!))).apply();
            const helped = byId.get(spec.helped)!;
            if (handle.twoIslands() && handle.island() !== islandOf(helped)) {
                const flown = handle.crossTo(islandOf(helped));
                let done = false;
                void flown.then(() => (done = true), () => (done = true));
                for (let i = 0; i < 400 && !done; i++) {
                    clock.tick(1000 / FPS);
                    await new Promise((resolve) => setTimeout(resolve, 5));
                }
            }
            await handle.preload(Array.from(new Set(ids.map((id) => byId.get(id)?.model_slug).filter((slug): slug is string => Boolean(slug)))));
            shot = {mode: "animal", subject: spec.helped, with: ids.filter((id) => id !== spec.helped), zone: helped.zone, island: islandOf(helped), why: "friends together"};
            tracked = null;
            index = 0;
            await bringIntoView(spec.helped);
            // Models in (two minutes at most) and the three drawn (20 s more at most: one the scene keeps undrawn, a
            // burrower down its den, is filmed where it is), the world held at its moment.
            const until = realNow() + 120_000;
            let quiet = 0;
            let loadedAt = 0;
            while (realNow() < until) {
                clock.tick(0);
                const drawn = ids.every((id) => handle.locate(id)?.shown === true);
                const loading = handle.loading();
                if (loading) loadedAt = 0;
                else if (!loadedAt) loadedAt = realNow();
                if (loading || !drawn) quiet = 0;
                else if (!quiet) quiet = realNow();
                else if (realNow() - quiet > 1200) break;
                if (loadedAt && realNow() - loadedAt > 20_000) break;
                await new Promise((resolve) => setTimeout(resolve, 60));
            }
            const drawnNow = Object.fromEntries(ids.map((id) => {
                const at = handle.locate(id);
                return [id.slice(0, 8), at ? {shown: at.shown ?? null, up: Math.round((at.y - at.ground) * 100) / 100, length: Math.round(at.length * 100) / 100} : null];
            }));
            const bodyOf = (id: string | null): TogetherBody | null => {
                const at = id ? handle.locate(id) : null;
                if (!id || !at) return null;
                const slug = byId.get(id)?.model_slug ?? "";
                return {x: at.x, z: at.z, y: at.y, ground: Number.isFinite(at.ground) ? at.ground : at.y - at.height * 0.5, yaw: at.yaw, length: Math.max(at.length, 0.05), height: Math.max(at.height, 0.03), flies: Boolean(slug && abilitiesOf(slug).canFly)};
            };
            const helperBody = bodyOf(roles.helper);
            const helpedBody = bodyOf(roles.helped);
            if (!helperBody || !helpedBody) throw new Error("the friends are not in the scene");
            const hunterBody = bodyOf(roles.hunter);
            const plan = planTogetherFilm(spec.facts, helperBody, helpedBody, hunterBody, total / FPS);
            film = {plan, ids: roles, startMs: null, beat: null, angle: null};
            // The scene's own puppets play the plan (each from where it is drawn; let go at `end`).
            for (const role of ["helper", "helped", "hunter"] as const) {
                const id = roles[role];
                if (!id || !plan.pose(role, 0)) continue;
                handle.setRemotePuppet?.(id, {
                    id,
                    live: true,
                    at: () => {
                        const p = plan.pose(role, filmT());
                        // (Its height over the ground the scene draws there; on the ground: the scene's own.)
                        const ground = p && p.lift !== undefined ? handle.groundAt?.(p.x, p.z) ?? null : null;
                        return p ? {x: p.x, z: p.z, yaw: p.yaw, moving: p.moving, ...(p.lift !== undefined && ground !== null && Number.isFinite(ground) ? {base: ground + p.lift} : {}), ...(p.aloft !== undefined ? {aloft: p.aloft} : {}), head: p.head ?? null} : null;
                    },
                    clips: () => plan.clips(role, filmT())
                });
            }
            // Two seconds unrecorded: the puppets at their first moment, the camera settled on the first beat.
            for (let i = 0; i < 2 * FPS; i++) {
                set(filmView());
                exposure();
                clock.tick(1000 / FPS);
            }
            film.beat = null;
            film.startMs = arkNowMs();
            index = 0;
            // (The log's check: each one's planned first pose against where the scene draws it now.)
            const r2 = (n: number) => Math.round(n * 100) / 100;
            const check = Object.fromEntries((["helper", "helped", "hunter"] as const).filter((role) => roles[role]).map((role) => {
                const p = plan.pose(role, 0);
                const at = handle.locate(roles[role]!);
                const drawn = handle.drawnAt?.(roles[role]!) ?? null;
                return [role, {plan: p ? [r2(p.x), r2(p.z), r2(p.lift ?? 0)] : null, locate: at ? [r2(at.x), r2(at.y), r2(at.z), at.shown ?? null] : null, drawn: drawn ? [r2(drawn.x), r2(drawn.z)] : null}];
            }));
            const cam = debug()?.camera;
            (check as Record<string, unknown>).camera = cam ? [r2(cam.position.x), r2(cam.position.y), r2(cam.position.z)] : null;
            (check as Record<string, unknown>).remotes = handle.remotePuppets?.() ?? null;
            return {fov: Math.round(fov() * 10) / 10, drawn: drawnNow, check, plan: {seconds: plan.seconds, warnAt: plan.warnAt, beats: plan.beats, told: plan.told}, bodies: {helper: helperBody, helped: helpedBody, hunter: hunterBody}, hour: Math.round(islandHours(arkEpochSeconds() * 1000) * 100) / 100, dark: Math.round(exposure() * 100) / 100, world: new Date(arkEpochSeconds() * 1000).toISOString()};
        },
        /**
         * FRIENDS-TOGETHER (Ark snaps, owner 2026-12-19: "you can see them in snaps"): of these friends, the ones the scene
         * draws within `reach` m of the animal now, nearest first, with their kind's name. Read only.
         */
        friendsNear: (id: string, ids: string[], reach = 30) => {
            const here = handle.locate(id);
            if (!here) return [];
            const out: Array<{id: string; name: string; d: number}> = [];
            for (const other of ids) {
                const animal = byId.get(other);
                const at = animal ? handle.locate(other) : null;
                if (!animal || !at || islandOf(animal) !== islandOf(byId.get(id))) continue;
                const d = Math.hypot(at.x - here.x, at.y - here.y, at.z - here.z);
                if (d <= reach) out.push({id: other, name: animal.kind_name || animal.name, d: Math.round(d * 10) / 10});
            }
            return out.sort((a, b) => a.d - b.d);
        },
        /** FRIENDS-TOGETHER (development): who the scene draws within `reach` m of an animal at a time (a fixture's pick). */
        near: async (id: string, atMs: number, reach = 60) => {
            offset = atMs - Date.now();
            pinArkClock(realNow() / 1000);
            await bringIntoView(id);
            for (let i = 0; i < 30; i++) clock.tick(1000 / FPS);
            const here = handle.locate(id);
            if (!here) return null;
            const out: Array<{id: string; name: string; d: number; up: number; shown: boolean | null; flies: boolean}> = [];
            for (const animal of snapshot.animals) {
                if (animal.id === id || islandOf(animal) !== islandOf(byId.get(id))) continue;
                const at = handle.locate(animal.id);
                if (!at) continue;
                const d = Math.hypot(at.x - here.x, at.z - here.z);
                if (d <= reach) out.push({id: animal.id, name: animal.kind_name || animal.name, d: Math.round(d * 10) / 10, up: Math.round((at.y - at.ground) * 10) / 10, shown: at.shown ?? null, flies: Boolean(abilitiesOf(animal.model_slug).canFly)});
            }
            offset = pageOffset;
            return {here: {x: here.x, z: here.z, shown: here.shown ?? null}, near: out.sort((a, b) => a.d - b.d).slice(0, 40)};
        },
        end: () => {
            if (film) {
                for (const id of Object.values(film.ids)) if (id) handle.setRemotePuppet?.(id, null);
                film = null;
                cast?.release("together").apply();
                offset = pageOffset;
            }
            if (macro !== null) setMacro(null);
            handle.setCameraUnseen?.(false);
            handle.follow(null);
            handle.setWatchedCut?.(null);
            handle.setNearCone?.(null);
            handle.setGroundClear?.(null);
            handle.filmFocus?.(null);
            shot = null;
        }
    };
    (window as unknown as {__clips: typeof api}).__clips = api;
}

main().catch((error) => {
    console.error("[clips] failed", error instanceof Error ? error.stack : error);
    (window as unknown as {__clipsError: string}).__clipsError = String(error instanceof Error ? error.message : error);
});
