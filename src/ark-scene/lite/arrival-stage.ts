/**
 * Lane ARRIVAL-SCENE, Ark Lite: the small stage at the top of Lite on which a person's new animal comes in, once
 * (`arrival-plan.ts` says how it moves). Its own model and movement, on the plain ground or in the water of its real home,
 * and nobody else: Lite has no world, so none is pretended.
 *
 * It never holds Lite up: the page is there first. The animal comes in only once everything it is drawn with is in and drawn
 * once. Until then (a slow phone, a slow line) its sky and ground are there with its icon, softly breathing: nothing is said
 * to have started. Not in soon enough: it closes again, and Lite is as it was. The person already reading further down: it
 * never opens. It draws only while it is on the screen.
 */

import {AmbientLight, BufferAttribute, CanvasTexture, CircleGeometry, Color, DataUtils, DirectionalLight, Fog, HemisphereLight, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PCFSoftShadowMap, PerspectiveCamera, Scene, ShadowMaterial, Skeleton, Bone, SkinnedMesh, DetachedBindMode, SRGBColorSpace, Texture, LinearFilter, Vector3, WebGLRenderer, type BufferGeometry} from "three";
import {GLTFLoader} from "three/examples/jsm/loaders/GLTFLoader.js";
import {MeshoptDecoder} from "three/examples/jsm/libs/meshopt_decoder.module.js";
import {aquatic, awakeAt, floats} from "@/ark-scene/behaviour-schedule";
import {behaviourProfile, type ArkBehaviourProfile} from "@/ark-scene/behaviour-profile";
import {liteArrival, liteMeeting, liteStanding, stageRows, type LiteArrival, type StageClips} from "@/ark-scene/lite/arrival-plan";
import {MEET_PICTURE_WAIT, meetCrop, meetPicture, within} from "@/ark-scene/lite/meet-look";
import type {LiteActNow} from "@/ark-scene/lite/order-watch";
import {wearOwnCoat} from "@/ark-scene/lite/own-coat";
import {locoStyle} from "@/ark-scene/locomotion/styles";
import {newSwimMemory, softBody, SWIM, swimBend, swimCycles, swimGain} from "@/ark-scene/locomotion/swim";
import {plainGeometry} from "@/ark-scene/models";
import {WATER, ZONE_PALETTES} from "@/ark-scene/palettes";
import {recipeClip, RIG_CAPS, rigFlies, RigLibrary, type RigModel} from "@/ark-scene/rig-player";
import {rigBasesFrom} from "@/ark-scene/rig-clips";
import {islandHours} from "@/lib/ark-clock";
import {arkNowMs} from "@/ark-scene/shared-clock";
import {displayLength} from "@/ark-scene/sizes";
import {arkSleepOf, newcomerAwake, newcomerHoursOf} from "@/ark-scene/sleep-hours";
import {topCover} from "@/ark-scene/top-cover";
import type {ArkAnimal, ArkZone} from "@/ark-scene/types";

export type LiteStageState = "started" | "none";
export type LiteStageOptions = {
    animal: ArkAnimal;
    /** What its label says: the person's name for it, else its kind. */
    name: string;
    /** Its icon, shown while its model is still coming; null: only the sky and the ground. */
    icon?: string | null;
    modelBase: string;
    reducedMotion: boolean;
    /** Lite is really on the screen (the host shows it, the page is not hidden). */
    visible: () => boolean;
    /** How much of the page's foot the app's panel covers (px, `ark:inset`). */
    covered?: () => number;
    /** The person has moved on (scrolled down, opened something): it is not opened over that. */
    busy: () => boolean;
    /** Opens the stage at the top of Lite (it is drawn already). */
    open: (stage: HTMLElement) => void;
    told: (state: LiteStageState) => void;
    /** First Story stage 1: the stage for an order (no way in: it stands there, and does what this says now). */
    act?: () => LiteActNow | null;
    /**
     * FIRST-MINUTES (the owner, 2026-12-23): the first meeting with a person's animal, over the whole screen: the camera low,
     * at its eyes, it comes toward us and stops looking our way, a picture of its own part of the Ark (`place`, taken in the
     * 3D Ark with nobody in it) behind it. No name, no box: the app says the words over it. The app lifts its photo off it, so
     * all of it is one opaque picture, drawn with the animal: never the animal alone, over whatever the page has beneath.
     */
    meet?: {place: string | null; picture?: Promise<HTMLImageElement | null>; horizon?: number; heading?: number; tryMs?: number};
    /** It can never be shown here (no model, a kind that stands still): nothing to try again. `told("none")` follows. */
    refused?: () => void;
    /** Where it is on screen while it is up (`top`, `bottom`, the animal's `feet`); null: gone. */
    placed?: (at: {top: number; bottom: number; feet: number} | null) => void;
    /** A new order's act is drawn for the first time. */
    acting?: (order: string) => void;
};
/** Takes the stage down. `obey`: the animal that is up already takes orders from now on, where it stands (a first meeting's). */
export type LiteStageEnd = (() => void) & {obey: (act: () => LiteActNow | null, acting?: (order: string) => void) => void};

