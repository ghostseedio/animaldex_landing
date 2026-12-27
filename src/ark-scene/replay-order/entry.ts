/**
 * Order replays, lane R2: the replay page's script (`public/ark/replay.html` → `ark-replay.js`, built beside the scene by
 * scripts/build-ark-bundle.mjs). It plays one recorded order session (lane R1's file) on the real scene, drawn exactly as
 * a viewer watching then drew it, and nothing else:
 *
 * 1. The answer: `/api/ark/order-replay?token=` (a shared replay, anyone) or `?order=` (the owner's: the web's session
 *    cookie, or the app's token handed in with `replay:auth`), or the whole answer handed in by the host (`replay:load`).
 * 2. The file's SHA-256 is checked against the row's before anything plays (a mismatch: `replay:failed` `bad_hash`).
 * 3. The words replay (the beats as a caption list) is ready at once: what plays when there is no WebGL, when the scene
 *    fails, and meanwhile when it has not come in 10 s. Never a blank box.
 * 4. The scene (`ark-scene.js`, the same cached file as the Ark panel) is mounted with ONLY the replay's drawn animals (the
 *    subject and at most four of its recorded cast), its clock pinned to the order's start; each drawn animal is a puppet
 *    on its recorded poses, the subject's order beats drawn as a live page draws them. It stands on the island it happened
 *    on: the wild one, a square of it round the animals (`mountScene`), or the town, the piece of it round them with their
 *    room or cage (`playTown`, `islands/town/film.ts`).
 * 5. The player: a camera on the subject (reduced motion: one fixed wide shot; in the town its own, `town-camera.ts`), play /
 *    pause, 1× / 2×, the timeline (the arrow keys: ±5 s) and its markers (warning, escape, catch: real beats and events only),
 *    small labels (icon + word), captions.
 *
 * To the host (iOS `webkit.messageHandlers.ark`, Android `AndroidArk.postMessage`, or the parent frame): `replay:ready`,
 * `replay:ended`, `replay:failed`, and `replay:state` / `replay:poster` (CONTRACT-CARDS.md "Replay player"). With `?frame=1`
 * the film's own picture first (`replay:frame`), then it waits for `replay:play` (`frame.ts`).
 */

import {readOrderReplayAnswer, type OrderReplayAnswer, type ReplayRosterRow} from "@/ark-scene/replay-order/answer";
import {type FilmFrame, filmFrame, FRAME_QUALITY, FRAME_SETTLE_HUNT, FRAME_WAIT_MS, frameSize, isBlank, turningMoment} from "@/ark-scene/replay-order/frame";
import {HUNT_LENS, type HuntAngle, huntAngles, huntAside, huntAway, huntAzimuth, huntCover, huntEye, huntFrame, type HuntGround, huntHidden, huntNearest, type HuntPoint, huntPoints, huntPolar, huntTogether, type HuntView, huntView} from "@/ark-scene/replay-order/hunt-camera";
import type {ArkReplayKit} from "@/ark-scene/replay-order/kit";
import {setReplayKit} from "@/ark-scene/replay-order/recorder-kit";
import {beatAt, clockText, drawnPoseAt, fileMsAt, labelsOf, planOrderReplay, playMsAt, type DecodedOrderReplay, type OrderReplayPlan, type ReplayDrawn, type ReplayLabel} from "@/ark-scene/replay-order/plan";
import {inStoryMoment, readReplayStory, type ReplayStory, STORY_SLOW, storyLineAt} from "@/ark-scene/replay-order/story";
import {peckDepth, peckOf} from "@/ark-scene/replay-order/pecks";
import {planInWorld, recordedWay, replayShow} from "@/ark-scene/replay-order/town";
import {stillParts, stillView, TOWN_POLAR, TOWN_RAISE, townBearings, townDistance, type TownMoment} from "@/ark-scene/replay-order/town-camera";
import {actWord, fillWords, orderReplayWords, type OrderReplayWords} from "@/ark-scene/replay-order/words";
import type {TownFilm} from "@/ark-scene/islands/town/film";
import type {TownFilmRequest} from "@/ark-scene/islands/town/film-plan";
import type {TownAsked, TownFilmBuild, TownPrebuild} from "@/ark-scene/islands/town/prebuild";
import type {OrderWire} from "@/ark-control/order-wire";
import type {ArkAnimal, ArkCameraView, ArkPuppet, ArkSceneHandle, ArkSnapshot} from "@/ark-scene/types";
import type {ArkReplayPatch} from "@/ark-scene/runtime/prebuild";
import {arkPatchAround} from "@/ark-scene/world-patch";

type ArkGlobal = {
    mountArchipelago: (el: HTMLElement, options: Record<string, unknown>) => ArkSceneHandle & {mounted?: () => Promise<void>};
    replayKit: () => Promise<ArkReplayKit>;
};
type HostMessage = {type?: string; [key: string]: unknown};


const MODELS = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/talking-models/v1/ark";
const ICONS = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/animals/";
/** No first frame by then: the words replay plays instead (FLOWS.md §2.4). */
const SCENE_WAIT_MS = 10_000;
/** A host that hands the answer in (`replay:load` / `replay:auth`) has this long to do it. */
const HOST_WAIT_MS = 8_000;
/** TOWN-FILM: how long a film waits at its first picture for its animal's model. */
const MODEL_WAIT_MS = 12_000;
/** A hunter's film: how long it looks round for where to stand before its first picture. */
const SETTLE_MS = 1_200;
/** Clips a live page shows from a remote's pose label (scene-watch's own list). */
const ACT_CLIPS: ReadonlySet<string> = new Set(["strike", "plunge", "shake_off", "lie", "rest", "dig", "burrow", "emerge"]);

const w = window as unknown as {
    AnimalDexArk?: ArkGlobal;
    ARK_CODE_V?: string;
    ARK_SCENE_SRC?: string;
    __ARK_WORLD__?: string;
    __arkNoHamlet?: boolean;
    AnimalDexReplayHost?: {send: (m: HostMessage) => void};
    AnimalDexReplayEarly?: () => HostMessage[];
    __orderReplay?: unknown;
    webkit?: {messageHandlers?: {ark?: {postMessage: (m: unknown) => void}}};
    AndroidArk?: {postMessage: (m: string) => void};
};

const params = new URLSearchParams(location.search);
const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || params.get("motion") === "reduce";
/** The film's own picture first, then it waits (`frame.ts`). Until it plays the page shows nothing but the scene. */
const framing = params.get("frame") === "1" && !params.get("gathering");
if (framing) document.documentElement.dataset.frame = "1";
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;

// MARK: The host

function hasHost(): boolean {
    return Boolean(w.webkit?.messageHandlers?.ark || w.AndroidArk?.postMessage || window.parent !== window);
}
function tell(message: Record<string, unknown>): void {
    try {
        if (w.webkit?.messageHandlers?.ark) w.webkit.messageHandlers.ark.postMessage(message);
        else if (w.AndroidArk?.postMessage) w.AndroidArk.postMessage(JSON.stringify(message));
        else if (window.parent !== window) window.parent.postMessage(message, "*");
    } catch {
        // (A host that went away: nothing to tell.)
    }
}

const listeners: Array<(m: HostMessage) => void> = [];
/** The order's story, kept from the first moment: the film's picture is of the moment it names. */
let toldStory: HostMessage | null = null;
function receive(m: unknown): void {
    if (!m || typeof m !== "object") return;
    if ((m as HostMessage).type === "replay:story") toldStory = m as HostMessage;
    for (const l of listeners.slice()) l(m as HostMessage);
}
for (const m of w.AnimalDexReplayEarly?.() ?? []) queueMicrotask(() => receive(m));
w.AnimalDexReplayHost = {send: receive};
window.addEventListener("message", (event) => receive(event.data));

// MARK: The answer

let failed = false;
function fail(code: string, detail?: string): void {
    if (failed) return;
    failed = true;
    tell({type: "replay:failed", code, ...(detail ? {detail: detail.slice(0, 160)} : {})});
}

async function fetchAnswer(query: string, bearer: string | null): Promise<unknown> {
    const lang = params.get("lang");
    const url = `/api/ark/order-replay?${query}${lang ? `&lang=${encodeURIComponent(lang)}` : ""}`;
    const res = await fetch(url, {credentials: "same-origin", headers: bearer ? {Authorization: `Bearer ${bearer}`} : {}});
    return res.json();
}

/** The answer: handed in by the host, or read from the API (a shared token; the owner's order id). */
function readAnswer(): Promise<unknown> {
    const token = params.get("token");
    const order = params.get("order");
    return new Promise((resolve, reject) => {
        let done = false;
        const finish = (v: Promise<unknown> | unknown) => {
            if (done) return;
            done = true;
            Promise.resolve(v).then(resolve, reject);
        };
        listeners.push((m) => {
            if (m.type === "replay:load") finish(m.answer ?? m);
            else if (m.type === "replay:auth" && typeof m.token === "string" && order) finish(fetchAnswer(`order=${encodeURIComponent(order)}`, m.token));
        });
        if (token) finish(fetchAnswer(`token=${encodeURIComponent(token)}`, null));
        else if (order && !hasHost()) finish(fetchAnswer(`order=${encodeURIComponent(order)}`, null));
        else if (order) setTimeout(() => finish(fetchAnswer(`order=${encodeURIComponent(order)}`, null)), HOST_WAIT_MS);
        else if (!hasHost()) finish({ok: false, code: "bad_request"});
        else setTimeout(() => finish({ok: false, code: "bad_request"}), HOST_WAIT_MS);
    });
}

// MARK: The file (checked here first, so the words replay needs nothing of the scene)

const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
function fromBase64(text: string): Uint8Array {
    const s = atob(text);
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
}
async function inflate(bytes: Uint8Array): Promise<unknown> {
    const Make = (globalThis as unknown as {DecompressionStream?: new (f: string) => {readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array>}}).DecompressionStream;
    if (!Make) throw new Error("no DecompressionStream");
    const body = new Blob([bytes as BlobPart]).stream().pipeThrough(new Make("gzip"));
    return JSON.parse(await new Response(body).text());
}

/** The file's JSON once its SHA-256 is the row's (`bad_hash`), or a code. The scene's reader decodes it again (`readReplayFile`). */
async function checkedFile(body: string, sha256: string): Promise<{bytes: Uint8Array; raw: Record<string, unknown>} | {code: "bad_hash" | "bad_file"}> {
    let bytes: Uint8Array;
    try {
        bytes = fromBase64(body);
    } catch {
        return {code: "bad_file"};
    }
    if (!/^[0-9a-f]{64}$/.test(sha256) || hex(await crypto.subtle.digest("SHA-256", bytes as BufferSource)) !== sha256) return {code: "bad_hash"};
    try {
        const raw = await inflate(bytes);
        if (!raw || typeof raw !== "object" || (raw as {f?: unknown}).f !== "ark-order-replay" || (raw as {v?: unknown}).v !== 1) return {code: "bad_file"};
        return {bytes, raw: raw as Record<string, unknown>};
    } catch {
        return {code: "bad_file"};
    }
}

// MARK: Words and the words replay

