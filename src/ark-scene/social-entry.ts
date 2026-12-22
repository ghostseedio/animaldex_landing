/**
 * Social clips page (lane SPECIES-ANIM-A2, development only; `scripts/ark-social-clips.mjs` builds and serves it).
 * The live scene with the live Ark's own public snapshot (`/api/ark/voyage`, saved as `live.json`: real aboard animals,
 * no made-up cast, no injected rows, no events), both islands, on a controlled clock. Nothing on the page but the scene.
 *
 * window.__social.find(recipe, slug, slots)  the aboard animals of `slug` whose own schedule plays `recipe`, and when
 * window.__social.at(epoch)                  the world run up to that time (a tenth of a second a frame from 2 s before)
 * window.__social.step(seconds, view)        the world on by `seconds`, the camera set to `view` (absolute or following)
 */

import "@/ark-scene/runtime/measure-world";
import {decodeArkSnapshot, mountArk} from "@/ark-scene";
import {MeshDepthMaterial, PerspectiveCamera, RGBADepthPacking, Raycaster, Vector2, Vector3, WebGLRenderTarget, type Camera, type Object3D, type Mesh, type BufferGeometry, type Scene, type WebGLRenderer} from "three";
import type {ArkSceneHandle} from "@/ark-scene/types";
import {SLOT_SECONDS} from "@/ark-scene/behaviour-schedule";
import type {ArkBehaviourProfile} from "@/ark-scene/behaviour-profile";

const MODELS = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/talking-models/v1/ark";
const ICONS = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/animals/";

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

type View = {target: {x: number; y: number; z: number}; distance: number; polar: number; azimuth: number};

