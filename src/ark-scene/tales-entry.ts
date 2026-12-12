/**
 * The talking-animal tales' stage (lane C34-TALES, development only; `scripts/ark-tales/film.mjs` builds it into
 * `.ark-golden/tales/` and serves it, nothing deploys it). The live scene with a cast-only snapshot (the cast of one
 * made-up but believable scene: `./stage.json`), in a real habitat zone, on a controlled clock. The cast is pinned where
 * the scene's blocking puts it (its shared pose: `__arkDebug.pinShared`, standing or lying as each animal would), and
 * each frame is given its faces (`talk-face.ts`: jaw from the voice, lids, attention) through the development face hook.
 * A sandbox: the live shared world is never edited for a film.
 *
 * window.__tales.place(centre, rot)      the cast pinned round a ground point, the stage's axis turned by `rot` (rad)
 * window.__tales.info()                  each one's spot, heading, length, middle and head (for the camera)
 * window.__tales.frame(dt, view, faces)  the world on by `dt` s, the faces set, the camera at `view`
 * window.__tales.clear(id, views)        for each view, whether something solid stands between the animal and the eye
 * window.__tales.onScreen(id)            where its head and body are in the frame
 */

import {decodeArkSnapshot, mountArk} from "@/ark-scene";
import type {ArkSceneHandle} from "@/ark-scene/types";
import fixture from "@/ark-scene/fixtures/snapshot-v2.json";
import {chinCap, headTurnTo, jawFromEnvelope, performAt, talkGape, type PerformInput} from "@/ark-scene/talk-face";
import {Raycaster, type BufferGeometry, Vector2, Vector3, type Camera, type InstancedMesh, type Mesh, type MeshStandardMaterial, type Object3D, type Texture} from "three";
import {flattenSmears} from "@/ark-scene/tales-skin";
import {microDecor} from "@/ark-scene/micro-decor";

const MODELS = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/talking-models/v1/ark";
const ICONS = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/animals/";

type Raw = (typeof fixture)["animals"][number];
/** One of the cast: its kind, and how it holds itself in the scene ("watch": standing alert, "rest": lying, "perch"). */
export type TaleCast = {slug: string; name: string; doing?: "watch" | "rest" | "perch" | "sleep"; /** Its mark on the stage (m, along the axis and toward the camera's side), when not the default blocking. */ mark?: {u: number; v: number}; /** Height above the ground (a bird on a branch). */ lift?: number; /** Round 3: its skin's smeared patches softened for this film (`tales-skin.ts`; never the live asset). */ skin?: "flatten"};
export type TaleStage = {zone: string; hours: number; date: number; cast: TaleCast[]; activity?: string; /** Snow lying (0-1), for a winter scene. */ snow?: number; /** Where to look for the stage (a point of the habitat: the zone's own centre, a clearing); else the first one's home. */ centre?: {x: number; z: number}};
type View = {target: {x: number; y: number; z: number}; distance: number; polar: number; azimuth: number};
type Face = {jaw: number; lids: number; look: string | null; yaw: number; pitch: number; weight: number; cue?: {name: string; u: number; line?: number} | null};

function castId(i: number): string {
    return `0000ta1e-0000-4000-8000-${i.toString(16).padStart(12, "0")}`;
}
function speciesId(i: number): string {
    return `5bec1e50-0000-4000-8000-${(0x7a1e00 + i).toString(16).padStart(12, "0")}`;
}

// (A staged scene: the cast stands exactly on its marks. The live collision layer would push a trio standing a body
// length apart off them (each about 1.6 m, measured 12 Dec 2026); the scout checks each mark is clear ground instead.)
(globalThis as {__arkCollideOff?: boolean}).__arkCollideOff = true;
// (Round 2: the body layers on in the sandbox (lane C34-ANIM, `anim/switches.ts`): breathing, settling, the acts a
// line's gesture asks for (rear, crouch), a recoil's flinch. The live switches are untouched.)
(globalThis as {__arkAnim?: unknown}).__arkAnim = "all";
// (round 3: the user's orbit camera stops at polar 1.36, a little above level, and `setView` runs through it: every
// single and eye-level shot asked for lower was lifted to it, so the bear was always seen from above. A film holds the
// view it asks for, as the golden and L2 shots do (development builds only))
(globalThis as {__arkGoldenCamera?: {free?: boolean; maxPolar?: number}}).__arkGoldenCamera = {free: true, maxPolar: 1.85};
// (round 2: the graphics tier pinned, from the URL (?q=) or medium: left to the engine it follows the frame time
// (`applyTier` on slow frames), so the look could change with the machine's load from one take to the next)
(globalThis as {__arkQuality?: string}).__arkQuality = new URLSearchParams(location.search).get("q") ?? "medium";

