/**
 * Order replays, lane R2: the replay page's script (`public/ark/replay.html` → `ark-replay.js`, built beside the scene by
 * scripts/build-ark-bundle.mjs). It plays one recorded order session (lane R1's file) on the real scene, drawn exactly as
 * a viewer watching then drew it, and nothing else:
 *
 * 1. The answer: `/api/ark/order-replay?token=` (a shared replay, anyone) or `?order=` (the owner's: the web's session
 *    cookie, or the app's token handed in with `replay:auth`), or the whole answer handed in by the host (`replay:load`).
 * 2. The file's SHA-256 is checked against the row's before anything plays (a mismatch: `replay:failed` `bad_hash`).
 * 3. The words replay (the beats as a caption list) is ready at once; it is all a town replay shows for now, and what
 *    plays when there is no WebGL or the scene's code has not come in 10 s. Never a blank box.
 * 4. The scene (`ark-scene.js`, the same cached file as the Ark panel) is mounted with ONLY the replay's drawn animals (the
 *    subject and at most four of its recorded cast), on the wild island it happened on, its clock pinned to the order's
 *    start; each drawn animal is a puppet on its recorded poses, the subject's order beats drawn as a live page draws them.
 * 5. The player: a follow camera on the subject (reduced motion: one fixed wide shot), play / pause, ±5 s, 1× / 2×, the
 *    timeline's markers (warning, escape, catch: real beats and events only), small labels (icon + word), captions.
 *
 * To the host (iOS `webkit.messageHandlers.ark`, Android `AndroidArk.postMessage`, or the parent frame): `replay:ready`,
 * `replay:ended`, `replay:failed`, and `replay:state` / `replay:poster` (CONTRACT-CARDS.md "Replay player").
 */

