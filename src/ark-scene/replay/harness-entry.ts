/**
 * The replay harness's page (development only; `scripts/ark-replay-shots.mjs` builds it into `.ark-golden/replay/` and
 * serves it, nothing deploys it). The recording page's own parts (`ark-record-view.tsx`: the recorder's clock, the
 * director, both islands in one world on the live wild island) over a saved read of the real Ark and its real public
 * event log, so a recorded event is replayed exactly as `/ark?record=1&replay=<event id>` films it, many in one load.
 *
 *   __replay.events(kind)            the log's replayable events of a kind, newest first
 *   __replay.make(kind, n)           a harness event of a kind production has none of yet (meal, escaped, last_stand,
 *                                    released), built from animals really aboard: its id
 *   __replay.prepare(id, options)    plan it (`planArkReplayShot`) and have the director prepare it
 *   __replay.frame(quality, step)    the director's next frame
 *   __replay.report()                the shot's own account, and where each of the cast is now
 *   __replay.gone(id, index)         film a recorded event as if one of its animals had left the Ark since (it is taken
 *                                    out of the read, so it must stand in from the event's own record): the record's
 *                                    own events with a stand-in are all insects so far
 *   __replay.card(id)                the event as Ark Lite shows it (words), drawn over the page
 *
 * The world is chosen by the page before this script (`__ARK_WORLD__ = "v2"`, as `runtime/measure-world.ts` does).
 */

import {swatActs} from "@/ark-scene/live/bite-lines";
import {decodeArkSnapshot, mountArk} from "@/ark-scene";
import {createArkDirector, type ArkDirector} from "@/ark-scene/director";
import {eats} from "@/ark-scene/food-links";
import {installRecordClock} from "@/ark-scene/record-clock";
import {arkReplayableEvents, planArkEventReplay} from "@/ark-scene/replay/event-replay";
import {arkReplayText, renderArkReplayCard} from "@/ark-scene/replay/text";
import {displayLength} from "@/ark-scene/sizes";
import type {ArkAnimal, ArkSceneHandle, ArkSnapshot} from "@/ark-scene/types";
import {FogExp2, Matrix4, Quaternion, Raycaster, Vector3, type InstancedMesh, type Material, type Mesh, type Object3D, type Scene} from "three";
import {planArkReplayShot} from "@/lib/ark-clips/replay-shots";
import {arkIslandSnapshot, arkTwoIslands} from "@/lib/ark-islands";

const MODELS = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/talking-models/v1/ark";
const ICONS = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/animals/";
const iconUrl = (slug: string) => ICONS + encodeURIComponent(slug) + ".webp";

type Row = Record<string, unknown>;

/** An animal aboard as an event row names one (`voyage_event_animal`). */
function rowAnimal(animal: ArkAnimal, over: Partial<Row> = {}): Row {
    return {id: animal.id, species_profile_id: animal.species_profile_id, name: animal.name, model_slug: animal.model_slug, zone: animal.zone, island: animal.island ?? null, area: animal.area ?? null, enclosure: animal.enclosure ?? null, slot: animal.slot ?? null, slot_rank: animal.slot_rank ?? null, origin: animal.origin ?? "arrived", generation: animal.generation ?? 0, activity: animal.activity ?? null, sociality: animal.sociality ?? null, arrived_at: animal.arrived_at, status: "present", thrive: animal.thrive ?? "ordinary", placeholder: false, ...over};
}

