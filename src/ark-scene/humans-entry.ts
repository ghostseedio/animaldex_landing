/**
 * The humans harness's page (development only; `scripts/ark-forest-shots.mjs --page humans` builds and serves it,
 * nothing deploys it). The live scene with the town island beside the wild one, a cast of house dogs (a fixture: the
 * record's are 265) and people (a fixture of the record's 112), on a pinned island hour: `window.__humans.walk(hours)`
 * pins the hour, waits for the walked dogs to come out, and frames the first walker with a dog on the lead.
 */

import {decodeArkSnapshot, mountArk} from "@/ark-scene";
import type {ArkSceneHandle} from "@/ark-scene/types";
import fixture from "@/ark-scene/fixtures/snapshot-v2.json";
import {DOG_KIND_ID} from "@/ark-scene/humans/dog-walks";
import {HUMAN_SKIN_TONES, humanLook, type HumanInstance} from "@/ark-scene/humans/figures";
import {PeopleFigures} from "@/ark-scene/humans/people-figures";
import {townWorldOrigin} from "@/ark-scene/islands";
import {sampleTownGround} from "@/ark-scene/islands/town/ground";
import {Raycaster, Vector3, type Object3D} from "three";
import {setArkWorld} from "@/ark-scene/world";
import type {ZooEnclosure} from "@/ark-scene/islands/town/areas";
import {feedStation, keeperSpot} from "@/ark-scene/islands/town/zoo-feed";

const MODELS = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/talking-models/v1/ark";
const ICONS = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/animals/";
const BREEDS: Array<[string, string]> = [["labrador-retriever", "Labrador Retriever"], ["golden-retriever", "Golden Retriever"], ["border-collie", "Border Collie"], ["beagle", "Beagle"]];

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const frames = (n: number) =>
    new Promise<void>((resolve) => {
        let left = n;
        const tick = () => (--left <= 0 ? resolve() : requestAnimationFrame(tick));
        requestAnimationFrame(tick);
    });

/** p6 (people, skin): people the harness adds to the town's (the skin-tone line-up). */
let extra: HumanInstance[] = [];
const ownSetFrame = PeopleFigures.prototype.setFrame;
PeopleFigures.prototype.setFrame = function (list, camera, seconds) {
    return ownSetFrame.call(this, extra.length ? [...list, ...extra] : list, camera, seconds);
};

