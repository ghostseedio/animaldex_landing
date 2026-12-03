/**
 * The kills harness's page (development only; `scripts/ark-kills-clips.mjs` builds it into `.ark-golden/kills/` and
 * serves it, nothing deploys it). The live scene with a cast-only snapshot (`?pair=lion|heron|hawk|python`) on a
 * controlled clock, and a made-up server meal (a fixture: the event's records and its encounter, as the hunting read
 * and the event log would give them) handed to `setMeals`: the live world acts it from its step. `window.__kills.shot(s,
 * label)` sets the world time to `s` seconds after the step, frames the meal and waits for it to be drawn.
 */

import {decodeArkSnapshot, mountArk} from "@/ark-scene";
import type {ArkCameraView, ArkSceneHandle} from "@/ark-scene/types";
import type {ArkAct, ArkEventAnimal} from "@/lib/ark-life";
import fixture from "@/ark-scene/fixtures/snapshot-v2.json";
import {flowNow} from "@/ark-scene/flows/scene-adapter";
import {ARK_DAY_MS} from "@/lib/ark-clock";

const MODELS = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/talking-models/v1/ark";
const ICONS = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/animals/";

type Raw = (typeof fixture)["animals"][number];
type Cast = {slug: string; name: string; n: number; activity?: string | null};
type Pair = {zone: string; hours: number; predator: Cast; prey: Cast; others: Cast[]; date: number; mode?: "carrion" | "strike" | "carcasses" | "court" | "contest"; accepted?: boolean; system?: "contest" | "rut" | "lek" | "harem"; strike?: {style: "strike_release" | "bite_and_wait"; pair: string; trailM: {mean: number; max: number} | null}};