function beatLine(words: OrderReplayWords, beat: string, act: string, a?: string): string {
    const line = (words.beats as Record<string, string>)[beat] ?? words.beats.settle;
    return fillWords(line, {act: words.acts[actWord(a ?? act)]});
}

function showText(plan: OrderReplayPlan, words: OrderReplayWords, headline: string | null): void {
    const box = $("rp-text");
    if (!box) return;
    box.textContent = "";
    const h = document.createElement("p");
    h.className = "head";
    h.textContent = headline ?? words.whatHappened;
    box.appendChild(h);
    const list = document.createElement("ol");
    for (const b of plan.beats) {
        const li = document.createElement("li");
        const t = document.createElement("span");
        t.className = "t";
        t.textContent = clockText(b.play);
        li.appendChild(t);
        li.appendChild(document.createTextNode(` ${beatLine(words, b.beat, plan.act, b.a)}`));
        list.appendChild(li);
    }
    box.appendChild(list);
    box.hidden = false;
    document.documentElement.dataset.mode = "text";
}

/**
 * The words while the scene is awaited: shown should it take `SCENE_WAIT_MS` (and gone again with its first frame), or at
 * once when there will be none (`instead`). Never a blank box.
 */
function wordsMeanwhile(plan: OrderReplayPlan, words: OrderReplayWords) {
    // (`?frame=1`: a picture is all that was asked for, and words are none.)
    if (framing) return {instead: () => fail("no_picture"), film: () => undefined, stop: () => undefined};
    let shown = false;
    const show = (late: boolean) => {
        if (!shown) showText(plan, words, null);
        shown = true;
        tell({type: "replay:ready", mode: "text", duration: plan.duration, markers: plan.markers, ...(late ? {late: true} : {})});
    };
    const timer = setTimeout(() => show(true), SCENE_WAIT_MS);
    return {
        instead: () => {
            clearTimeout(timer);
            show(false);
        },
        /** The scene's first frame is there. */
        film: () => {
            clearTimeout(timer);
            const box = $("rp-text");
            if (shown && box) box.hidden = true;
        },
        /** The file turns out not to be one (`fail` says so): what is shown stays. */
        stop: () => clearTimeout(timer)
    };
}

// MARK: The scene

function loadScene(): Promise<ArkGlobal> {
    return new Promise((resolve, reject) => {
        if (w.AnimalDexArk?.mountArchipelago) return resolve(w.AnimalDexArk);
        const script = document.createElement("script");
        script.src = w.ARK_SCENE_SRC ?? `./ark-scene.js${w.ARK_CODE_V ?? ""}`;
        script.onload = () => (w.AnimalDexArk?.mountArchipelago ? resolve(w.AnimalDexArk) : reject(new Error("no scene")));
        script.onerror = () => reject(new Error("the scene's code did not load"));
        document.body.appendChild(script);
    });
}

function webglOk(): boolean {
    try {
        const c = document.createElement("canvas");
        return Boolean(c.getContext("webgl2") || c.getContext("webgl"));
    } catch {
        return false;
    }
}

/** A drawn animal's row: the server's roster, else one made from its kind (an animal gone since: its species' model). */
function rowOf(d: ReplayDrawn, roster: readonly ReplayRosterRow[], subjectZone: string): ArkAnimal {
    const r = roster.find((x) => x.id === d.id);
    const name = r?.name ?? d.slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    return {
        id: d.id,
        species_profile_id: r?.species_profile_id ?? d.id,
        name,
        scientific_name: r?.scientific_name ?? null,
        model_slug: r?.model_slug ?? d.slug,
        zone: (r?.zone ?? subjectZone) as ArkAnimal["zone"],
        arrived_at: new Date(0).toISOString(),
        brought_by: {label: "", named: false},
        mine: false
    } as ArkAnimal;
}

// MARK: The player

type Clock = {play: number; at: number; speed: number; paused: boolean};

/**
 * Early (the apps' replay card while its order is still being acted, FLOWS.md §2.4 "WKWebView pool of 1"):
 * `?early=1&order=<id>&animal=<uuid>&slug=<slug>&zone=<zone>&wild=v2|v3` mounts the island with the host's own animal at
 * once, so the world is built (the slow part: seconds on a phone) while the room acts the order; the file, when it comes,
 * only puts its poses on. Early draws the subject alone (its cast was not known when the scene was built: fewer drawn,
 * never invented). A file of another animal or island starts over without `early`.
 */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Early = {Ark: ArkGlobal; kit: ArkReplayKit; mounted: Mounted; animal: string; wild: string};
function startEarly(): Promise<Early> | null {
    const animal = params.get("animal") ?? "";
    const slug = params.get("slug") ?? "";
    const zone = params.get("zone") ?? "grassland";
    const wild = params.get("wild") === "v2" ? "v2" : "v3";
    if (params.get("early") !== "1" || !UUID_RE.test(animal) || !/^[a-z0-9-]{1,80}$/.test(slug) || !/^[a-z_]{2,24}$/.test(zone) || !webglOk() || params.get("view") === "text") return null;
    w.__ARK_WORLD__ = wild;
    w.__arkNoHamlet = true;
    return (async () => {
        const Ark = await loadScene();
        performance.mark("replay:scene-code");
        const kit = await Ark.replayKit();
        setReplayKit(kit);
        const row = rowOf({id: animal, slug, role: "subject", steered: false, poses: [], nearest: 0}, [], zone);
        const mounted = mountScene(Ark, [row], {wild, started_at: null, voyage: {slug: "first", name: "The Ark"}}, Date.now(), null, "");
        return {Ark, kit, mounted, animal: animal.toLowerCase(), wild};
    })();
}

async function main(): Promise<void> {
    // GATHER-LIVE: `?gathering=<id>`: a live gathering's spot (its animals at the meeting place), live or afterwards.
    if (params.get("gathering")) return mainGathering(params.get("gathering")!);
    document.documentElement.dataset.mode = "loading";
    const earlyStart = startEarly();
    earlyStart?.catch(() => undefined);
    const answer = readOrderReplayAnswer(await readAnswer().catch(() => ({ok: false, code: "unavailable"})));
    performance.mark("replay:answer");
    if (!answer) return fail("unavailable");
    if (!answer.ok) return fail(answer.code);
    const words = orderReplayWords(answer.words);
    document.documentElement.dir = answer.dir === "rtl" ? "rtl" : "ltr";
    $("rp-loading")!.textContent = words.loading;
    const replay = answer.replay;
    if (!replay || replay.status !== "ready") {
        const code = replay?.status === "expired" ? "expired" : "none";
        const box = $("rp-text");
        if (box) {
            box.textContent = code === "expired" ? words.expired : words.noReplay;
            box.hidden = false;
        }
        document.documentElement.dataset.mode = "none";
        return fail(code);
    }
    const checked = await checkedFile(replay.body, replay.sha256);
    if ("code" in checked) return fail(checked.code);
    const raw = checked.raw as unknown as DecodedOrderReplay;
    // (The words replay from the file's beats alone: no scene needed.)
    const textPlan = planOrderReplay({...raw, poses: [], castPoses: []} as DecodedOrderReplay, {events: answer.events});
    const show = replayShow(raw.island, {webgl: webglOk(), view: params.get("view")});
    if (show === "words") {
        if (framing) return fail("no_picture");
        showText(textPlan, words, null);
        tell({type: "replay:ready", mode: "text", duration: textPlan.duration, markers: textPlan.markers});
        return;
    }
    const early = earlyStart ? await earlyStart.catch(() => null) : null;
    if (earlyStart && (show === "town" || !early || String(raw.animal).toLowerCase() !== early.animal || early.wild !== answer.world.wild || raw.hunter)) {
        // (The early scene is not this file's, or has no hunter in it: start over without it.)
        params.delete("early");
        location.replace(`${location.pathname}?${params.toString()}`);
        return;
    }
    if (show === "town") return playTown({...checked, sha256: replay.sha256}, answer, words, textPlan);
    // The world it happened in, chosen before the scene's code runs (`world.ts` reads it as it loads).
    if (!early) {
        if (answer.world.wild !== "v1") w.__ARK_WORLD__ = answer.world.wild;
        w.__arkNoHamlet = true;
    }
    // REPLAY-FAST: the patch's three scenery workers started now, their code and world loading beside the scene's.
    const sceneryWorkers = !early && answer.world.wild !== "v1" && params.get("patch") !== "0" ? startSceneryWorkers(answer.world.wild) : null;
    const meanwhile = wordsMeanwhile(textPlan, words);
    let Ark: ArkGlobal;
    let kit: ArkReplayKit;
    try {
        Ark = early?.Ark ?? (await loadScene());
        if (!early) performance.mark("replay:scene-code");
        kit = early?.kit ?? (await Ark.replayKit());
        setReplayKit(kit);
    } catch {
        for (const worker of sceneryWorkers?.list ?? []) worker.terminate();
        return meanwhile.instead();
    }
    // The scene's own reader: the same file decoded and checked again (lane R1's `readReplayFile`).
    const read = await kit.readReplayFile(checked.bytes, replay.sha256);
    if (!read.ok) {
        meanwhile.stop();
        for (const worker of sceneryWorkers?.list ?? []) worker.terminate();
        return fail(read.code);
    }
    const plan = planOrderReplay(read.replay as DecodedOrderReplay, {events: answer.events, ...(early ? {maxDrawn: 1} : {})});
    play3d(Ark, kit, plan, answer, words, meanwhile.film, early?.mounted ?? null, sceneryWorkers);
}

/**
 * TOWN-FILM: the town's worker started as soon as the file is known (`islands/town/prebuild-worker.ts`): it builds the piece
 * of the town round the animals' way while the page loads the scene's code. Its URL tells it the world, as the scene's own.
 */
function askTown(film: TownFilmRequest): TownAsked | null {
    if (typeof Worker === "undefined") return null;
    try {
        const worker = new Worker(`./ark-town-worker.js${w.ARK_CODE_V ?? ""}${w.ARK_CODE_V ? "&" : "?"}town=v3&world=v3`);
        const answer = new Promise<TownPrebuild | null>((resolve) => {
            worker.onmessage = (event: MessageEvent<TownPrebuild | {error: string}>) => {
                resolve("error" in event.data ? null : event.data);
                worker.terminate();
            };
            worker.onerror = () => resolve(null);
        });
        const message: TownFilmBuild = {film};
        worker.postMessage(message);
        return {
            collect: (timeoutMs) => Promise.race([answer, new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs))]),
            cancel: () => worker.terminate(),
            ready: answer.then((built) => built !== null)
        };
    } catch {
        return null;
    }
}

/**
 * TOWN-FILM: a town replay: the piece of the town round its animals' way (`islands/town/film.ts`), then the same player. If
 * its worker, the scene's code or the scene fails, the words, as a wild one.
 */