import {readOrderReplayAnswer, type OrderReplayAnswer, type ReplayRosterRow} from "@/ark-scene/replay-order/answer";
import type {ArkReplayKit} from "@/ark-scene/replay-order/kit";
import {setReplayKit} from "@/ark-scene/replay-order/recorder-kit";
import {beatAt, clockText, drawnPoseAt, fileMsAt, labelsOf, planOrderReplay, type DecodedOrderReplay, type OrderReplayPlan, type ReplayDrawn, type ReplayLabel} from "@/ark-scene/replay-order/plan";
import {fillWords, orderReplayWords, type OrderReplayWords} from "@/ark-scene/replay-order/words";
import type {OrderWire} from "@/ark-control/order-wire";
import type {ArkAnimal, ArkCameraView, ArkPuppet, ArkSceneHandle, ArkSnapshot} from "@/ark-scene/types";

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
function receive(m: unknown): void {
    if (!m || typeof m !== "object") return;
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
    return fillWords(line, {act: (a ?? act).replace(/[._]/g, " ")});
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

async function main(): Promise<void> {
    document.documentElement.dataset.mode = "loading";
    const answer = readOrderReplayAnswer(await readAnswer().catch(() => ({ok: false, code: "unavailable"})));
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
    const town = raw.island !== "wild";
    if (town || !webglOk() || params.get("view") === "text") {
        showText(textPlan, words, null);
        tell({type: "replay:ready", mode: "text", duration: textPlan.duration, markers: textPlan.markers});
        return;
    }
    // The world it happened in, chosen before the scene's code runs (`world.ts` reads it as it loads).
    if (answer.world.wild !== "v1") w.__ARK_WORLD__ = answer.world.wild;
    w.__arkNoHamlet = true;
    let textShown = false;
    const textTimer = setTimeout(() => {
        textShown = true;
        showText(textPlan, words, null);
        tell({type: "replay:ready", mode: "text", duration: textPlan.duration, markers: textPlan.markers, late: true});
    }, SCENE_WAIT_MS);
    let Ark: ArkGlobal;
    let kit: ArkReplayKit;
    try {
        Ark = await loadScene();
        kit = await Ark.replayKit();
        setReplayKit(kit);
    } catch (error) {
        clearTimeout(textTimer);
        if (!textShown) showText(textPlan, words, null);
        tell({type: "replay:ready", mode: "text", duration: textPlan.duration, markers: textPlan.markers});
        return;
    }
    // The scene's own reader: the same file decoded and checked again (lane R1's `readReplayFile`).
    const read = await kit.readReplayFile(checked.bytes, replay.sha256);
    if (!read.ok) {
        clearTimeout(textTimer);
        return fail(read.code);
    }
    const plan = planOrderReplay(read.replay as DecodedOrderReplay, {events: answer.events});
    play3d(Ark, kit, plan, answer, words, () => {
        clearTimeout(textTimer);
        if (textShown) {
            const box = $("rp-text");
            if (box) box.hidden = true;
        }
    });
}

function play3d(Ark: ArkGlobal, kit: ArkReplayKit, plan: OrderReplayPlan, answer: OrderReplayAnswer, words: OrderReplayWords, onFirstFrame: () => void): void {
    const el = $("ark")!;
    const subject = plan.subject;
    const subjectRow = answer.roster.find((r) => r.id === subject.id);
    const animals = plan.drawn.map((d) => rowOf(d, answer.roster, subjectRow?.zone ?? "grassland"));
    const snapshot: ArkSnapshot = {
        voyage: {slug: answer.world.voyage.slug, name: answer.world.voyage.name, started_at: answer.world.started_at},
        counts: {animals: animals.length, species: new Set(animals.map((a) => a.species_profile_id)).size, founders: 0},
        zones: [],
        animals,
        as_of: new Date(plan.t0).toISOString(),
        ark_day: plan.env?.ark_day ?? null
    };
    const clock: Clock = {play: 0, at: performance.now(), speed: 1, paused: reduced || params.get("autoplay") === "0"};
    const now = (): number => {
        if (clock.paused) return clock.play;
        return Math.min(plan.duration, clock.play + (performance.now() - clock.at) * clock.speed);
    };
    const pin = () => kit.pinArkClock((plan.t0 + fileMsAt(plan, now())) / 1000);
    pin();
    const handle = Ark.mountArchipelago(el, {
        snapshot,
        modelBase: params.get("models") || MODELS,
        iconUrl: (slug: string) => ICONS + encodeURIComponent(slug) + ".webp",
        recording: true,
        watchIdle: false,
        reducedMotion: reduced,
        canvasLabel: fillWords(words.whatHappened, {}),
        workers: {scenery: `./ark-prebuild-worker.js${w.ARK_CODE_V ?? ""}`, places: `./ark-prebuild-places-worker.js${w.ARK_CODE_V ?? ""}`, town: `./ark-town-worker.js${w.ARK_CODE_V ?? ""}`},
        onReady: () => ready()
    });
    const env = plan.env?.weather;
    if (env) handle.setEnvironment?.({cloud: env.cloud, rain: env.rain, wind: env.wind, fog: env.fog, storm: env.storm});

    // The puppets: each drawn animal on its own recorded poses; the subject's beats as a live page draws them.
    const heightAt = (x: number, z: number) => (typeof handle.heightAt === "function" ? handle.heightAt(x, z) : 0);
    const wireAt = (play: number): OrderWire | null => {
        const b = beatAt(plan, play);
        return b ? {id: plan.order, kind: plan.kind, act: plan.act, beat: b.beat, at: plan.t0 + b.at, ...(b.s !== undefined ? {s: b.s} : {}), ...(b.n !== undefined ? {n: b.n} : {}), ...(b.a !== undefined ? {a: b.a} : {})} : null;
    };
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
                if (d.role !== "subject") return placed;
                const wire = wireAt(play);
                return wire ? kit.withOrderLean(placed, kit.orderDrawn(wire, d.slug, plan.t0 + fileMsAt(plan, play)).lean, length) : placed;
            },
            clips: () => {
                const play = now();
                if (d.role === "subject") {
                    const wire = wireAt(play);
                    const ordered = wire ? kit.orderDrawn(wire, d.slug, plan.t0 + fileMsAt(plan, play)).clips : null;
                    if (ordered) return ordered;
                }
                const p = drawnPoseAt(plan, d, play);
                return p && ACT_CLIPS.has(p.clip) ? [p.clip] : null;
            }
        };
        handle.setRemotePuppet?.(d.id, puppet);
    }

    // The player's parts.
    const labels = labelsOf(plan, {labels: answer.labels, eats: kit.eats, mine: answer.mine});
    const ui = buildPlayer(plan, words, labels, animals);
    const subjectLength = Math.max(kit.abilitiesOf(subject.slug).D, 0.3);

    // The camera: follows the subject (reduced motion: one wide shot of its whole path, set once).
    const start = subject.poses[0];
    let az = start ? start.yaw + 0.9 : 0;
    const distance = Math.min(Math.max(subjectLength * 5.5 + 2.5, 4.5), 40);
    const wide = (): ArkCameraView => {
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (const p of subject.poses) {
            minX = Math.min(minX, p.x);
            maxX = Math.max(maxX, p.x);
            minZ = Math.min(minZ, p.z);
            maxZ = Math.max(maxZ, p.z);
        }
        const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
        const span = Math.max(maxX - minX, maxZ - minZ, 0);
        return {target: {x: cx, y: heightAt(cx, cz) + subjectLength * 0.4, z: cz}, distance: Math.max(distance, span * 1.3 + distance * 0.6), polar: 1.0, azimuth: az};
    };
    let target: {x: number; y: number; z: number} | null = null;
    let lastFrame = performance.now();
    const follow = () => {
        if (reduced) {
            handle.setView(wide());
            return;
        }
        const loc = handle.locate(subject.id);
        const p = drawnPoseAt(plan, subject, now());
        if (!loc && !p) return;
        const x = loc?.x ?? p!.x, z = loc?.z ?? p!.z;
        const y = loc ? loc.y : heightAt(x, z) + subjectLength * 0.4;
        const t = performance.now();
        const dt = Math.min(0.1, (t - lastFrame) / 1000);
        lastFrame = t;
        // (The target eases in a fraction of a second; the bearing turns slowly toward the side the subject walks on.)
        const k = target ? 1 - Math.exp(-dt * 6) : 1;
        target = target ? {x: target.x + (x - target.x) * k, y: target.y + (y - target.y) * k, z: target.z + (z - target.z) * k} : {x, y, z};
        if (p && p.speed > 0.6) {
            const want = p.yaw + 0.9;
            const d = Math.atan2(Math.sin(want - az), Math.cos(want - az));
            az += d * (1 - Math.exp(-dt * 0.35));
        }
        handle.setView({target, distance, polar: 1.13, azimuth: az});
    };
    handle.setView(reduced ? wide() : {target: start ? {x: start.x, y: heightAt(start.x, start.z) + subjectLength * 0.4, z: start.z} : {x: 0, y: 0, z: 0}, distance, polar: 1.13, azimuth: az});

    let shown = false;
    let endedTold = false;
    function ready() {
        const done = () => {
            if (shown) return;
            shown = true;
            performance.mark("ark:load:frame");
            document.documentElement.dataset.mode = "3d";
            onFirstFrame();
            clock.at = performance.now();
            pin();
            tell({type: "replay:ready", mode: "3d", duration: plan.duration, markers: plan.markers, refusal: plan.refusal});
            if (params.get("poster") === "1") setTimeout(poster, 400);
        };
        let frames = 0;
        const wait = () => {
            const drawn = (handle as {runtime?: () => {drawn: number}}).runtime?.().drawn ?? 0;
            if (drawn >= 2 || ++frames > 120) done();
            else requestAnimationFrame(wait);
        };
        requestAnimationFrame(wait);
    }
    function poster() {
        try {
            const shot = (handle as {photo?: () => {capture: (o: {aspect: number | null; scale: number}) => HTMLCanvasElement} | undefined}).photo?.()?.capture({aspect: 0.8, scale: 1});
            if (!shot) return;
            const small = document.createElement("canvas");
            small.width = 480;
            small.height = Math.round((480 * shot.height) / shot.width);
            small.getContext("2d")?.drawImage(shot, 0, 0, small.width, small.height);
            tell({type: "replay:poster", at: now(), image: small.toDataURL("image/jpeg", 0.78)});
        } catch {
            // (No poster: the card keeps its still or the species' art.)
        }
    }

    // The frame: camera, labels, captions, the timeline; the end.
    const tick = () => {
        requestAnimationFrame(tick);
        if (!shown) return;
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
    ui.bind({
        toggle: () => setPaused(!clock.paused),
        seek,
        skip: (by) => seek(now() + by),
        speed: () => {
            clock.play = now();
            clock.at = performance.now();
            clock.speed = clock.speed === 1 ? 2 : 1;
            return clock.speed;
        }
    });
    listeners.push((m) => {
        if (m.type === "replay:play") setPaused(false);
        else if (m.type === "replay:pause") setPaused(true);
        else if (m.type === "replay:seek" && typeof m.ms === "number") seek(m.ms);
        else if (m.type === "replay:visible") {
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
        expected: (id: string, play: number) => {
            const d = plan.drawn.find((x) => x.id === id);
            return d ? drawnPoseAt(plan, d, play) : null;
        },
        handle
    };
}

/** The player's chrome (built in the page, drawn over the scene): controls, timeline with markers, labels, captions. */
function buildPlayer(plan: OrderReplayPlan, words: OrderReplayWords, labels: Map<string, ReplayLabel>, animals: ArkAnimal[]) {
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
    const back = btn("b back", words.back5, "◀◀ 5s");
    const toggle = btn("b toggle", words.play, "▶");
    const fwd = btn("b fwd", words.forward5, "5s ▶▶");
    const time = document.createElement("span");
    time.className = "time";
    const speed = btn("b speed", fillWords(words.speed, {speed: "1×"}), "1×");
    const cc = btn("b cc", captions ? words.captionsOn : words.captionsOff, "CC");
    cc.setAttribute("aria-pressed", String(captions));
    const row = document.createElement("div");
    row.className = "row";
    row.append(back, toggle, fwd, time, speed, cc);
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
            const line = captions && b ? beatLine(words, b.beat, plan.act, b.a) : "";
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
            for (const [id, tag] of tags) {
                const loc = handle.locate(id);
                if (!loc || !handle.screenOf) {
                    tag.hidden = true;
                    continue;
                }
                handle.screenOf(loc.x, loc.y + Math.max(loc.height, 0.2) * 0.75, loc.z, at);
                const inView = at.front && at.x > 4 && at.y > 4 && at.x < (view?.width ?? innerWidth) - 4 && at.y < (view?.height ?? innerHeight) - 60;
                tag.hidden = !inView;
                if (inView) tag.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px) translate(-50%, -120%)`;
            }
        },
        bind(on: {toggle: () => void; seek: (ms: number) => void; skip: (by: number) => void; speed: () => number}) {
            toggle.addEventListener("click", on.toggle);
            back.addEventListener("click", () => on.skip(-5000));
            fwd.addEventListener("click", () => on.skip(5000));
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

main().catch((error) => fail("unavailable", String((error as Error)?.message ?? error)));