const PAIRS: Record<string, Pair> = {
    // A big cat on an antelope, two vultures and a hyena about (scavengers by diet), a little after sunrise.
    lion: {zone: "grassland", hours: 8, date: Date.UTC(2026, 10, 20, 8) / 1000, predator: {slug: "african-lion", name: "African Lion", n: 1, activity: "any"}, prey: {slug: "impala", name: "Impala", n: 1}, others: [{slug: "white-backed-vulture", name: "White-backed Vulture", n: 2, activity: "diurnal"}, {slug: "marabou-stork", name: "Marabou Stork", n: 1, activity: "diurnal"}]},
    // A heron on a fish in the river.
    heron: {zone: "river_lake", hours: 9, date: Date.UTC(2026, 10, 20, 9) / 1000, predator: {slug: "grey-heron", name: "Grey Heron", n: 1, activity: "any"}, prey: {slug: "rainbow-trout", name: "Rainbow Trout", n: 1}, others: []},
    // A raptor on a small mammal, a raven about.
    hawk: {zone: "grassland", hours: 10, date: Date.UTC(2026, 10, 20, 10) / 1000, predator: {slug: "red-tailed-hawk", name: "Red-tailed Hawk", n: 1, activity: "any"}, prey: {slug: "european-rabbit", name: "European Rabbit", n: 1}, others: [{slug: "common-raven", name: "Common Raven", n: 1, activity: "diurnal"}]},
    // Behaviour flows (docs/ark/behaviour-flows.md): a fox on a rabbit, eaten (`?pair=fox`) or cached (`&cache=1`, SIG-EVENTS food_cache).
    fox: {zone: "grassland", hours: 16, date: Date.UTC(2026, 10, 20, 16) / 1000, predator: {slug: "red-fox", name: "Red Fox", n: 1, activity: "any"}, prey: {slug: "european-rabbit", name: "European Rabbit", n: 1}, others: []},
    // STRUGGLE (lane STRUGGLE): one pair per way of killing (`kill-methods.json`).
    wolf: {zone: "grassland", hours: 9, date: Date.UTC(2026, 10, 20, 9) / 1000, predator: {slug: "gray-wolf", name: "Gray Wolf", n: 1, activity: "any"}, prey: {slug: "red-deer", name: "Red Deer", n: 1}, others: []},
    hyena: {zone: "grassland", hours: 9, date: Date.UTC(2026, 10, 20, 9) / 1000, predator: {slug: "spotted-hyena", name: "Spotted Hyena", n: 1, activity: "any"}, prey: {slug: "blue-wildebeest", name: "Blue Wildebeest", n: 1}, others: []},
    bear: {zone: "grassland", hours: 10, date: Date.UTC(2026, 10, 20, 10) / 1000, predator: {slug: "brown-bear", name: "Brown Bear", n: 1, activity: "any"}, prey: {slug: "red-deer", name: "Red Deer", n: 1}, others: []},
    croc: {zone: "river_lake", hours: 10, date: Date.UTC(2026, 10, 20, 10) / 1000, predator: {slug: "saltwater-crocodile", name: "Saltwater Crocodile", n: 1, activity: "any"}, prey: {slug: "impala", name: "Impala", n: 1}, others: []},
    cobra: {zone: "grassland", hours: 11, date: Date.UTC(2026, 10, 20, 11) / 1000, predator: {slug: "king-cobra", name: "King Cobra", n: 1, activity: "any"}, prey: {slug: "brown-rat", name: "Brown Rat", n: 1}, others: []},
    // CARCASSES (lane STRUGGLE): a vulture's carrion meal on an impala's carcass (no kill: the carcass the record's,
    // `?stage=` its share of its life gone, 0.25 by default: bloated). The impala is a record only (it is dead).
    carrion: {zone: "grassland", hours: 9, date: Date.UTC(2026, 10, 20, 9) / 1000, mode: "carrion", predator: {slug: "white-backed-vulture", name: "White-backed Vulture", n: 1, activity: "any"}, prey: {slug: "impala", name: "Impala", n: 0}, others: []},
    // CARCASSES (lane STRUGGLE): `voyage_carcasses_v1`'s lying dead, one impala at each stage, each at its home.
    carcasses: {zone: "grassland", hours: 10, date: Date.UTC(2026, 10, 20, 10) / 1000, mode: "carcasses", predator: {slug: "white-backed-vulture", name: "White-backed Vulture", n: 1, activity: "any"}, prey: {slug: "impala", name: "Impala", n: 0}, others: []},
    // COURTSHIP and CONTESTS (lane STRUGGLE): a `courting` row (the male, the female, accepted or not) and a `contest`
    // row (the winner, a rival, its system), acted in each kind's own recipe. The two share a place (one slot).
    "deer-court": {zone: "grassland", hours: 8, date: Date.UTC(2026, 9, 1, 8) / 1000, mode: "court", accepted: true, predator: {slug: "red-deer", name: "Red Deer", n: 1, activity: "any"}, prey: {slug: "red-deer", name: "Red Deer", n: 1, activity: "any"}, others: []},
    "peafowl-court": {zone: "grassland", hours: 9, date: Date.UTC(2026, 3, 1, 9) / 1000, mode: "court", accepted: false, predator: {slug: "indian-peafowl", name: "Indian Peafowl", n: 1, activity: "any"}, prey: {slug: "indian-peafowl", name: "Indian Peafowl", n: 1, activity: "any"}, others: []},
    "crane-court": {zone: "wetland", hours: 15, date: Date.UTC(2026, 2, 1, 15) / 1000, mode: "court", accepted: true, predator: {slug: "red-crowned-crane", name: "Red-crowned Crane", n: 1, activity: "any"}, prey: {slug: "red-crowned-crane", name: "Red-crowned Crane", n: 1, activity: "any"}, others: []},
    "deer-rut": {zone: "grassland", hours: 8, date: Date.UTC(2026, 9, 1, 8) / 1000, mode: "contest", system: "rut", predator: {slug: "red-deer", name: "Red Deer", n: 1, activity: "any"}, prey: {slug: "red-deer", name: "Red Deer", n: 1, activity: "any"}, others: []},
    "sheep-rut": {zone: "grassland", hours: 8, date: Date.UTC(2026, 9, 1, 8) / 1000, mode: "contest", system: "rut", predator: {slug: "bighorn-sheep", name: "Bighorn Sheep", n: 1, activity: "any"}, prey: {slug: "bighorn-sheep", name: "Bighorn Sheep", n: 1, activity: "any"}, others: []},
    "grouse-lek": {zone: "grassland", hours: 7, date: Date.UTC(2026, 3, 1, 7) / 1000, mode: "contest", system: "lek", predator: {slug: "greater-sage-grouse", name: "Greater Sage-Grouse", n: 1, activity: "any"}, prey: {slug: "greater-sage-grouse", name: "Greater Sage-Grouse", n: 1, activity: "any"}, others: []},
    "beetle-contest": {zone: "grassland", hours: 11, date: Date.UTC(2026, 6, 1, 11) / 1000, mode: "contest", system: "contest", predator: {slug: "golden-stag-beetle", name: "Golden Stag Beetle", n: 1, activity: "any"}, prey: {slug: "golden-stag-beetle", name: "Golden Stag Beetle", n: 1, activity: "any"}, others: []},
    // WOUNDED STRIKE (lane STRUGGLE): the engine's `wounded` record (`wounded-strike.ts`), its payload as the engine writes it.
    komodo: {zone: "grassland", hours: 9, date: Date.UTC(2026, 10, 20, 9) / 1000, mode: "strike", strike: {style: "bite_and_wait", pair: "komodo_large", trailM: null}, predator: {slug: "komodo-dragon", name: "Komodo Dragon", n: 1, activity: "any"}, prey: {slug: "javan-rusa-deer", name: "Javan Rusa Deer", n: 1}, others: []},
    viper: {zone: "grassland", hours: 11, date: Date.UTC(2026, 10, 20, 11) / 1000, mode: "strike", strike: {style: "strike_release", pair: "viper_mammal", trailM: {mean: 1.856, max: 6.765}}, predator: {slug: "western-diamondback-rattlesnake", name: "Western Diamondback Rattlesnake", n: 1, activity: "any"}, prey: {slug: "house-mouse", name: "House Mouse", n: 1}, others: []},
    // A snake on a rodent.
    python: {zone: "grassland", hours: 11, date: Date.UTC(2026, 10, 20, 11) / 1000, predator: {slug: "african-rock-python", name: "African Rock Python", n: 1, activity: "any"}, prey: {slug: "brown-rat", name: "Brown Rat", n: 1}, others: []}
};