async function main() {
    const params = new URLSearchParams(location.search);
    const hours = Number(params.get("hours") ?? "10");
    (globalThis as {__arkQuality?: string}).__arkQuality = params.get("quality") ?? "high";
    const body = (await (await fetch("./live.json")).json()) as {snapshot: unknown};
    const decoded = decodeArkSnapshot(body.snapshot as never);
    if (!decoded) throw new Error("live snapshot did not decode");
    // Nobody's own: the anonymous read marks no animal as mine; drop the bringers' labels too (never drawn, but kept off the page).
    let snapshot = {...decoded, animals: decoded.animals.map((a) => ({...a, mine: false, brought_by: a.brought_by ? {label: "Voyager", named: false} : a.brought_by, bringers: (a.bringers ?? []).map(() => ({label: "Voyager", named: false}))}) as typeof a)};
    // (?hold=<id prefix>: that real aboard animal left out of the first read and brought by `__social.bring()`, as the
    // next live read brings a fresh capture: the arrival's own path, `update`.)
    const hold = params.get("hold");
    const whole = snapshot;
    if (hold) snapshot = {...snapshot, animals: snapshot.animals.filter((a) => !a.id.startsWith(hold))};
    const [{arkIslandSnapshot}, {loadTownScene}] = await Promise.all([import("@/lib/ark-islands"), import("@/ark-scene/islands/scene")]);
    const split = arkIslandSnapshot as unknown as (s: typeof snapshot, island: "wild" | "town") => typeof snapshot;
    const town = await loadTownScene({tier: "high", animals: split(snapshot, "town").animals});
    let ready = false;
    const handle: ArkSceneHandle = mountArk(document.getElementById("ark")!, {snapshot, modelBase: MODELS, iconUrl: (slug: string) => ICONS + encodeURIComponent(slug) + ".webp", recording: params.get("user") !== "1", hours, onReady: () => (ready = true), island: town, wildAnimals: split(snapshot, "wild").animals, openIsland: (params.get("island") as "town" | "wild") ?? "town"} as never);
    handle.setEnvironment({seaLevel: 0, wetness: 0, snow: 0, wind: 0.15, storm: 0, windDirection: 0.4, rain: 0, fog: 0});
    const t0 = Date.UTC(2026, 10, 24, hours) / 1000 + 60;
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
    const until = realPerfNow() + 240_000;
    while (realPerfNow() < until && (!ready || handle.loading())) await wait(250);
    console.log("[social] loaded", ready, handle.loading(), snapshot.animals.length);
    type Entry = {animal: {id: string; model_slug: string; activity: ArkBehaviourProfile["activity"] | null; island?: string | null; container?: string | null}; length: number; middle: {x: number; y: number; z: number} | null; sched?: {animal: unknown; profile: ArkBehaviourProfile; pose?: {act?: {recipe?: string; block?: string} | null}} | null};
    const debug = (window as unknown as {__arkDebug: {entries: () => Entry[]; controls: {minDistance: number; maxDistance: number}; camera: {near: number; updateProjectionMatrix: () => void}}}).__arkDebug;
    let smooth: View | null = null;
    let baseFov: number | null = null; // (the scene's own lens, kept when a shot asks for another)
const depthRig: {target?: WebGLRenderTarget; material?: MeshDepthMaterial; camera?: PerspectiveCamera; seeThrough?: Object3D[]} = {};
let sightReady = false; // (instanced bounding spheres refreshed once a run, for `clear`)
    const api = {
        t0,
        hours,
        /** The page's clock now (epoch s). */
        now: () => fake!.date / 1000,
        island: (which: "town" | "wild") => handle.islandView?.(which) ?? null,
        flyToIsland: (which: "town" | "wild") => handle.flyToIsland?.(which),
        census: (slug: string) => {
            const all = debug.entries().filter((e) => e.animal.model_slug === slug);
            return {drawn: all.length, scheduled: all.filter((e) => e.sched).length, islands: Array.from(new Set(all.map((e) => e.animal.island ?? "-")))};
        },
        /** `from`: the epoch the scan starts at (default t0: a season's acts are found in their own months); `per`: episodes kept per animal. */
        find: (recipe: string, slug: string, slots = 90, max = 8, from = t0, per = 1) => {
            type Got = {recipe: string | null; doing: string | null; ep: {recipe: string; t0: number; t1: number; other?: string | null; keys: Array<{b: string; t0: number; t1: number; from?: {x: number; y: number; z: number}; caught?: boolean | null}>} | null} | null;
            const episodeOf = (debug as unknown as {episodeOf?: (id: string, epoch: number) => Got}).episodeOf;
            if (!episodeOf) throw new Error("__arkDebug.episodeOf is missing (src/ark-scene/index.ts, dev builds only)");
            const found: Array<Record<string, unknown>> = [];
            const seen: Record<string, number> = {};
            for (const e of debug.entries()) {
                if (e.animal.model_slug !== slug || !e.sched) continue;
                let mine = 0;
                const done = new Set<number>();
                for (let k = 0; k < slots && found.length < max && mine < per; k++) {
                    const got = episodeOf(e.animal.id, from + k * SLOT_SECONDS + 1);
                    const name = got?.ep?.recipe ?? got?.recipe ?? got?.doing ?? "-";
                    seen[name] = (seen[name] ?? 0) + 1;
                    if (!got?.ep || got.ep.recipe !== recipe || done.has(got.ep.t0)) continue;
                    done.add(got.ep.t0);
                    found.push({id: e.animal.id, container: e.animal.container ?? null, island: e.animal.island ?? null, t0: got.ep.t0, t1: got.ep.t1, other: got.ep.other ?? null, keys: got.ep.keys});
                    mine++;
                }
                if (found.length >= max) break;
            }
            console.log("[social] trips of", slug, JSON.stringify(seen));
            return found;
        },
        at: async (epoch: number) => {
            await setAt(epoch - 2);
            for (let i = 0; i < 20; i++) {
                fake!.perf += 100;
                fake!.date += 100;
                await frames(1);
            }
            smooth = null;
            sightReady = false;
            return fake!.date / 1000;
        },
        /** What is drawn under a pixel (for finding a mesh's builder; nothing of this is drawn). */
        pick: (px: number, py: number) => {
            const d = debug as unknown as {camera: Camera; scene: Object3D};
            const ray = new Raycaster();
            // (Chunked instanced meshes (the wild's trees) keep the bounding sphere of their first instances: a ray
            // through a later trunk is rejected before any instance is tested. Fresh spheres, so a trunk in front of a
            // filmed animal is seen: lane C34-AUTOCONTENT's occlusion check.)
            d.scene.traverse((o) => {
                const im = o as Object3D & {isInstancedMesh?: boolean; boundingSphere?: unknown; computeBoundingSphere?: () => void};
                if (im.isInstancedMesh && im.visible && im.computeBoundingSphere) im.computeBoundingSphere();
            });
            ray.setFromCamera(new Vector2((px / innerWidth) * 2 - 1, -(py / innerHeight) * 2 + 1), d.camera);
            const hits = ray.intersectObject(d.scene, true).filter((h) => (h.object as Mesh).isMesh && h.object.visible).slice(0, 3);
            return hits.map((h) => {
                const names: string[] = [];
                for (let o: Object3D | null = h.object; o; o = o.parent) names.push(`${o.name || o.type}`);
                const m = h.object as Mesh;
                const g = m.geometry as BufferGeometry;
                const mat = Array.isArray(m.material) ? m.material : [m.material];
                const attrs = Object.keys(g.attributes);
                const i = h.face?.a ?? 0;
                const col = g.getAttribute("color");
                const extra = attrs.filter((a) => !["position", "normal", "color", "uv"].includes(a)).map((a) => `${a}=${Array.from({length: g.getAttribute(a).itemSize}, (_, k) => g.getAttribute(a).array[i * g.getAttribute(a).itemSize + k]).map((v) => +Number(v).toFixed(3)).join("/")}`);
                return {dist: +h.distance.toFixed(2), point: [h.point.x, h.point.y, h.point.z].map((v) => +v.toFixed(2)), chain: names.join(" < "), material: mat.map((x) => `${x.type}:${x.name}`).join(","), attrs, color: col ? [col.getX(i), col.getY(i), col.getZ(i)].map((v) => +v.toFixed(3)) : null, extra, userData: JSON.stringify(m.userData).slice(0, 200)};
            });
        },
        /** Where an animal is and what it is doing (for framing; nothing of this is drawn). */
        /** Real milliseconds per frame over `n` frames, the world on 1/30 s a frame (frame cost; vsync off in the probe). */
        cost: async (n: number) => {
            const out: number[] = [];
            for (let i = 0; i < n; i++) {
                fake!.perf += 1000 / 30;
                fake!.date += 1000 / 30;
                const a = realPerfNow();
                await frames(1);
                out.push(realPerfNow() - a);
            }
            return out;
        },
        look: (id: string) => {
            const at = handle.locate(id);
            const e = debug.entries().find((x) => x.animal.id === id);
            if (!at || !e) return null;
            return {x: at.x, y: at.y, z: at.z, yaw: at.yaw, length: e.length, middle: e.middle, act: e.sched?.pose?.act ? `${e.sched.pose.act.recipe}/${e.sched.pose.act.block}` : null, shown: at.shown ?? null};
        },
        /**
         * The world on by `seconds` (in steps of at most 1/30 s), then the camera: `follow` an animal's middle with
         * `ease` smoothing (0..1 per frame), or a fixed view. Returns the act it is in.
         */
        step: async (seconds: number, view: {follow?: string; ease?: number; distance: number; polar: number; azimuth: number; target?: {x: number; y: number; z: number}; lift?: number; fov?: number}) => {
            fake!.perf += seconds * 1000;
            fake!.date += seconds * 1000;
            await frames(1);
            let target = view.target ?? null;
            let act: string | null = null;
            if (view.follow) {
                const at = handle.locate(view.follow);
                const e = debug.entries().find((x) => x.animal.id === view.follow);
                if (at && e) {
                    // (Its drawn middle, unless that is stale: a flyer is drawn only near the camera, and its last drawn
                    // middle stays where it was; then where it is.)
                    const fresh = e.middle && Math.hypot(e.middle.x - at.x, e.middle.z - at.z) < Math.max(2, e.length * 2) ? e.middle : null;
                    const m = fresh ?? {x: at.x, y: at.y + e.length * 0.3, z: at.z};
                    target = {x: m.x, y: m.y + (view.lift ?? 0), z: m.z};
                    act = e.sched?.pose?.act ? `${e.sched.pose.act.recipe}/${e.sched.pose.act.block}` : null;
                }
            }
            if (!target) target = smooth?.target ?? {x: 0, y: 0, z: 0};
            const want: View = {target, distance: view.distance, polar: view.polar, azimuth: view.azimuth};
            const k = view.ease ?? 1;
            smooth = smooth
                ? {target: {x: smooth.target.x + (want.target.x - smooth.target.x) * k, y: smooth.target.y + (want.target.y - smooth.target.y) * k, z: smooth.target.z + (want.target.z - smooth.target.z) * k}, distance: want.distance, polar: want.polar, azimuth: want.azimuth}
                : want;
            debug.controls.minDistance = 0.05;
            debug.controls.maxDistance = 100000;
            debug.camera.near = 0.02;
            // (C34-VIRAL: a lens. `fov` in degrees (vertical): a long lens for a chase's compression, a wide one for scale;
            // without it, the scene's own.)
            const lens = debug.camera as unknown as {fov: number};
            if (baseFov === null) baseFov = lens.fov;
            lens.fov = view.fov ?? baseFov;
            debug.camera.updateProjectionMatrix();
            handle.setView(smooth);
            await frames(1);
            return act;
        }
    };
    // The user's own camera (?user=1: not recording, so the scene's collision runs): advance the world, read the eye.
    const cam = debug as unknown as {camera: {position: {x: number; y: number; z: number}}; controls: {target: {x: number; y: number; z: number}; minDistance: number}};
    Object.assign(api, {
        tick: async (seconds: number, n = 1) => {
            for (let i = 0; i < n; i++) {
                fake!.perf += (seconds / n) * 1000;
                fake!.date += (seconds / n) * 1000;
                await frames(1);
            }
        },
        bring: () => handle.update(whole),
        eye: () => ({eye: {...cam.camera.position}, target: {...cam.controls.target}, min: cam.controls.minDistance}),
        /** The scene's own vertical field of view (degrees). */
        fov: () => baseFov ?? (debug.camera as unknown as {fov: number}).fov,
        /** Every mesh a ray from `from` to `to` meets (name, its group's, kind, instanced/batched, see-through), nearest first: a probe for what the sight test leaves out. */
        rayHits: (from: {x: number; y: number; z: number}, to: {x: number; y: number; z: number}) => {
            const a = new Vector3(from.x, from.y, from.z), b = new Vector3(to.x, to.y, to.z);
            const ray = new Raycaster(a, b.clone().sub(a).normalize(), 0, a.distanceTo(b));
            return ray.intersectObject((debug as unknown as {scene: Object3D}).scene, true).slice(0, 10).map((h) => {
                const m = h.object as Mesh & {isInstancedMesh?: boolean; isBatchedMesh?: boolean};
                const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as {transparent?: boolean; opacity?: number; side?: number} | undefined;
                return {d: Math.round(h.distance * 100) / 100, name: m.name, parent: m.parent?.name ?? "", grand: m.parent?.parent?.name ?? "", kind: String(m.userData?.kind ?? ""), inst: Boolean(m.isInstancedMesh), batch: Boolean(m.isBatchedMesh), tris: ((m.geometry as BufferGeometry | undefined)?.index?.count ?? 0) / 3, transparent: Boolean(mat?.transparent), side: mat?.side};
            });
        },
        view: (v: View) => handle.setView(v),
        /** The aboard animals whose ids start so kept drawn one by one (`__arkDebug.pin`): the live budget's rotation would
         *  rest them at some hours. Returns their full ids. */
        pin: async (prefixes: string[]) => {
            const ids = whole.animals.filter((a) => prefixes.some((p) => a.id.startsWith(p))).map((a) => a.id);
            (debug as unknown as {pin?: (ids: string[]) => void}).pin?.(ids);
            await frames(3);
            return ids;
        },
        /** The wild play bouts and contests the scene's schedule draws between `from` and `to` (epoch s) among the drawn
         *  animals (pin the pair first): `ArkSceneHandle.pairBouts`, for a story's two-shot. */
        bouts: (from: number, to: number) => handle.pairBouts?.(from, to) ?? null,
        /** HOTSPOT-STAGING: the hotspots in use now and who is drawn there (`ArkSceneHandle.hotspots`; `anyHour`: all). */
        hotspots: (o?: {anyHour?: boolean}) => handle.hotspots?.(o) ?? Promise.resolve([]),
        /** HOTSPOT-STAGING: go to the best hotspot pair now, stage its beat and frame it (`ArkSceneHandle.stageHotspot`): its
         *  label and real-history caption come back with it. */
        stageHotspot: (o?: Parameters<NonNullable<ArkSceneHandle["stageHotspot"]>>[0]) => handle.stageHotspot?.(o) ?? Promise.resolve(null),
        /** HOTSPOT-STAGING: the pick only (`ArkSceneHandle.pickHotspot`). */
        pickHotspot: (o?: {anyHour?: boolean; spot?: string | null}) => handle.pickHotspot?.(o) ?? Promise.resolve(null),
        /** The full id of the drawn animal whose id starts so. */
        idOf: (prefix: string) => debug.entries().find((e) => e.animal.id.startsWith(prefix))?.animal.id ?? null,
        /** Follow an animal as the page's follow does (the controls' target kept on it). */
        follow: (id: string) => (handle as unknown as {follow: (id: string | null) => void}).follow(id),
        /**
         * Lane C34-VIRAL, the camera director's line of sight: for each candidate view, whether something solid stands
         * between the animal and where that view would put the eye. The rays run FROM the animal (its middle and a point
         * a third of a body length above it) TO the eye: a ray from an eye that sits inside a wall starts behind the
         * wall's faces and hits nothing (the brick-wall gull of 12 Dec 2026, "occ 0" for 11 s of wall), while a ray from
         * the animal meets the wall's outer face. Hits within 0.6 body lengths of the animal (its own body, the grass at
         * its feet) and see-through or unseen things are skipped. `views` use setView's spherical (polar from +y,
         * azimuth about +y from +z). Returns per view {blocked (both rays hit), part (0, 0.5, 1), what (the first
         * thing hit), at (its distance from the animal)}.
         */
        clear: (id: string, views: Array<View | "eye">) => {
            const e = debug.entries().find((x) => x.animal.id === id);
            const at = handle.locate(id);
            if (!e || !at) return null;
            const m = e.middle && Math.hypot(e.middle.x - at.x, e.middle.z - at.z) < Math.max(2, e.length * 2) ? e.middle : {x: at.x, y: at.y + e.length * 0.3, z: at.z};
            const d = debug as unknown as {scene: Object3D};
            if (!sightReady) {
                d.scene.traverse((o) => {
                    const im = o as Object3D & {isInstancedMesh?: boolean; computeBoundingSphere?: () => void};
                    if (im.isInstancedMesh && im.visible && im.computeBoundingSphere) im.computeBoundingSphere();
                });
                sightReady = true;
            }
            const origins = [new Vector3(m.x, m.y, m.z), new Vector3(m.x, m.y + e.length * 0.33, m.z)];
            const ray = new Raycaster();
            const seen = (o: Object3D) => { for (let p: Object3D | null = o; p; p = p.parent) if (!p.visible) return false; return true; };
            // (Animals hide nothing here: their bodies, and the planar / contact twins their layers draw straight under
            // the scene (unnamed meshes, `userData.arkPlanarTwin`), read as a wall from the animal's own middle: 12-12 gull,
            // every ring view "hidden (Mesh<Scene)".)
            const animalPart = (o: Object3D) => { for (let p: Object3D | null = o; p; p = p.parent) { const u = p.userData ?? {}; if (u.arkAnimal || u.arkPlanarTwin || u.arkContactTwin) return true; } return false; };
            const solid = (h: {object: Object3D}) => {
                const mesh = h.object as Mesh;
                if (!mesh.isMesh || !seen(mesh) || animalPart(mesh)) return false;
                const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
                return !mats.every((x) => !x || (x as {visible?: boolean}).visible === false || ((x as {transparent?: boolean}).transparent && ((x as {opacity?: number}).opacity ?? 1) < 0.6) || (x as {colorWrite?: boolean}).colorWrite === false);
            };
            const camNow = (debug as unknown as {camera: Camera}).camera.position;
            // (The engine's own test first (`__arkDebug.viewBlocked`, the close-up search's four lines): it also sees the
            // island-wide batched meshes (the town's house shells, walls) that three's raycast walks past.)
            const asSphere = (v: View | "eye") => {
                if (v !== "eye") {
                    const r0 = Math.max(v.distance, 0.05);
                    const p = new Vector3(v.target.x + r0 * Math.sin(v.polar) * Math.sin(v.azimuth), v.target.y + r0 * Math.cos(v.polar), v.target.z + r0 * Math.sin(v.polar) * Math.cos(v.azimuth));
                    return sphereOf(p.sub(new Vector3(m.x, m.y, m.z)));
                }
                return sphereOf(camNow.clone().sub(new Vector3(m.x, m.y, m.z)));
            };
            const sphereOf = (o: Vector3) => { const r0 = Math.max(o.length(), 0.05); return {distance: r0, polar: Math.acos(Math.min(1, Math.max(-1, o.y / r0))), azimuth: Math.atan2(o.x, o.z)}; };
            const engine = (debug as unknown as {viewBlocked?: (id: string, v: Array<{distance: number; polar: number; azimuth: number}>) => number[] | null}).viewBlocked?.(id, views.map(asSphere)) ?? null;
            // (The picture's own answer, 12-12: the zoo's brick walls are a batched mesh that neither the engine's sight lines
            // nor three's rays meet from these eyes, yet the frame was all wall. A small depth picture from the eye: the
            // animal's body points, each compared with the depth drawn at its pixel; most of them behind something nearer =
            // hidden, whatever hides it. Asked of views the lines find clear, and in a ring search only until one is clear.)
            const R = (debug as unknown as {renderer?: WebGLRenderer}).renderer;
            const cam0 = (debug as unknown as {camera: PerspectiveCamera}).camera;
            const yaw = at.yaw ?? 0;
            const L = e.length;
            const pts = [[0, 0, 0], [0, 0.3, 0], [0.32, 0.1, 0], [-0.32, 0.1, 0], [0, 0.5, 0]].map(([f, u]) => new Vector3(m.x + Math.sin(yaw) * f * L, m.y + u * L, m.z + Math.cos(yaw) * f * L));
            const depthHidden = (eye: Vector3, look: Vector3): number | null => {
                if (!R) return null;
                const W = 72, H = 128;
                depthRig.target ??= new WebGLRenderTarget(W, H);
                depthRig.material ??= new MeshDepthMaterial({depthPacking: RGBADepthPacking});
                const c = depthRig.camera ?? (depthRig.camera = new PerspectiveCamera());
                c.fov = cam0.fov; c.aspect = W / H; c.near = cam0.near; c.far = cam0.far; c.updateProjectionMatrix();
                c.position.copy(eye); c.lookAt(look); c.updateMatrixWorld(true);
                const sc = d.scene as Scene;
                // (What one sees through, drawn solid under the depth material, left out: glass, nets, bars, water, and
                // the cut-out leaf cards; listed once a run.)
                if (!depthRig.seeThrough) {
                    depthRig.seeThrough = [];
                    sc.traverse((o) => {
                        const mesh = o as Mesh;
                        if (!mesh.isMesh) return;
                        const mt = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as {transparent?: boolean; alphaTest?: number; opacity?: number} | undefined;
                        if ((mt && (mt.transparent || (mt.alphaTest ?? 0) > 0)) || /net|glass|bars|water|sea|grass|leaf|leaves|crown|canopy/i.test(mesh.name)) depthRig.seeThrough!.push(mesh);
                    });
                }
                const wasVisible = depthRig.seeThrough.map((o) => o.visible);
                depthRig.seeThrough.forEach((o) => { o.visible = false; });
                const prevOverride = sc.overrideMaterial, prevTarget = R.getRenderTarget();
                sc.overrideMaterial = depthRig.material;
                R.setRenderTarget(depthRig.target);
                R.clear();
                R.render(sc, c);
                const buf = new Uint8Array(W * H * 4);
                R.readRenderTargetPixels(depthRig.target, 0, 0, W, H, buf);
                R.setRenderTarget(prevTarget);
                sc.overrideMaterial = prevOverride;
                depthRig.seeThrough.forEach((o, i) => { o.visible = wasVisible[i]; });
                let hidden = 0, counted = 0;
                for (const q of pts) {
                    const n = q.clone().project(c);
                    if (Math.abs(n.x) > 1 || Math.abs(n.y) > 1 || n.z > 1) { hidden++; counted++; continue; }
                    const px = Math.min(W - 1, Math.max(0, Math.round((n.x * 0.5 + 0.5) * (W - 1))));
                    const py = Math.min(H - 1, Math.max(0, Math.round((n.y * 0.5 + 0.5) * (H - 1))));
                    const k = (py * W + px) * 4;
                    // (three's RGBA depth packing: r the finest byte, a the coarsest)
                    const dz = buf[k] / 255 / 16777216 + buf[k + 1] / 255 / 65536 + buf[k + 2] / 255 / 256 + buf[k + 3] / 255;
                    const viewZ = (dd: number) => (c.near * c.far) / ((c.far - c.near) * dd - c.far);
                    const drawn = -viewZ(dz), own = -viewZ(n.z * 0.5 + 0.5);
                    counted++;
                    if (dz < 0.999 && drawn < own - Math.max(0.25, L * 0.3)) hidden++;
                }
                return counted ? hidden / counted : null;
            };
            let foundClear = false;
            const lazy = views.length > 3;
            return views.map((v, vi) => {
                // ("eye": where the camera is now, for the acts log's `occ`)
                const r = v === "eye" ? 0 : Math.max(v.distance, 0.05);
                const eye = v === "eye" ? camNow.clone() : new Vector3(v.target.x + r * Math.sin(v.polar) * Math.sin(v.azimuth), v.target.y + r * Math.cos(v.polar), v.target.z + r * Math.sin(v.polar) * Math.cos(v.azimuth));
                let hitN = 0;
                let what = "";
                let first = Infinity;
                // (The engine's line, run FROM the animal (a step out of its body) TO the eye: an eye inside a wall the
                // camera's boxes miss is still behind the wall's outer face. 12-12 gull, 6 s in.)
                const line = (debug as unknown as {sightLine?: (a: Vector3, b: Vector3, slack: number) => boolean}).sightLine;
                let back = 0;
                if (line) for (const o of origins) {
                    const out = eye.clone().sub(o);
                    const span = out.length();
                    if (span <= e.length * 0.6 + 0.1) continue;
                    if (line(o.clone().add(out.multiplyScalar((e.length * 0.6) / span)), eye, 0.05)) back++;
                }
                for (const o of origins) {
                    const dir = eye.clone().sub(o);
                    const len = dir.length();
                    ray.set(o, dir.normalize());
                    ray.near = Math.max(0.25, e.length * 0.6);
                    ray.far = Math.max(ray.near + 0.01, len - 0.05);
                    const h = ray.intersectObject(d.scene, true).find(solid);
                    if (h) {
                        hitN++;
                        if (h.distance < first) {
                            first = h.distance;
                            const names: string[] = [];
                            for (let p: Object3D | null = h.object; p && names.length < 3; p = p.parent) names.push(p.name || p.type);
                            what = names.join("<");
                        }
                    }
                }
                const lines = engine ? engine[vi] : 0;
                if (lines >= 3 && !what) what = lines === 5 ? "no place for an eye (ground / camera box)" : "drawn solid (engine sight)";
                if (back === origins.length && !what) what = "drawn solid between it and the eye (engine sight, from the animal)";
                let blocked = hitN === origins.length || lines >= 3 || back === origins.length;
                let depth: number | null = null;
                if (!blocked && v !== "eye" && lazy && foundClear) return {blocked: true, part: 1, lines, back, what: "(not asked)", at: null, depth};
                if (!blocked) {
                    depth = depthHidden(eye, v === "eye" ? new Vector3(m.x, m.y, m.z) : new Vector3(v.target.x, v.target.y, v.target.z));
                    if (depth !== null && depth >= 0.6) { blocked = true; what = what || `the picture: ${Math.round(depth * 100)} % of its body behind something nearer`; }
                }
                if (!blocked) foundClear = true;
                return {blocked, part: Math.max(hitN / origins.length, Math.min(lines, 4) / 4, back / origins.length, depth ?? 0), lines, back, what, at: Number.isFinite(first) ? +first.toFixed(2) : null, depth};
            });
        },
        /** Where the animal's middle is on screen (-1..1 each way; |x|,|y| <= 1 and z < 1: in the frame) and its distance from the eye. */
        onScreen: (id: string) => {
            const e = debug.entries().find((x) => x.animal.id === id);
            const at = handle.locate(id);
            if (!e || !at) return null;
            const m = e.middle ?? {x: at.x, y: at.y + e.length * 0.3, z: at.z};
            const c = (debug as unknown as {camera: Camera}).camera;
            const v = new Vector3(m.x, m.y, m.z);
            const d = v.distanceTo(c.position);
            v.project(c);
            // (C34-VIRAL: the body's box on screen, its 8 corners projected (length along its heading, a third of that
            // across, its drawn height): QC's "is the whole animal in the 9:16 window", not only its middle.)
            const L = e.length / 2, Wd = e.length / 6, Hh = Math.max(0.05, ((at as {height?: number}).height ?? e.length * 0.6) / 2);
            const fx = Math.sin(at.yaw ?? 0), fz = Math.cos(at.yaw ?? 0);
            let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, behind = 0;
            for (const a of [-L, L]) for (const b of [-Wd, Wd]) for (const h of [-Hh, Hh]) {
                const q = new Vector3(m.x + fx * a + fz * b, m.y + h, m.z + fz * a - fx * b).project(c);
                if (q.z >= 1) behind++;
                x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y);
            }
            const box = behind ? null : [x0, y0, x1, y1].map((n) => +n.toFixed(3));
            return {x: +v.x.toFixed(2), y: +v.y.toFixed(2), z: +v.z.toFixed(3), d: +d.toFixed(2), box};
        }
    });
    (window as unknown as {__social: typeof api}).__social = api;
    (window as unknown as {__socialReady: boolean}).__socialReady = true;
}

main().catch((error) => {
    console.error("[social] failed", error instanceof Error ? error.stack : error);
    (window as unknown as {__socialError: string}).__socialError = String(error);
});