async function playTown(file: {bytes: Uint8Array; raw: Record<string, unknown>; sha256: string}, answer: OrderReplayAnswer, words: OrderReplayWords, textPlan: OrderReplayPlan): Promise<void> {
    w.__ARK_WORLD__ = "v3";
    w.__arkNoHamlet = true;
    // (The way read from the file's own columns: its reader comes with the scene's code.)
    const film: TownFilmRequest = {path: recordedWay(file.raw), ...(answer.world.zoo ? {zoo: answer.world.zoo} : {})};
    const asked = askTown(film);
    const meanwhile = wordsMeanwhile(textPlan, words);
    let handle: ArkSceneHandle | null = null;
    try {
        const Ark = await loadScene();
        performance.mark("replay:scene-code");
        const kit = await Ark.replayKit();
        setReplayKit(kit);
        const read = await kit.readReplayFile(file.bytes, file.sha256);
        if (!read.ok) {
            meanwhile.stop();
            asked?.cancel();
            return fail(read.code);
        }
        const recorded = planOrderReplay(read.replay as DecodedOrderReplay, {events: answer.events});
        const starts = new Map(recorded.drawn.flatMap((d) => (d.poses.length ? [[d.id, d.poses[0]] as const] : [])));
        const plan = planInWorld(recorded, kit.townWorldOrigin());
        const zone = answer.roster.find((r) => r.id === plan.subject.id)?.zone ?? "grassland";
        const animals = plan.drawn.map((d) => ({...rowOf(d, answer.roster, zone), island: "town" as const}));
        kit.pinArkClock(plan.t0 / 1000);
        const snapshot = snapshotOf(animals, answer.world, plan.t0, plan.env?.ark_day ?? null);
        const frame = firstFrame(() => handle);
        performance.mark("replay:mount");
        const town = await kit.mountTownFilm($("ark")!, {...sceneOptions(snapshot, fillWords(words.whatHappened, {}), frame.onReady), film, starts, asked, workerUrl: `./ark-town-worker.js${w.ARK_CODE_V ?? ""}`});
        handle = town.handle;
        play3d(Ark, kit, plan, answer, words, meanwhile.film, {handle, snapshot, ready: frame.ready}, null, town);
    } catch {
        asked?.cancel();
        handle?.dispose();
        meanwhile.instead();
    }
}

/**
 * REPLAY-FAST: the scenery workers for the patch's three parts (`prebuild.ts` sceneryInParts), at the URL the scene will
 * ask for (`forWorld`: its code's version, the world, the town's layout); a URL that turns out not to be its are let go.
 */
function startSceneryWorkers(wild: string): {url: string; list: Worker[]} | null {
    if (typeof Worker === "undefined" || !webglOk() || params.get("view") === "text") return null;
    const url = `./ark-prebuild-worker.js${w.ARK_CODE_V ?? ""}${w.ARK_CODE_V ? "&" : "?"}world=${wild}&town=v3`;
    try {
        return {url, list: [new Worker(url), new Worker(url), new Worker(url)]};
    } catch {
        return null;
    }
}

type Mounted = {handle: ArkSceneHandle; snapshot: ArkSnapshot; ready: Promise<void>};

/** The Ark with only these animals. */
function snapshotOf(animals: ArkAnimal[], world: OrderReplayAnswer["world"], asOf: number, arkDay: number | null): ArkSnapshot {
    return {
        voyage: {slug: world.voyage.slug, name: world.voyage.name, started_at: world.started_at},
        counts: {animals: animals.length, species: new Set(animals.map((a) => a.species_profile_id)).size, founders: 0},
        zones: [],
        animals,
        as_of: new Date(asOf).toISOString(),
        ark_day: arkDay
    };
}

/** `ready` once two frames are drawn after the scene says it is up (`onReady`, its option). */
function firstFrame(handle: () => ArkSceneHandle | null): {ready: Promise<void>; onReady: () => void} {
    let readyNow: () => void = () => undefined;
    const ready = new Promise<void>((resolve) => (readyNow = resolve));
    const onReady = () => {
        performance.mark("replay:scene-ready");
        let frames = 0;
        const wait = () => {
            const drawn = (handle() as {runtime?: () => {drawn: number}} | null)?.runtime?.().drawn ?? 0;
            if (drawn >= 2 || ++frames > 120) readyNow();
            else requestAnimationFrame(wait);
        };
        requestAnimationFrame(wait);
    };
    return {ready, onReady};
}

/** What the scene is asked for by every replay, on either island. */
function sceneOptions(snapshot: ArkSnapshot, label: string, onReady: () => void) {
    return {
        snapshot,
        modelBase: params.get("models") || MODELS,
        iconUrl: (slug: string) => ICONS + encodeURIComponent(slug) + ".webp",
        // (Not `recording`: a recording builds the behaviour world all at once before its first frame, ~8 s of work the
        // puppets never use. The camera is the player's: `setView` every frame drops any flight or drift.)
        watchIdle: false,
        // (The behaviour schedule is the ambient animals' day; every animal here is a puppet on its own recorded poses.
        // Off, its world (~2-8 s of work at load on a phone) is never built.)
        behaviour: false,
        reducedMotion: reduced,
        canvasLabel: label,
        onReady
    };
}

/** The scene with only these animals, on the wild island chosen before its code ran; `ready` once two frames are drawn. */
function mountScene(Ark: ArkGlobal, animals: ArkAnimal[], world: OrderReplayAnswer["world"], asOf: number, arkDay: number | null, label: string, patch: ArkReplayPatch | null = null): Mounted {
    const snapshot = snapshotOf(animals, world, asOf, arkDay);
    performance.mark("replay:mount");
    const frame = firstFrame(() => handle);
    const handle: ArkSceneHandle = Ark.mountArchipelago($("ark")!, {
        ...sceneOptions(snapshot, label, frame.onReady),
        workers: {scenery: `./ark-prebuild-worker.js${w.ARK_CODE_V ?? ""}`, places: `./ark-prebuild-places-worker.js${w.ARK_CODE_V ?? ""}`, town: `./ark-town-worker.js${w.ARK_CODE_V ?? ""}`},
        // REPLAY-FAST: the island built in a square round the replay's animals alone (`world-patch.ts`; `?patch=0`: whole).
        ...(patch ? {patch} : {})
    });
    return {handle, snapshot, ready: frame.ready};
}

/**
 * REPLAY-FAST: the patch the island is built in (`world-patch.ts`): the square round every drawn animal's poses, grown by
 * the follow camera's reach and a margin past it (80 to 120 m; the scene grows it out to whole chunks), and each drawn
 * animal's place its first pose. Within some 48 m of its edge a tree may stand that the live Ark's neighbours would have
 * kept out (the crowns' spacing reaches that far, `islands/wild/scenery.ts` treeStands); the frame never reaches there.
 * (The camera's distance is the follow camera's own, below.)
 */
const PATCH_MARGIN = {least: 80, most: 120};
function replayPatch(plan: OrderReplayPlan, subjectLength: number): ArkReplayPatch | null {
    const points = plan.drawn.flatMap((d) => d.poses);
    const distance = Math.min(Math.max(subjectLength * 5 + 3, 5), 40);
    let span = 0;
    if (reduced && plan.subject.poses.length) {
        const xs = plan.subject.poses.map((p) => p.x), zs = plan.subject.poses.map((p) => p.z);
        span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) * 1.3;
    }
    const square = arkPatchAround(points, Math.min(Math.max(PATCH_MARGIN.least + 1.5 * distance + span, PATCH_MARGIN.least), PATCH_MARGIN.most));
    // (What the frame can show: the camera's distance and some past the animals, the wide shot's span too.)
    const view = arkPatchAround(points, distance + 30 + span);
    if (!square || !view) return null;
    const places = plan.drawn.flatMap((d) => {
        const p = drawnPoseAt(plan, d, 0) ?? d.poses[0];
        return p ? [{id: d.id, x: p.x, z: p.z, yaw: p.yaw}] : [];
    });
    return {square, view, places};
}