/** The longest Lite waits for its model, still on its way or being made ready, once it is on the screen (s). None, or failed: not at all. */
export const LITE_STAGE_WAIT = 12;
/** On the screen this long without it (s): the quiet stage meanwhile. Sooner in than that: it just comes in. */
export const LITE_STAGE_CALM = 0.5;
/** It is open for real, and the host may be told so, once this much of it is on the screen (px); not within this long (s): it never was. */
export const LITE_STAGE_SEEN = 40;
const LITE_STAGE_OPENS = 2;
/** A first meeting on the screen this long (s) without being all there is tried again. */
const MEET_WHOLE_WAIT = 6;
/**
 * The stage's picture: `clear` px of it below what the app draws over the page's top (`top`, the safe area and its bar), which
 * its sky runs on under. From the window's own height: `vh` is 0 in some of Android's web views. Never 0 itself.
 */
export function liteStageHeight(view: number, top: number, covered: number): {top: number; clear: number} {
    const tall = view > 0 ? view : 640;
    const above = Math.min(Math.max(top, 0), tall * 0.3);
    const free = tall - Math.max(covered, 0) - above;
    return {top: Math.round(above), clear: Math.round(Math.max(Math.min(300, tall * 0.52, free), 150))};
}
/**
 * How long it goes on breathing there (s): then it holds still. (Longer than anybody looks at one animal: at 90 s it froze while
 * people were still reading its card. A hidden page draws nothing anyway.)
 */
const LITE_STAGE_ALIVE = 600;

const WATER_OF: Partial<Record<ArkZone, string>> = {coral_reef: WATER.reef, open_ocean: WATER.open, seashore: WATER.shallow, river_lake: WATER.lake, wetland: WATER.lake};

/** Drawn in the water: what lives under it. A duck, a goose, a swan floats on it and walks on its shore, so it stands on the ground. */
export const underWater = (profile: ArkBehaviourProfile): boolean => aquatic(profile) && !floats(profile);

type Body = {mesh: Mesh; rig: RigModel | null; pose: (plan: LiteArrival, t: number, dt: number) => void; height: number; dispose: () => void};

async function nearModel(url: string, signal: AbortSignal): Promise<{geometry: BufferGeometry; map: Texture | null}> {
    const response = await fetch(url, {signal});
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const gltf = await loader.parseAsync(await response.arrayBuffer(), "");
    gltf.scene.updateMatrixWorld(true);
    let found: Mesh | null = null;
    gltf.scene.traverse((object) => {
        if (!found && (object as Mesh).isMesh) found = object as Mesh;
    });
    const mesh = found as Mesh | null;
    if (!mesh) throw new Error("no mesh");
    const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as MeshStandardMaterial;
    return {geometry: plainGeometry(mesh.geometry, mesh.matrixWorld), map: material.map ?? null};
}

/** Its rig in, or null when it has none (or it did not come). */
function rigOf(slug: string, rigs: RigLibrary, isOver?: () => boolean): Promise<RigModel | null> {
    return rigs.ready().then(() => {
        if (!rigs.available(slug)) return null;
        return new Promise<RigModel | null>((resolve) => {
            rigs.onLoad = (loaded) => {
                if (loaded === slug) resolve(rigs.get(slug) ?? null);
            };
            rigs.request(slug, true);
            const waiting = setInterval(() => {
                // (Only failed to arrive: asked for again, or nobody would. Already on its way: nothing.)
                rigs.request(slug, true);
                if (rigs.get(slug) || !rigs.available(slug) || isOver?.()) {
                    clearInterval(waiting);
                    resolve(rigs.get(slug) ?? null);
                }
            }, 250);
            // (A first meeting is waited for as long as it is wanted.)
            if (!isOver) setTimeout(() => clearInterval(waiting), 60_000);
        });
    });
}

/** Posed from its rig's own baked clips: the bones' matrices for this moment, blended, given to three's own skinning. */
function rigged(rig: RigModel, material: MeshStandardMaterial): Body {
    const geometry = rig.geometry;
    geometry.setAttribute("skinIndex", geometry.getAttribute("arkJoints"));
    geometry.setAttribute("skinWeight", geometry.getAttribute("arkWeights"));
    const skeleton = new Skeleton(Array.from({length: rig.bones}, () => new Bone()), Array.from({length: rig.bones}, () => new Matrix4()));
    const mesh = new SkinnedMesh(geometry, material);
    // (In its own space, not the world's.)
    mesh.bindMode = DetachedBindMode;
    mesh.bind(skeleton, new Matrix4());
    mesh.frustumCulled = false;
    const sum = new Float32Array(rig.bones * 12);
    // (Its matrices are the clips' own, set below: three's bones are never moved.)
    skeleton.update = () => {
        const out = skeleton.boneMatrices as Float32Array;
        for (let b = 0; b < rig.bones; b++) {
            for (let row = 0; row < 3; row++) for (let col = 0; col < 4; col++) out[b * 16 + col * 4 + row] = sum[b * 12 + row * 4 + col];
            out[b * 16 + 3] = out[b * 16 + 7] = out[b * 16 + 11] = 0;
            out[b * 16 + 15] = 1;
        }
        if (skeleton.boneTexture) skeleton.boneTexture.needsUpdate = true;
    };
    const half = rig.bones * 12;
    const box = geometry.boundingBox!;
    return {
        mesh,
        rig,
        height: box.max.y - box.min.y,
        pose: (plan, t) => {
            const plays = plan.pose(t).plays.filter((play) => rig.clips[play.name] && play.weight > 0);
            const total = plays.reduce((all, play) => all + play.weight, 0) || 1;
            sum.fill(0);
            for (const play of plays) {
                const [a, b, share] = stageRows(rig.clips[play.name], play.phase);
                const w = play.weight / total;
                for (let i = 0; i < half; i++) sum[i] += w * ((1 - share) * DataUtils.fromHalfFloat(rig.data[a * half + i]) + share * DataUtils.fromHalfFloat(rig.data[b * half + i]));
            }
        },
        dispose: () => skeleton.dispose()
    };
}