async function main() {
    const params = new URLSearchParams(location.search);
    const quality = params.get("quality") ?? "high";
    (globalThis as {__arkQuality?: string}).__arkQuality = quality;
    const [read, log] = await Promise.all([fetch("/data/voyage.json").then((r) => r.json()), fetch("/data/events.json").then((r) => r.json())]) as [{snapshot?: unknown}, {events: Row[]}];
    const real = decodeArkSnapshot(read.snapshot ?? read);
    if (!real) throw new Error("the saved read did not decode");
    // "Now" is the saved read's moment: nothing after it is replayed.
    const now = Date.parse(real.as_of ?? "") || Date.now();
    const rows: Row[] = [...log.events];
    let snapshot: ArkSnapshot = real;
    const el = document.getElementById("ark")!;
    const two = arkTwoIslands(real);
    const town = two ? await (await import("@/ark-scene/islands/scene")).loadTownScene({tier: quality === "low" ? "low" : quality === "medium" ? "medium" : "high", animals: arkIslandSnapshot(real, "town").animals}) : null;
    const clock = installRecordClock(window);
    const handle: ArkSceneHandle = mountArk(el, {snapshot: real, modelBase: MODELS, iconUrl, recording: true, hours: 10.5, ...(params.get("lite") === "1" ? {lite: true} : {}), ...(town ? {island: town, wildAnimals: arkIslandSnapshot(real, "wild").animals} : {})});
    const canvas = () => el.querySelector("canvas");
    let director: ArkDirector = createArkDirector({handle, clock, canvas, info: {snapshot, fixture: false, events: rows}});
    clock.tick(0);

    const wild = () => real.animals.filter((animal) => (animal.island ?? "wild") === "wild" && !animal.area);
    /** Big enough to read in a picture, on land, awake by day or at any hour. */
    const filmable = (animal: ArkAnimal, min = 0.5) => displayLength(animal.model_slug, null) >= min && !["open_ocean", "coral_reef", "river_lake", "seashore", "wetland"].includes(animal.zone);
    let serial = 900_000;
    let current: ReturnType<typeof planArkEventReplay> | null = null;
    const tracing = params.get("trace") === "1";
    const traced: Array<{t: number; view: number[]; cast: Array<Array<number | string> | null>}> = [];
    const made = new Map<string, {remove: string[]; move: ArkAnimal | null; sample: boolean}>();

    /** Harness events of the kinds production has none of yet, from animals really aboard (never a made-up animal). */
    const make = (kind: string, n: number): string[] => {
        const ids: string[] = [];
        const at = new Date(now - 20 * 60_000).toISOString();
        const push = (row: Row, extra: {remove?: string[]; move?: ArkAnimal | null} = {}) => {
            const id = String(++serial);
            rows.push({id: Number(id), at, ark_day: real.ark_day ?? null, clutch: null, phrase: null, source: null, thrive: null, parents: [], bringers: [], from_egg: false, species: (row.animal as Row).name, species_profile_id: (row.animal as Row).species_profile_id, other: null, ...row});
            made.set(id, {remove: extra.remove ?? [], move: extra.move ?? null, sample: true});
            ids.push(id);
        };
        if (kind === "meal" || kind === "escaped") {
            // Real pairs of the food chain on the wild island, nearest first: a hunter and one of its own prey kinds aboard.
            const land = wild().filter((animal) => filmable(animal, 0.3));
            const used = new Set<string>();
            const pairs: Array<{hunter: ArkAnimal; prey: ArkAnimal; d: number}> = [];
            for (const hunter of land) for (const prey of land) {
                if (hunter === prey || hunter.model_slug === prey.model_slug || !eats(hunter.model_slug, prey.model_slug)) continue;
                const a = handle.locate(hunter.id);
                const b = handle.locate(prey.id);
                if (a && b) pairs.push({hunter, prey, d: Math.hypot(a.x - b.x, a.z - b.z)});
            }
            pairs.sort((x, y) => x.d - y.d || x.hunter.id.localeCompare(y.hunter.id));
            // (A species once while there are pairs for it; then an animal once: the wild island has few filmable pairs yet.
            // The nearest pairs first: the hunter's foray is put within reach of its prey's home, as the server's are.)
            const order = [...pairs, ...pairs];
            for (let index = 0; index < order.length; index++) {
                const pair = order[index];
                const pass = index < order.length / 2 ? 0 : 1;
                if (ids.length >= n) break;
                if (used.has(pair.hunter.id) || used.has(pair.prey.id)) continue;
                if (pass === 0 && (used.has(pair.hunter.model_slug) || used.has(pair.prey.model_slug))) continue;
                used.add(pair.hunter.model_slug).add(pair.prey.model_slug).add(pair.hunter.id).add(pair.prey.id);
                // The encounter as the server writes it: the hunter's waypoint within a foray's reach (22 m) of the prey's home disc.
                const a = handle.locate(pair.hunter.id)!;
                const b = handle.locate(pair.prey.id)!;
                const k = pair.d > 22 ? 22 / pair.d : 1;
                const encounter = {t: Date.parse(at) / 1000, step: 0, island: "wild", predator: {x: b.x + (a.x - b.x) * k, z: b.z + (a.z - b.z) * k}, prey: {x: b.x, z: b.z, r: 0.5}, d: Math.min(pair.d, 22)};
                if (kind === "meal") push({kind: "meal", animal: rowAnimal(pair.hunter), other: rowAnimal(pair.prey, {status: "eaten"}), encounter, payload: {when: "encounter", encounter}}, {remove: [pair.prey.id]});
                else push({kind: "escaped", animal: rowAnimal(pair.prey), other: rowAnimal(pair.hunter), payload: {when: "encounter", rate: [0.2, 0.3], encounter}});
            }
        } else if (kind === "last_stand") {
            // The only one of its kind on the wild island, and a hunter of its kind aboard there when there is one.
            const counts = new Map<string, number>();
            for (const animal of wild()) counts.set(animal.species_profile_id, (counts.get(animal.species_profile_id) ?? 0) + 1);
            const lone = wild().filter((animal) => counts.get(animal.species_profile_id) === 1 && filmable(animal, 0.6)).sort((a, b) => displayLength(b.model_slug, null) - displayLength(a.model_slug, null) || a.id.localeCompare(b.id));
            const withHunter = lone.map((animal) => {
                const at2 = handle.locate(animal.id);
                // (A hunter of its kind in its own region, D8's "a predator of it present": within 80 m of it.)
                const hunters = wild().filter((other) => other.id !== animal.id && filmable(other) && eats(other.model_slug, animal.model_slug)).map((other) => ({other, where: handle.locate(other.id)})).filter((item) => item.where && at2).map((item) => ({other: item.other, d: Math.hypot(item.where!.x - at2!.x, item.where!.z - at2!.z)})).filter((item) => item.d <= 80).sort((x, y) => x.d - y.d);
                return {animal, hunter: hunters[0]?.other ?? null};
            });
            for (const item of [...withHunter.filter((x) => x.hunter), ...withHunter.filter((x) => !x.hunter)].slice(0, n)) push({kind: "last_stand", animal: rowAnimal(item.animal), other: item.hunter ? rowAnimal(item.hunter) : null});
        } else if (kind === "released") {
            // A zoo resident, as the server would have it after a release: on the wild island, in its own habitat zone.
            const zoo = real.animals.filter((animal) => animal.area === "zoo" && filmable(animal, 0.8)).sort((a, b) => displayLength(b.model_slug, null) - displayLength(a.model_slug, null) || a.id.localeCompare(b.id));
            const seen = new Set<string>();
            for (const animal of zoo) {
                if (ids.length >= n) break;
                if (seen.has(animal.model_slug)) continue;
                seen.add(animal.model_slug);
                const slot = Math.max(0, ...real.animals.filter((other) => other.zone === animal.zone && (other.island ?? "wild") === "wild").map((other) => other.slot ?? 0)) + 1 + ids.length;
                const free: ArkAnimal = {...animal, area: null, island: "wild", enclosure: null, slot, slot_rank: 0};
                push({kind: "released", animal: rowAnimal(free), payload: {from: rowAnimal(animal)}}, {move: free});
            }
        }
        return ids;
    };

    /** The Ark's read as the event's world needs it: a harness meal's prey gone from it, a released animal moved. */
    const worldFor = (id: string): ArkSnapshot => {
        const own = made.get(id);
        if (!own || (!own.remove.length && !own.move)) return real;
        const gone = new Set(own.remove);
        return {...real, animals: real.animals.filter((animal) => !gone.has(animal.id)).map((animal) => (own.move && animal.id === own.move.id ? own.move : animal))};
    };

    const api = {
        ready: true,
        now,
        counts: () => ({animals: real.animals.length, wild: wild().length, events: rows.length, loading: handle.loading()}),
        events: (kind: string, limit = 200) => arkReplayableEvents(rows, now).filter((event) => event.kind === kind).slice(0, limit).map((event) => {
            // (How big its animals are drawn: the harness films the ones a picture can show.)
            const row = rows.find((r) => String(r.id) === event.id)!;
            const names = [row.animal, row.other].map((a) => (a as Row | null)?.model_slug).filter((s): s is string => typeof s === "string");
            return {...event, length: names.length ? Math.max(...names.map((slug) => displayLength(slug, null))) : 0, zone: String((row.animal as Row | null)?.zone ?? ""), island: String((row.animal as Row | null)?.island ?? "")};
        }),
        make,
        plan: (id: string) => planArkEventReplay(id, rows, worldFor(id), {now}),
        prepare: async (id: string, options: {mount?: "cutaway" | "show"; hour?: number | null; nightGain?: number | null} = {}) => {
            const world = worldFor(id);
            if (world !== snapshot) {
                // (A moved animal leaves the roster first: an entry kept across reads keeps the day of its old home.)
                const moved = made.get(id)?.move;
                if (moved) handle.update({...world, animals: world.animals.filter((animal) => animal.id !== moved.id)});
                snapshot = world;
                handle.update(world);
                director = createArkDirector({handle, clock, canvas, info: {snapshot, fixture: false, events: rows}});
            }
            const plan = planArkReplayShot(id, {snapshot, rawEvents: rows, fixture: Boolean(made.get(id)?.sample), now: new Date(now), mount: options.mount, hour: options.hour ?? null, nightGain: options.nightGain ?? null});
            // (Who of the cast the scene had before it was brought in: the rest were outside the live budget, or gone.)
            const before = Object.fromEntries(plan.direction.replay!.cast.map((member) => [member.record.id, Boolean(handle.locate(member.record.id))]));
            const prepared = await director.prepare(plan.direction);
            const replay = plan.direction.replay!;
            current = replay;
            return {models: prepared.models, kind: replay.kind, at: replay.at, t0: replay.t0, hook: plan.hookText, cues: plan.cues.map((cue) => cue.text), cast: replay.cast.map((member) => ({id: member.record.id, role: member.role, name: member.record.name, slug: member.record.model_slug, aboard: member.aboard, inSceneBefore: before[member.record.id], zone: member.record.zone, island: member.record.island ?? null})), notes: replay.notes};
        },
        frame: (quality = 0.85, step = 1) => {
            const frame = director.frame(quality, step);
            // (`?trace=1`: where the camera and each of the cast were at every frame, for the summary.)
            if (tracing && current) {
                const view = handle.view();
                traced.push({t: Math.round(frame.t * 100) / 100, view: [view.target.x, view.target.y, view.target.z, view.distance, view.polar, view.azimuth].map((n) => Math.round(n * 100) / 100), cast: current.cast.map((member) => {
                    const at = handle.locate(member.record.id);
                    return at ? [Math.round(at.x * 100) / 100, Math.round(at.y * 100) / 100, Math.round(at.z * 100) / 100, at.shown ? 1 : 0, at.act ?? ""] : null;
                })});
            }
            return frame;
        },
        trace: () => traced.splice(0),
        /** What the camera's line to each of the cast meets first, whatever it is (a probe: why is it not seen?). */
        probe: () => {
            const debug = (window as unknown as {__arkDebug?: {scene: Object3D; camera: {position: Vector3}}}).__arkDebug;
            if (!debug || !current) return [];
            const ray = new Raycaster();
            return current.cast.map((member) => {
                const at = handle.locate(member.record.id);
                if (!at) return {role: member.role, hits: []};
                const to = new Vector3(at.x, at.y, at.z);
                const span = debug.camera.position.distanceTo(to);
                ray.set(debug.camera.position, to.clone().sub(debug.camera.position).normalize());
                ray.far = span;
                const hits = ray.intersectObject(debug.scene, true).slice(0, 8).map((hit) => {
                    const mesh = hit.object as Mesh;
                    const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as Material | undefined;
                    return `${hit.distance.toFixed(2)}/${span.toFixed(2)} ${mesh.name || "-"}|${String(mesh.userData.kind ?? "-")}|${mesh.parent?.name || "-"} t${material?.transparent ? 1 : 0} o${material?.opacity ?? "?"} dw${material?.depthWrite ? 1 : 0} s${material?.side ?? "?"} i${(mesh as unknown as {count?: number}).count ?? "-"} a${mesh.userData.arkAnimal ? 1 : 0}`;
                });
                return {role: member.role, at: [at.x, at.y, at.z].map((n) => Math.round(n * 100) / 100), shown: at.shown, under: at.under, met: handle.sightMet?.(), hits};
            });
        },
        marks: () => director.marks(),
        report: () => {
            const report = director.replayReport();
            return report ? {...report, where: Object.fromEntries(Object.keys(report.seen).map((id) => [id, handle.locate(id)])), acts: handle.liveActs?.() ?? null, view: handle.view(), stats: handle.stats()} : null;
        },
        /** A recorded event filmed as if one of its cast had left the Ark since: that animal is out of the read for it. */
        gone: (id: string, index = 1) => {
            const who = planArkEventReplay(id, rows, real, {now}).cast[index]?.record.id;
            if (who) made.set(id, {remove: [who], move: null, sample: false});
            return who ?? null;
        },
        /** The scene's own layers' account of the event being replayed (by its keys), and whether one has taken it up. */
        acting: () => {
            const live = handle.liveActs?.();
            const feed = current?.feed;
            if (!live || !feed) return null;
            const mating = feed.matings ? live.matings.find((m) => m.key === feed.matings![0].key) ?? null : undefined;
            const birth = feed.births ? live.births.find((b) => b.key === feed.births![0].key) ?? null : undefined;
            const death = feed.deaths ? live.deaths.find((d) => d.key === feed.deaths![0].key) ?? null : undefined;
            const meal = feed.meals ? live.meals[0] ?? null : undefined;
            const escape = feed.escapes ? live.escapes.find((e) => e.key === feed.escapes![0].key) ?? null : undefined;
            const up = Boolean(mating?.phase === "acting" || birth?.phase === "acting" || death?.drawn || (meal && meal.catchAt > 0) || (escape && escape.missAt !== null));
            return {up, mating, birth, death, meal: meal ? {key: meal.key, catchAt: meal.catchAt, style: meal.style} : meal, escape};
        },
        /** The event in words, as Ark Lite shows it (over the page; removed by the next call). */
        card: (id: string) => {
            document.getElementById("lite-card")?.remove();
            const plan = planArkEventReplay(id, rows, worldFor(id), {now});
            const host = document.createElement("div");
            host.id = "lite-card";
            host.style.cssText = "position:fixed;inset:0;z-index:20;display:flex;align-items:center;padding:16px;background:#0b1422";
            document.body.append(host);
            const text = arkReplayText(plan, null, "en", {sample: Boolean(made.get(id)?.sample) || plan.provisional});
            renderArkReplayCard(host, plan, text, iconUrl);
            return text;
        },
        /**
         * Lane C34-VIRAL (scripts/ark-replay-film.mjs): a film's own camera over the replay. `camera(view)` replaces
         * every view the director would set (its shot still runs the clock, the cast and the acts); null hands the camera
         * back. `lens(fov)` a vertical field of view in degrees (null: the scene's own).
         */
        /**
         * C34-VIRAL film camera only (the sandbox page, never the live world): clear the lens's path. Every trunk, leaf card
         * and bush whose bounds come within `margin` of a line from the eye to any target, between the eye and `keep` metres
         * short of that target, is hidden for this frame (an instance scaled to nothing; a plain mesh made invisible); the
         * last frame's are put back first. The ground, water, buildings (batched), animals and anything over 25 m across
         * are never touched. Returns how many were hidden. `garden(null)` puts everything back.
         */
        garden: (eye: {x: number; y: number; z: number} | null, targets: Array<{x: number; y: number; z: number}> = [], keep = 0.6, margin = 0.25) => {
            const scene = (window as unknown as {__arkDebug?: {scene: Object3D}}).__arkDebug?.scene;
            gardened.forEach((list, mesh) => {
                for (const [k, m] of list) mesh.setMatrixAt(k, m);
                mesh.instanceMatrix.needsUpdate = true;
            });
            gardened.clear();
            for (const mesh of gardenedPlain) mesh.visible = true;
            gardenedPlain.length = 0;
            if (!scene || !eye || !targets.length) return 0;
            const E = new Vector3(eye.x, eye.y, eye.z);
            const segs = targets.map((t) => { const T = new Vector3(t.x, t.y, t.z); const d = T.clone().sub(E); const len = d.length(); return {d: d.divideScalar(Math.max(len, 1e-6)), len: Math.max(0, len - keep)}; });
            const near = (p: Vector3, r: number) => segs.some((sg) => { const v = p.clone().sub(E); const t = v.dot(sg.d); if (t < -r || t > sg.len + r) return false; const c = sg.d.clone().multiplyScalar(Math.max(0, Math.min(sg.len, t))); return v.sub(c).length() < r + margin; });
            const SKIPN = /^(ground|ark-ground|terrain)|water|sea|wave|shore|sky|cloud|shadow|road|path|floor/i;
            let n = 0;
            const m4 = new Matrix4(), zero = new Matrix4().makeScale(0, 0, 0), pos = new Vector3(), q = new Quaternion(), sc = new Vector3();
            scene.traverse((o) => {
                const mesh = o as Mesh & {isInstancedMesh?: boolean; isBatchedMesh?: boolean; count?: number};
                if (!mesh.isMesh || mesh.isBatchedMesh || !mesh.visible || !mesh.geometry) return;
                for (let p2: Object3D | null = mesh; p2; p2 = p2.parent) { const u = p2.userData ?? {}; if (u.arkAnimal || u.arkPlanarTwin || u.arkContactTwin || SKIPN.test(p2.name)) return; }
                const g = mesh.geometry;
                if (!g.boundingSphere) g.computeBoundingSphere();
                const r0 = g.boundingSphere?.radius ?? 0;
                if (mesh.isInstancedMesh) {
                    const im = mesh as unknown as InstancedMesh;
                    const list: Array<[number, Matrix4]> = [];
                    for (let k = 0; k < (im.count ?? 0); k++) {
                        im.getMatrixAt(k, m4);
                        m4.premultiply(mesh.matrixWorld).decompose(pos, q, sc);
                        const r = r0 * Math.max(sc.x, sc.y, sc.z);
                        if (r <= 0 || r > 25) continue;
                        const ctr = g.boundingSphere!.center.clone().applyMatrix4(m4);
                        if (near(ctr, r)) { const orig = new Matrix4(); im.getMatrixAt(k, orig); list.push([k, orig]); im.setMatrixAt(k, zero); }
                    }
                    if (list.length) { im.instanceMatrix.needsUpdate = true; gardened.set(im, list); n += list.length; }
                } else {
                    mesh.matrixWorld.decompose(pos, q, sc);
                    const r = r0 * Math.max(sc.x, sc.y, sc.z);
                    if (r <= 0 || r > 25) return;
                    const ctr = g.boundingSphere!.center.clone().applyMatrix4(mesh.matrixWorld);
                    if (near(ctr, r)) { mesh.visible = false; gardenedPlain.push(mesh); n++; }
                }
            });
            return n;
        },
        /** C34-VIRAL film look (sandbox only): a warm haze for depth, `density` per metre (0 removes it). */
        haze: (density = 0.012, color = 0xd9c9a8) => {
            const scene = (window as unknown as {__arkDebug?: {scene: Scene}}).__arkDebug?.scene;
            if (!scene) return false;
            scene.fog = density > 0 ? new FogExp2(color, density) : null;
            return true;
        },
        camera: (view: {target: {x: number; y: number; z: number}; distance: number; polar: number; azimuth: number} | null) => {
            filmView = view;
            // (12-12 long lens: the scene's own camera rules held the eye at polar ≤ 1.36 and nudged it toward the ground,
            // so a low eye 17–50 m off stood metres higher than asked and the animals sank to the frame's foot. A film
            // camera is free, as golden shots and the l2 scenes are (dev hook; the eye is kept out of the ground here).)
            const w = window as unknown as {__arkGoldenCamera?: {free?: boolean; maxPolar?: number}};
            if (view) { if (!w.__arkGoldenCamera) w.__arkGoldenCamera = {free: true, maxPolar: 1.75}; const ctl = (window as unknown as {__arkDebug?: {controls?: {maxPolarAngle: number}}}).__arkDebug?.controls; if (ctl) ctl.maxPolarAngle = Math.max(ctl.maxPolarAngle, w.__arkGoldenCamera.maxPolar ?? 1.36); realSetView(view); }
            else if (w.__arkGoldenCamera?.free && w.__arkGoldenCamera.maxPolar === 1.75) w.__arkGoldenCamera = undefined;
        },
        /** The ground the scene draws at a point (a camera kept over it). */
        // (The higher of the analytic surface and the terrain as drawn, a ray straight down onto the ground meshes: on a
        // steep band the drawn one stands metres over the analytic one, and an eye between them sees the sky through it.)
        groundBy: () => groundBy,
        ground: (x: number, z: number) => {
            const g = handle.groundAt?.(x, z) ?? null;
            const scene = (window as unknown as {__arkDebug?: {scene: Object3D}}).__arkDebug?.scene;
            if (!scene) return g;
            const ray = new Raycaster(new Vector3(x, (g ?? 0) + 300, z), new Vector3(0, -1, 0), 0, 700);
            // (A lamp's glow or a firefly is a sprite: three.js cannot test one against a ray without the camera.)
            const lens = (window as unknown as {__arkDebug?: {camera?: import("three").Camera}}).__arkDebug?.camera;
            if (lens) ray.camera = lens;
            const named = (o: Object3D | null): boolean => { for (let q = o, k = 0; q && k < 3; q = q.parent, k++) if (/^(ground|ark-ground|terrain)/i.test(q.name)) return true; return false; };
            // (12-12 iguana shore: the beach and its rock shelves are not named ground, and the eye went under them (their
            // white undersides on screen). Any drawn, opaque, upward-facing surface counts, the highest one; animals,
            // foliage, water and see-through things never do.)
            const SKIP = /leaf|leaves|crown|canopy|grass|water|sea|wave|foam|net|glass|cloud|sky|shadow|splash|wake|ring/i;
            const surface = (h: {object: Object3D; face?: {normal: Vector3} | null}): boolean => {
                const mesh = h.object as Mesh;
                if (!mesh.isMesh) return false;
                for (let q: Object3D | null = mesh; q; q = q.parent) { if (!q.visible) return false; const u = q.userData ?? {}; if (u.arkAnimal || u.arkPlanarTwin || u.arkContactTwin || SKIP.test(q.name)) return false; }
                const mt = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as {transparent?: boolean; opacity?: number; alphaTest?: number} | undefined;
                if (mt && ((mt.transparent && (mt.opacity ?? 1) < 0.9) || (mt.alphaTest ?? 0) > 0)) return false;
                if (named(mesh)) return true;
                // (small things are not ground: leaf-litter cards, ferns, stones (12-12 wolf: the litter raised a low long-lens
                // eye to straight down); terrain, cliffs and boulders are metres across)
                const g = mesh.geometry;
                if (!g.boundingSphere) g.computeBoundingSphere();
                const sc = new Vector3().setFromMatrixScale(mesh.matrixWorld);
                const inst = (h as {instanceId?: number}).instanceId;
                let r = (g.boundingSphere?.radius ?? 0) * Math.max(sc.x, sc.y, sc.z);
                if (inst != null && (mesh as unknown as InstancedMesh).isInstancedMesh) { const m4 = new Matrix4(); (mesh as unknown as InstancedMesh).getMatrixAt(inst, m4); const s2 = new Vector3().setFromMatrixScale(m4); r *= Math.max(s2.x, s2.y, s2.z); }
                if (r < 2) return false;
                const nrm = h.face?.normal?.clone().transformDirection(mesh.matrixWorld);
                return Boolean(nrm && nrm.y > 0.35);
            };
            // (12-12 wolf in tall forest: tree crowns 45 m over the wolves were "the ground" and the long-lens eye went
            // straight overhead. Off the terrain only what stands at most 6 m over it counts: shelves, boulders, decks)
            const hit = ray.intersectObject(scene, true).find((h) => (g === null || h.point.y <= g + 6) && surface(h as {object: Object3D; face?: {normal: Vector3} | null}));
            groundBy = hit ? `${hit.object.name || hit.object.type}@${hit.point.y.toFixed(1)}` : g === null ? "-" : "terrain";
            return hit ? Math.max(g ?? -Infinity, hit.point.y) : g;
        },
        lens: (fov: number | null) => {
            const cam = (window as unknown as {__arkDebug?: {camera: {fov: number; updateProjectionMatrix: () => void}}}).__arkDebug?.camera;
            if (!cam) return null;
            if (sceneFov === null) sceneFov = cam.fov;
            cam.fov = fov ?? sceneFov;
            cam.updateProjectionMatrix();
            return cam.fov;
        },
        /** DEATH-FILM: the prepared bite ends in its host's blow, as these `swatted` rows say (the live log's own feed). */
        swatted: (rows: unknown[]) => {
            handle.clearLiveActs?.();
            handle.addSwats?.(swatActs(rows, 0).map((swat) => ({...swat, near: true})));
        },
        /** The cast now: each member's role, where it is, its heading, size, act and whether it is drawn. */
        cast: () => (current ? current.cast.map((member) => {
            const at = handle.locate(member.record.id);
            const cam = (window as unknown as {__arkDebug?: {camera: import("three").Camera}}).__arkDebug?.camera;
            const sc = at && cam ? new Vector3(at.x, at.y, at.z).project(cam) : null;
            return {id: member.record.id, role: member.role, slug: member.record.model_slug, name: member.record.name, x: at?.x ?? null, y: at?.y ?? null, z: at?.z ?? null, yaw: at?.yaw ?? null, length: at?.length ?? null, height: (at as {height?: number} | null)?.height ?? null, act: at?.act ?? null, shown: at?.shown ?? null, screen: sc ? [+sc.x.toFixed(3), +sc.y.toFixed(3), +sc.z.toFixed(4)] : null};
        }) : []),
        /** The camera director's line of sight (`__arkDebug.viewBlocked` / `sightLine`, dev builds): per view round a
         *  member, how blocked it is ({blocked, lines, back}). */
        clear: (id: string, views: Array<{target: {x: number; y: number; z: number}; distance: number; polar: number; azimuth: number}>) => {
            const debug = (window as unknown as {__arkDebug?: {viewBlocked?: (id: string, v: Array<{distance: number; polar: number; azimuth: number}>) => number[] | null; sightLine?: (a: {x: number; y: number; z: number}, b: {x: number; y: number; z: number}, slack: number) => boolean}}).__arkDebug;
            const at = handle.locate(id);
            if (!debug?.viewBlocked || !at) return null;
            const L = at.length ?? 1;
            const eyes = views.map((v) => ({x: v.target.x + v.distance * Math.sin(v.polar) * Math.sin(v.azimuth), y: v.target.y + v.distance * Math.cos(v.polar), z: v.target.z + v.distance * Math.sin(v.polar) * Math.cos(v.azimuth)}));
            const sph = eyes.map((e) => { const dx = e.x - at.x, dy = e.y - at.y, dz = e.z - at.z; const r = Math.max(0.05, Math.hypot(dx, dy, dz)); return {distance: r, polar: Math.acos(Math.max(-1, Math.min(1, dy / r))), azimuth: Math.atan2(dx, dz)}; });
            const lines = debug.viewBlocked(id, sph) ?? sph.map(() => 0);
            // (And what the engine's lines leave out, a trunk, a rock, a bank of leaves: the scene's own meshes on the lines
            // from the eye to the animal's middle and upper body, the animals and see-through things left out. Asked only of
            // views the engine finds clear, in order, until one is wholly clear: the rest are not needed.)
            const scene = (window as unknown as {__arkDebug?: {scene: Object3D}}).__arkDebug?.scene;
            const ray = new Raycaster();
            const lens = (window as unknown as {__arkDebug?: {camera?: import("three").Camera}}).__arkDebug?.camera;
            if (lens) ray.camera = lens;
            const animal = (o: Object3D | null): boolean => { for (let q = o; q; q = q.parent) if (q.userData?.arkAnimal || q.userData?.arkPlanarTwin || q.userData?.arkContactTwin) return true; return false; };  // (twins: the layers' planar / contact bodies straight under the scene)
            const solidHit = (e: {x: number; y: number; z: number}): string => {
                if (!scene) return "";
                let hits = 0, what = "";
                for (const h of [0.05, 0.3]) {
                    const to = new Vector3(at.x, at.y + h * L, at.z), from = new Vector3(e.x, e.y, e.z);
                    const span = from.distanceTo(to);
                    ray.set(from, to.clone().sub(from).normalize());
                    ray.far = Math.max(0.05, span - L * 0.5);
                    const hit = ray.intersectObject(scene, true).find((x) => {
                        const mesh = x.object as Mesh;
                        if (!(mesh as unknown as {isMesh?: boolean}).isMesh || animal(mesh) || !mesh.visible) return false;
                        const m = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as Material | undefined;
                        return !(m && m.transparent && (m.opacity ?? 1) < 0.9);
                    });
                    if (hit) { hits++; what = hit.object.name || hit.object.parent?.name || "a mesh"; }
                }
                return hits === 2 ? what : "";
            };
            let found = false;
            const lazy = views.length > 3;  // (a ring search: the first clear view is all the director takes)
            return eyes.map((e, i) => {
                if (lines[i] < 3 && !(lazy && found)) {
                    const what = solidHit(e);
                    if (what) return {blocked: true, lines: lines[i], back: 0, what: `scene: ${what}`};
                }
                let back = 0;
                for (const h of [0, 0.33]) {
                    const o = {x: at.x, y: at.y + h * L, z: at.z};
                    const dx = e.x - o.x, dy = e.y - o.y, dz = e.z - o.z;
                    const r = Math.hypot(dx, dy, dz);
                    if (r < L * 0.6 + 0.1) continue;
                    const k = (L * 0.6) / r;
                    if (debug.sightLine?.({x: o.x + dx * k, y: o.y + dy * k, z: o.z + dz * k}, e, 0.05)) back++;
                }
                const blocked = lines[i] >= 3 || back === 2 || (lazy && found);
                if (!blocked) found = true;
                return {blocked, lines: lines[i], back, what: lines[i] === 5 ? "no place for an eye" : lines[i] >= 3 || back === 2 ? "drawn solid" : blocked ? "(not asked)" : ""};
            });
        },
        handle
    };
    // (C34-VIRAL: the film camera's override, see `camera` above)
    const realSetView = handle.setView.bind(handle);
    const gardened = new Map<InstancedMesh, Array<[number, Matrix4]>>();
    const gardenedPlain: Mesh[] = [];
    let groundBy = "-";
    let filmView: Parameters<typeof handle.setView>[0] | null = null;
    let sceneFov: number | null = null;
    handle.setView = (view) => realSetView(filmView ?? view);
    (window as unknown as {__replay: typeof api}).__replay = api;
}

main().catch((error) => {
    console.error("[replay]", error?.stack ?? error);
    (window as unknown as {__replayError?: string}).__replayError = String(error?.stack ?? error);
});