function play3d(Ark: ArkGlobal, kit: ArkReplayKit, plan: OrderReplayPlan, answer: OrderReplayAnswer, words: OrderReplayWords, onFirstFrame: () => void, early: Mounted | null = null, sceneryWorkers: {url: string; list: Worker[]} | null = null, town: Pick<TownFilm, "solids" | "plants"> | null = null): void {
    const subject = plan.subject;
    const subjectRow = answer.roster.find((r) => r.id === subject.id);
    const animals = plan.drawn.map((d) => rowOf(d, answer.roster, subjectRow?.zone ?? "grassland"));
    // (Held at 0 until the first frame is shown: a scene that takes seconds to build must not have played it meanwhile.)
    const autoplay = !(reduced || framing || params.get("autoplay") === "0");
    const clock: Clock = {play: 0, at: performance.now(), speed: 1, paused: true};
    const now = (): number => {
        if (clock.paused) return clock.play;
        return Math.min(plan.duration, clock.play + (performance.now() - clock.at) * clock.speed);
    };
    // (lane ORDER-EXPERIENCE) The host's story (none: everything below is as it was).
    let story: ReplayStory | null = null;
    let slowmo = false;
    let zoom = 1;
    listeners.push((m) => {
        if (m.type === "replay:story") story = readReplayStory(m, (f) => playMsAt(plan, f), plan.duration);
    });
    if (toldStory) receive(toldStory);
    let frame: FilmFrame | null = null;
    const pin = () => kit.pinArkClock((plan.t0 + fileMsAt(plan, now())) / 1000);
    pin();
    const patch = params.get("patch") === "0" ? null : replayPatch(plan, Math.max(kit.abilitiesOf(subject.slug).D, 0.3));
    if (patch && sceneryWorkers) patch.workers = sceneryWorkers;
    else for (const worker of sceneryWorkers?.list ?? []) worker.terminate();
    const mounted = early ?? mountScene(Ark, animals, answer.world, plan.t0, plan.env?.ark_day ?? null, fillWords(words.whatHappened, {}), patch);
    const {handle, snapshot} = mounted;
    const env = plan.env?.weather;
    if (env) handle.setEnvironment?.({cloud: env.cloud, rain: env.rain, wind: env.wind, fog: env.fog, storm: env.storm});

    // The puppets: each drawn animal on its own recorded poses; the subject's beats as a live page draws them.
    const heightAt = (x: number, z: number) => (typeof handle.heightAt === "function" ? handle.heightAt(x, z) : 0);
    const wireAt = (play: number): OrderWire | null => {
        const b = beatAt(plan, play);
        return b ? {id: plan.order, kind: plan.kind, act: plan.act, beat: b.beat, at: plan.t0 + b.at, ...(b.s !== undefined ? {s: b.s} : {}), ...(b.n !== undefined ? {n: b.n} : {}), ...(b.a !== undefined ? {a: b.a} : {})} : null;
    };
    // (A replay's puppet is where its file says from its first frame. The scene holds a steered animal in its own pose at
    // the press until it moves (`steer-hold.ts`: a player's steering, e.g. one asleep at the press); a replay's animal is
    // never held at the place the scene laid it out, so while it is handed over its pose reads "aloft", which is never
    // held (`holdsAtPress`). The hand-over is synchronous, and only that one read sees it.)
    let arming = false;
    // (TOWN-FILM: a bird of the town that eats: how deep in a peck it is, 0 to 1; null: it isn't one, or it isn't eating (`pecks.ts`).)
    const pecking = (play: number): number | null => {
        const b = town && !reduced && kit.abilitiesOf(subject.slug).body === "b" ? beatAt(plan, play) : null;
        if (!b || b.beat !== "acts" || (b.a ?? plan.act) !== "eat") return null;
        return peckDepth(play - b.play, (plan.beats.find((next) => next.play > b.play)?.play ?? plan.duration) - b.play);
    };
    const puppets = new Map<string, ArkPuppet>();
    for (const d of plan.drawn) {
        const a = kit.abilitiesOf(d.slug);
        const length = Math.max(a.D, 0.03);
        const clings = Boolean(a.clings);
        const puppet: ArkPuppet = {
            id: d.id,
            live: true,
            at: () => {
                const play = now();
                const p = drawnPoseAt(plan, d, play);
                if (!p) return null;
                const placed = kit.remoteAt({...p, phase: 0, flags: 0, extrapolated: false, stale: false}, {x: 0, z: 0}, clings, heightAt, null);
                if (arming) return {...placed, aloft: true};
                if (d.role !== "subject") return placed;
                const wire = wireAt(play);
                if (!wire) return placed;
                const doing = kit.orderDrawn(wire, d.slug, plan.t0 + fileMsAt(plan, play));
                const drawn = kit.withOrderLean(placed, doing.lean, length);
                const deep = doing.clips && p.mode === "ground" ? pecking(play) : null;
                const peck = deep ? peckOf(handle.mouthTip?.(d.id, doing.clips!) ?? null) : null;
                return peck ? {...drawn, pitch: (drawn.pitch ?? 0) + peck.tip * deep!, ...(peck.look ? {head: {yaw: 0, pitch: -peck.look * deep!, weight: 1}} : {})} : drawn;
            },
            clips: () => {
                const play = now();
                if (d.role === "subject") {
                    const wire = wireAt(play);
                    const ordered = wire ? kit.orderDrawn(wire, d.slug, plan.t0 + fileMsAt(plan, play)).clips : null;
                    // (A bird of a kind with no eating clip: a strike of its bill, and on from there with `pecks.ts`.)
                    if (ordered) return pecking(play) === null ? ordered : [...ordered, "strike"];
                }
                const p = drawnPoseAt(plan, d, play);
                return p && ACT_CLIPS.has(p.clip) ? [p.clip] : null;
            }
        };
        puppets.set(d.id, puppet);
    }
    const handOver = () => {
        arming = true;
        try {
            for (const [id, puppet] of puppets) handle.setRemotePuppet?.(id, puppet);
        } finally {
            arming = false;
        }
    };
    // (Early: the scene is up already. Otherwise once it is mounted, before its first frame is shown.)
    if (early) {
        handOver();
        if (town) for (const d of plan.drawn) handle.cutTo?.(d.id);
    }
    else void ((handle as {mounted?: () => Promise<void>}).mounted?.() ?? Promise.resolve()).then(handOver);

    // The player's parts.
    const labels = labelsOf(plan, {labels: answer.labels, eats: kit.eats, mine: answer.mine});
    const ui = buildPlayer(plan, words, labels, animals, () => story, (height) => townShot?.over(height) ?? Math.max(height, Math.min(0.2, (hunt?.off() ?? 1) * 0.2)) * 0.6);
    const subjectLength = Math.max(kit.abilitiesOf(subject.slug).D, 0.3);

    // The camera: follows the subject (reduced motion: one wide shot of its whole path, set once). Its bearing and angle
    // are the scene's own clear view (`clearView`: clear of hills and trunks, as its replays choose), asked again when the
    // subject has moved; the trees and leaf cards between the camera and the subject dissolve (`setNearCone`, the
    // chase's own cone) and the ground's plants at its feet are drawn small (`setGroundClear`).
    const start = subject.poses[0];
    const POLAR = 1.05;
    let az = start ? start.yaw + 0.9 : 0;
    let polar = POLAR;
    const distance = Math.min(Math.max(subjectLength * 5 + 3, 5), 40);
    const body = Math.max(subjectLength * 0.5, 0.15);
    // (With its hunter in the film, both in the picture: `hunt-camera.ts`.)
    const hunt = plan.hunter && !town ? huntCamera(handle, plan, kit, heightAt) : null;
    const wide = (): ArkCameraView => {
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (const p of [...subject.poses, ...(plan.hunter?.poses.filter((h) => h.t <= 2500) ?? [])]) {
            minX = Math.min(minX, p.x);
            maxX = Math.max(maxX, p.x);
            minZ = Math.min(minZ, p.z);
            maxZ = Math.max(maxZ, p.z);
        }
        const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
        const span = Math.max(maxX - minX, maxZ - minZ, 0);
        return {target: {x: cx, y: heightAt(cx, cz) + subjectLength * 0.4, z: cz}, distance: Math.max(distance, span * 1.3 + distance * 0.6), polar, azimuth: az};
    };
    // (The ground's plants drawn small along its whole path: one spot a metre or so.)
    {
        const spots: Array<{x: number; z: number; r: number}> = [];
        const along = (poses: readonly {x: number; z: number}[], r: number) => {
            for (const p of poses) if (!spots.length || Math.hypot(p.x - spots[spots.length - 1].x, p.z - spots[spots.length - 1].z) > 1) spots.push({x: p.x, z: p.z, r});
        };
        // (With its hunter in the film the camera stands off its path, in the plants beside it; what it hides behind stays.)
        const hides = plan.hides ? subject.poses[subject.poses.length - 1] : null;
        const off = plan.hunter ? Math.max(1.4, subjectLength * 1.6) : 0;
        along(hides ? subject.poses.filter((p) => Math.hypot(p.x - hides.x, p.z - hides.z) > off + 1) : subject.poses, Math.max(subjectLength * 0.9, 0.6, off));
        if (hides) spots.push({x: hides.x, z: hides.z, r: Math.max(subjectLength * 0.6, 0.4)});
        if (plan.hunter) {
            spots.length = Math.min(spots.length, 120);
            along(plan.hunter.poses.filter((p) => p.mode !== "air"), Math.max(kit.abilitiesOf(plan.hunter.slug).D * 0.6, 0.6));
        }
        handle.setGroundClear?.(spots.slice(0, 200));
    }
    let clearAt: {x: number; z: number} | null = null;
    let want = {polar, azimuth: az};
    const askClear = (focus: {x: number; y: number; z: number}) => {
        if (!handle.clearView || (clearAt && Math.hypot(focus.x - clearAt.x, focus.z - clearAt.z) < 2.5)) return;
        try {
            // (Before the scene is up the handle answers nothing: asked again next frame.)
            const v = handle.clearView(focus, distance, POLAR, az, [focus]) as {polar: number; azimuth: number} | undefined;
            if (v && Number.isFinite(v.polar) && Number.isFinite(v.azimuth)) {
                want = v;
                clearAt = {x: focus.x, z: focus.z};
            }
        } catch {
            // (No clear view: the bearing as it is.)
        }
    };
    const cone = (d: number) => {
        const end = d - body;
        handle.setNearCone?.(end < 0.3 ? null : {tan: Math.min(Math.max((body + 0.3) / d, 0.08), 0.45), end});
    };
    let target: {x: number; y: number; z: number} | null = null;
    let lastFrame = performance.now();
    const drawnFrames = () => (handle as {runtime?: () => {drawn: number}}).runtime?.().drawn ?? 0;
    let cutUntil = 0;
    const townShot = town ? townCamera(handle, plan, now, Math.max(kit.abilitiesOf(subject.slug).D, 0.004), town, heightAt) : null;
    const follow = () => {
        // (The film's picture is as near as the film's moment is.)
        const still = frame?.holds() ?? false;
        const near = slowmo || still ? STORY_SLOW.zoom : 1;
        if (townShot) {
            zoom += (near - zoom) * 0.05;
            cone(townShot.follow(zoom));
            return;
        }
        if (reduced && !still) {
            const v = wide();
            handle.setLens?.(null);
            handle.setView(v);
            cone(v.distance);
            return;
        }
        if (hunt) {
            zoom += (near - zoom) * 0.05;
            hunt.follow(now(), zoom, still || drawnFrames() < cutUntil);
            return;
        }
        const loc = handle.locate(subject.id);
        const p = drawnPoseAt(plan, subject, now());
        if (!loc && !p) return;
        const x = loc?.x ?? p!.x, z = loc?.z ?? p!.z;
        const y = loc ? loc.y : heightAt(x, z) + subjectLength * 0.4;
        // (The film's picture, and the film's start after it: the camera is there at once, not on its way.)
        if (still || drawnFrames() < cutUntil) target = null;
        const t = performance.now();
        const dt = Math.min(0.1, (t - lastFrame) / 1000);
        lastFrame = t;
        // (The target eases in a fraction of a second; the bearing and the angle turn slowly to the clear view.)
        const k = target ? 1 - Math.exp(-dt * 6) : 1;
        const cut = !target;
        target = target ? {x: target.x + (x - target.x) * k, y: target.y + (y - target.y) * k, z: target.z + (z - target.z) * k} : {x, y, z};
        askClear(target);
        const turn = cut ? 1 : 1 - Math.exp(-dt * 1.2);
        az += Math.atan2(Math.sin(want.azimuth - az), Math.cos(want.azimuth - az)) * turn;
        polar += (want.polar - polar) * turn;
        // (Story: the camera eases a little closer through the moment, and back.)
        zoom += (near - zoom) * (1 - Math.exp(-dt * 3));
        handle.setView({target, distance: distance * zoom, polar, azimuth: az});
        cone(distance * zoom);
    };
    if (townShot) townShot.follow(1);
    else if (hunt && !reduced) hunt.follow(0, 1, true);
    else {
        const focus = start ? {x: start.x, y: heightAt(start.x, start.z) + subjectLength * 0.4, z: start.z} : {x: 0, y: 0, z: 0};
        askClear(focus);
        az = want.azimuth;
        polar = want.polar;
        handle.setView(reduced ? wide() : {target: focus, distance, polar, azimuth: az});
    }

    let shown = false;
    let endedTold = false;
    // (A hunter's film: the best place to stand is looked for before its first picture is shown; what the camera saw until now was no world yet.)
    const settle = async () => {
        await mounted.ready;
        if (!hunt || reduced) return;
        hunt.again();
        const asked = performance.now();
        while (!hunt.settled() && performance.now() - asked < SETTLE_MS) {
            hunt.follow(now(), 1, true);
            await new Promise((next) => setTimeout(next, 16));
        }
    };
    void settle().then(() => {
        if (shown) return;
        shown = true;
        // (TOWN-FILM: its size as it is drawn is known now.)
        townShot?.measured();
        performance.mark("ark:load:frame");
        document.documentElement.dataset.mode = "3d";
        onFirstFrame();
        const begin = () => {
            clock.at = performance.now();
            clock.paused = !autoplay;
        };
        // (TOWN-FILM: an animal still on its way is waited for: a film of six seconds would be over before it is there. A hunter too:
        // running from nobody is no film.)
        const there = () => (handle.modelIn?.(subject.id) ?? true) && (!plan.hunter || (handle.modelIn?.(plan.hunter.id) ?? true));
        if ((town || plan.hunter) && autoplay && !there()) {
            const asked = performance.now();
            const wait = setInterval(() => {
                if (!there() && performance.now() - asked < MODEL_WAIT_MS) return;
                clearInterval(wait);
                if (clock.paused && clock.play === 0) begin();
            }, 50);
        } else begin();
        pin();
        tell({type: "replay:ready", mode: "3d", duration: plan.duration, markers: plan.markers, refusal: plan.refusal});
        frame?.begin();
        if (params.get("poster") === "1") setTimeout(poster, 400);
    });
    /** The scene drawn once and read in the same task (its drawing buffer is not kept): only the scene, no label or button. */
    const shoot = (aspect: number | null) => (handle as {photo?: () => {capture: (o: {aspect: number | null; scale: number}) => HTMLCanvasElement} | undefined}).photo?.()?.capture({aspect, scale: 1});
    const drawnAt = (shot: HTMLCanvasElement, width: number, height: number) => {
        const small = document.createElement("canvas");
        small.width = width;
        small.height = height;
        small.getContext("2d")?.drawImage(shot, 0, 0, width, height);
        return small;
    };
    function poster() {
        try {
            const shot = shoot(0.8);
            if (!shot) return;
            tell({type: "replay:poster", at: now(), image: drawnAt(shot, 480, Math.round((480 * shot.height) / shot.width)).toDataURL("image/jpeg", 0.78)});
        } catch {
            // (No poster: the card keeps its still or the species' art.)
        }
    }
    /** The film's own picture as a JPEG data URL (null: nothing was drawn). */
    const picture = (): string | null => {
        try {
            const shot = shoot(null);
            if (!shot || !shot.width || !shot.height) return null;
            const pixels = drawnAt(shot, 16, 20).getContext("2d")?.getImageData(0, 0, 16, 20).data;
            if (!pixels || isBlank(pixels)) return null;
            const size = frameSize(shot.width, shot.height);
            return drawnAt(shot, size.width, size.height).toDataURL("image/jpeg", FRAME_QUALITY);
        } catch {
            return null;
        }
    };

    // The frame: camera, labels, captions, the timeline; the end.
    const tick = () => {
        requestAnimationFrame(tick);
        if (!shown) return;
        frame?.step();
        if (frame?.rests()) return;
        // (Story: a short slow-down through the moment, unless the viewer chose 2x or calm motion.)
        if (!reduced && !clock.paused) {
            const p = now();
            const inside = inStoryMoment(story, p);
            if (inside && !slowmo && clock.speed === 1) {
                clock.play = p;
                clock.at = performance.now();
                clock.speed = STORY_SLOW.rate;
                slowmo = true;
            } else if (!inside && slowmo) {
                clock.play = p;
                clock.at = performance.now();
                clock.speed = 1;
                slowmo = false;
            }
        }
        follow();
        const play = now();
        ui.update(play, clock, handle);
        if (play >= plan.duration && !clock.paused) {
            clock.play = plan.duration;
            clock.paused = true;
            ui.update(play, clock, handle);
            if (!endedTold) {
                endedTold = true;
                tell({type: "replay:ended", duration: plan.duration});
            }
        }
    };
    requestAnimationFrame(tick);

    const seek = (play: number) => {
        clock.play = Math.max(0, Math.min(plan.duration, play));
        clock.at = performance.now();
        if (clock.play < plan.duration) endedTold = false;
        pin();
    };
    const setPaused = (paused: boolean) => {
        if (!paused && clock.play >= plan.duration) seek(0);
        clock.play = now();
        clock.at = performance.now();
        clock.paused = paused;
        pin();
        tell({type: "replay:state", playing: !paused, at: clock.play});
    };
    if (framing) {
        const there = (d: ReplayDrawn) => handle.modelIn?.(d.id) ?? true;
        frame = filmFrame({
            moment: () => turningMoment(plan, story),
            go: (play) => {
                seek(play);
                for (const d of plan.drawn) handle.cutTo?.(d.id);
                // (As the film has it: seen from where it starts, or, once it has gone somewhere, from its front again.)
                const p = drawnPoseAt(plan, subject, clock.play);
                const from = p && start && Math.hypot(p.x - start.x, p.z - start.z) > 2.5 ? p : start;
                if (from) az = from.yaw + 0.9;
                want = {polar: POLAR, azimuth: az};
                clearAt = null;
                zoom = frame?.holds() ? STORY_SLOW.zoom : 1;
                cutUntil = drawnFrames() + 2;
            },
            animal: () => there(subject),
            others: () => plan.drawn.every(there),
            ...(plan.hunter ? {patience: FRAME_WAIT_MS.hunter, settle: FRAME_SETTLE_HUNT} : {}),
            drawn: drawnFrames,
            take: picture,
            tell,
            fail: () => fail("no_picture"),
            rest: (resting) => handle.setVisible?.(!resting),
            play: () => {
                delete document.documentElement.dataset.frame;
                setPaused(false);
            },
            clock: () => performance.now()
        });
    }
    const play = () => {
        if (!frame?.play()) setPaused(false);
    };
    ui.bind({
        toggle: () => (clock.paused ? play() : setPaused(true)),
        seek,
        skip: (by) => seek(now() + by),
        speed: () => {
            clock.play = now();
            clock.at = performance.now();
            clock.speed = clock.speed === 2 ? 1 : 2;
            slowmo = false;
            return clock.speed;
        }
    });
    listeners.push((m) => {
        if (m.type === "replay:play") play();
        else if (m.type === "replay:pause") setPaused(true);
        else if (m.type === "replay:seek" && typeof m.ms === "number") {
            if (!frame?.seek(m.ms)) seek(m.ms);
        } else if (m.type === "replay:visible") {
            if (m.visible === false) setPaused(true);
            handle.setVisible?.(m.visible !== false);
        } else if (m.type === "replay:poster") poster();
    });
    document.addEventListener("visibilitychange", () => {
        if (document.hidden && !clock.paused) setPaused(true);
    });

    // For the proof harness (scripts/ark-order-replay-proof.mjs): the plan, a deterministic seek, where each drawn animal is.
    w.__orderReplay = {
        plan,
        snapshotIds: () => snapshot.animals.map((a) => a.id),
        pause: () => setPaused(true),
        play: () => setPaused(false),
        seek,
        now,
        locate: (id: string) => handle.locate(id),
        /** Where the puppet is told to stand now (the file's pose with the beat's lean: a dizzy sway, as a live page draws it). */
        told: (id: string) => puppets.get(id)?.at() ?? null,
        expected: (id: string, play: number) => {
            const d = plan.drawn.find((x) => x.id === id);
            return d ? drawnPoseAt(plan, d, play) : null;
        },
        handle
    };
}