/** A swimmer with no rig: its body bent by its kind's own swimming (`locomotion/swim.ts`), as the 3D Ark's shader does. */
function swimmer(slug: string, metres: number, geometry: BufferGeometry, material: MeshStandardMaterial): Body {
    const {swim, swimShape} = locoStyle(slug, "fish");
    const style = swim!;
    const box = geometry.boundingBox!;
    const rest = (geometry.getAttribute("position").array as Float32Array).slice();
    const position = geometry.getAttribute("position") as BufferAttribute;
    const params = SWIM[style];
    const size = {rear: box.min.z, mid: (box.min.z + box.max.z) / 2, bottom: box.min.y, top: box.max.y, span: Math.max(box.max.x, -box.min.x)};
    const long = Math.max(box.max.z - box.min.z, 0.001);
    const straight = Math.min(Math.max((0.4 - (box.max.x - box.min.x)) / 0.2, 0.35), 1);
    const memory = newSwimMemory();
    let before = 0;
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    return {
        mesh,
        rig: null,
        height: box.max.y - box.min.y,
        pose: (plan, t, dt) => {
            const at = plan.pose(t);
            swimCycles(memory, style, Math.max(at.come - before, 0) * metres, dt, metres);
            before = at.come;
            const gain = swimGain(at.pace, style, metres);
            const out = position.array as Float32Array;
            for (let i = 0; i < rest.length; i += 3) {
                const [x, y, z] = [rest[i], rest[i + 1], rest[i + 2]];
                if (params.body) {
                    [out[i], out[i + 1], out[i + 2]] = softBody(style, [x, y, z], memory.cycles * 2 * Math.PI, size, gain, swimShape);
                    continue;
                }
                const s = Math.min(Math.max((box.max.z - z) / long, 0), 1);
                out[i] = x;
                out[i + 1] = y;
                if (params.fin) {
                    const reach = Math.min(Math.max((Math.abs(x) - size.span * 0.2) / (size.span * 0.8), 0), 1);
                    const flaps = params.fin === "flap";
                    out[i + 1] += params.tip * gain * size.span * reach ** (flaps ? 1.5 : 2) * Math.sin(2 * Math.PI * (memory.cycles - s * params.waves) - (flaps ? reach * 0.6 : 0));
                } else out[i + (params.axis === "x" ? 0 : 1)] += swimBend(style, s, memory.cycles, gain) * straight * long;
            }
            position.needsUpdate = true;
        },
        dispose: () => undefined
    };
}

/** A snail or a slug: its body as it is, carried along by its foot. */
function asItIs(geometry: BufferGeometry, material: MeshStandardMaterial): Body {
    const box = geometry.boundingBox!;
    return {mesh: new Mesh(geometry, material), rig: null, height: box.max.y - box.min.y, pose: () => undefined, dispose: () => undefined};
}

/** The ground's two tones, softly mottled, fading out round its edge into the light behind it. */
function groundTexture(tones: readonly [string, string]): CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const g = canvas.getContext("2d")!;
    g.fillStyle = tones[0];
    g.fillRect(0, 0, 256, 256);
    let seed = 7;
    const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 2600; i++) {
        const r = 0.5 + next() * 2.2;
        g.globalAlpha = 0.1 + next() * 0.2;
        g.fillStyle = next() < 0.7 ? tones[1] : tones[0];
        g.beginPath();
        g.ellipse(next() * 256, next() * 256, r, r * (0.4 + next() * 0.6), next() * 3, 0, Math.PI * 2);
        g.fill();
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = "destination-in";
    const fade = g.createRadialGradient(128, 128, 30, 128, 128, 128);
    fade.addColorStop(0, "rgba(0,0,0,1)");
    fade.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = fade;
    g.fillRect(0, 0, 256, 256);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    return texture;
}

/** Where the places' pictures (`meetPlace`) have their horizon. */
const MEET_PLACE_HORIZON = 0.39;
/** Where the first meeting's low camera sees the horizon (of the part the app leaves clear): the animal stands up against the sky. */
const MEET_HORIZON = 0.6;
/** From the side, turned toward us only as far as its painted side holds: its face, never the seam down its front. */
const MEET_HEADING = -0.9;
/** A bird is as broad as it is long: a little less, or the seam shows down its breast. */
const MEET_HEADING_BIRD = -1.12;

