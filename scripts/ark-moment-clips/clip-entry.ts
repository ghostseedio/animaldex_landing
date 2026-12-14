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
import {islandHours} from "@/lib/ark-clock";
import {daylightAt} from "@/lib/ark-daylight";
import type {ArkAnimal, ArkCameraView, ArkLocated, ArkSnapshot} from "@/ark-scene/types";
import {Vector3, type PerspectiveCamera} from "three";

const MODELS = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/talking-models/v1/ark";
const ICONS = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/animals/";
const FPS = 30;
/** The replay shot's own lift of the dark (`replay/shot.ts`): the camera's exposure and fill, never the world's hour. */
const NIGHT_EXPOSURE = 2.6;
const NIGHT_FILL = 3.2;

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
const clamp01 = (k: number) => Math.min(Math.max(k, 0), 1);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (k: number) => k * k * (3 - 2 * k);

async function main() {
    const params = new URLSearchParams(location.search);
    (globalThis as {__arkQuality?: string}).__arkQuality = params.get("quality") ?? "high";
    const read = (await (await fetch("/data/voyage.json")).json()) as {snapshot?: unknown};
    const decoded = decodeArkSnapshot((read.snapshot ?? read) as never);
    if (!decoded) throw new Error("the saved read did not decode");
    // Nobody's own: an anonymous viewer's Ark (no "mine" rings), as the public page shows it.
    const snapshot: ArkSnapshot = {...decoded, animals: decoded.animals.map((animal) => ({...animal, mine: false}))};
    const byId = new Map(snapshot.animals.map((animal) => [animal.id, animal]));
    const el = document.getElementById("ark")!;
    const clock = installRecordClock(window);
    const realNow = () => Date.now();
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
    const bringIntoView = async (id: string): Promise<ArkLocated | null> => {
        if (handle.locate(id)) return handle.locate(id);
        handle.select(id, true);
        let at: ArkLocated | null = null;
        for (let i = 0; i < 12 * FPS && !at; i++) {
            clock.tick(1000 / FPS);
            if (i % 10 === 0) await new Promise((resolve) => setTimeout(resolve, 15));
            at = handle.locate(id);
        }
        handle.select(null);
        return at;
    };

    // The shot under way.
    let shot: ClipShot | null = null;
    let tracked: Point | null = null;
    let base: ArkCameraView | null = null;
    let distance = 10;
    let index = 0;
    let total = 240;
    let zonePlaces: Point[] = [];

    const exposure = () => {
        const dark = clamp01((1 - daylightAt(islandHours(arkEpochSeconds() * 1000)).daylight) / 0.75);
        handle.setExposure?.(1 + (NIGHT_EXPOSURE - 1) * dark, 1 + (NIGHT_FILL - 1) * dark);
        return dark;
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
            tracked = tracked ? {x: lerp(tracked.x, want.x, 0.18), y: lerp(tracked.y, want.y, 0.18), z: lerp(tracked.z, want.z, 0.18)} : want;
            // Its size in the picture held at 30–50% (measured through the lens, `replay/fill.ts`), the others kept in.
            const view: ArkCameraView = {target: tracked, distance, polar: base.polar, azimuth: base.azimuth + 0.045 * u * (total / FPS)};
            let scale = arkFillScale(view, subject, all.length ? all : [subject], aspect(), fov());
            // (Everyone framed in the picture, with a margin: further back while any of them is outside it.)
            const span = arkBodiesSpan(view, all.length ? all : [subject], aspect(), fov());
            if (!span || span[0] < -0.8 || span[1] > 0.8 || span[2] < -0.75 || span[3] > 0.75) scale = Math.max(scale, 1.25);
            distance = lerp(distance, distance * scale, 0.08);
        }
        const target = tracked ?? base.target;
        return {target, distance: distance * (1 - 0.05 * ease(u)), polar: base.polar, azimuth: base.azimuth + 0.045 * u * (total / FPS)};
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
            d.controls.minDistance = 0.05;
            d.controls.maxDistance = 100000;
        }
        handle.setView(view);
        cone(view);
        // The recorder's lens (GROWTH moments v2): focused on who is filmed, a shallow depth of field; its depth pass is
        // also what tells whether the subject was really seen.
        handle.filmFocus?.(shot?.mode === "zone" ? null : {distance: view.distance, aperture: 0.55});
    };

    /** The leaves and ground plants between the camera and who is filmed dissolve (the replay shot's own way, `near-fade.ts`); the animals never do. */
    const cone = (view: ArkCameraView) => {
        const all = shot?.mode === "zone" ? [] : bodies();
        if (!all.length) {
            handle.setNearCone?.(null);
            handle.setGroundClear?.(null);
            return;
        }
        const far = Math.max(...all.map((at) => Math.hypot(at.x - view.target.x, at.y - view.target.y, at.z - view.target.z) + Math.max(at.length, at.height) * 0.8));
        handle.setNearCone?.({tan: 0.24, end: view.distance + far});
        handle.setGroundClear?.(all.map((at) => ({x: at.x, z: at.z, r: Math.min(Math.max(at.length, 0.25) * 0.9 + 0.25, 2.5)})));
    };

    const api = {
        ready: true,
        counts: () => ({animals: snapshot.animals.length, attached: handle.attached(), loading: handle.loading(), island: handle.island(), asOf: snapshot.as_of ?? null}),
        resolve,
        darkNow: () => Math.round(clamp01((1 - daylightAt(islandHours(realNow())).daylight) / 0.75) * 100) / 100,
        prepare: async (target: ClipTarget, seconds: number) => {
            total = Math.round(seconds * FPS);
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
                const want = first.yaw + 0.6;
                const places = bodies().map((at) => ({x: at.x, y: at.y, z: at.z}));
                const clear = handle.clearView?.(middle(first), distance, 1.2, want, places) ?? {polar: 1.2, azimuth: want};
                base = {target: middle(first), distance, polar: Math.min(Math.max(clear.polar, 1.0), 1.32), azimuth: clear.azimuth};
                // The scene's own follow keeps its detail and height (a flyer); the town's walls between are not drawn.
                handle.follow(next.subject);
                if (next.island === "town") handle.setWatchedCut?.(next.subject);
            }
            set(base);
            // Frames without time passing until its models are in (two minutes at most).
            const until = realNow() + 120_000;
            let quiet = 0;
            while (realNow() < until) {
                set(base);
                clock.tick(0);
                const seen = next.subject ? handle.locate(next.subject) : null;
                if (handle.loading() || (next.subject && seen?.shown === false)) quiet = 0;
                else if (!quiet) quiet = realNow();
                else if (realNow() - quiet > 1200) break;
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
            set(viewAt(u));
            exposure();
            clock.tick(1000 / FPS);
            const c = canvas();
            const image = c ? c.toDataURL("image/jpeg", quality) : "";
            // (The picture's own depth, five times a second: how much of the subject's body the drawn frame hid, off the
            // picture or behind a plant or a trunk (`drawnHidden`, the GROWTH recorder's test). Null without the depth.)
            let hidden: number | null = null;
            if (shot?.subject && (index % 6 === 0) && handle.drawnHidden) {
                const star = handle.locate(shot.subject);
                if (star) {
                    const along = (k: number) => ({x: star.x + Math.sin(star.yaw) * star.length * k, z: star.z + Math.cos(star.yaw) * star.length * k});
                    const slack = Math.min(star.length, star.height) * 0.5 + 0.02;
                    const points = [0, 0.3, -0.3, 0.42, -0.42].map((k) => ({...along(k), y: star.y + star.height * 0.15, slack}));
                    points.push({x: star.x, y: star.y + star.height * 0.4, z: star.z, slack});
                    hidden = handle.drawnHidden(points);
                }
            }
            const seen = shot?.subject ? onScreen(shot.subject) : {in: true, shown: true, x: 0, y: 0, at: null};
            const at = shot?.subject ? handle.locate(shot.subject) : null;
            index += 1;
            const probe = (index - 1) % FPS === 0 ? {screen: [Math.round(seen.x * 100) / 100, Math.round(seen.y * 100) / 100], shown: seen.shown, at: seen.at, camera: eye()} : null;
            return {index: index - 1, done: index >= total, image, seen: seen.in && seen.shown, hidden: hidden === null ? null : Math.round(hidden * 100) / 100, act: at?.act ?? null, probe};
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
            return {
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
        /** Of these, the ones the scene draws as young (not yet adult): a parent's still has only its young in it. */
        juvenile: (ids: string[]) => ids.filter((id) => handle.lifeOf?.(id)?.adult === false),
        end: () => {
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