function castId(k: number, i: number): string {
    return `0000feed-0000-4000-8000-${(k * 256 + i).toString(16).padStart(12, "0")}`;
}
function speciesId(k: number): string {
    return `5bec1e50-0000-4000-8000-${k.toString(16).padStart(12, "0")}`;
}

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
    const name = params.get("pair") ?? "lion";
    // (Lane STRUGGLE, sexes: `<slug>-sexes`, a male and a female of the kind courting, for how each sex is drawn.)
    // (`<slug>@<zone>-sexes`: in another zone, where the grassland's place is blocked for it.)
    const [sexes, sexZone] = (/^(.+)-sexes$/.exec(name)?.[1] ?? "").split("@");
    const base = sexes ? ({zone: sexZone || "grassland", hours: 9, date: Date.UTC(2026, 9, 1, 9) / 1000, mode: "court", accepted: true, predator: {slug: sexes, name: sexes, n: 1, activity: "any"}, prey: {slug: sexes, name: sexes, n: 1, activity: "any"}, others: []} as (typeof PAIRS)[string]) : PAIRS[name];
    // (PETS-RIG stage 11: `?pred=<slug>` puts another predator in the pair, a rigged snake on the python's rat.)
    const pred = params.get("pred");
    // (`?girth=`: the swallowed catch's girth over the snake's, for a close-up of the bulge itself: `l2-drivers.ts`.)
    if (params.get("girth")) (globalThis as {__arkSwallowGirth?: number}).__arkSwallowGirth = Number(params.get("girth"));
    // (Lane STRUGGLE: `?prey=<slug>` another prey or carcass in the pair: a carcass in its rig's own side pose.)
    const preySlug = params.get("prey");
    // (`?limp=0`: the body rolled over in its standing pose as before, for the before still.)
    if (params.get("limp") === "0") (globalThis as {__arkLimpOff?: boolean}).__arkLimpOff = true;
    const pair0 = pred ? {...base, predator: {...base.predator, slug: pred, name: pred}} : base;
    const pair = preySlug ? {...pair0, prey: {...pair0.prey, slug: preySlug, name: preySlug}} : pair0;
    (globalThis as {__arkQuality?: string}).__arkQuality = params.get("quality") ?? "high";
    if (params.get("flows") === "1") (globalThis as {__arkFlows?: boolean}).__arkFlows = true;
    const template = fixture.animals[0];
    const casts = [pair.predator, pair.prey, ...pair.others];
    const animals: Raw[] = [];
    casts.forEach((c, k) => {
        for (let i = 0; i < c.n; i++) animals.push({...template, id: castId(k, i), species_profile_id: speciesId(pair.mode === "court" || pair.mode === "contest" ? 0 : k), name: c.name, scientific_name: c.name, model_slug: c.slug, zone: pair.zone, activity: c.activity ?? "diurnal", sociality: null, slot: pair.mode === "court" || pair.mode === "contest" ? 90 : 90 + k, slot_rank: pair.mode === "court" || pair.mode === "contest" ? k : i, ...(pair.mode === "court" ? {sex: k === 0 ? "m" : "f"} : pair.mode === "contest" ? {sex: "m"} : {})} as Raw);
    });
    const snapshot = decodeArkSnapshot({...fixture, animals});
    if (!snapshot) throw new Error("fixture did not decode");
    let ready = false;
    const handle: ArkSceneHandle = mountArk(document.getElementById("ark")!, {snapshot, modelBase: MODELS, iconUrl: (slug) => ICONS + encodeURIComponent(slug) + ".webp", recording: true, hours: pair.hours, onReady: () => (ready = true)});
    handle.setEnvironment({seaLevel: 0, wetness: 0, snow: 0, wind: 0.15, storm: 0, windDirection: 0.4, rain: 0, fog: 0});
    const t0 = pair.date + 60;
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
    const until = realPerfNow() + 120_000;
    while (realPerfNow() < until && (!ready || handle.loading())) await wait(200);
    console.log("[kills] loaded", ready, handle.loading());
    await setAt(t0 - 2);
    await wait(800);
    const predatorId = castId(0, 0);
    const preyId = castId(1, 0);
    const hunter = handle.locate(predatorId);
    // (A carrion pair's dead animal is not on the Ark: its carcass lies 18 m from the scavenger, on the ground.)
    const dry = (x: number, z: number) => handle.heightAt(x, z) > 0.4 && handle.heightAt(x + 2, z) > 0.3 && handle.heightAt(x - 2, z) > 0.3 && handle.heightAt(x, z + 2) > 0.3 && handle.heightAt(x, z - 2) > 0.3;
    const spots = hunter ? Array.from({length: 48}, (_, i) => ({x: hunter.x + Math.sin(i * 2.4) * (12 + (i % 6) * 3), z: hunter.z + Math.cos(i * 2.4) * (12 + (i % 6) * 3)})) : [];
    const quarry = (pair.mode === "carrion" || pair.mode === "carcasses") && hunter ? spots.find((p) => dry(p.x, p.z)) ?? null : handle.locate(preyId);
    if (!hunter || !quarry) throw new Error("cast not placed");
    // The encounter: the hunter where it is, the prey where it is (brought within 22 m of it, a foray's reach).
    const d = Math.hypot(quarry.x - hunter.x, quarry.z - hunter.z);
    const k = d > 22 ? 22 / d : 1;
    const hx = quarry.x + (hunter.x - quarry.x) * k;
    const hz = quarry.z + (hunter.z - quarry.z) * k;
    const record = (c: Cast, id: string, k2: number): ArkEventAnimal => ({id, species_profile_id: speciesId(k2), name: c.name, model_slug: c.slug, zone: pair.zone as ArkEventAnimal["zone"], arrived_at: "2026-11-12T00:00:00Z", origin: "arrived", generation: 0, slot: 90 + k2, slot_rank: 0, activity: (c.activity ?? "diurnal") as ArkEventAnimal["activity"], sociality: null, status: null});
    const act: Extract<ArkAct, {kind: "meal"}> = {kind: "meal", at: new Date(t0 * 1000).toISOString(), predator: record(pair.predator, predatorId, 0), prey: record(pair.prey, preyId, 1), phrase: null, extinct: false, encounter: {t: t0, predator: {x: hx, z: hz}, prey: {x: quarry.x, z: quarry.z, r: 0.5}}, ...(params.get("cache") === "1" ? {cached: true} : {})};
    const debugAny = (window as unknown as {__arkDebug: {strikes?: () => Array<Record<string, unknown>>}}).__arkDebug;
    if (pair.mode === "carrion") {
        // The carcass's clock as the record gives it (Ark days): `?stage=` of its life gone at the step.
        const started = Date.parse(String((fixture as {voyage?: {started_at?: string}}).voyage?.started_at ?? ""));
        const day = (t0 * 1000 - started) / ARK_DAY_MS;
        const k = Number(params.get("stage") ?? 0.25);
        const span = 4;
        const carrion: Extract<ArkAct, {kind: "meal"}> = {...act, when: "carrion", encounter: {t: t0, predator: {x: hunter.x, z: hunter.z}, prey: {x: quarry.x, z: quarry.z, r: 2}, carcass: {died: day - k * span, until: day - k * span + span}}};
        handle.setMeals?.([carrion]);
    } else if (pair.mode === "court") {
        handle.addCourts?.([{key: "courting:fixture", male: predatorId, female: preyId, t0, accepted: pair.accepted ?? true, attempt: 1, rebond: false, until: null}]);
    } else if (pair.mode === "contest") {
        handle.addContests?.([{key: "contest:fixture", winner: predatorId, rivals: [preyId], system: pair.system ?? "contest", t0}]);
    } else if (pair.mode === "carcasses") {
        const stages = [["fresh", 0.05], ["bloated", 0.2], ["flattened", 0.5], ["bones", 0.9]] as const;
        handle.setCarcasses?.({arkDay: 30, carcasses: stages.map(([stage, k], i) => ({id: castId(1, i), species: speciesId(1), modelSlug: pair.prey.slug, island: "wild" as const, zone: pair.zone, slot: 91, slotRank: i * 3, died: 30 - k * 4, until: 34 - k * 4, kg: 30, left: 30 * (1 - k), k, stage}))});
    } else if (pair.mode === "strike" && pair.strike) {
        // (The encounter: the biter a strike's reach from its prey: a Komodo's lunge, a viper's third of its length.)
        const reach = pair.strike.pair === "komodo_large" ? 2.2 : 0.45;
        const dd = Math.max(Math.hypot(hunter.x - quarry.x, hunter.z - quarry.z), 1e-6);
        const from = {x: quarry.x + ((hunter.x - quarry.x) / dd) * reach, z: quarry.z + ((hunter.z - quarry.z) / dd) * reach};
        handle.addWoundedStrikes?.([{key: "wounded:fixture", prey: preyId, predator: predatorId, t0, style: pair.strike.style, pair: pair.strike.pair, trailM: pair.strike.trailM, speedFactor: 0.5, encounter: {predator: from, prey: {x: quarry.x, z: quarry.z}}}]);
    }
    // (The flow narrates the same kill when the scene builds its act: `live-meals.ts` addFlowKill.)
    else handle.setMeals?.([act]);
    await setAt(t0 + 0.05);
    await frames(4);
    const debug = (window as unknown as {__arkDebug: {meals: () => Array<Record<string, unknown> & {carcass: {x: number; z: number} | null; catchAt: number}>; entries: () => Array<{animal: {id: string; model_slug: string}; act: Record<string, unknown> | null}>; traces: () => unknown[]}}).__arkDebug;
    // (The meal is built when it begins, a minute after its record (`ark-act-hold.ts`): its carcass is asked for then,
    // the prey's place until it is. Lane SEE-IT: read once here, before the build, the camera looked at empty ground.)
    let centre = debug.meals()[0]?.carcass ?? {x: quarry.x, z: quarry.z};
    let ground = handle.heightAt(centre.x, centre.z);
    const carcassNow = () => {
        const at = debug.meals()[0]?.carcass;
        if (at && (at.x !== centre.x || at.z !== centre.z)) {
            centre = at;
            ground = handle.heightAt(at.x, at.z);
        }
    };
    const view = (distance: number, polar = 1.12, azimuth = 0.7, at: {x: number; z: number} = centre, lift = 0.4): ArkCameraView => ({target: {x: at.x, y: Math.max(ground, 0) + lift, z: at.z}, distance, polar, azimuth});
    const api = {
        info: () => (pair.mode === "court" || pair.mode === "contest" ? ((debugAny as unknown as {courts?: () => Array<Record<string, unknown>>}).courts?.() ?? []) : pair.mode === "strike" ? (debugAny.strikes?.() ?? []) : pair.mode === "carcasses" ? [{carcasses: debug.entries().filter((e) => e.animal.id.startsWith("0000feed-0000-4000-8000-0000000001") && e.act).map((e) => ({id: e.animal.id, x: Number(e.act!.x), z: Number(e.act!.z), hidden: Boolean(e.act!.hidden)}))}] : debug.meals()),
        /** The world at `s` seconds after the meal's step, from `distance` (or following an animal: `follow`). */
        shot: async (s: number, distance: number, follow?: string, polar?: number, side?: boolean) => {
            // (Up to the moment in small steps, so the rigs' one-shots, lying down and getting up, play as they would.)
            await setAt(t0 + s - 2.5);
            carcassNow();
            // (The view near the moment first, so what is drawn there (its chunks streamed in, its models' levels) is
            // settled by the moment; set exactly below. Lane SEE-IT: set only at the end, the catch was empty ground.)
            const early = follow ? handle.locate(follow) : null;
            handle.setView(view(distance, polar ?? 1.12, 0.7, early ? {x: early.x, z: early.z} : centre));
            for (let i = 1; i <= 25; i++) {
                fake!.perf += 100;
                fake!.date += 100;
                await frames(1);
            }
            carcassNow();
            // (`?jaw=1`: on the prey itself, wherever it is drawn: the swallow's view.)
            const preyAct = params.has("jaw") ? debug.entries().find((e) => e.animal.id === preyId && e.act && !e.act.hidden)?.act ?? null : null;
            // (Following an animal in an act: where the act draws it, not where its schedule last put it.)
            const followAct = follow ? debug.entries().find((e) => e.animal.id === follow && e.act && !e.act.hidden)?.act ?? null : null;
            const who = preyAct ? {x: Number(preyAct.x), z: Number(preyAct.z), y: Number(preyAct.base)} : followAct ? {x: Number(followAct.x), z: Number(followAct.z), y: Number(followAct.base)} : follow ? handle.locate(follow) : null;
            // (`side`: square on to the followed animal's flank, to read its head and legs.)
            const azimuth = side && followAct ? Number(followAct.yaw) - Math.PI / 2 : 0.7;
            handle.setView(view(distance, polar ?? 1.12, azimuth, who ? {x: who.x, z: who.z} : centre, who ? Math.max(who.y - Math.max(ground, 0), 0) + (sexes ? Math.min(0.4, distance * 0.12) : 0.4) : 0.4));
            await frames(3);
            const acts = debug
                .entries()
                .filter((e) => e.act)
                .map((e) => `${e.animal.model_slug} ${String(e.act!.meal ?? "-")} ${String(e.act!.state ?? "")}${e.act!.hidden ? " hidden" : ""}${e.act!.lying ? ` lying ${Number(e.act!.lying).toFixed(2)}` : ""}${params.has("where") ? ` at ${Number(e.act!.x).toFixed(2)},${Number(e.act!.z).toFixed(2)} y ${Number(e.act!.base).toFixed(2)} s ${Number(e.act!.scale).toFixed(2)} drawn ${(e as unknown as {middle: {x: number; z: number} | null}).middle ? `${(e as unknown as {middle: {x: number; z: number}}).middle.x.toFixed(2)},${(e as unknown as {middle: {x: number; z: number}}).middle.z.toFixed(2)}` : "-"} ${JSON.stringify({level: (e as unknown as {level: string}).level, held: (e as unknown as {held: boolean}).held, den: (e as unknown as {denIn?: number}).denIn, micro: Boolean((e as unknown as {place: {micro?: unknown; burrow?: unknown}}).place.micro), burrow: Boolean((e as unknown as {place: {burrow?: unknown}}).place.burrow), ghost: (e as unknown as {ghost?: boolean}).ghost, model: Boolean((window as unknown as {__arkDebug: {library: {get: (s: string) => unknown; has: (s: string) => boolean}}}).__arkDebug.library.get(e.animal.model_slug)), has: (window as unknown as {__arkDebug: {library: {has: (s: string) => boolean}}}).__arkDebug.library.has(e.animal.model_slug), mid: (e as unknown as {middle: unknown}).middle, air: (e as unknown as {air: number}).air, len: (e as unknown as {length: number}).length})}` : ""}`);
            const status = (id: string) => handle.animalStatus?.(id)?.activity ?? "-";
            const hunt = handle.liveHunt?.();
            const flow = flowNow(predatorId, fake!.date / 1000);
            const dbg = window as unknown as {__arkDebug: {rigState?: (id: string) => {clip: string | null} | null; rigClips?: (slug: string) => string[]}};
            const clipNow = dbg.__arkDebug.rigState?.(predatorId)?.clip ?? "-";
            if (params.has("clips")) console.log("[kills] rig clips", JSON.stringify(dbg.__arkDebug.rigClips?.(pair.predator.slug) ?? []));
            return `+${s.toFixed(1)} s   clip: ${clipNow}   flow: ${flow ? flow.line : "-"}   predator card: ${status(predatorId)}   marker: ${hunt ? `${hunt.phase} ${hunt.name}` : "none"}   traces: ${debug.traces().length}\n${acts.join("\n")}`;
        },
        handle
    };
    (window as unknown as {__kills: typeof api}).__kills = api;
}

main().catch((error) => {
    console.error("[kills]", error?.stack ?? error);
    (window as unknown as {__killsError?: string}).__killsError = String(error?.stack ?? error);
});