const CSS = `
.arkl-stage.meet{position:fixed;inset:0;z-index:40;margin:0;height:0;transition:none}
.arkl-stage.meet.on{height:100%;margin:0}
.arkl-stage.meet canvas{opacity:1;transition:none}
.arkl-stage.meet .nm,.arkl-stage.meet .calm{display:none}
.arkl-stage{position:relative;overflow:hidden;height:0;margin:calc(-16px - env(safe-area-inset-top,0px) - var(--ark-inset-top,0px)) -16px 0;transition:height .4s cubic-bezier(.2,.8,.2,1),margin-bottom .4s}
.arkl-stage.on{height:var(--arkl-stage-h,300px);margin-bottom:18px}
.arkl-stage canvas{position:absolute;left:0;top:0;width:100%;display:block;opacity:0;transition:opacity .35s}
.arkl-stage.in canvas{opacity:1}
.arkl-stage .calm{position:absolute;left:50%;width:84px;height:84px;margin:-42px 0 0 -42px;transition:opacity .35s}
.arkl-stage.in .calm{opacity:0}
.arkl-stage .calm i{display:grid;place-items:center;width:100%;height:100%;border-radius:50%;background:rgba(255,255,255,.4);animation:arkl-calm 2.6s ease-in-out infinite}
.arkl-stage .calm img{width:60px;height:60px;object-fit:contain}
@keyframes arkl-calm{0%,100%{transform:scale(.93);opacity:.7}50%{transform:scale(1.03);opacity:1}}
.arkl-stage .nm{position:absolute;left:50%;transform:translate(-50%,4px);max-width:80%;padding:5px 12px;border-radius:999px;background:rgba(14,20,14,.78);color:#fffcf4;font-weight:700;font-size:15px;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;opacity:0;transition:opacity .3s,transform .3s}
.arkl-stage .nm.on{opacity:1;transform:translate(-50%,0)}
`;