/** How far ahead a film with a hunter looks for its camera's next place (ms). */
const AHEAD_MS = 600;

/**
 * The camera of a film with a hunter in it (`hunt-camera.ts`), eased from frame to frame and turned to where neither a rock nor a hill hides
 * the two (`sightOf`, the animal before its hunter): `follow` puts the view there. (Where the file has the two: one out of the picture is not drawn, and asked where it is it answers with its home.)
 */
function huntCamera(handle: ArkSceneHandle, plan: OrderReplayPlan, kit: ArkReplayKit, heightAt: (x: number, z: number) => number) {
    const hunter = plan.hunter!;
    const prey = kit.abilitiesOf(plan.subject.slug), other = kit.abilitiesOf(hunter.slug);
    // (Up at a hawk too.)
    handle.setNearCut?.(null, Math.min(huntNearest(prey.D) * 0.4, 0.2), 1.9);
    const at = (d: ReplayDrawn, tall: number, play: number): HuntPoint | null => {
        const p = drawnPoseAt(plan, d, Math.min(Math.max(play, 0), plan.duration));
        return p && {x: p.x, y: p.y + tall * 0.5, z: p.z};
    };
    const aspect = () => {
        const el = $("ark");
        return el && el.clientHeight > 0 ? Math.min(Math.max(el.clientWidth / el.clientHeight, 0.4), 2.4) : 0.8;
    };
    const swims = prey.gills ? plan.subject.poses.find((p) => p.mode === "swim") : undefined;
    // (The sea's floor, for a camera under it.)
    const bed = (x: number, z: number): number => handle.viewFloor?.(x, z, true) ?? NaN;
    // (Asked again at every cut: before the scene is up it knows no floor.)
    const places = () => huntAngles(swims ? (swims.y < -0.05 && !(bed(swims.x, swims.z) >= -0.8) ? "sea" : "fresh") : null);
    let angles = places();
    const dives = () => Boolean(angles[0].dive);
    let p: HuntPoint | null = null, h: HuntPoint | null = null;
    let held: HuntAngle = angles[0];
    let az = 0, polar = held.polar, off = 1, lens = HUNT_LENS, shape = 0.8;
    let last = performance.now(), lastPlay = 0, looked = 0;
    let fresh = true;
    // (Before the scene is up it knows no ground: the animal's own, and nothing eased is ever left without a number.)
    const known = (y: number | undefined): number => (y !== undefined && Number.isFinite(y) ? y : (p?.y ?? 0) - prey.height * 0.5);
    const ground: HuntGround = {
        floor: (x, z) => known(dives() ? bed(x, z) : (handle.viewFloor?.(x, z) ?? heightAt(x, z))),
        soil: (x, z) => known(bed(x, z))
    };
    /** What it never looks at a point under, or the scene lifts it: the ground the animal is on, or a little over the sea's floor. */
    const floor = (q: HuntPoint): number => (dives() ? Math.min(ground.floor(q.x, q.z) + 0.3, q.y) : q.y - prey.height * 0.5);
    /** The angles still to be looked at (one a frame), and the best of those that were. */
    let scan: {left: HuntAngle[]; best: HuntAngle; cost: number; held: number} | null = null;
    /** The same at a cut: as many a frame as there is time for, for as long as the cut lasts. */
    let round: {at: number; left: HuntAngle[]; least: number} | null = null;
    /**
     * How often in a row the animal was all hidden from where the camera stands a little later (`AHEAD_MS`): `scan` knows where it is going, not what is
     * on the way (a rock it backs away behind). Then it is a cut to the best place, as a film has them, before that: not a ride through the rock.
     */
    let watched = 0, blind = 0, cutAt = 0;
    let way: {left: HuntAngle[]; best: HuntAngle; cost: number} | null = null;
    const away = (angle: HuntAngle, np: HuntPoint, nh: HuntPoint) => huntAway(angle, np, nh, prey, other, ground, shape);
    const cost = (angle: HuntAngle, np: HuntPoint, nh: HuntPoint, moves = true): number => {
        const {distance: d, seen, over} = away(angle, np, nh);
        const azimuth = huntAzimuth(angle, np, nh, d, prey, other);
        const together = huntTogether(np, nh);
        let hidden = 0;
        if (handle.sightOf) {
            const eye = huntEye(np, d, huntPolar(angle, np, nh, d), azimuth, ground, angle.dive);
            const v = huntView(np, eye, floor(np), huntFrame(eye, np, nh, prey, other, together, shape));
            const own = huntPoints(np, prey), its = huntPoints(nh, other);
            const far = Math.hypot(eye.x - nh.x, eye.y - nh.y, eye.z - nh.z);
            const a = handle.sightOf(v.target, v, own, fresh);
            // (A bush it stands behind is not dissolved whole.)
            const bush = a ? 0 : handle.sightOf(v.target, v, own, fresh, 0, true) || 0;
            // (Its hunter by the leaves too: those are only dissolved round the animal, `huntCover`. The eye's place itself was asked about with the animal.)
            const past = {placed: true, distance: far, polar: Math.acos(Math.min(Math.max((eye.y - nh.y) / Math.max(far, 1e-3), -1), 1)), azimuth: Math.atan2(eye.x - nh.x, eye.z - nh.z)};
            const b = a > own.length || !together ? 0 : Math.max(handle.sightOf(nh, past, its) || 0, handle.sightOf(nh, past, its, false, d + huntCover(np, nh), true) || 0);
            fresh = false;
            hidden = huntHidden(a || 0, own.length, b || 0, its.length, together * over) + (1.2 * Math.min(bush, own.length)) / own.length;
        }
        return hidden + angle.dear + (moves ? 0.4 * Math.abs(turn(az, azimuth)) : 0) + together * 2 * Math.max(0, 1 - Math.sqrt(seen / 0.13));
    };
    const turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
    /** The view that many seconds on, at the pace it goes there (`follow`), with the two where they are then. */
    const later = (sp: HuntPoint, sh: HuntPoint, s: number): HuntView => {
        const d = off * Math.exp(Math.log(Math.max(away(held, sp, sh).distance, 0.05) / off) * (1 - Math.exp(-s * 2)));
        const k = 1 - Math.exp(-s * 2.4);
        const eye = huntEye(sp, d, polar + (huntPolar(held, sp, sh, d) - polar) * k, az + turn(az, huntAzimuth(held, sp, sh, d, prey, other)) * k, ground, held.dive);
        return huntView(sp, eye, floor(sp), huntFrame(eye, sp, sh, prey, other, huntTogether(sp, sh), shape));
    };
    return {
        /** At a cut: it has looked from everywhere. `again`: from the start (what it saw was not the world yet). */
        settled: () => round !== null && !round.left.length,
        again: () => void (round = null),
        /** How far off the animal it stands (m): a name a hand over a fly filmed from a hand off is out of the picture. */
        off: () => off,
        follow: (play: number, zoom: number, cut: boolean): void => {
            const t = performance.now();
            const dt = Math.min(0.1, (t - last) / 1000);
            last = t;
            const jumped = cut || !p || Math.abs(play - lastPlay) > 500;
            lastPlay = play;
            // (A jump on the timeline, or the film's picture: both are where the file has them at once. Off on a run of 50 m, the scene would
            // bring them there over seconds, metres under the ground or over it.)
            if (jumped) {
                for (const d of plan.drawn) handle.cutTo?.(d.id);
                shape = aspect();
            }
            const np = at(plan.subject, prey.height, play), nh = at(hunter, other.height, play);
            if (!np || !nh) return;
            const ease = (from: HuntPoint | null, to: HuntPoint, rate: number): HuntPoint => {
                const k = jumped || !from ? 1 : 1 - Math.exp(-dt * rate);
                return from ? {x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, z: from.z + (to.z - from.z) * k} : to;
            };
            // (The animal as the file has it: eased, one at a run is always a step out of the picture.)
            p = {x: np.x, y: ease(p, np, 50).y, z: np.z};
            h = ease(h, nh, 12);
            const sp = at(plan.subject, prey.height, play + AHEAD_MS) ?? np, sh = at(hunter, other.height, play + AHEAD_MS) ?? nh;
            // MARK: from where: looked for at once at a cut, else only when what comes next is hidden from here, one angle a frame.
            let snap = false;
            if (jumped) {
                scan = way = null;
                blind = 0;
                cutAt = t;
                if (!round || Math.abs(play - round.at) > 500) {
                    fresh = true;
                    angles = places();
                    round = {at: play, left: [...angles], least: Infinity};
                    held = angles[0];
                    az = huntAzimuth(held, p, h, away(held, p, h).distance, prey, other);
                }
                const began = performance.now();
                while (round.left.length && performance.now() - began < 60) {
                    const angle = round.left.shift()!;
                    const c = cost(angle, p, h, false);
                    if (c < round.least) [round.least, held] = [c, angle];
                    if (c < 0.35) round.left = [];
                }
                looked = t;
            } else {
                // (A cut too short for all of them: the rest as it plays.)
                if (round?.left.length) scan = {left: round.left, best: held, cost: round.least, held: round.least};
                round = null;
                if (!way && handle.sightOf && t - watched > 120) {
                    watched = t;
                    const own = huntPoints(sp, prey), next = later(sp, sh, AHEAD_MS / 1000);
                    blind = (handle.sightOf(next.target, next, own) || 0) >= own.length ? blind + 1 : 0;
                    if (blind > 1 && t - cutAt > 1_200) {
                        [scan, fresh] = [null, true];
                        way = {left: angles.filter((x) => x !== held), best: held, cost: cost(held, sp, sh, false)};
                    }
                }
                if (way) {
                    const began = performance.now();
                    while (way.left.length && way.cost > 1 && performance.now() - began < 12) {
                        const angle = way.left.shift()!;
                        const c = cost(angle, sp, sh, false);
                        if (c < way.cost) [way.cost, way.best] = [c, angle];
                    }
                    if (!way.left.length || way.cost <= 1) {
                        // (Hidden from everywhere: it stays where it is.)
                        if (way.cost < 5) [held, snap] = [way.best, true];
                        [way, blind, cutAt, looked] = [null, 0, t, t];
                    }
                } else if (scan) {
                    const angle = scan.left.shift();
                    if (angle) {
                        const c = cost(angle, sp, sh);
                        if (c < scan.cost) [scan.cost, scan.best] = [c, angle];
                    } else {
                        // (Nothing better: asked again in a while, not at once.)
                        looked = scan.cost < scan.held - 1 ? t : t + 900;
                        if (scan.cost < scan.held - 1) held = scan.best;
                        scan = null;
                    }
                } else if (t - looked > 300) {
                    looked = t;
                    shape = aspect();
                    const c = cost(held, sp, sh);
                    if (c - held.dear > 1.4) [scan, fresh] = [{left: angles.filter((x) => x !== held), best: held, cost: c, held: c}, true];
                }
            }
            const hard = jumped || snap;
            // (As far as an eye judges it, by shares: from 10 m to 2 m as quick as from 1 m to 20 cm.)
            off *= Math.exp(Math.log(Math.max(away(held, sp, sh).distance, 0.05) / off) * (hard ? 1 : 1 - Math.exp(-dt * 2)));
            const d = off * zoom;
            const k = hard ? 1 : 1 - Math.exp(-dt * 2.4);
            // (Toward where the two will be: one that turns off is not out of the picture first.)
            az += turn(az, hard ? huntAzimuth(held, p, h, d, prey, other) : huntAzimuth(held, sp, sh, d, prey, other)) * k;
            polar += (huntPolar(held, p, h, d) - polar) * k;
            const eye = huntEye(p, d, polar, az, ground, held.dive);
            const together = huntTogether(p, h);
            const f = huntFrame(eye, p, h, prey, other, together, shape);
            // (Wider at once, so nobody is out of it; closer in slowly.)
            lens += (f.lens - lens) * (hard ? 1 : 1 - Math.exp(-dt * (f.lens > lens ? 9 : 2)));
            // (Looked at through the lens it has now: on its way to a wider one, the animal is still in it.)
            const v = huntView(p, eye, floor(p), huntFrame(eye, p, h, prey, other, together, shape, 1, lens));
            handle.setView(v);
            handle.setLens?.(lens);
            // (What dissolves in front of the animal: round it, and it isn't in the picture's middle. And the bush it hides in, toward its hunter.)
            const end = Math.hypot(eye.x - p.x, eye.y - p.y, eye.z - p.z) - prey.D * 0.5 + huntCover(p, h) * together;
            const near = Math.min(Math.tan(huntAside(v, eye, p)) + (prey.D * 0.7 + Math.min(0.25, d * 0.12)) / d, 0.55);
            const over = together * Math.min((Math.tan(huntAside(v, eye, h)) + 0.08) / 0.7, 1.1);
            handle.setNearCone?.(end < 0.3 ? null : {tan: Math.max(near, over), end});
        }
    };
}