async function main() {
    const params = new URLSearchParams(location.search);
    // (ZOO FEEDING TIME: `?world=v3`, the live world's town and zoo.)
    const world = params.get("world");
    if (world === "v2" || world === "v3") setArkWorld(world);
    (globalThis as {__arkQuality?: string}).__arkQuality = params.get("quality") ?? "high";
    // p6 (people): `?people=procedural`: the p5 figures, for before/after frames.
    if (params.get("people") === "procedural") (globalThis as {__arkPeople?: string}).__arkPeople = "procedural";
    // Carers (decision 418): `?carers=1` draws the keepers, farmers and owners as if the server's switch were on.
    if (params.get("carers") === "1") (globalThis as {__arkCarers?: boolean}).__arkCarers = true;
    const template = fixture.animals[0];
    const dogs = Array.from({length: Number(params.get("dogs") ?? 60)}, (_, i) => ({...template, id: `0000d095-0000-4000-8000-${i.toString(16).padStart(12, "0")}`, species_profile_id: `5bec1e50-0000-4000-8000-00000000000${i % BREEDS.length}`, kind_species_profile_id: DOG_KIND_ID, kind_name: "Domestic Dog", name: BREEDS[i % BREEDS.length][1], scientific_name: "Canis lupus familiaris", model_slug: BREEDS[i % BREEDS.length][0], zone: "farm_garden", island: "town", area: "house", activity: "diurnal", sociality: "group", slot: 300 + i, slot_rank: 0, origin: "arrived"}));
    const people = Array.from({length: Number(params.get("humans") ?? 112)}, (_, i) => ({...template, id: `0000beef-0000-4000-8000-${i.toString(16).padStart(12, "0")}`, species_profile_id: "2fabfa9a-6ec9-4d71-8cf2-1933edaef6d2", name: "Human", scientific_name: "Homo sapiens", model_slug: "human", zone: "farm_garden", island: "town", area: "house", slot: 200, slot_rank: i, origin: "arrived"}));
    // Carers: `?kept=1` adds kept animals of the fixture's kinds: zoo residents, farm animals, pets in tanks and gardens.
    const like = (slug: string) => fixture.animals.find((a) => a.model_slug === slug)!;
    const keptSpec: Array<[string, "zoo" | "farm" | "house", number, string?]> = params.get("kept") === "1"
        ? [[params.get("cats") ?? "african-lion", "zoo", 2, "big_cats-1"], ["meerkat", "zoo", 3, "small_mammals-1"], ["emperor-penguin", "zoo", 3, "penguin_seal_pools-1"], ["scarlet-macaw", "zoo", 2, "aviaries-1"],
           ["domestic-goat", "farm", 4], ["mallard", "farm", 3], ["african-clawed-frog", "house", 6], ["domestic-cat", "house", 4], ["green-sea-turtle", "house", 1]]
        : [];
    // (`?cats=cheetah`: the zoo's big cats of that kind: one whose rig bakes no feed lies over its meat, feed_lie.)
    // ZOO FEEDING TIME: `?feed=1` adds a grazers' paddock and a primate house to the zoo's residents (the fixture has no
    // primate: a chimpanzee's model on a fixture animal's record).
    if (params.get("feed") === "1") keptSpec.push(["plains-zebra", "zoo", 4, "savanna_paddocks-1"], ["chimpanzee", "zoo", 3, "primate_house-1"]);
    let keptN = 0;
    const kept = keptSpec.flatMap(([slug, area, n, enclosure]) => Array.from({length: n}, () => ({...(like(slug) ?? {...like("plains-zebra"), species_profile_id: "c41a9e00-0000-4000-8000-000000000001", model_slug: slug, name: "Chimpanzee", scientific_name: "Pan troglodytes", zone: "forest", activity: "diurnal"}), id: `0000ca7e-0000-4000-8000-${(keptN++).toString(16).padStart(12, "0")}`, island: "town", area, ...(enclosure ? {enclosure} : {}), slot: 400 + keptN, slot_rank: 0})));
    const decoded = decodeArkSnapshot({...fixture, animals: [...dogs, ...people, ...kept]});
    if (!decoded) throw new Error("fixture did not decode");
    const snapshot = {...decoded, animals: decoded.animals.map((a) => ({...a, island: "town"}) as typeof a)};
    const [{arkIslandSnapshot}, {loadTownScene}] = await Promise.all([import("@/lib/ark-islands"), import("@/ark-scene/islands/scene")]);
    const split = arkIslandSnapshot as unknown as (s: typeof snapshot, island: "wild" | "town") => typeof snapshot;
    const town = await loadTownScene({tier: "high", animals: split(snapshot, "town").animals});
    let ready = false;
    const handle: ArkSceneHandle = mountArk(document.getElementById("ark")!, {snapshot, modelBase: MODELS, iconUrl: (slug: string) => ICONS + encodeURIComponent(slug) + ".webp", recording: true, hours: Number(params.get("hours") ?? 7.8), onReady: () => (ready = true), island: town, wildAnimals: split(snapshot, "wild").animals, openIsland: "town"} as never);
    handle.setEnvironment({seaLevel: 0, wetness: 0, snow: 0, wind: 0.15, storm: 0, windDirection: 0.4, rain: 0, fog: 0});
    const until = performance.now() + 150_000;
    while (performance.now() < until && (!ready || handle.loading())) await wait(200);
    type Walked = {id: string; walker: string; x: number; y: number; z: number; yaw: number; sniffing: boolean};
    const debug = (window as unknown as {__arkDebug: {dogWalks?: () => {walked: Walked[]; pins: string[]; live: string[]; pairs: number; home: number}}}).__arkDebug;
    const api = {
        state: () => debug.dogWalks?.() ?? null,
        /** The island hour pinned at `hours`; the first walked dog that is out (a live entry) framed from `distance`. */
        walk: async (hours: number, distance: number, polar = 1.25, turn = 0.9, nth = 0) => {
            handle.setHours(hours);
            for (let i = 0; i < 40; i++) {
                await wait(250);
                await frames(2);
                const s = debug.dogWalks?.();
                if (s && s.walked.length && s.walked.some((d) => s.live.includes(d.id))) break;
            }
            const s = debug.dogWalks?.();
            const out = s?.walked.filter((d) => s.live.includes(d.id)) ?? [];
            const d = out[Math.min(nth, out.length - 1)];
            if (!d) return JSON.stringify({hours, walked: s?.walked.length ?? 0, live: s?.live.length ?? 0, pairs: s?.pairs, home: s?.home});
            const rig = window as unknown as {__arkDebug: {controls: {minDistance: number}; scene: Object3D}};
            rig.__arkDebug.controls.minDistance = Math.min(rig.__arkDebug.controls.minDistance, distance);
            // Quality pass: a view with nothing between the eye and the walker (no wall, awning or eave across it): the
            // asked one first, then turned round and raised by steps until the line of sight is clear.
            const target = new Vector3(d.x, d.y + 0.8, d.z);
            const ray = new Raycaster();
            const clear = (az: number, p: number) => {
                const eye = new Vector3(Math.sin(p) * Math.sin(az), Math.cos(p), Math.sin(p) * Math.cos(az)).multiplyScalar(distance).add(target);
                // (A margin round the eye too: the camera's near plane cuts through anything within half a metre.)
                ray.set(target, eye.clone().sub(target).normalize());
                ray.far = distance + 0.6;
                ray.near = 1.2;
                const hits = ray.intersectObject(rig.__arkDebug.scene, true).filter((h) => h.object.visible && (h.object as {isMesh?: boolean}).isMesh && !String(h.object.name).startsWith("humans") && h.object.userData.kind !== "human");
                return hits.length === 0;
            };
            let azimuth = d.yaw + Math.PI + turn;
            let polarNow = polar;
            search: for (const lift of [0, 0.15, 0.3]) {
                for (const k of [0, 1, -1, 2, -2, 3, -3, 4]) {
                    if (clear(d.yaw + Math.PI + turn + k * 0.5, polar - lift)) {
                        azimuth = d.yaw + Math.PI + turn + k * 0.5;
                        polarNow = polar - lift;
                        break search;
                    }
                }
            }
            handle.setView({target: {x: d.x, y: d.y + 0.8, z: d.z}, distance, polar: polarNow, azimuth});
            await frames(10);
            await wait(1500);
            await frames(4);
            return JSON.stringify({hours, dog: d, walked: s!.walked.length, live: s!.live.length, pairs: s!.pairs, home: s!.home});
        }
    };
    /** Quality pass: the first hour (morning or evening walks, by 3 minutes) with a walked dog out on the beach's sand, or null. */
    const beachHour = async (): Promise<{hours: number; nth: number} | null> => {
        const o = townWorldOrigin();
        for (const [from, to] of [[6.7, 9.6], [17.1, 20]]) {
            for (let h = from; h < to; h += 0.05) {
                handle.setHours(h);
                await frames(3);
                const s = debug.dogWalks?.();
                const live = s?.walked.filter((w) => s.live.includes(w.id)) ?? [];
                const k = live.findIndex((w) => sampleTownGround(w.x - o.x, w.z - o.z).surface === "sand" && w.z - o.z > 120);
                if (k >= 0) return {hours: h, nth: k};
            }
        }
        return null;
    };
    (api as unknown as {beachHour: typeof beachHour}).beachHour = beachHour;
    /**
     * p6 (people): the town's people of a kind (`what`: beach, paddle, bench, car, boat, pavement, dogwalk; or a pose)
     * at a pinned hour, the `nth` framed from `distance` (a clear line of sight as `walk` finds it). Waits until the
     * rigged bodies (or, with `?people=procedural`, the p5 figures) draw.
     */
    type Drawn = {id: string; what: string; pose: string; x: number; y: number; z: number; yaw: number};
    const peopleDebug = () => (window as unknown as {__arkDebug: {people: () => {rigged: boolean; drawn: {near: number; far: number}; out: Drawn[]}}}).__arkDebug.people();
    const framePeople = async (hours: number, kind: string, distance: number, polar = 1.2, turn = 0.6, nth = 0) => {
        handle.setHours(hours);
        for (let i = 0; i < 60; i++) {
            await wait(250);
            await frames(2);
            const s = peopleDebug();
            if ((s.rigged || params.get("people") === "procedural") && s.out.some((h) => h.what === kind || h.pose === kind)) break;
        }
        const s = peopleDebug();
        const all = s.out.filter((h) => h.what === kind || h.pose === kind);
        const h = all[Math.min(nth, all.length - 1)];
        if (!h) return JSON.stringify({hours, kind, none: true, kinds: Array.from(new Set(s.out.map((o) => `${o.what}/${o.pose}`)))});
        const rig = window as unknown as {__arkDebug: {controls: {minDistance: number}; scene: Object3D}};
        rig.__arkDebug.controls.minDistance = Math.min(rig.__arkDebug.controls.minDistance, distance);
        const target = new Vector3(h.x, h.y + 0.7, h.z);
        const ray = new Raycaster();
        const clear = (az: number, p: number) => {
            const eye = new Vector3(Math.sin(p) * Math.sin(az), Math.cos(p), Math.sin(p) * Math.cos(az)).multiplyScalar(distance).add(target);
            ray.set(target, eye.clone().sub(target).normalize());
            ray.far = distance + 0.6;
            ray.near = 1.2;
            return ray.intersectObject(rig.__arkDebug.scene, true).filter((x) => x.object.visible && (x.object as {isMesh?: boolean}).isMesh && x.object.userData.kind !== "human" && !String(x.object.name).startsWith("humans")).length === 0;
        };
        let azimuth = h.yaw + turn;
        let polarNow = polar;
        search: for (const lift of [0, 0.15, 0.3, 0.45]) {
            for (const k of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, 6]) {
                if (clear(h.yaw + turn + k * 0.5, polar - lift)) {
                    azimuth = h.yaw + turn + k * 0.5;
                    polarNow = polar - lift;
                    break search;
                }
            }
        }
        handle.setView({target: {x: target.x, y: target.y, z: target.z}, distance, polar: polarNow, azimuth});
        await frames(10);
        await wait(1500);
        await frames(4);
        return JSON.stringify({hours, kind, of: all.length, person: h, rigged: s.rigged, drawn: s.drawn});
    };
    (api as unknown as {people: typeof framePeople}).people = framePeople;
    /** Carers (decision 418): the `nth` carer of a kind (keeper, farmer, owner) at work at a pinned hour, framed from `distance`. */
    const frameCarer = async (hours: number, kind: string, distance: number, polar = 1.25, turn = 0.5, nth = 0) => {
        handle.setHours(hours);
        type C = {carer: string; kind: string; pose: string; x: number; y: number; z: number; yaw: number};
        const list = () => ((window as unknown as {__arkDebug: {carers?: () => C[]}}).__arkDebug.carers?.() ?? []).filter((c) => c.kind === kind);
        for (let i = 0; i < 60 && !list().length; i++) {
            await wait(250);
            await frames(2);
        }
        const all = list();
        const c = all[Math.min(nth, all.length - 1)];
        if (!c) return JSON.stringify({hours, kind, none: true});
        const rig = window as unknown as {__arkDebug: {controls: {minDistance: number}}};
        rig.__arkDebug.controls.minDistance = Math.min(rig.__arkDebug.controls.minDistance, distance);
        handle.setView({target: {x: c.x, y: c.y + 0.9, z: c.z}, distance, polar, azimuth: c.yaw + Math.PI + turn});
        await frames(10);
        await wait(2500);
        await frames(4);
        return JSON.stringify({hours, kind, of: all.length, carer: c});
    };
    (api as unknown as {carers: typeof frameCarer}).carers = frameCarer;
    /** The first island hour in [from, to) (by 3 minutes) with a carer of `kind` at work in pose `pose` (any when null). */
    const carerHour = async (kind: string, from: number, to: number, pose: string | null = null) => {
        type C = {kind: string; pose: string};
        for (let h = from; h < to; h += 0.05) {
            handle.setHours(h);
            await frames(2);
            const list = ((window as unknown as {__arkDebug: {carers?: () => C[]}}).__arkDebug.carers?.() ?? []).filter((c) => c.kind === kind && (!pose || c.pose === pose));
            if (list.length) return h;
        }
        return null;
    };
    (api as unknown as {carerHour: typeof carerHour}).carerHour = carerHour;
    /**
     * ZOO FEEDING TIME: an enclosure's feeding `s` seconds into its keeper's visit (`visitHours`: the visit's start, island
     * hours), the clock walked there from `lead` seconds before in half-second steps (the residents' walk to their food
     * runs on it), framed on its food (or its keeper: `on` "keeper") from `distance`.
     */
    const feeding = async (enclosure: string, visitHours: number | null, s: number, distance: number, polar = 1.0, turn = 0, on = "food", lead = 30) => {
        type Debug = {controls: {minDistance: number}; carers?: () => Array<{kind: string; pose: string; x: number; z: number}>; animalsXZ?: () => Array<{id: string; slug: string; x: number; z: number}>; townPlace?: (id: string) => {enclosure?: ZooEnclosure} | null; carerPosts?: () => ReadonlyArray<{kind: string; x: number; z: number; visits: ReadonlyArray<readonly [number, number, number?]>}>};
        const rig = window as unknown as {__arkDebug: Debug};
        // (The scene's own enclosure, from a resident's place: the layout of the enclosures open now.)
        const kinds: Record<string, string> = {big_cats: params.get("cats") ?? "african-lion", savanna_paddocks: "plains-zebra", primate_house: "chimpanzee", penguin_seal_pools: "emperor-penguin", small_mammals: "meerkat"};
        const type = enclosure.replace(/-\d+$/, "");
        const mine = (rig.__arkDebug.animalsXZ?.() ?? []).filter((a) => a.slug === kinds[type]);
        // (The v3 world houses some on the safari: the residents' own enclosure, whatever its id.)
        const e = mine.map((a) => rig.__arkDebug.townPlace?.(a.id)?.enclosure).find((x) => x);
        if (!e) return JSON.stringify({enclosure, none: true, chimps: ((rig.__arkDebug as unknown as {entries?: () => Array<{animal: {id: string; model_slug: string; area?: string; enclosure?: string}; sched?: {pose?: unknown}; place?: {x: number; z: number}}>}).entries?.() ?? []).filter((x) => x.animal.model_slug === "chimpanzee").map((x) => ({sched: Boolean(x.sched), pose: Boolean(x.sched?.pose), area: x.animal.area, enc: x.animal.enclosure, tp: rig.__arkDebug.townPlace?.(x.animal.id)?.enclosure?.id ?? null})), slugs: Array.from(new Set((rig.__arkDebug.animalsXZ?.() ?? []).map((a) => a.slug))), zooIds: Array.from(new Set((rig.__arkDebug.animalsXZ?.() ?? []).map((a) => rig.__arkDebug.townPlace?.(a.id)?.enclosure?.id).filter(Boolean))), residents: mine.length, places: mine.map((a) => { const p = rig.__arkDebug.townPlace?.(a.id) as unknown as Record<string, unknown> | null; return p ? {area: p.area, where: p.where, place: p.place, enclosure: (p.enclosure as {id?: string} | undefined)?.id ?? null} : null; })});
        const o = townWorldOrigin();
        const spot = keeperSpot(e);
        // (Its keeper's feeding visit: the post at its hatch, the first visit that throws food.)
        const post = (rig.__arkDebug.carerPosts?.() ?? []).filter((p) => p.kind === "keeper").sort((a, b) => Math.hypot(a.x - spot.stand.x, a.z - spot.stand.z) - Math.hypot(b.x - spot.stand.x, b.z - spot.stand.z))[0];
        const visit = post?.visits.find((v) => (v[2] ?? 0) > 0);
        const start = visitHours ?? visit?.[0] ?? 9;
        for (let t = Math.max(0, s - lead); t <= s; t += 0.5) {
            handle.setHours(start + t / 3600);
            await frames(1);
        }
        const at = on === "keeper" ? spot.stand : feedStation(e);
        const y = sampleTownGround(at.x, at.z).height;
        const allKeepers = (rig.__arkDebug.carers?.() ?? []).filter((c) => c.kind === "keeper").map((c) => ({pose: c.pose, x: Math.round(c.x - o.x), z: Math.round(c.z - o.z)}));
        const diag = {station: {x: Math.round(at.x), z: Math.round(at.z)}, post: post ? {x: Math.round(post.x), z: Math.round(post.z), visits: post.visits} : null, start, residents: mine.map((a) => ({x: Math.round(a.x - o.x), z: Math.round(a.z - o.z)})), keepers: allKeepers};
        rig.__arkDebug.controls.minDistance = Math.min(rig.__arkDebug.controls.minDistance, distance);
        handle.setView({target: {x: at.x + o.x, y: y + 0.6, z: at.z + o.z}, distance, polar, azimuth: spot.yaw + Math.PI + turn});
        await frames(10);
        await wait(2500);
        await frames(4);
        const keepers = (rig.__arkDebug.carers?.() ?? []).filter((c) => c.kind === "keeper" && Math.hypot(c.x - o.x - spot.stand.x, c.z - o.z - spot.stand.z) < 6);
        const why = mine.map((a) => (rig.__arkDebug as unknown as {zooFeedWhy?: (id: string) => unknown}).zooFeedWhy?.(a.id) ?? null);
        return JSON.stringify({enclosure: e.id, type: e.type, safari: Boolean(e.slot.safari), s, why, keeper: keepers.map((k) => ({pose: k.pose, offFence: +Math.hypot(k.x - o.x - spot.hatch.x, k.z - o.z - spot.hatch.z).toFixed(2)})), diag});
    };
    (api as unknown as {feeding: typeof feeding}).feeding = feeding;
    /**
     * p6 (people, skin): every skin tone lined up on the beach's sand at a pinned hour: a row of swimmers (paddling) in
     * front, the same tones in day clothes behind, deep to light from the left, facing the camera. Harness only: the
     * row is added to what the town's people renderer draws.
     */
    const lineup = async (hours: number, distance = 9.5) => {
        await framePeople(hours, "sun", distance);
        const s = peopleDebug();
        const h = s.out.find((o) => o.what === "sun");
        if (!h) return JSON.stringify({hours, none: true});
        const n = HUMAN_SKIN_TONES.length;
        const x0 = h.x - ((n - 1) * 0.95) / 2;
        const z0 = h.z + 3.5;
        extra = HUMAN_SKIN_TONES.flatMap((skin, i) => {
            const front = humanLook(`lineup-front-${i}`);
            const back = humanLook(`lineup-back-${i}`);
            return [
                {x: x0 + i * 0.95, y: h.y, z: z0 + 1.2, yaw: 0, pose: "paddle", phase: i * 0.37, look: {...front, skin, child: false, height: 1.7, swim: 1}},
                {x: x0 + i * 0.95, y: h.y, z: z0, yaw: 0, pose: "stand", phase: i * 0.41, look: {...back, skin, child: false, height: 1.75, bald: 0}}
            ] as HumanInstance[];
        });
        handle.setView({target: {x: h.x, y: h.y + 1, z: z0 + 0.6}, distance, polar: 1.42, azimuth: 0});
        await frames(10);
        await wait(1500);
        await frames(4);
        return JSON.stringify({hours, at: {x: h.x, z: z0}, rigged: s.rigged});
    };
    (api as unknown as {lineup: typeof lineup}).lineup = lineup;
    (window as unknown as {__humans: typeof api}).__humans = api;
    (window as unknown as {__humansReady: boolean}).__humansReady = true;
}

void main();