/** Fetches it at once (told while the page is still hidden, it is ready when it is shown), and opens when it can be watched. Returns what ends it. */
export function mountLiteStage(options: LiteStageOptions): LiteStageEnd {
    /** What it is told to do now: the order stage's, or given to a meeting that is already up. */
    let act = options.act;
    let acting = options.acting;
    let wake: (() => void) | null = null;
    const {animal} = options;
    const slug = animal.model_slug;
    const profile = behaviourProfile(slug);
    const water = underWater(profile);
    /** A snail, a slug: no legs to move, so no rig is waited for. */
    const creeps = !water && Boolean(profile.creep);
    const abort = new AbortController();
    let disposed = false;
    let told = false;
    let undo: Array<() => void> = [];
    let shut: (() => void) | null = null;
    let compiling: Promise<unknown> = Promise.resolve();
    const stage = document.createElement("section");
    stage.className = "arkl-stage";
    const css = document.createElement("style");
    css.textContent = CSS;
    const canvas = document.createElement("canvas");
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", options.name);
    const label = document.createElement("div");
    label.className = "nm";
    label.textContent = options.name;
    stage.append(css, canvas, label);
    if (options.meet) stage.classList.add("meet");
    /** Its place, behind it, its horizon at the camera's own height; without it, the plain ground of its zone. (In water: its water.) */
    const placeIn: Promise<HTMLImageElement | null> = options.meet && !water ? options.meet.picture ?? meetPicture(options.meet.place) : Promise.resolve(null);
    const palette = ZONE_PALETTES[animal.zone as keyof typeof ZONE_PALETTES] ?? ZONE_PALETTES.farm_garden;
    const deep = new Color(WATER_OF[animal.zone] ?? WATER.shallow);
    const light = water ? `#${deep.clone().lerp(new Color("#bfeef0"), 0.45).getHexString()}` : palette.sky;
    const low = water ? `#${deep.clone().lerp(new Color(WATER.deep), 0.35).getHexString()}` : `#${new Color(palette.ground[0]).lerp(new Color(palette.sky), 0.25).getHexString()}`;
    let width = 0;
    let above = 0;
    let height = 0;
    let whole = 0;
    /** The stage's own size in the page as it is now; whether it changed. */
    const measure = (): boolean => {
        const was = [width, above, height].join();
        width = Math.max(Math.min(window.innerWidth || window.screen.width, 544), 240);
        const tallest = window.innerHeight || window.screen.height;
        if (options.meet) {
            above = 0;
            height = Math.round(Math.max(tallest - (options.covered?.() ?? 0), tallest * 0.45));
            whole = tallest;
        } else {
            ({top: above, clear: height} = liteStageHeight(tallest, topCover(), options.covered?.() ?? 0));
            whole = above + height;
        }
        return [width, above, height].join() !== was;
    };
    const spread = () => {
        stage.style.setProperty("--arkl-stage-h", `${whole}px`);
        canvas.style.height = `${whole}px`;
        stage.style.background = `linear-gradient(180deg,${skies().map(([tone, at]) => `${tone} ${Math.round(at)}px`).join(",")})`;
        if (calm) calm.style.top = `${Math.round(above + height * 0.5)}px`;
    };
    /** Its plain colours, from the top (px) down. */
    const skies = (): Array<[string, number]> =>
        water ? [[light, 0], [low, whole]] : [[`#${new Color(palette.sky).lerp(new Color("#ffffff"), 0.45).getHexString()}`, 0], [light, above + height * 0.42], [low, above + height * 0.6]];
    let there = false;
    const openStage = () => {
        if (there) return;
        there = true;
        options.open(stage);
        void stage.offsetHeight;
        stage.classList.add("on");
    };
    /** Its place, quiet, until it can come in. */
    let calm: HTMLElement | null = null;
    const showCalm = () => {
        if (!calm) {
            calm = document.createElement("div");
            calm.className = "calm";
            calm.setAttribute("aria-hidden", "true");
            if (options.icon) {
                const round = document.createElement("i");
                const img = document.createElement("img");
                img.alt = "";
                img.onerror = () => round.remove();
                // (Never an empty ring: there with its icon.)
                calm.style.opacity = "0";
                const ring = calm;
                img.onload = () => ring.style.removeProperty("opacity");
                img.src = options.icon;
                round.append(img);
                calm.append(round);
            }
            stage.append(calm);
            measure();
            spread();
            openStage();
        } else if (measure()) spread();
    };
    /** Closed again softly; at once, and the page kept where it is, for someone who has scrolled on. */
    shut = () => {
        options.placed?.(null);
        const scroll = stage.parentElement?.parentElement;
        const top = scroll?.scrollTop ?? 0;
        if (!there || !scroll || top <= 0) {
            stage.classList.remove("on");
            setTimeout(() => stage.remove(), there ? 450 : 0);
            return;
        }
        const tall = scroll.scrollHeight;
        stage.remove();
        scroll.scrollTop = Math.max(0, top - (tall - scroll.scrollHeight));
    };
    const tell = (state: LiteStageState) => {
        if (told) return;
        told = true;
        options.told(state);
    };
    const end = (() => {
        if (disposed) return;
        disposed = true;
        abort.abort();
        shut?.();
        // (Never let go of while its programs still compile: three asks after them until they are done.)
        const run = undo;
        undo = [];
        void compiling.then(() => run.forEach((one) => one()));
        tell("none");
    }) as LiteStageEnd;
    end.obey = (next, told) => {
        act = next;
        acting = told;
        wake?.();
    };
    /** Not to be had at all, however often it is asked for: said before `end`. */
    const refuse = () => {
        if (!disposed) options.refused?.();
        end();
    };
    if ((options.reducedMotion && !options.meet) || animal.placeholder || profile.move === "sessile") {
        refuse();
        return end;
    }
    // (Under orders it is up and on its feet whatever the hour says, as a steered one is in the 3D Ark: a calm standing
    // idle, the act, the idle again. A sleeping one is refused its order before this ever draws.)
    // Its own sleep counts too, as on its card and in the 3D Ark: a duck, active at any hour, stood there beside "Asleep".
    // (And in its first two hours aboard it is up, whatever the hour.)
    const awake = Boolean(options.act) || newcomerAwake(newcomerHoursOf(animal), arkNowMs() / 1000) || awakeAt(profile, animal.activity as never, islandHours(arkNowMs()), arkSleepOf(animal));
    const metres = Math.max(displayLength(animal), 0.02);
    const base = options.modelBase.replace(/\/+$/, "");
    const rigs = new RigLibrary(rigBasesFrom(options.modelBase), RIG_CAPS, 2, awake || options.meet ? "clips" : "lying");
    undo.push(() => rigs.dispose());
    // (Known to have a body and a way to move, so worth waiting for. Known to have none: nothing, at once.)
    let listed = false;
    let moves = water || creeps;
    /** Its model's version, from the list. */
    let version: string | null = null;
    void rigs.ready().then((index) => {
        if (disposed || moves) return;
        if (rigs.available(slug)) moves = true;
        // (No list at all: it did not come, which is not the same as not being on it.)
        else if (index) refuse();
        else end();
    }, () => undefined);
    const loaded = Promise.all([
        fetch(`${base}/manifest.json`, {signal: abort.signal})
            .then((response) => {
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                return response.json();
            })
            .then((manifest: {models?: Record<string, string>}) => {
                version = manifest.models?.[slug] ?? null;
                if (!version) {
                    refuse();
                    throw new Error("no model");
                }
                listed = true;
                return nearModel(`${base}/${encodeURIComponent(slug)}/${encodeURIComponent(version)}.near.glb`, abort.signal);
            }),
        rigOf(slug, rigs, options.meet ? () => disposed : undefined)
    ]);

    // Given up on once it has been on the screen this long without being ready, or the person has moved on.
    let ready: (() => void) | null = null;
    let shownAt: number | null = null;
    const watch = setInterval(() => {
        if (disposed) {
            clearInterval(watch);
            return;
        }
        if (told) return;
        if (!options.visible()) {
            shownAt = null;
            return;
        }
        shownAt ??= performance.now();
        if (options.busy() || (!options.meet && !ready && performance.now() - shownAt > LITE_STAGE_WAIT * 1000)) {
            end();
            return;
        }
        if (ready) {
            const go = ready;
            ready = null;
            clearInterval(watch);
            go();
        } else if (calm || (listed && moves && performance.now() - shownAt > LITE_STAGE_CALM * 1000)) showCalm();
    }, 100);
    undo.push(() => clearInterval(watch));

    // (A first meeting has no such limit to its wait, but each try at it has: the next may go better.)
    const stalled = options.meet?.tryMs ? setTimeout(() => end(), options.meet.tryMs) : undefined;
    undo.push(() => clearTimeout(stalled));

    loaded.then(
        ([near, rig]) => {
            if (disposed) {
                near.geometry.dispose();
                near.map?.dispose();
                return;
            }
            undo.push(() => near.geometry.dispose(), () => near.map?.dispose());
            // Made ready at once, hidden or not: its programs compile off the page's thread, and it is drawn once before it is shown.
            prepare(near, rig)
                .then((go) => {
                    clearTimeout(stalled);
                    if (go && !disposed) ready = go;
                    else end();
                })
                .catch((error) => {
                    console.warn("[ark] lite arrival", error instanceof Error ? error.message : error);
                    end();
                });
        },
        () => end()
    );

    /** Everything it draws, drawn once out of sight; what it returns opens it. Null: nothing of its own to show. */
    async function prepare(near: {geometry: BufferGeometry; map: Texture | null}, rig: RigModel | null): Promise<(() => void) | null> {
        const style = locoStyle(slug, water ? "fish" : null).swim ?? null;
        const placed0 = await within(placeIn, MEET_PICTURE_WAIT);
        const hasPlace = placed0 !== null;
        const material = new MeshStandardMaterial({map: near.map, roughness: 0.85, metalness: 0});
        undo.push(() => material.dispose());
        const useRig = rig && (!water || rig.clips.swim || rig.clips.paddle || !style) ? rig : null;
        const box = (useRig?.geometry ?? near.geometry).boundingBox!;
        const long = box.max.z - box.min.z;
        const tall = box.max.y - box.min.y;
        const wide = box.max.x - box.min.x;
        wearOwnCoat(material, slug, animal.coat, box, version);

        // The picture: across a phone, the animal a little over a third of the way over it, from the side and a little in front.
        const camera = new PerspectiveCamera(26, 1, 0.05, 60);
        const tanV = Math.tan((camera.fov * Math.PI) / 360);
        const flies = Boolean(useRig && rigFlies(useRig) && (profile.move === "fly" || profile.moves.includes("fly")));
        const heading = options.meet ? options.meet.heading ?? (flies ? MEET_HEADING_BIRD : MEET_HEADING) : -0.95; // from the left, a little toward the camera
        const across = Math.abs(Math.sin(heading)) * long + Math.abs(Math.cos(heading)) * wide;
        // (Sky over one that comes down out of it.)
        const middle = box.min.y + tall * (flies ? 1.05 : 0.5);
        let framed = "";
        let far = 0;
        let out = 0;
        /** Framed in the clear part as the page is now, the sky above it drawn too. */
        const frameUp = () => {
            const aspect = width / height;
            framed = [width, above, height].join();
            camera.aspect = aspect;
            if (above || whole !== height) camera.setViewOffset(width, height, 0, -above, width, whole);
            else camera.clearViewOffset();
            if (options.meet && !water) camera.setViewOffset(width, height, 0, height * (0.5 - MEET_HORIZON), width, whole);
            camera.updateProjectionMatrix();
            // (Under an order it is drawn closer: what it does has to read on a phone.)
            const [fill, up] = options.act ? [0.68, flies ? 0.46 : 0.64] : [0.5, flies ? 0.38 : 0.52];
            far = Math.max(across / (2 * tanV * aspect * fill), tall / (2 * tanV * up)) + long / 2;
            if (options.meet) {
                // Level and low, under its eyes, so it stands up before its place; large, clear of the edges.
                far = Math.max(across / (2 * tanV * aspect * (water ? 1 : 1.24)), tall / (2 * tanV * (flies ? 0.6 : 0.78))) + long / 2;
                const eyes = box.min.y + tall * (water ? 0.5 : 0.4);
                camera.position.set(0, eyes, far);
                camera.lookAt(0, eyes, 0);
                camera.updateMatrixWorld();
                out = (tanV * aspect * (far + long) + across * 0.6) / Math.abs(way.x);
                return;
            }
            camera.position.set(0, middle + far * (water ? 0.06 : 0.17), far);
            camera.lookAt(0, middle + tall * (water ? 0 : 0.06), 0);
            camera.updateMatrixWorld();
            out = (tanV * aspect * (far + long) + across * 0.6) / Math.abs(way.x);
        };
        const way = new Vector3(-Math.sin(heading), 0, Math.cos(heading)); // the way it goes: to the right and nearer
        measure();
        frameUp();
        const wayIn = () => (options.act || (options.meet && options.reducedMotion) ? liteStanding : options.meet ? liteMeeting : liteArrival)({clips: (useRig?.clips as StageClips | undefined) ?? null, flies, swims: water, style, creep: creeps ? profile.creep : null, metres, height: tall, out, asleep: !awake && !options.meet}); // (Just come aboard: it stands and looks; its own sleep is for the Ark.)
        let plan = wayIn();
        if (!plan) return null;
        const body = useRig ? rigged(useRig, material) : water ? swimmer(slug, metres, near.geometry, material) : asItIs(near.geometry, material);
        undo.push(body.dispose);

        stage.dataset.arkArrival = plan.way;
        // (A first meeting's holds everything there is to see, so it is opaque.)
        const renderer = new WebGLRenderer({canvas, alpha: !options.meet, antialias: true, powerPreference: "low-power"});
        undo.push(() => {
            renderer.dispose();
            renderer.forceContextLoss();
        });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(width, whole, false);
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = PCFSoftShadowMap;
        const scene = new Scene();
        /** Behind it, in the same picture: its place, or its plain colours. */
        let backdrop: (() => void) | null = null;
        if (options.meet) {
            const picture = placed0 ?? Object.assign(document.createElement("canvas"), {width: 4, height: 512});
            const behind = new Texture(picture);
            Object.assign(behind, {colorSpace: SRGBColorSpace, generateMipmaps: false, minFilter: LinearFilter});
            scene.background = behind;
            undo.push(() => behind.dispose());
            backdrop = () => {
                if (placed0) {
                    const shape = placed0.naturalWidth && placed0.naturalHeight ? placed0.naturalWidth / placed0.naturalHeight : 0.46;
                    const {repeat, offset} = meetCrop({width, whole, line: height * MEET_HORIZON, own: options.meet?.horizon ?? MEET_PLACE_HORIZON, shape});
                    behind.repeat.set(...repeat);
                    behind.offset.set(...offset);
                } else {
                    const g = (picture as HTMLCanvasElement).getContext("2d")!;
                    const fade = g.createLinearGradient(0, 0, 0, 512);
                    for (const [tone, at] of skies()) fade.addColorStop(Math.min(at / whole, 1), tone);
                    g.fillStyle = fade;
                    g.fillRect(0, 0, 4, 512);
                }
                if (!placed0 || behind.version === 0) behind.needsUpdate = true;
            };
            backdrop();
        }
        if (water) scene.fog = new Fog(new Color(low), far, far + out * 1.6);
        scene.add(new HemisphereLight("#ffffff", water ? low : palette.ground[1], 1.5), new AmbientLight("#ffffff", 0.45));
        const sun = new DirectionalLight("#fff1da", water ? 1.6 : 2.4);
        const reach = Math.max(long, tall) * 1.6;
        sun.position.set(-reach * 1.2, reach * 3, reach * 1.4);
        sun.castShadow = !water;
        sun.shadow.mapSize.set(512, 512);
        sun.shadow.radius = 5;
        Object.assign(sun.shadow.camera, {left: -reach, right: reach, top: reach, bottom: -reach, near: 0.1, far: reach * 8});
        sun.shadow.bias = -0.002;
        sun.shadow.normalBias = 0.02;
        const actor = body.mesh;
        actor.castShadow = !water;
        sun.target = actor;
        scene.add(sun, actor);
        if (!water || animal.zone !== "open_ocean") {
            const texture = groundTexture(palette.ground);
            const disc = new CircleGeometry(Math.max(out * 1.8, far), 40);
            const floor = new Mesh(disc, new MeshBasicMaterial({map: texture, transparent: true, depthWrite: false, opacity: water ? 0.55 : 1}));
            floor.rotation.x = -Math.PI / 2;
            floor.position.y = box.min.y - (water ? tall * 1.1 : 0);
            const shade = new Mesh(disc, new ShadowMaterial({opacity: 0.32, depthWrite: false}));
            shade.rotation.x = -Math.PI / 2;
            shade.position.y = floor.position.y + 0.002;
            shade.receiveShadow = true;
            // (Over its place's own ground, only its shadow.)
            if (!hasPlace) scene.add(floor);
            if (!water) scene.add(shade);
            undo.push(() => {
                texture.dispose();
                disc.dispose();
                floor.material.dispose();
                shade.material.dispose();
            });
        }
        actor.rotation.y = Math.atan2(way.x, way.z) - (((useRig?.facingDeg ?? 0) * Math.PI) / 180);

        const head = new Vector3();
        // An order's beat over how it stands: its clip (or its legs going), its turn, its rise and its lean.
        let doing: LiteActNow | null = null;
        let turned = 0;
        const clips = useRig?.clips ?? {};
        const heading0 = actor.rotation.y;
        const acted = (standing: LiteArrival): LiteArrival => ({
            ...standing,
            pose: (t) => {
                const at = standing.pose(t);
                if (!doing) return at;
                const mine = (doing.clips ?? []).flatMap((one) => (clips[one] ? [one] : [recipeClip(one, (n) => Boolean(clips[n]), useRig?.plan)?.name ?? one]));
                const name = [...mine, ...(doing.gait === "run" ? ["run", "trot"] : []), ...(doing.gait ? ["walk", "hop", "bound", "crawl", "slither"] : [])].find((one) => clips[one]);
                if (!name) return at;
                const w = Math.min(doing.age / 0.2, 1);
                const own = {name, phase: (doing.age / Math.max(clips[name].seconds, 0.1)) % 1, weight: w};
                return {...at, plays: w < 1 ? [...at.plays.map((play) => ({...play, weight: play.weight * (1 - w)})), own] : [own]};
            }
        });
        plan = acted(plan);
        const draw = (t: number, dt: number) => {
            const at = plan!.pose(t);
            actor.position.set(-way.x * at.left, at.up, -way.z * at.left);
            if (act) {
                const was = doing?.id;
                doing = act();
                // (For measuring: when a new order was first drawn.)
                if (doing && doing.id !== was) {
                    performance.mark?.("ark:lite-act");
                    acting?.(doing.id);
                }
                if (doing) turned = doing.turn;
                // (Its rise, never out of the picture: at most 0.35 of its own height here, clear of its name, the leap still in proportion; a swimmer as far down.)
                actor.position.y += doing ? Math.max(-tall * 0.35, Math.min(doing.up / metres, tall * 0.35)) : 0;
                actor.rotation.set(doing?.lean.pitch ?? 0, heading0 + turned, doing?.lean.roll ?? 0, "YXZ");
            }
            sun.position.set(actor.position.x - reach * 1.2, actor.position.y + reach * 3, actor.position.z + reach * 1.4);
            body.pose(plan!, t, dt);
            renderer.render(scene, camera);
        };
        // Drawn once where it will stand (its programs and its skin are then in), before anyone sees the stage; then from its start.
        actor.position.set(0, 0, 0);
        compiling = renderer.compileAsync(scene, camera).catch(() => undefined);
        await compiling;
        if (disposed) return null;
        draw(plan.stopAt, 0);
        /** The stage's own size, its sky and its name's place, to the framing now. */
        const setOut = () => {
            spread();
            backdrop?.();
            head.set(0, box.max.y, 0).project(camera);
            label.style.top = `${Math.max(Math.round((0.5 - head.y / 2) * whole) - 44, above + 10)}px`;
        };
        setOut();
        /** The safe area came (a page loaded ahead has none until it is shown), the panel moved, the phone turned: to that. */
        const refit = () => {
            // (While it was quiet the page may have changed under it: the picture is to that already, the camera not yet.)
            if (!measure() && framed === [width, above, height].join()) return;
            frameUp();
            if (!opened) plan = acted((wayIn() ?? plan)!);
            renderer.setSize(width, whole, false);
            setOut();
        };
        let fitted = 0;
        let placedAs = "";
        /** Where the stage is on screen and where the animal's feet are (CSS px), told when it changes. */
        const place = () => {
            if (!options.placed) return;
            const rect = stage.getBoundingClientRect();
            const feet = new Vector3(0, box.min.y, 0).project(camera);
            const at = {top: Math.round(rect.top), bottom: Math.round(rect.bottom), feet: Math.round(rect.top + (0.5 - feet.y / 2) * whole)};
            const key = [at.top, at.bottom, at.feet].join();
            if (key === placedAs) return;
            placedAs = key;
            options.placed(at);
        };

        let t = 0;
        let last = 0;
        let frame = 0;
        let seen = true;
        let opened = false;
        let opening = 0;
        /** A first meeting's frames on the screen so far, and whether all of it is there to see: the photo goes on our word. */
        let drawnThere = 0;
        const allThere = (): boolean => {
            const rect = canvas.getBoundingClientRect();
            // (Each option by its older name too: a browser passes over the ones it does not know.)
            const look = canvas as {checkVisibility?: (options: Record<string, boolean>) => boolean};
            const sees = look.checkVisibility?.({opacityProperty: true, checkOpacity: true, visibilityProperty: true, checkVisibilityCSS: true, contentVisibilityAuto: true}) ?? true;
            return sees && rect.top <= 1 && rect.bottom >= window.innerHeight - 1 && canvas.width > 0 && !renderer.getContext().isContextLost();
        };
        const sight = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((rows) => (seen = rows[rows.length - 1].isIntersecting));
        const step = (now: number) => {
            if (disposed) return;
            frame = requestAnimationFrame(step);
            if (!options.visible() || (opened && !seen)) {
                last = 0;
                return;
            }
            if (now - fitted > 250) {
                fitted = now;
                refit();
                if (opened) place();
            }
            const dt = last ? (now - last) / 1000 : 0;
            // (Nothing begins, and nothing is said of it, before the stage is really there to see.)
            if (!opened) {
                last = now;
                opening += dt;
                if (stage.getBoundingClientRect().height < LITE_STAGE_SEEN) {
                    if (opening > LITE_STAGE_OPENS) end();
                    return;
                }
                if (options.meet) {
                    draw(0, 0);
                    // (Nor before two of its frames have been shown whole.)
                    drawnThere = allThere() ? drawnThere + 1 : 0;
                    if (drawnThere < 3) {
                        // (Its canvas lost, or not all of it on the screen: put up again from new.)
                        if (opening > MEET_WHOLE_WAIT) end();
                        return;
                    }
                }
                opened = true;
                tell("started");
            }
            // (Once it has settled, half the frames are plenty.)
            if (!act && last && t > plan!.doneAt + 1 && dt < 0.03) return;
            last = now;
            // (Never a jump: a late frame moves it no further than a slow one.)
            t += Math.min(dt, 0.07);
            draw(t, Math.min(dt, 0.07));
            if (t >= plan!.stopAt) label.classList.add("on");
            if (!act && t > plan!.doneAt + LITE_STAGE_ALIVE) {
                cancelAnimationFrame(frame);
                frame = 0;
            }
        };
        // (It had gone still: an order gets it going again.)
        wake = () => {
            if (disposed || !opened || frame) return;
            last = 0;
            frame = requestAnimationFrame(step);
        };
        return () => {
            refit();
            draw(0, 0);
            openStage();
            stage.classList.add("in");
            setTimeout(() => calm?.remove(), 450);
            frame = requestAnimationFrame((now) => {
                sight?.observe(stage);
                step(now);
            });
            undo.push(() => cancelAnimationFrame(frame), () => sight?.disconnect());
        };
    }
    return end;
}