/**
 * TOWN-FILM: the camera of a town replay (`town-camera.ts`), held to its animal every frame: `follow` puts the view there and
 * answers how far off it stands; `measured`: the animal is drawn, its size known. Reduced motion: still pictures of its way.
 */
function townCamera(handle: ArkSceneHandle, plan: OrderReplayPlan, now: () => number, length: number, {solids, plants}: Pick<TownFilm, "solids" | "plants">, heightAt: (x: number, z: number) => number) {
    const subject = plan.subject;
    const cutAt = plan.cut?.from ?? null;
    const aspect = () => {
        const el = $("ark");
        return el && el.clientHeight > 0 ? el.clientWidth / el.clientHeight : 0.8;
    };
    const at = (play: number): TownMoment | null => {
        const p = drawnPoseAt(plan, subject, play);
        return p ? {x: p.x, y: p.y, z: p.z, yaw: p.yaw} : null;
    };
    const stills = stillParts(at, plan.duration, cutAt, reduced ? length * 4 : Infinity);
    // (Whether it goes anywhere: over the whole of it, or within one still picture.)
    const moving = stills.some((part) => part.span > length * 2);
    const partAt = (play: number) => stills.reduce((found, part) => (part.from <= play ? part : found), stills[0]);
    let height = length * 0.6;
    let shape = aspect();
    let distance = 1;
    let bearing: (play: number) => number = () => 0;
    let views: Array<ReturnType<typeof stillView>> = [];
    const set = () => {
        shape = aspect();
        distance = townDistance(length, height, shape, moving);
        const light = handle.lightFrom?.();
        // (A low sun counts most; one overhead or under the horizon, not at all.)
        const sun = light && light.elevation > 1 && light.night < 0.5 ? {azimuth: (light.azimuth * Math.PI) / 180, weight: Math.min(Math.max((75 - light.elevation) / 30, 0), 1)} : null;
        const way = {at, duration: plan.duration, cutAt, length, height, distance, aspect: shape, solids, plants, heightAt, sun};
        if (reduced) views = stills.map((part) => stillView(way, part));
        else bearing = townBearings(way);
        handle.setNearCut?.(null, distance * 0.5, TOWN_POLAR + 0.02);
    };
    set();
    // (In a room: the walls and the roof between the camera and it are cut away, as for an animal steered indoors.)
    handle.setWatchedCut?.(subject.id);
    let feet: {x: number; y: number; z: number} | null = null;
    let last = performance.now();
    let lastPlay = now();
    return {
        measured: () => {
            const drawn = handle.locate(subject.id);
            if (!drawn || !(drawn.height > 0) || Math.abs(drawn.height - height) < height * 0.05) return;
            height = drawn.height;
            set();
        },
        /** How far over an animal's middle its label stands (m): its head is under it, not behind it. */
        over: (tall: number) => tall * 0.6 + distance * 0.05,
        follow: (zoom: number): number => {
            if (Math.abs(aspect() - shape) > shape * 0.1) set();
            const play = now();
            const t = performance.now();
            const dt = Math.min(0.1, (t - last) / 1000);
            last = t;
            // (A cut, or a jump on the timeline: the animals are where the file has them at once, the camera with them.)
            const jumped = Math.abs(play - lastPlay) > 500 || play < lastPlay || (cutAt !== null && lastPlay <= cutAt && play > cutAt);
            lastPlay = play;
            if (jumped) for (const d of plan.drawn) handle.cutTo?.(d.id);
            const part = reduced ? partAt(play) : undefined;
            if (part) {
                const {distance: off, azimuth, polar} = views[stills.indexOf(part)];
                handle.setView({target: {x: part.x, y: part.y + off * TOWN_RAISE, z: part.z}, distance: off, polar, azimuth});
                return off;
            }
            const off = distance * zoom;
            // (Where the file has it: asked where it is drawn, one out of the picture answers with its home. Its feet's height as drawn.)
            const told = at(play);
            const drawn = handle.locate(subject.id);
            const want = told && {x: told.x, y: told.y, z: told.z};
            if (want && drawn && Math.hypot(drawn.x - want.x, drawn.z - want.z) < length * 0.6 + 0.05) want.y = drawn.y - drawn.height / 2;
            if (want) {
                const k = !feet || jumped ? 1 : 1 - Math.exp(-dt * 6);
                feet = feet ? {x: feet.x + (want.x - feet.x) * k, y: feet.y + (want.y - feet.y) * k, z: feet.z + (want.z - feet.z) * k} : want;
            }
            if (feet) handle.setView({target: {x: feet.x, y: feet.y + off * TOWN_RAISE, z: feet.z}, distance: off, polar: TOWN_POLAR, azimuth: bearing(play)});
            return off;
        }
    };
}

