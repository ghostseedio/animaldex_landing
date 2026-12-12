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
import {headTurnTo, jawFromEnvelope, performAt, talkGape, type PerformInput} from "@/ark-scene/talk-face";
import {Raycaster, Vector3, type Camera, type Mesh, type Object3D} from "three";

const MODELS = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/talking-models/v1/ark";
const ICONS = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/animals/";

type Raw = (typeof fixture)["animals"][number];
/** One of the cast: its kind, and how it holds itself in the scene ("watch": standing alert, "rest": lying, "perch"). */
export type TaleCast = {slug: string; name: string; doing?: "watch" | "rest" | "perch"; /** Its mark on the stage (m, along the axis and toward the camera's side), when not the default blocking. */ mark?: {u: number; v: number}; /** Height above the ground (a bird on a branch). */ lift?: number};
export type TaleStage = {zone: string; hours: number; date: number; cast: TaleCast[]; activity?: string; /** Snow lying (0-1), for a winter scene. */ snow?: number; /** Where to look for the stage (a point of the habitat: the zone's own centre, a clearing); else the first one's home. */ centre?: {x: number; z: number}};
type View = {target: {x: number; y: number; z: number}; distance: number; polar: number; azimuth: number};
type Face = {jaw: number; lids: number; look: string | null; yaw: number; pitch: number; weight: number};

function castId(i: number): string {
    return `0000ta1e-0000-4000-8000-${i.toString(16).padStart(12, "0")}`;
}
function speciesId(i: number): string {
    return `5bec1e50-0000-4000-8000-${(0x7a1e00 + i).toString(16).padStart(12, "0")}`;
}

// (A staged scene: the cast stands exactly on its marks. The live collision layer would push a trio standing a body
// length apart off them (each about 1.6 m, measured 12 Dec 2026); the scout checks each mark is clear ground instead.)
(globalThis as {__arkCollideOff?: boolean}).__arkCollideOff = true;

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
    (globalThis as {__arkQuality?: string}).__arkQuality = params.get("quality") ?? "high";
    const stage = (await (await fetch(`./stage.json?${Date.now()}`)).json()) as TaleStage;
    const template = fixture.animals[0];
    const animals: Raw[] = stage.cast.map((c, i) => ({...template, id: castId(i), species_profile_id: speciesId(i), name: c.name, scientific_name: c.name, model_slug: c.slug, zone: stage.zone, activity: stage.activity ?? "any", sociality: "solitary", slot: 0, slot_rank: i}) as Raw);
    const snapshot = decodeArkSnapshot({...fixture, animals});
    if (!snapshot) throw new Error("fixture did not decode");
    let ready = false;
    const handle: ArkSceneHandle = mountArk(document.getElementById("ark")!, {snapshot, modelBase: MODELS, iconUrl: (slug) => ICONS + encodeURIComponent(slug) + ".webp", recording: true, hours: stage.hours, onReady: () => (ready = true)});
    // (the season's ground: snow lying in a winter scene, set by the stage)
    handle.setEnvironment({seaLevel: 0, wetness: 0, snow: stage.snow ?? 0, wind: 0.12, storm: 0, windDirection: 0.4, rain: 0, fog: 0});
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
    };
    const ids = stage.cast.map((_, i) => castId(i));
    debug.pin?.(ids);
    const entryOf = (id: string) => debug.entries().find((e) => e.animal.id === id) ?? null;
    const lengthOf = (id: string) => Math.max(entryOf(id)?.length ?? 1, 0.1);
    let spots: Record<string, {x: number; y: number; z: number; yaw: number}> = {};
    let axis = {centre: {x: 0, z: 0}, rot: 0};
    const ground = (x: number, z: number) => handle.heightAt(x, z);
    const dry = (x: number, z: number) => [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].every(([a, b]) => ground(x + a, z + b) > 0.35);
    let sightReady = false;

    /**
     * The blocking: two face each other across the axis, each turned a little toward the camera's side (an actor's
     * cheat, so both faces read in a two-shot); a third stands back between them, facing the camera's side. The gap is a
     * body length and a half between them, so the two read as talking, not touching.
     */
    const place = async (centre: {x: number; z: number}, rot: number, cheat = 0.45) => {
        axis = {centre, rot};
        const lens = ids.map(lengthOf);
        const gap = (lens[0] + (lens[1] ?? lens[0])) * 0.5 * 1.25 + 0.5;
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
            // (its home moved to its mark first, so the scene draws it there at once rather than walking it over: `setHome`)
            debug.setHome(ids[i], x, z);
            debug.pinShared(ids[i], () => pose);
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
        return api.info();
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
    let performing: PerformInput | null = null;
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
        frame: async (dt: number, view: View, faces: Record<string, Face>) => {
            for (const id of ids) {
                const f = faces[id];
                if (!f) {
                    debug.forceFace(id, {jaw: 0, lids: 0.05});
                    debug.forceLook(id, null);
                    continue;
                }
                debug.forceFace(id, {jaw: f.jaw, lids: f.lids});
                const s = spots[id];
                const target = f.look ? headOf(f.look) : null;
                const turn = s && target ? headTurnTo({...headOf(id), yaw: s.yaw}, target) : {yaw: 0, pitch: 0};
                debug.forceLook(id, [turn.yaw + f.yaw, turn.pitch + f.pitch, f.weight]);
            }
            fake!.perf += dt * 1000;
            fake!.date += dt * 1000;
            debug.controls.minDistance = 0.05;
            debug.controls.maxDistance = 100000;
            debug.camera.near = 0.02;
            debug.camera.updateProjectionMatrix();
            handle.setView(view);
            await frames(1);
            handle.setView(view);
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
            const faces = performing ? performAt(performing, t) : {};
            await api.frame(dt, view, faces);
            return faces;
        },
        fov: () => (debug.camera as unknown as {fov: number; aspect: number}).fov,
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