const realDateNow = Date.now.bind(Date);
const realPerfNow = performance.now.bind(performance);
let fake: {date: number; perf: number} | null = null;
Date.now = () => (fake ? fake.date : realDateNow());
performance.now = () => (fake ? fake.perf : realPerfNow());
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const frames = (n: number) =>
    new Promise<void>((resolve) => {
        let left = n;
        const tick = () => (--left <= 0 ? resolve() : requestAnimationFrame(tick));
        requestAnimationFrame(tick);
    });

async function main() {
    const params = new URLSearchParams(location.search);
    // (round 3: the tier the page was asked for (`?q=`, as pinned above; `?quality=` the old name); this line once reset
    // it to high on every take, so the round-2 pin did nothing and every film had fur shells)
    (globalThis as {__arkQuality?: string}).__arkQuality = params.get("q") ?? params.get("quality") ?? "medium";
    const stage = (await (await fetch(`./stage.json?${Date.now()}`)).json()) as TaleStage;
    const template = fixture.animals[0];
    const animals: Raw[] = stage.cast.map((c, i) => ({...template, id: castId(i), species_profile_id: speciesId(i), name: c.name, scientific_name: c.name, model_slug: c.slug, zone: stage.zone, activity: stage.activity ?? "any", sociality: "solitary", slot: 0, slot_rank: i}) as Raw);
    const snapshot = decodeArkSnapshot({...fixture, animals});
    if (!snapshot) throw new Error("fixture did not decode");
    let ready = false;
    const handle: ArkSceneHandle = mountArk(document.getElementById("ark")!, {snapshot, modelBase: MODELS, closeUpBase: params.get("closeup") === "0" ? null : undefined, animalLook: params.get("look") !== "0", iconUrl: (slug) => ICONS + encodeURIComponent(slug) + ".webp", recording: true, hours: stage.hours, onReady: () => (ready = true)});
    // (the season's ground: snow lying in a winter scene, set by the stage)
    // (round 3b: the cloud pinned too, as canopy-entry does: left to the world clock's weather, the light changed between two
    // takes of the same tale minutes apart)
    handle.setEnvironment({seaLevel: 0, wetness: 0, snow: stage.snow ?? 0, wind: 0.12, storm: 0, windDirection: 0.4, rain: 0, fog: 0, cloud: 0.2});
    const t0 = stage.date + 60;
    const setAt = async (epoch: number) => {
        const ms = epoch * 1000;
        if (!fake) {
            fake = {date: ms, perf: realPerfNow()};
            handle.setClockScale(1, ms);
        } else {
            fake.perf += ms - fake.date;
            fake.date = ms;
        }
        await frames(3);
    };
    await setAt(t0 - 20);
    const until = realPerfNow() + 180_000;
    while (realPerfNow() < until && (!ready || handle.loading())) await wait(200);
    console.log("[tales] loaded", ready, handle.loading());
    await setAt(t0);
    type Entry = {animal: {id: string; model_slug: string}; length: number; middle: {x: number; y: number; z: number} | null};
    const debug = (window as unknown as {__arkDebug: Record<string, unknown>}).__arkDebug as unknown as {
        entries: () => Entry[];
        scene: Object3D;
        camera: Camera & {near: number; updateProjectionMatrix: () => void};
        controls: {minDistance: number; maxDistance: number};
        pinShared: (id: string, fn: ((epoch: number) => Record<string, unknown>) | null) => void;
        forceLook: (id: string, look: [number, number, number] | null) => void;
        forceFace: (id: string, face: {jaw: number; lids: number} | null) => void;
        pin?: (ids: string[]) => void;
        rigState: (id: string) => unknown;
        setHome: (id: string, x: number, z: number) => boolean;
        mouthDrawn?: (id: string) => {x: number; y: number; z: number} | null;
        anim?: {
            act: (id: string, kind: "strike" | "crouch" | "bow" | "rear" | "stoop", opts?: {at?: number; seconds?: number}) => void;
            hitReact: (id: string, from: {x: number; z: number} | number, strength?: number, at?: number) => void;
            switches: () => Record<string, boolean>;
        };
    };
    const ids = stage.cast.map((_, i) => castId(i));
    debug.pin?.(ids);
    const entryOf = (id: string) => debug.entries().find((e) => e.animal.id === id) ?? null;
    const lengthOf = (id: string) => Math.max(entryOf(id)?.length ?? 1, 0.1);
    let spots: Record<string, {x: number; y: number; z: number; yaw: number}> = {};
    // (each one's pinned pose: a line's `turn_away` turns it on its mark)
    const poses: Record<string, {x: number; y: number; z: number; yaw: number; moving: boolean; aloft: boolean; doing: string}> = {};
    // (the body gestures fired, by animal: the scene time of the last, so a line's gesture fires once)
    const gestured: Record<string, number> = {};
    // (flora instances hidden from a shot's camera path, to put back at the next: mesh, index, its matrix)
    let cleared: Array<{mesh: InstancedMesh; i: number; m: number[]}> = [];
    const spread = new WeakMap<BufferGeometry, number>();
    let axis = {centre: {x: 0, z: 0}, rot: 0};
    const ground = (x: number, z: number) => handle.heightAt(x, z);
    const dry = (x: number, z: number) => [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].every(([a, b]) => ground(x + a, z + b) > 0.35);
    let sightReady = false;

    /**
     * The blocking: two face each other across the axis, each turned a little toward the camera's side (an actor's
     * cheat, so both faces read in a two-shot); a third stands back between them, facing the camera's side. The gap is a
     * body length and a bit between them, so the two read as talking, not touching.
     */
    const place = async (centre: {x: number; z: number}, rot: number, cheat = 0.45) => {
        axis = {centre, rot};
        const lens = ids.map(lengthOf);
        // (round 2: a little closer (was x1.25 + 0.5 m): a tall frame's two-shot held a pair that far apart too small to read a bow)
        const gap = (lens[0] + (lens[1] ?? lens[0])) * 0.5 * 1.1 + 0.35;
        const ax = {x: Math.cos(rot), z: -Math.sin(rot)}; // (along the axis: +u)
        const tw = {x: Math.sin(rot), z: Math.cos(rot)}; // (toward the camera's side: +v; the camera's azimuth 0 is +z)
        const marks = stage.cast.map((c, i) => c.mark ?? (i === 0 ? {u: -gap / 2, v: 0} : i === 1 ? {u: gap / 2, v: 0} : {u: 0, v: -Math.max(gap * 0.9, lens[i] * 1.2 + 0.6)}));
        spots = {};
        stage.cast.forEach((c, i) => {
            const m = marks[i];
            const x = centre.x + ax.x * m.u + tw.x * m.v;
            const z = centre.z + ax.z * m.u + tw.z * m.v;
            // (heading: toward the other of the pair, cheated toward the camera; the third faces the camera's side)
            const face = i === 0 ? {x: ax.x, z: ax.z} : i === 1 ? {x: -ax.x, z: -ax.z} : {x: tw.x, z: tw.z};
            let yaw = Math.atan2(face.x, face.z);
            const toCam = Math.atan2(tw.x, tw.z);
            if (i < 2) {
                let d = toCam - yaw;
                while (d > Math.PI) d -= 2 * Math.PI;
                while (d < -Math.PI) d += 2 * Math.PI;
                yaw += Math.sign(d) * cheat;
            }
            const y = ground(x, z) + (c.lift ?? 0);
            spots[ids[i]] = {x, y, z, yaw};
            const pose = {x, y, z, yaw, moving: false, aloft: Boolean(c.lift && c.lift > 0.3), doing: c.doing ?? "watch"};
            poses[ids[i]] = pose;
            // (its home moved to its mark first, so the scene draws it there at once rather than walking it over: `setHome`)
            debug.setHome(ids[i], x, z);
            debug.pinShared(ids[i], () => poses[ids[i]]);
            // (an actor from now on: the face hook held (still face) keeps the reactive layer off it, so it never flees its partner)
            debug.forceFace(ids[i], {jaw: 0, lids: 0.05});
        });
        // (Settled: the pins taken up, the rigs into their stance.)
        // (8 s of the world's time: a drawn animal eases to its shared pose at its own pace, and turns as it would)
        for (let i = 0; i < 160; i++) {
            fake!.perf += 50;
            fake!.date += 50;
            if (i % 20 === 0) handle.setView({target: {x: centre.x, y: ground(centre.x, centre.z) + 1, z: centre.z}, distance: 10, polar: 1.25, azimuth: Math.atan2(tw.x, tw.z)});
            await frames(1);
        }
        // (a sleeper lies low on its mark (the rig's own sleep clip only drops its head): a held crouch, till its rear-up)
        ids.forEach((id, i) => {
            if (stage.cast[i]?.doing === "sleep") debug.anim?.act(id, "crouch", {seconds: 600});
        });
        cleanSkins();
        hideLamps();
        return api.info();
    };
    // (round 3: a cast member's skin with its smeared patches softened, for this film only: its drawn mesh found by where
    // its instance stands, the texture copied to a canvas, cleaned, and put in its place; a texture the engine swaps in
    // later (a close-up skin) is cleaned when it appears)
    const cleanedSkins = new WeakSet<Texture>();
    let skinTick = 0;
    const skinLog: Array<{slug: string; touched: number; w: number}> = [];
    const cleanSkins = () => {
        ids.forEach((id, i) => {
            if (stage.cast[i]?.skin !== "flatten") return;
            const s = spots[id];
            if (!s) return;
            const L = lengthOf(id);
            debug.scene.traverse((o) => {
                const im = o as InstancedMesh;
                if (!im.isInstancedMesh || im.count < 1 || im.count > 4) return;
                const mats = (Array.isArray(im.material) ? im.material : [im.material]) as MeshStandardMaterial[];
                const a = im.instanceMatrix.array as Float32Array;
                const w = im.matrixWorld.elements;
                let near = false;
                for (let k = 0; k < im.count && !near; k++) {
                    const x = w[0] * a[k * 16 + 12] + w[4] * a[k * 16 + 13] + w[8] * a[k * 16 + 14] + w[12];
                    const z = w[2] * a[k * 16 + 12] + w[6] * a[k * 16 + 13] + w[10] * a[k * 16 + 14] + w[14];
                    near = Math.hypot(x - s.x, z - s.z) < L * 0.4;
                }
                if (!near) return;
                for (const m of mats) {
                    const t = m?.map;
                    const img = t?.image as (CanvasImageSource & {width?: number; height?: number}) | undefined;
                    if (!t || !img || cleanedSkins.has(t) || !(img.width && img.width >= 256) || !img.height) continue;
                    if (!(img instanceof ImageBitmap || img instanceof HTMLImageElement || img instanceof HTMLCanvasElement)) continue;
                    const c = document.createElement("canvas");
                    c.width = img.width;
                    c.height = img.height;
                    const g = c.getContext("2d", {willReadFrequently: true})!;
                    g.drawImage(img, 0, 0);
                    const px = g.getImageData(0, 0, c.width, c.height);
                    const touched = flattenSmears(px.data, c.width, c.height);
                    g.putImageData(px, 0, 0);
                    t.image = c;
                    t.needsUpdate = true;
                    cleanedSkins.add(t);
                    skinLog.push({slug: stage.cast[i].slug, touched: Math.round(touched * 1000) / 1000, w: c.width});
                }
            });
        });
    };
    // (round 3c: the hamlet's lamp posts (a post, a lantern and its glow at each land zone's micro corner, `micro-scene.ts`)
    // stood behind the wolf in a wild scene: hidden for the film, every mesh and glow built at their places)
    let lampsHidden = 0;
    const hideLamps = () => {
        const lamps = microDecor().filter((item) => item.kind === "lamp");
        if (!lamps.length) return;
        const nearLamp = (x: number, z: number, r: number) => lamps.some((l) => Math.hypot(x - l.x, z - l.z) < r);
        const v = new Vector3();
        debug.scene.traverse((o) => {
            if (!o.visible) return;
            const sprite = o as Object3D & {isSprite?: boolean};
            if (sprite.isSprite) {
                o.getWorldPosition(v);
                if (nearLamp(v.x, v.z, 0.3)) {
                    o.visible = false;
                    lampsHidden++;
                }
                return;
            }
            const m = o as Mesh;
            if (!m.isMesh || (m as unknown as InstancedMesh).isInstancedMesh) return;
            const pos = m.geometry?.getAttribute("position");
            if (!pos || pos.count < 8 || pos.count > 200000) return;
            m.updateWorldMatrix(true, false);
            const step = Math.max(1, Math.floor(pos.count / 200));
            let n = 0;
            let at = 0;
            for (let i = 0; i < pos.count; i += step) {
                v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
                n++;
                if (nearLamp(v.x, v.z, 0.35)) at++;
            }
            if (n && at / n > 0.9) {
                m.visible = false;
                lampsHidden++;
            }
        });
    };
    const headOf = (id: string) => {
        const s = spots[id];
        // (the face as drawn: its mouth from the engine (head bone, its clip, its look), a little up and back toward the eyes)
        const mouth = debug.mouthDrawn?.(id);
        if (mouth && s && Math.hypot(mouth.x - s.x, mouth.z - s.z) < lengthOf(id) * 1.2) {
            const L = lengthOf(id);
            return {x: mouth.x - Math.sin(s.yaw) * L * 0.06, y: mouth.y + L * 0.05, z: mouth.z - Math.cos(s.yaw) * L * 0.06};
        }
        const e = entryOf(id);
        const L = lengthOf(id);
        const m = e?.middle && s && Math.hypot(e.middle.x - s.x, e.middle.z - s.z) < L * 1.5 ? e.middle : s ? {x: s.x, y: s.y + L * 0.3, z: s.z} : {x: 0, y: 0, z: 0};
        if (!s) return m;
        return {x: m.x + Math.sin(s.yaw) * L * 0.38, y: m.y + L * 0.12, z: m.z + Math.cos(s.yaw) * L * 0.38};
    };
    let clearSpec: {eyes: Array<{x: number; z: number}>; subjects: string[]} | null = null;
    /**
     * The shot's set dressing applied (again): the scene re-lays its flora as the world steps (its chunks stream), so
     * before every frame the plants put out last time are put back where they are still out, and the ones in the
     * lens's path now are taken out, chosen by where they stand, not by their index.
     */
    const applyClear = () => {
        for (const c of cleared) {
            const a = c.mesh.instanceMatrix.array as Float32Array;
            const o = c.i * 16;
            if (a[o] === 0 && a[o + 5] === 0 && a[o + 10] === 0) {
                a.set(c.m, o);
                c.mesh.instanceMatrix.needsUpdate = true;
            }
        }
        cleared = [];
        if (!clearSpec) return 0;
        const eyes = clearSpec.eyes;
        const heads = clearSpec.subjects.map((id) => ({h: headOf(id), s: spots[id], L: lengthOf(id)}));
        const flora: InstancedMesh[] = [];
        debug.scene.traverse((o) => {
            const im = o as InstancedMesh;
            // (round 3b: a chunk's few big plants count too (one instance of a broad-leaved herb stood over the raven
            // once the lens came down to its eye); never an animal's mesh (its material carries `arkLook`))
            if (!im.isInstancedMesh || !im.visible || (im.userData as {kind?: unknown}).kind !== undefined || im.count < 1 || im.count > 20000) return;
            if (o.name.startsWith("ark-") || ids.some((cid) => (o.userData as {animal?: string}).animal === cid)) return;
            const mats = (Array.isArray(im.material) ? im.material : [im.material]) as Array<{userData?: {arkLook?: unknown}}>;
            if (mats.some((m) => m?.userData?.arkLook !== undefined)) return;
            flora.push(im);
        });
        for (const mesh of flora) {
            const a = mesh.instanceMatrix.array as Float32Array;
            const w = mesh.matrixWorld.elements;
            // (round 3d: a low, broad plant (a herb's rosette of flat leaves, 0.8 m across before its scale) whose leaves
            // reach under the subject, on any side, cleared: its flat green cards read as fake against the animal (one
            // stood behind the raven's wing in its singles). Never a tree or a set piece: low ones only.)
            let reach = spread.get(mesh.geometry);
            if (reach === undefined) {
                const g = mesh.geometry;
                if (!g.boundingBox) g.computeBoundingBox();
                const b = g.boundingBox!;
                const half = Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2;
                reach = !mesh.name.startsWith("asset-tree") && !mesh.name.startsWith("props:") && b.max.y - b.min.y < 0.6 && half < 1.0 ? half : 0;
                spread.set(g, reach);
            }
            let hit = false;
            for (let i = 0; i < mesh.count; i++) {
                const o = i * 16;
                if (a[o] === 0 && a[o + 5] === 0 && a[o + 10] === 0) continue;
                const lx = a[o + 12], ly = a[o + 13], lz = a[o + 14];
                const px = w[0] * lx + w[4] * ly + w[8] * lz + w[12];
                const pz = w[2] * lx + w[6] * ly + w[10] * lz + w[14];
                let out = false;
                if (reach > 0) {
                    const r = reach * Math.hypot(a[o], a[o + 1], a[o + 2]);
                    if (r >= 0.25)
                        for (const {h, s, L} of heads) {
                            const foot = s ?? h;
                            if (Math.hypot(px - foot.x, pz - foot.z) < r + L * 0.5) out = true;
                        }
                }
                for (const eye of eyes) {
                    if (Math.hypot(px - eye.x, pz - eye.z) < 1.0) out = true;
                    // (round 3c: a chunk's few big plants (a broad-leaved herb's flat card) close beside the subject, on
                    // the lens's side of it, cleared too: one sat over the raven's wing)
                    if (!out && mesh.count < 20)
                        for (const {h, s, L} of heads) {
                            const foot = s ?? h;
                            if (Math.hypot(px - foot.x, pz - foot.z) < Math.max(1.0, L * 1.2) && Math.hypot(px - eye.x, pz - eye.z) < Math.hypot(foot.x - eye.x, foot.z - eye.z) + 0.2) out = true;
                        }
                    for (const {h, s, L} of heads) {
                        if (out) break;
                        const foot = s ?? h;
                        // (along the ground from the eye to the subject: inside a corridor that widens with distance, short of its feet)
                        const dx = foot.x - eye.x, dz = foot.z - eye.z;
                        const len = Math.hypot(dx, dz) || 1;
                        const along = ((px - eye.x) * dx + (pz - eye.z) * dz) / len;
                        if (along < -0.6 || along > len - Math.max(0.15, L * 0.2)) continue;
                        const side = Math.abs((px - eye.x) * dz - (pz - eye.z) * dx) / len;
                        if (side < 0.55 + 0.3 * Math.max(along, 0)) out = true;
                    }
                    if (out) break;
                }
                if (!out) continue;
                cleared.push({mesh, i, m: Array.from(a.subarray(o, o + 16))});
                for (const k of [0, 1, 2, 4, 5, 6, 8, 9, 10]) a[o + k] = 0;
                hit = true;
            }
            if (hit) mesh.instanceMatrix.needsUpdate = true;
        }
        return cleared.length;
    };
    let performing: PerformInput | null = null;
    let sceneT = 0;
    /**
     * A line's body gesture, acted once at its start through the body layer (lane C34-ANIM's acts and reactions): a
     * rear-up, a lean in (a low, forward crouch), a sulk (a longer crouch), a flinch back, a play bow; a turn away turns
     * it on its mark (its pinned heading eased round by the scene). Head gestures are drawn by the face layer.
     */
    const body = (id: string, cue: {name: string; u: number; line?: number}) => {
        if (cue.u > 0.25 || (gestured[id] !== undefined && sceneT - gestured[id] < 1.2)) return;
        const a = debug.anim;
        const L = lengthOf(id);
        const other = ids.find((x) => x !== id);
        const o = other ? spots[other] : null;
        let acted = true;
        // (a resting actor (lying on its mark: `doing: "rest"`) gets up for its rear-up: lying, then standing tall)
        if ((cue.name === "rear_up" || cue.name === "paw_lift") && poses[id] && poses[id].doing !== "watch") poses[id] = {...poses[id], doing: "watch"};
        // (round 2: a rear-up stays up through its line and into the answer, so the next shot (the two of them) shows the height)
        if (cue.name === "rear_up" || cue.name === "paw_lift") a?.act(id, "rear", {seconds: cue.name === "paw_lift" ? 1.3 : Math.max(2.0 * Math.max(L, 0.4) ** 0.2, (cue.line ?? 0) + 1.8)});
        else if (cue.name === "lean_in") a?.act(id, "crouch", {seconds: 1.5});
        else if (cue.name === "sulk") a?.act(id, "crouch", {seconds: 2.4});
        // (a bow is held through its line and into the listener's answer: the story's turn rides on it being seen)
        else if (cue.name === "bow") a?.act(id, "bow", {seconds: Math.max(1.6, (cue.line ?? 0) + 1.2)});
        else if (cue.name === "recoil" && o) a?.hitReact(id, {x: o.x, z: o.z}, 0.65);
        else if (cue.name === "turn_away") {
            const p = poses[id];
            if (p) poses[id] = {...p, yaw: p.yaw + Math.PI * 0.75};
        } else acted = false;
        if (acted) gestured[id] = sceneT;
    };
    const api = {
        t0,
        ids,
        stage,
        /** The first one's home in its zone (where the scene placed it), and some dry ground points round it. */
        candidates: (n = 24, around?: {x: number; z: number} | null) => {
            const at = around ?? handle.locate(ids[0]);
            if (!at) return [];
            const out: Array<{x: number; z: number}> = [];
            for (let i = 0; i < n * 4 && out.length < n; i++) {
                const r = 4 + (i % 8) * 4;
                const x = at.x + Math.sin(i * 2.399) * r;
                const z = at.z + Math.cos(i * 2.399) * r;
                if (dry(x, z)) out.push({x: +x.toFixed(2), z: +z.toFixed(2)});
            }
            return out;
        },
        place,
        info: () => ({axis, cast: ids.map((id, i) => ({id, slug: stage.cast[i].slug, spot: spots[id] ?? null, length: lengthOf(id), middle: entryOf(id)?.middle ?? null, head: headOf(id), rig: debug.rigState(id)}))}),
        /** The world on by `dt` s with each animal's face, then the camera at `view`. */
        /** Round 3: the skins cleaned for this film (`skin: "flatten"`), and how much of each was touched. */
        skins: () => skinLog,
        /** Round 3c: how many lamp-post meshes and glows the film hid. */
        lamps: () => lampsHidden,
        frame: async (dt: number, view: View, faces: Record<string, Face>) => {
            if (++skinTick % 30 === 0) cleanSkins();
            for (const id of ids) {
                const f = faces[id];
                if (!f) {
                    debug.forceFace(id, {jaw: 0, lids: 0.05});
                    debug.forceLook(id, null);
                    continue;
                }
                debug.forceFace(id, {jaw: f.jaw, lids: f.lids});
                if (f.cue) body(id, f.cue);
                const s = spots[id];
                const target = f.look ? headOf(f.look) : null;
                const turn = s && target ? headTurnTo({...headOf(id), yaw: s.yaw}, target) : {yaw: 0, pitch: 0};
                // (round 2: looking down at a much smaller partner, the head dips no more than 0.1 rad: a badger eyeing a meerkat
                // at its feet showed the lens the top of its head, the talking jaw hidden under it; a sulk's own drop still reads)
                debug.forceLook(id, [turn.yaw + f.yaw, Math.min(Math.max(turn.pitch, -0.1) + f.pitch, chinCap(stage.cast[ids.indexOf(id)]?.slug ?? "")), f.weight]);
            }
            fake!.perf += dt * 1000;
            fake!.date += dt * 1000;
            sceneT += dt;
            debug.controls.minDistance = 0.05;
            debug.controls.maxDistance = 100000;
            debug.camera.near = 0.02;
            debug.camera.updateProjectionMatrix();
            handle.setView(view);
            applyClear();
            await frames(1);
            handle.setView(view);
            applyClear();
            await frames(1);
            return true;
        },
        /** The scene's performance (`talk-face.ts`): its lines, each one's jaw per frame (from its voice), the frame rate. */
        perform: (input: PerformInput & {rms?: Record<string, number[]>}) => {
            // (each one's jaw from its own voice's loudness, opened as wide as its kind talks: `talkGape`)
            const planOf = (debug as unknown as {planOf?: (slug: string) => string | null}).planOf;
            const jaws: Record<string, number[]> = {...(input.jaws as Record<string, number[]>)};
            for (const [id, rms] of Object.entries(input.rms ?? {})) {
                const slug = stage.cast[ids.indexOf(id)]?.slug ?? "";
                jaws[id] = jawFromEnvelope(rms, {fps: input.fps, gape: talkGape(planOf?.(slug) ?? null, slug)});
            }
            performing = {...input, jaws};
            return Object.fromEntries(Object.entries(jaws).map(([k, v]) => [k, {max: Math.max(0, ...v), frames: v.length}]));
        },
        /** The world on by `dt` s, the faces of the performance at its time `t` (s), the camera at `view`; returns the faces. */
        frameAt: async (t: number, dt: number, view: View) => {
            sceneT = t - dt;
            const faces = performing ? performAt(performing, t) : {};
            await api.frame(dt, view, faces);
            return faces;
        },
        fov: () => (debug.camera as unknown as {fov: number; aspect: number}).fov,
        /** What the lens sees through a screen point (-1..1): the first hits, for finding what fills a frame's corner. */
        pick: (x: number, y: number) => {
            const r = new Raycaster();
            r.setFromCamera(new Vector2(x, y), debug.camera);
            return r.intersectObjects(debug.scene.children, true).filter((h) => !(h.object.parent?.name ?? "").includes("effects") && h.object.type !== "Points").slice(0, 4).map((h) => {
                const o = h.object as InstancedMesh;
                const chain: string[] = [];
                for (let q: Object3D | null = o.parent; q && chain.length < 4; q = q.parent) chain.push(q.name || q.type);
                return {d: +h.distance.toFixed(2), type: o.type, name: o.name, inst: Boolean(o.isInstancedMesh), count: o.count ?? null, kind: (o.userData as {kind?: unknown}).kind ?? null, ud: Object.keys(o.userData), chain: chain.join("<"), id: h.instanceId ?? null};
            });
        },
        /**
         * A shot's set dressing: the flora between the lens and each subject taken out (a plant card filling the bottom of
         * the frame), the plants round the actors' feet kept; the last shot's put back first. Flora is the instanced
         * scatter (grass, herbs, ferns) drawn in many copies; props, rocks and trees (fewer, `userData.kind`) stay.
         */
        clearPath: (views: View[], subjects: string[]) => {
            clearSpec = {
                eyes: views.map((v) => ({
                    x: v.target.x + v.distance * Math.sin(v.polar) * Math.sin(v.azimuth),
                    z: v.target.z + v.distance * Math.sin(v.polar) * Math.cos(v.azimuth)
                })),
                subjects
            };
            return applyClear();
        },
        /**
         * For each view, whether something solid stands between the animal's head and where the view puts the eye (the
         * rays run from the animal to the eye, so an eye inside a wall or a trunk is caught: lane C34-VIRAL's director,
         * `social-entry.ts` clear, on this stage). Hits within half a body length of the animal are skipped.
         */
        clear: (id: string, views: View[]) => {
            if (!sightReady) {
                debug.scene.traverse((o) => {
                    const im = o as Object3D & {isInstancedMesh?: boolean; computeBoundingSphere?: () => void};
                    if (im.isInstancedMesh && im.visible && im.computeBoundingSphere) im.computeBoundingSphere();
                });
                sightReady = true;
            }
            const h = headOf(id);
            const L = lengthOf(id);
            const ray = new Raycaster();
            const seen = (o: Object3D) => {
                for (let p: Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
                return true;
            };
            const solid = (x: {object: Object3D}) => {
                const mesh = x.object as Mesh;
                if (!mesh.isMesh || !seen(mesh)) return false;
                if (ids.some((cid) => (mesh.userData as {animal?: string}).animal === cid)) return false;
                const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
                return !mats.every((m) => !m || (m as {visible?: boolean}).visible === false || ((m as {transparent?: boolean}).transparent && ((m as {opacity?: number}).opacity ?? 1) < 0.6) || (m as {colorWrite?: boolean}).colorWrite === false);
            };
            return views.map((v) => {
                const r = Math.max(v.distance, 0.05);
                const eye = new Vector3(v.target.x + r * Math.sin(v.polar) * Math.sin(v.azimuth), v.target.y + r * Math.cos(v.polar), v.target.z + r * Math.sin(v.polar) * Math.cos(v.azimuth));
                // (two lines of sight: from its head, and from its body's middle, so a plant in front of the lens that
                // hides its body is caught too)
                const e = entryOf(id);
                const s0 = spots[id];
                const mid = e?.middle ?? (s0 ? {x: s0.x, y: s0.y + L * 0.3, z: s0.z} : h);
                let hit: {object: Object3D; distance: number} | undefined;
                for (const p of [h, mid]) {
                    const o = new Vector3(p.x, p.y, p.z);
                    const dir = eye.clone().sub(o);
                    const len = dir.length();
                    ray.set(o, dir.normalize());
                    ray.near = Math.max(0.2, L * 0.5);
                    ray.far = Math.max(ray.near + 0.01, len - 0.05);
                    // (one object at a time, so one that cannot be ray-tested (a skinned mesh without its skeleton yet) is skipped, not fatal)
                    const hits: Array<{object: Object3D; distance: number}> = [];
                    debug.scene.traverse((ob) => {
                        if (!(ob as Mesh).isMesh || !seen(ob)) return;
                        try {
                            hits.push(...ray.intersectObject(ob, false));
                        } catch {
                            /* not testable */
                        }
                    });
                    hits.sort((a, b) => a.distance - b.distance);
                    hit = hits.find(solid);
                    if (hit) break;
                }
                const names: string[] = [];
                for (let p: Object3D | null = hit?.object ?? null; p && names.length < 3; p = p.parent) names.push(p.name || p.type);
                return {blocked: Boolean(hit), what: names.join("<"), at: hit ? +hit.distance.toFixed(2) : null, under: eye.y - ground(eye.x, eye.z) < 0.15};
            });
        },
        /** Its head and middle on screen (-1..1; in the frame when |x|, |y| <= 1 and z < 1). */
        onScreen: (id: string) => {
            const c = debug.camera;
            const h = headOf(id);
            const e = entryOf(id);
            const s = spots[id];
            const m = e?.middle ?? (s ? {x: s.x, y: s.y + lengthOf(id) * 0.3, z: s.z} : h);
            const ph = new Vector3(h.x, h.y, h.z).project(c);
            const pm = new Vector3(m.x, m.y, m.z).project(c);
            return {head: [+ph.x.toFixed(3), +ph.y.toFixed(3), +ph.z.toFixed(4)], middle: [+pm.x.toFixed(3), +pm.y.toFixed(3), +pm.z.toFixed(4)]};
        },
        ground,
        /** Where the scene draws each one now (its own locate) against its pinned spot: the pins taken up? */
        // (`origin`: where the engine draws its root this frame, pushes included; its middle can sit ahead of that, a
        // fox's 0.54 m, so taking up a mark is judged on the root)
        where: () =>
            ids.map((id) => {
                const drawn = (entryOf(id) as unknown as {drawn?: {wx?: number; wz?: number}} | null)?.drawn;
                const origin = drawn && typeof drawn.wx === "number" && typeof drawn.wz === "number" ? {x: drawn.wx, z: drawn.wz} : null;
                return {id, at: handle.locate(id), origin, spot: spots[id] ?? null, rig: debug.rigState(id)};
            })
    };
    (window as unknown as {__tales: typeof api}).__tales = api;
    (window as unknown as {__talesReady: boolean}).__talesReady = true;
}

main().catch((error) => {
    console.error("[tales] failed", error instanceof Error ? error.stack : error);
    (window as unknown as {__talesError: string}).__talesError = String(error);
});