/** The player's chrome (built in the page, drawn over the scene): controls, timeline with markers, labels, captions. */
function buildPlayer(plan: OrderReplayPlan, words: OrderReplayWords, labels: Map<string, ReplayLabel>, animals: ArkAnimal[], storyOf: () => ReplayStory | null, labelOver: (height: number) => number) {
    const root = $("rp")!;
    root.hidden = false;
    const btn = (cls: string, label: string, text: string) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = cls;
        b.setAttribute("aria-label", label);
        b.textContent = text;
        return b;
    };
    // Labels: icon + word (+ an owner's public name when the server sent one).
    const tags = new Map<string, HTMLElement>();
    const layer = $("rp-labels")!;
    const iconOf: Record<string, string> = {you: "●", subject: "●", friend: "♥", rival: "◆", predator: "▲", other_player: "◇"};
    for (const [id, l] of labels) {
        const animal = animals.find((a) => a.id === id);
        const tag = document.createElement("span");
        tag.className = `tag ${l.rel}`;
        const icon = document.createElement("span");
        icon.className = "i";
        icon.setAttribute("aria-hidden", "true");
        icon.textContent = iconOf[l.rel] ?? "●";
        const word = l.rel === "you" ? fillWords(words.you, {animal: animal?.name ?? ""}) : l.rel === "subject" ? animal?.name ?? "" : `${animal?.name ?? ""} · ${l.rel === "other_player" ? words.otherPlayer : words[l.rel as "friend" | "rival" | "predator"]}`;
        tag.appendChild(icon);
        tag.appendChild(document.createTextNode(l.owner ? fillWords(words.ownerLabel, {label: word, owner: l.owner}) : word));
        tag.hidden = true;
        layer.appendChild(tag);
        tags.set(id, tag);
    }
    const caption = $("rp-caption")!;
    let captions = params.get("captions") !== "0";
    // Controls.
    const bar = $("rp-bar")!;
    const timeline = document.createElement("div");
    timeline.className = "timeline";
    timeline.setAttribute("role", "slider");
    timeline.tabIndex = 0;
    timeline.setAttribute("aria-valuemin", "0");
    timeline.setAttribute("aria-valuemax", String(Math.round(plan.duration / 1000)));
    const fill = document.createElement("div");
    fill.className = "fill";
    timeline.appendChild(fill);
    const markIcon: Record<string, string> = {warning: "⚑", escape: "⇢", catch: "✕"};
    const markWord: Record<string, string> = {warning: words.markerWarning, escape: words.markerEscape, catch: words.markerCatch};
    for (const m of plan.markers) {
        const mk = btn(`m ${m.kind}`, `${markWord[m.kind]} ${clockText(m.at)}`, markIcon[m.kind]);
        mk.style.insetInlineStart = `${(100 * m.at) / Math.max(plan.duration, 1)}%`;
        mk.dataset.at = String(m.at);
        timeline.appendChild(mk);
    }
    if (plan.cut) {
        const gap = document.createElement("span");
        gap.className = "cut";
        gap.title = words.skipped;
        gap.style.insetInlineStart = `${(100 * plan.cut.from) / Math.max(plan.duration, 1)}%`;
        timeline.appendChild(gap);
    }
    const toggle = btn("b toggle", words.play, "▶");
    const time = document.createElement("span");
    time.className = "time";
    const speed = btn("b speed", fillWords(words.speed, {speed: "1×"}), "1×");
    const cc = btn("b cc", captions ? words.captionsOn : words.captionsOff, "CC");
    cc.setAttribute("aria-pressed", String(captions));
    const row = document.createElement("div");
    row.className = "row";
    row.append(toggle, time, speed, cc);
    bar.append(timeline, row);
    const at = {x: 0, y: 0, front: false};
    let lastCaption = "";
    let lastToggle = "";
    return {
        update(play: number, clock: Clock, handle: ArkSceneHandle) {
            fill.style.width = `${(100 * play) / Math.max(plan.duration, 1)}%`;
            const text = fillWords(words.timeline, {elapsed: clockText(play), total: clockText(plan.duration)});
            if (time.textContent !== `${clockText(play)} / ${clockText(plan.duration)}`) {
                time.textContent = `${clockText(play)} / ${clockText(plan.duration)}`;
                timeline.setAttribute("aria-valuenow", String(Math.round(play / 1000)));
                timeline.setAttribute("aria-valuetext", text);
            }
            const state = clock.paused ? (play >= plan.duration ? "again" : "play") : "pause";
            if (state !== lastToggle) {
                lastToggle = state;
                toggle.textContent = state === "pause" ? "❚❚" : state === "again" ? "↻" : "▶";
                toggle.setAttribute("aria-label", state === "pause" ? words.pause : state === "again" ? words.again : words.play);
            }
            const b = beatAt(plan, play);
            // (Story: the animal's own words for the beat when the host gave them; the moment's line stands out.)
            const story = storyOf();
            const told = captions ? storyLineAt(story, play) : null;
            const line = told ?? (captions && b ? beatLine(words, b.beat, plan.act, b.a) : "");
            caption.classList.toggle("moment", captions && inStoryMoment(story, play));
            if (line !== lastCaption) {
                lastCaption = line;
                caption.textContent = "";
                if (line) {
                    const span = document.createElement("span");
                    span.className = "cap-inner";
                    span.textContent = line;
                    caption.appendChild(span);
                }
                caption.hidden = !line;
            }
            const view = handle.relationView?.();
            // (Each tag over its animal; tags that would overlap are stacked upward, nearest the animal first.)
            const placed: Array<{tag: HTMLElement; x: number; y: number; w: number; h: number}> = [];
            for (const [id, tag] of tags) {
                const loc = handle.locate(id);
                if (!loc || !handle.screenOf) {
                    tag.hidden = true;
                    continue;
                }
                handle.screenOf(loc.x, loc.y + labelOver(loc.height), loc.z, at);
                // (And one whose head is at the picture's top edge is in it.)
                const inView = at.front && at.x > 4 && at.y > (plan.hunter ? -24 : 4) && at.x < (view?.width ?? innerWidth) - 4 && at.y < (view?.height ?? innerHeight) - 60;
                tag.hidden = !inView;
                const w = tag.offsetWidth || 120;
                // (With a hunter in the film: its label whole, also where it stands at the picture's side.)
                const h = tag.offsetHeight || 22;
                const x = plan.hunter ? Math.max(w / 2 + 6, Math.min(at.x, (view?.width ?? innerWidth) - w / 2 - 6)) : at.x;
                if (inView) placed.push({tag, x, y: plan.hunter ? Math.max(at.y, h * 1.2 + 4) : at.y, w, h});
            }
            placed.sort((a, b) => b.y - a.y);
            const taken: Array<{x: number; y: number; w: number; h: number}> = [];
            for (const p of placed) {
                let y = p.y;
                for (let guard = 0; guard < 8; guard++) {
                    const hit = taken.find((q) => Math.abs(q.x - p.x) < (q.w + p.w) / 2 && Math.abs(q.y - y) < (q.h + p.h) / 2 + 2);
                    if (!hit) break;
                    y = hit.y - (hit.h + p.h) / 2 - 3;
                }
                taken.push({x: p.x, y, w: p.w, h: p.h});
                p.tag.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(y)}px) translate(-50%, -120%)`;
            }
        },
        bind(on: {toggle: () => void; seek: (ms: number) => void; skip: (by: number) => void; speed: () => number}) {
            toggle.addEventListener("click", on.toggle);
            speed.addEventListener("click", () => {
                const s = on.speed();
                speed.textContent = `${s}×`;
                speed.setAttribute("aria-label", fillWords(words.speed, {speed: `${s}×`}));
            });
            cc.addEventListener("click", () => {
                captions = !captions;
                cc.setAttribute("aria-pressed", String(captions));
                cc.setAttribute("aria-label", captions ? words.captionsOn : words.captionsOff);
            });
            timeline.addEventListener("click", (event) => {
                const m = (event.target as HTMLElement).closest(".m") as HTMLElement | null;
                if (m?.dataset.at) return on.seek(Number(m.dataset.at));
                const r = timeline.getBoundingClientRect();
                const k = (event.clientX - r.left) / Math.max(r.width, 1);
                on.seek((document.documentElement.dir === "rtl" ? 1 - k : k) * plan.duration);
            });
            timeline.addEventListener("keydown", (event) => {
                if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
                    event.preventDefault();
                    on.skip((event.key === "ArrowRight") !== (document.documentElement.dir === "rtl") ? 5000 : -5000);
                }
            });
            document.addEventListener("keydown", (event) => {
                if (event.key === " " && event.target === document.body) {
                    event.preventDefault();
                    on.toggle();
                }
            });
            // (A tap on the picture plays or pauses.)
            $("rp-tap")?.addEventListener("click", on.toggle);
        }
    };
}

// MARK: Live gatherings (lane GATHER-LIVE)

/**
 * The spot view of a live gathering (owner 2026-12-21: on the apps, "instead of seeing things live, it sends them a recording, unless
 * you know a way to show them without loading the entire ark"). Only the meeting place is built (`world-patch.ts` round it) with only
 * the gathering's animals, each placed from the server's timeline: where the live room started it and its place on the ring
 * (`placed`), its arrival, the circle's times; the walk between is drawn straight at its own pace, the talk with bubbles over their
 * heads on the shared clock and their voices. The same page is the recording afterwards: the clock starts again from the beginning.
 * Data: `/api/ark/gathering/spot?id=` (a few KB), polled every 2.5 s while it is live.
 */
type SpotMember = {animal_id: string; species_profile_id?: string; species?: string; model_slug?: string; host?: boolean; angle?: number; arrived_at?: number; missing?: string; from?: [number, number]; slot?: [number, number]; walk_s?: number};
type SpotGathering = {id: string; status: string; meet: {x: number; z: number} | null; created_at: number; all_there_at: number | null; circle_from: number | null; circle_to: number | null; members: SpotMember[]; lines: Array<{n: number; animal_id: string; text: string; at_ms: number; ms?: number; words?: Array<{text: string; start: number; end: number}>; audio_url?: string}>; now?: number};
const SPOT_POLL_MS = 2_500;
const SPOT_LAG_MS = 8_000;

async function readSpot(id: string, bearer: string | null): Promise<{gathering: SpotGathering; roster: ReplayRosterRow[]; world: OrderReplayAnswer["world"]} | null> {
    try {
        const res = await fetch(`/api/ark/gathering/spot?id=${encodeURIComponent(id)}`, {credentials: "same-origin", cache: "no-store", headers: bearer ? {Authorization: `Bearer ${bearer}`} : {}});
        const body = await res.json();
        return body?.ok ? body : null;
    } catch {
        return null;
    }
}

async function mainGathering(id: string): Promise<void> {
    document.documentElement.dataset.mode = "loading";
    if (!UUID_RE.test(id)) return fail("bad_request");
    // The app hands its token in (`replay:auth`), as for an order; the web reads with its cookie.
    let bearer: string | null = null;
    if (hasHost()) {
        bearer = await new Promise<string | null>((resolve) => {
            const timer = setTimeout(() => resolve(null), 1_500);
            listeners.push((m) => {
                if (m.type === "replay:auth" && typeof m.token === "string") {
                    clearTimeout(timer);
                    resolve(m.token);
                }
            });
        });
    }
    let spot = await readSpot(id, bearer);
    if (!spot) return fail("unavailable");
    let skew = typeof spot.gathering.now === "number" ? spot.gathering.now - Date.now() : 0;
    const serverNow = () => Date.now() + skew;
    if (!webglOk() || params.get("view") === "text") return fail("no_webgl");
    const g0 = spot.gathering;
    const meet = g0.meet ?? {x: 0, z: 0};
    const wild = spot.world.wild !== "v1" ? spot.world.wild : "v3";
    w.__ARK_WORLD__ = wild;
    w.__arkNoHamlet = true;
    const Ark = await loadScene();
    const kit = await Ark.replayKit();
    setReplayKit(kit);
    const zone = (spot.roster[0]?.zone ?? "grassland") as string;
    const animals = g0.members.map((m) => rowOf({id: m.animal_id, slug: m.model_slug ?? spot!.roster.find((r) => r.id === m.animal_id)?.model_slug ?? "red-fox", role: "cast", steered: false, poses: [], nearest: 0} as unknown as ReplayDrawn, spot!.roster, zone));
    const points = g0.members.flatMap((m) => [m.from, m.slot].filter((p): p is [number, number] => Array.isArray(p)).map(([x, z]) => ({x, z}))).concat([{x: meet.x, z: meet.z}]);
    const square = arkPatchAround(points, PATCH_MARGIN.least);
    const view = arkPatchAround(points, 40);
    const patch: ArkReplayPatch | null = square && view ? {square, view, places: g0.members.map((m) => ({id: m.animal_id, x: m.slot?.[0] ?? meet.x, z: m.slot?.[1] ?? meet.z, yaw: 0}))} : null;
    const mounted = mountScene(Ark, animals, spot.world, serverNow(), null, "", patch);
    const {handle} = mounted;
    const heightAt = (x: number, z: number) => (typeof handle.heightAt === "function" ? handle.heightAt(x, z) : 0);
    kit.pinArkClock(serverNow() / 1000);

    // Where each one is at a moment (the server's clock): from its start, straight to its place, still while they talk, home after.
    const poseOf = (m: SpotMember, t: number) => {
        const g = spot!.gathering;
        const r = 1.2 + 0.35 * g.members.length;
        const slot = m.slot ? {x: m.slot[0], z: m.slot[1]} : {x: meet.x + Math.sin(m.angle ?? 0) * r, z: meet.z + Math.cos(m.angle ?? 0) * r};
        const from = m.from ? {x: m.from[0], z: m.from[1]} : slot;
        const start = g.created_at + SPOT_LAG_MS;
        const arrive = m.arrived_at ?? g.all_there_at ?? start + (m.walk_s ?? 60) * 1000;
        const walk = Math.max(1_000, arrive - start);
        const face = Math.atan2(meet.x - slot.x, meet.z - slot.z);
        const lerp = (a: {x: number; z: number}, b: {x: number; z: number}, u: number) => ({x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u});
        const d = Math.hypot(slot.x - from.x, slot.z - from.z);
        let at = from, yaw = Math.atan2(slot.x - from.x, slot.z - from.z), speed = 0;
        if (t >= start && t < arrive) {
            at = lerp(from, slot, (t - start) / walk);
            speed = d / (walk / 1000);
        } else if (t >= arrive && (g.circle_to === null || t < g.circle_to)) {
            at = slot;
            yaw = face;
        } else if (g.circle_to !== null && t >= g.circle_to && t < g.circle_to + walk) {
            at = lerp(slot, from, (t - g.circle_to) / walk);
            yaw = Math.atan2(from.x - slot.x, from.z - slot.z);
            speed = d / (walk / 1000);
        } else if (g.circle_to !== null && t >= g.circle_to + walk) at = from;
        if (m.missing && t >= arrive) at = from;
        const moving = speed > 0.05;
        return {t, x: at.x, y: heightAt(at.x, at.z), z: at.z, yaw, pitch: 0, roll: 0, speed, mode: "ground", clip: moving ? (speed > 2.5 ? "run" : "walk") : "idle", phase: 0, flags: 0, extrapolated: false, stale: false};
    };

    // The clock: live (the server's now) while it is on; afterwards a recording from its start.
    const live = () => g0.status === "walking" || g0.status === "talking";
    let replayFrom: number | null = live() ? null : Date.now();
    const clockNow = () => (replayFrom === null ? serverNow() : spot!.gathering.created_at + (Date.now() - replayFrom));
    for (const m of g0.members) {
        const a = kit.abilitiesOf(m.model_slug ?? "");
        const puppet: ArkPuppet = {
            id: m.animal_id,
            live: true,
            at: () => kit.remoteAt(poseOf(m, clockNow()) as never, {x: 0, z: 0}, Boolean(a.clings), heightAt, null),
            clips: () => null
        };
        void ((handle as {mounted?: () => Promise<void>}).mounted?.() ?? Promise.resolve()).then(() => handle.setRemotePuppet?.(m.animal_id, puppet));
    }
    // A fixed view of the ring, clear of hills and trunks.
    const focus = {x: meet.x, y: heightAt(meet.x, meet.z) + 0.5, z: meet.z};
    const big = Math.max(0.5, ...g0.members.map((m) => kit.abilitiesOf(m.model_slug ?? "").D || 0.5));
    const distance = Math.min(Math.max(big * 6 + 4, 7), 40);
    let azimuth = 0.9, polar = 1.0;
    const setView = () => {
        try {
            const v = handle.clearView?.(focus, distance, polar, azimuth, [focus]) as {polar: number; azimuth: number} | undefined;
            if (v && Number.isFinite(v.polar)) ({polar, azimuth} = v);
        } catch {
            // (As it is.)
        }
        handle.setView({target: {...focus, y: heightAt(meet.x, meet.z) + 0.5}, distance, polar, azimuth});
    };

    // Bubbles and voices on the clock.
    let shownLine = -1;
    let audio: HTMLAudioElement | null = null;
    const key = `gathering:${id}`;
    const lineAt = (t: number) => {
        const g = spot!.gathering;
        if (g.circle_from === null) return null;
        const into = t - g.circle_from;
        for (let i = g.lines.length - 1; i >= 0; i--) {
            const l = g.lines[i];
            if (into < l.at_ms) continue;
            const length = l.ms ?? Math.max(1200, l.text.split(/\s+/).length * 380);
            return into - l.at_ms <= length ? {l, i, into: into - l.at_ms} : null;
        }
        return null;
    };
    void mounted.ready.then(() => {
        document.documentElement.dataset.mode = "3d";
        setView();
        tell({type: "replay:ready", mode: "3d", live: replayFrom === null, gathering: id});
    });
    const frame = () => {
        requestAnimationFrame(frame);
        const t = clockNow();
        kit.pinArkClock(t / 1000);
        const at = lineAt(t);
        if (!at && shownLine >= 0) {
            handle.endSpeechLines?.(key);
            shownLine = -1;
            audio?.pause();
        }
        if (at) {
            const colour = Math.max(0, spot!.gathering.members.findIndex((m) => m.animal_id === at.l.animal_id));
            const words = at.l.words ?? [];
            let word = -1;
            for (let i = 0; i < words.length; i++) if (at.into / 1000 >= words[i].start) word = i;
            handle.speechLine?.({key, speakerId: at.l.animal_id, text: words.length ? words.map((x) => x.text).join(" ") : at.l.text, colour, ...(words.length ? {word} : {})});
            if (shownLine !== at.i) {
                shownLine = at.i;
                audio?.pause();
                audio = at.l.audio_url ? new Audio(at.l.audio_url) : null;
                if (audio) {
                    try {
                        if (at.into > 300) audio.currentTime = at.into / 1000;
                    } catch {
                        // (From the top.)
                    }
                    void audio.play().catch(() => undefined);
                }
            }
        }
        const g = spot!.gathering;
        const end = g.circle_to !== null ? g.circle_to + 4_000 : null;
        if (replayFrom !== null && end !== null && t > end) {
            replayFrom = null;
            tell({type: "replay:ended"});
            replayFrom = Date.now() + 2_000;
        }
    };
    requestAnimationFrame(frame);
    // Live: the timeline again until it has ended (each read brings the lines whose moment has come).
    if (replayFrom === null) {
        const timer = setInterval(async () => {
            const next = await readSpot(id, bearer);
            if (!next) return;
            spot = next;
            if (typeof next.gathering.now === "number") skew = next.gathering.now - Date.now();
            if (!(next.gathering.status === "walking" || next.gathering.status === "talking")) {
                clearInterval(timer);
                tell({type: "replay:ended", live: true});
            }
        }, SPOT_POLL_MS);
    }
    listeners.push((m) => {
        if (m.type === "replay:play" && replayFrom === null && !live()) replayFrom = Date.now();
    });
}

main().catch((error) => fail("unavailable", String((error as Error)?.message ?? error)));
