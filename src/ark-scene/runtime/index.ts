/**
 * The Ark's runtime (runtime lane): loading, memory, battery, camera. One object `mountArk` makes and calls from a
 * few thin hooks, so the scene file stays the other lanes'. What each part does:
 *
 * - `governor.ts`: when to draw (paused when hidden, 30 / 20 fps when idle, power caps) and the power tier;
 * - `power.ts`: the bridge's `ark:visible` / `ark:power` and the browser's own visibility, battery and pressure;
 * - `load.ts`: the model queue's order by distance and view, the paced hand-over, the first frame's shader warm-up;
 * - `budgets.ts` + `memory.ts`: per-tier skin sizes, memory ceilings and instance caps, enforced by letting near
 *   levels go;
 * - `camera.ts`: collision, per-second damping, the follow, the wheel's glide;
 * - `input-budget.ts`: whether the reader has the view in hand (holds), and the background slices' budget meanwhile;
 * - `ui.ts`: the quiet loading bar and the reset button.
 *
 * The contract for the apps is docs/ark/runtime-bridge.md; the numbers are in docs/ark/runtime.md.
 */

import type {Camera, Mesh, Object3D, PerspectiveCamera, Scene, Vector3, WebGLRenderTarget, WebGLRenderer} from "three";
import type {ModelLibrary} from "@/ark-scene/models";
import type {QualityTier} from "@/ark-scene/post";
import {arkBudget, arkCaps, GRASS_BUILD, idleFarSkins, overBudget, type ArkCaps} from "@/ark-scene/runtime/budgets";
import {CAMERA_RADIUS, CameraObstacles, collideCamera, dampingFor, FollowSmoother, inside, WheelGlide, type CameraObstacle} from "@/ark-scene/runtime/camera";
import {refreshPeriod, RenderGovernor, type ArkPower, type ArkRenderMode} from "@/ark-scene/runtime/governor";
import {ShaderHold, type HoldRenderer, type ShaderHoldStats} from "@/ark-scene/runtime/hold";
import {castEye} from "@/ark-scene/runtime/cast-eye";
import {InputBudget} from "@/ark-scene/runtime/input-budget";
import {compileClipping, forgetPending, FrameBudget, glMark, lastProgramId, LoadPlanner, primePrograms, settlePrograms, warmedPrograms, warmFogVariants, warmParts, warmShaders, type ClipCompileRenderer, type GlMark, type WarmProgram} from "@/ark-scene/runtime/load";
import {HeapFloor} from "@/ark-scene/runtime/memory";
import {parsePowerMessage, parseVisibleMessage, watchBrowserPower} from "@/ark-scene/runtime/power";
import {RuntimeUi} from "@/ark-scene/runtime/ui";
import {heightAt} from "@/ark-scene/world";
import {arkAnimalClock, arkEpochSeconds, ArkShaderClock} from "@/ark-scene/shared-clock";
import {ARK_LIVE_BUDGET, arkOutside, arkRestingAsks, arkRestStep, arkWithinCapacity, arkZoneCapacity, type ArkLiveCandidate} from "@/ark-scene/live-budget";

export type {ArkPower, ArkRenderMode} from "@/ark-scene/runtime/governor";

/** The scene options the runtime reads (`ArkSceneOptions` takes these too). */
export type ArkRuntimeOptions = {
    /** The reset button's accessible name, in the page's language (default English). */
    resetLabel?: string;
    /** The scene's own reset button (default true). */
    resetButton?: boolean;
    /** The quiet loading bar (default true). */
    loadingBar?: boolean;
};

export type ArkRuntimeStats = {
    mode: ArkRenderMode;
    visible: boolean;
    power: ArkPower;
    /** The power's tier cap now (null: none). */
    powerTier: QualityTier | null;
    /** ms from mount to the first frame drawn, and how the shaders were warmed. */
    firstFrameMs: number | null;
    shaders: "pending" | "ready" | "timeout" | "failed";
    /** The animal models' estimated GPU bytes (MB) and the tier's ceilings. */
    modelTextureMB: number;
    modelGeometryMB: number;
    budget: {textureMB: number; geometryMB: number};
    /** Near levels let go over the budget, this session. */
    evicted: number;
    /** Far skins whose GPU copy is let go now (not drawn lately), their MB, how many were let go this session, and the skins on the GPU now (MB). */
    farSkins: {released: number; releasedMB: number; everReleased: number; onGpuMB: number};
    /** Levels still coming. */
    pending: number;
    /** Frames drawn and display frames skipped by the governor. */
    drawn: number;
    skipped: number;
    /** Camera pushes out of scenery this session (frames). */
    collisions: number;
    /** Every model the view draws now is in (the far models of the kinds in view, the near ones close by). */
    viewComplete: boolean;
    /**
     * The kinds the view draws as models now (the nearest in view). 0 when every animal in sight is past the render
     * distance (the v2 wild island's whole view: map markers only), where `viewComplete` has nothing to wait on and stays
     * false.
     */
    viewKinds: number;
    /** Queued far models dropped because the camera left their kinds. */
    pruned: number;
    /** New materials kept out of the frame while their shaders compiled (`runtime/hold.ts`); null in a recording. */
    shaderHold: (ShaderHoldStats & {/** Objects whose shaders were compiled ahead of their first draw (`warmLate`). */ warmedAhead: number; /** The scene's parts whose underwater programs were made ahead (`warmFogs`). */ fogWarmed: number}) | null;
    /** The display's refresh rate as measured (Hz; 0: not yet), and the ms between frames a fast display is drawn at (0: every refresh). */
    display: {hz: number; capMs: number};
    /** The reader's hand on the view (`input-budget.ts`): in hand now, the open holds' reasons, and the background slices' budget (ms). */
    interaction: {interacting: boolean; holds: string[]; backgroundMs: number};
};

/** What the runtime adds to the scene's handle. */
export type ArkRuntimeHandle = {
    /** The app's panel shown (true) or covered / the app in the background (false): `ark:visible`. */
    setVisible: (visible: boolean) => void;
    /** Battery saver and heat from the app (`ark:power`), or null to hand back to the browser's sources. */
    setPower: (power: Partial<ArkPower> | null) => void;
    /** Any bridge message (`ark:visible`, `ark:power`): true when the runtime took it. */
    receive: (message: unknown) => boolean;
    /** Fly back to the whole island (the reset button). */
    resetView: () => void;
    /** The runtime's state and numbers. */
    runtime: () => ArkRuntimeStats;
};

export type ArkRuntimeContext = {
    el: HTMLElement;
    canvas: HTMLCanvasElement;
    renderer: WebGLRenderer;
    scene: Scene;
    camera: PerspectiveCamera;
    /** OrbitControls: its damping and target, and its `start` / `end` (a drag or a wheel step), which hold the view in hand. */
    controls: {
        dampingFactor: number;
        target: Vector3;
        addEventListener(type: "start" | "end", listener: () => void): void;
        removeEventListener(type: "start" | "end", listener: () => void): void;
    };
    library: ModelLibrary;
    options: ArkRuntimeOptions & {recording?: boolean; reducedMotion?: boolean};
    /** The scene's current tier, and a way to apply one (`applyTier`). */
    tier: () => QualityTier;
    /** The tier whose live budget the animals take (PERF 12-04 r3: a desktop's low tier keeps medium's); else `tier`. */
    animalTier?: () => QualityTier;
    applyTier: (tier: QualityTier) => void;
    /** Drop a species' near instanced mesh and material (its near level is being let go). */
    dropNear: (slug: string) => void;
    /** Whether the view is away from the whole-island view (the reset button shows). */
    awayFromHome: () => boolean;
    /** Fly home and end any follow / selection fly-around. */
    goHome: () => void;
    /** The forest fill a tier draws (`TIER_SETTINGS[tier].fill`). */
    fillShare: (tier: QualityTier) => number;
    /** The render target the scene's materials draw into (the post chain's), for the shader warm-up. */
    renderTarget: () => WebGLRenderTarget | null;
    /**
     * PERF 12-05: the fogs the scene switches to (under water, `FogExp2`): every material's program for each is compiled
     * ahead, in idle moments (`warmFogs`), so the switch draws with programs it has (absent: none).
     */
    variantFogs?: () => ReadonlyArray<NonNullable<Scene["fog"]>>;
    /** A switch to one of them is near (the view's target under water, the camera just over it): warmed faster. */
    variantFogSoon?: () => boolean;
    /** Part C: the one world's ground (the town's inside its square), for the camera's floor; absent: the wild island's. */
    groundAt?: (x: number, z: number) => number;
    /**
     * Part C: the other island's solid things for the camera's body (the town's buildings, world frame), once it is in
     * the world; null until then. Asked until answered, then added to the scene's own once.
     */
    islandObstacles?: () => CameraObstacle[] | null;
};

/** The grass to build for the device's first tier (`buildVegetation`). */
export function arkGrassBuild(tier: QualityTier): number {
    return GRASS_BUILD[tier];
}

export {arkCaps};

export type ArkRuntime = ReturnType<typeof createArkRuntime>;

/** Far models asked for up front (the nearest kinds to the view), per tier; the rest when seen within `FAR_ON_DEMAND` m. */
const FAR_UPFRONT: Record<QualityTier, number> = {high: 160, medium: 120, low: 80};
/** Kinds in view whose far models are fetched (the nearest; the scene draws its nearest 150 / 120 / 80 animals as models). */
const FAR_IN_VIEW: Record<QualityTier, number> = {high: 150, medium: 120, low: 80};
/** The starting view's kinds fetched first (then the tier's full number once those are in). */
const FIRST_VIEW_KINDS = 60;

/** The mount's steps' share per frame (ms) before the first frame. */
const MOUNT_SLICE_MS = 25;

/** The underwater programs' warm-up (`warmFogs`): parts begun every fourth frame while within this (ms); a dive near, every frame. */
const FOG_WARM_SLICE_MS = 6;
const FOG_WARM_SOON_MS = 12;

/** The shader warm-up's synchronous share per frame (ms). */
const WARM_SLICE_MS = 30;
/**
 * How long the first frame waits for the scene's programs at most (some driver leaves a program unreported: the real
 * backfill's desktop waited out 5 s for it), and a tier change's (ARK-SLOW-3: the picture held while the page answers
 * is better than drawing with programs still compiling, a frame frozen on the driver with the whole page).
 */
const FIRST_WARM_LIMIT_MS = 1500;
const REWARM_LIMIT_MS = 4000;
/** A tier change's read-ahead of its materials' programs once compiled (`primePrograms`): ms a frame, and at most this long. */
const WARM_PRIME_MS = 12;
const WARM_PRIME_LIMIT_MS = 600;

/** Rule E applies from this many animals aboard (the snapshot's size: the same for every viewer). */
const RULE_E_FROM = 1000;

/** The layer a mesh waits on, undrawn, while its new shader compiles (the camera and the shadows draw layer 0). */
const HELD_LAYER = 31;

/** A let-go near level comes back when an animal of its species is in view this close (the scene's near distance and its hysteresis). */
const NEAR_AGAIN_WITHIN = 27.5;

export function createArkRuntime(ctx: ArkRuntimeContext) {
    const started = performance.now();
    const governor = new RenderGovernor(started / 1000);
    const planner = new LoadPlanner();
    const pace = new FrameBudget(4);
    const follow = new FollowSmoother();
    const wheel = new WheelGlide(ctx.canvas);
    const recording = Boolean(ctx.options.recording);
    // Where the browser reports idle moments, the frames' slack is measured to the first one after each frame.
    const askIdle = (globalThis as {requestIdleCallback?: (callback: () => void) => number}).requestIdleCallback;
    /** The reader's hand on the view and the background budget meanwhile (`input-budget.ts`; a no-op in a recording). */
    const input = new InputBudget({recording, now: () => performance.now(), idleProbe: !recording && typeof askIdle === "function"});
    const ui = recording ? null : new RuntimeUi(ctx.el, {resetLabel: ctx.options.resetLabel, resetButton: ctx.options.resetButton, loadingBar: ctx.options.loadingBar, reducedMotion: Boolean(ctx.options.reducedMotion)}, () => resetView());
    let obstacles: CameraObstacles | null = null;
    let islandObstaclesIn = false;
    /** The camera's obstacles: built once (every fill tree, with its rank; a tier's share is applied at the query), the town's added when it is in. */
    const obstaclesNow = (): CameraObstacles => {
        obstacles ??= CameraObstacles.forScene();
        if (!islandObstaclesIn) {
            const more = ctx.islandObstacles?.() ?? null;
            if (more) {
                for (const obstacle of more) obstacles.add(obstacle);
                islandObstaclesIn = true;
            }
        }
        return obstacles;
    };
    let firstFrameMs: number | null = null;
    let shaders: ArkRuntimeStats["shaders"] = "pending";
    let warming = false;
    let warmQueue: Object3D[] = [];
    /** The mount's remaining steps (`mountLater`), run before the first frame a frame at a time. */
    let mountSteps: Array<() => boolean> = [];
    let warmPending: Array<Promise<"ready" | "timeout" | "failed">> = [];
    let warmLimit = 5000;
    /** The spread warm-up's state (WebGL): the programs it waits for, the materials it compiled, its first program, its limit. */
    let warmPrograms: ReturnType<typeof warmedPrograms> = new Set();
    let warmMaterials = new Set<object>();
    let warmSince = -1;
    let warmUntil = 0;
    let warmFailed = false;
    let warmMark: GlMark | null = null;
    /** A tier change's warm-up, its compiles over: the materials' own programs to read ahead, and until when. */
    let warmPrime: Array<WarmProgram> | null = null;
    let warmPrimeUntil = 0;
    let drawn = 0;
    let skipped = 0;
    let evicted = 0;
    let collisions = 0;
    let lastDrawn = 0;
    let busyUntil = 0;
    let asked = 0;
    let lastBudget = 0;
    /** The gaps between the last animation-frame callbacks (ms): the display's refresh period is read off them. */
    const stampGaps = new Float64Array(60);
    let stampAt = 0;
    let stampCount = 0;
    let lastStamp = 0;
    /** The display's refresh period as last read off those gaps (ms; 0: not yet). */
    let refreshMs = 0;
    /** The JS heap's floor over the last half minute (what a collection leaves), read a few times a second. */
    const heapFloor = new HeapFloor(30);
    let heapReadAt = -Infinity;
    /** The tier before the power capped it, to go back to. */
    let beforePower: QualityTier | null = null;
    const lastNear = new Map<string, number>();
    /** Far skins whose GPU copy was let go (kind → its bytes); the skins' bytes on the GPU at the last check. */
    const farReleased = new Map<string, number>();
    let farSkinsReleased = 0;
    let skinsOnGpu = 0;
    /** The kinds the view draws as models now, the far models dropped from the queue, and the up-front list (kept). */
    let inView: string[] = [];
    /** The first view's models are all in (then the tier's full number of kinds is fetched). */
    let viewSettled = false;
    /** Every model the view draws now is in (the far models of the kinds in view, the near ones close by). */
    const viewIsComplete = () => inView.length > 0 && inView.every((slug) => {
        const model = ctx.library.get(slug);
        return Boolean(model?.far) && (planner.nearestInView(slug) > 27.5 || Boolean(model?.near));
    });
    let pruned = 0;
    const upfront = new Set<string>();
    /** The live budget's last answer: its rotation step and budget (a new step or tier asks for the snapshot again). */
    let restAt: {step: number; budget: number} | null = null;
    /** The shaders' time on the shared clock (shared-clock.ts), brought back down only while nobody sees the scene. */
    const shaderClock = new ArkShaderClock();

    // (Meshopt decoding stays on the main thread: three's decoder builds its worker from its own function's source,
    // which a minifier renames, so `useWorkers` breaks in the site's and the bundle's builds. It is WASM and fast.)

    // The models: nearest in view first, skins fitted to the tier, handed over a few per frame.
    ctx.library.priority = (slug, level) => planner.priority(slug, level);
    // A near level let go over the budget is not asked for again (by the 48 m preload) until an animal of the
    // species is in view within the near distance: no load, evict, load loop.
    const evictedAt = new Map<string, number>();
    ctx.library.gate = (slug, level) => {
        if (level !== "near" || !evictedAt.has(slug)) return true;
        if (planner.nearestInView(slug) > NEAR_AGAIN_WITHIN) return false;
        evictedAt.delete(slug);
        return true;
    };
    const fitFor = (tier: QualityTier) => ({near: arkBudget(tier).nearTexture, far: arkBudget(tier).farTexture});
    ctx.library.fit = fitFor(ctx.tier());
    // Part B: the starting view's far models from the first tier's pack (streaming/pack.ts), when the model set has one.
    // Not in a recording (the golden shots, the marketing recorder): it waits for every model anyway, and the published
    // skins keep its pictures exactly as they are.
    if (!ctx.options.recording) ctx.library.packTier = ctx.tier();
    ctx.library.paced = true;
    // More files at once on a desktop's connection (HTTP/2 to the bucket); a phone keeps four.
    ctx.library.setConcurrency(ctx.tier() === "high" ? 8 : 6);
    ctx.library.upload = (map) => {
        try {
            ctx.renderer.initTexture(map);
        } catch {
            // Uploaded at its first draw instead.
        }
    };

    // No frame waits on a new shader (`hold.ts`): a mesh with a material never drawn is left out until its program is
    // compiled in parallel. Not in a recording (it waits for everything, and its pictures must not change).
    // (WEBGPU: the node renderer compiles in the background itself, `compileAsync`; the hold wraps a WebGL renderer's draw.)
    const hold = recording || process.env.ARK_GPU === "webgpu" ? null : new ShaderHold(ctx.renderer as unknown as HoldRenderer, ctx.scene, 3000);
    hold?.install();
    const compileHeld = () => {
        if (!hold) return;
        const objects = hold.take();
        if (!objects.length) return;
        const target = ctx.renderTarget();
        const previous = ctx.renderer.getRenderTarget();
        if (target) ctx.renderer.setRenderTarget(target);
        for (const object of objects) void warmShaders(ctx.renderer, object as Object3D, ctx.camera as Camera, 3000, ctx.scene);
        ctx.renderer.setRenderTarget(previous);
    };

    /**
     * Shaders for what is in the scene but not drawn yet (every couple of seconds, a few objects at a time): a tree's
     * near level, a level of detail, anything loaded after the first frame's warm-up and kept hidden or empty until the
     * camera comes. Compiled beside the frames long before its first draw, such a mesh is neither left out by the
     * hold when it takes over from the level before it (the tree would vanish for those frames) nor waited on.
     */
    let lateWarmed = 0;
    const warmLate = () => {
        if (!hold || warming || shaders !== "ready") return;
        const found: Object3D[] = [];
        ctx.scene.traverse((object) => {
            if (found.length >= 8) return;
            const mesh = object as Mesh & {isPoints?: boolean; isLine?: boolean; isSprite?: boolean};
            if (!(mesh.isMesh || mesh.isPoints || mesh.isLine || mesh.isSprite) || !mesh.material) return;
            const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            if (materials.some((material) => !(ctx.renderer.properties.get(material) as {currentProgram?: unknown}).currentProgram)) found.push(object);
        });
        if (!found.length) return;
        const target = ctx.renderTarget();
        const previous = ctx.renderer.getRenderTarget();
        if (target) ctx.renderer.setRenderTarget(target);
        for (const object of found) void warmShaders(ctx.renderer, object, ctx.camera as Camera, 3000, ctx.scene);
        ctx.renderer.setRenderTarget(previous);
        lateWarmed += found.length;
    };

    /**
     * PERF 12-05 (mid phone, a follow-cam jump to a sea animal: 50 programs compiled in the frame the camera went under
     * water, 0.6-1.8 s): three keys a program on the fog's kind, so the switch to the underwater haze (`FogExp2`) made
     * every material of the world compile again where it was drawn, and the shader hold never looks at a material it has
     * drawn. So in idle moments, a few of the scene's parts at a time, each part's programs are made for each such fog
     * (compiled by the driver in parallel; three keeps every program a material has made), then for the fog it has now,
     * so each material is left with the very program it draws with (a material not drawn yet with its own program on
     * its way, as `warmLate` does). Again every half minute or so for what has come in under the parts since.
     */
    const fogWarmed = new WeakSet<Object3D>();
    let fogWarmedParts = 0;
    let fogsAllWarmed = false;
    const warmFogs = (budgetMs: number) => {
        if (!hold || warming || shaders !== "ready" || !ctx.variantFogs || fogsAllWarmed) return;
        const target = ctx.renderTarget();
        const previous = ctx.renderer.getRenderTarget();
        if (target) ctx.renderer.setRenderTarget(target);
        const before = ctx.scene.children.filter((part) => fogWarmed.has(part)).length;
        fogsAllWarmed = warmFogVariants(ctx.renderer, ctx.scene, ctx.camera as Camera, ctx.variantFogs(), fogWarmed, budgetMs);
        fogWarmedParts += ctx.scene.children.filter((part) => fogWarmed.has(part)).length - before;
        ctx.renderer.setRenderTarget(previous);
    };
    const fogRewarm = () => {
        for (const part of ctx.scene.children) fogWarmed.delete(part);
        fogsAllWarmed = false;
    };

    // Input: anything the reader does brings the full frame rate back at once. A press, a drag, the wheel or a key (not
    // a hover) also keeps the view in hand for a moment (`input-budget.ts`).
    const onInput = (event: Event) => {
        governor.input(performance.now() / 1000);
        input.saw(event as Event & {buttons?: number});
    };
    const inputs: Array<keyof HTMLElementEventMap> = ["pointerdown", "pointermove", "wheel", "keydown", "touchstart"];
    for (const name of inputs) ctx.canvas.addEventListener(name, onInput, {capture: true, passive: true});
    // OrbitControls' drags and wheel hold the view in hand, from its `start` to its `end` (a wheel notch is both at
    // once; its glide, one of each a frame). A lost pointer capture or the window losing focus lets the hold go as well
    // (a drag whose `end` never comes); a drag that goes on after that still counts by its moves (`saw` above).
    let controlsHeld: (() => void) | null = null;
    const holdControls = () => {
        controlsHeld ??= input.holdInteraction("controls");
    };
    const releaseControls = () => {
        const release = controlsHeld;
        controlsHeld = null;
        release?.();
    };
    ctx.controls.addEventListener("start", holdControls);
    ctx.controls.addEventListener("end", releaseControls);
    ctx.canvas.addEventListener("lostpointercapture", releaseControls);
    window.addEventListener("blur", releaseControls);
    // The end of a drawn frame's own work, a microtask after its callback (whatever ran after the runtime's hook
    // counts), then the first idle moment after it where the browser reports them: the frames' slack.
    let idleAsked = false;
    const onIdle = () => {
        idleAsked = false;
        input.idleAt(performance.now());
    };
    const endFrame = () => {
        input.frameEnd(performance.now());
        if (askIdle && !idleAsked) {
            idleAsked = true;
            askIdle(onIdle);
        }
    };
    // A recording takes no power hints from the browser (the director's frame rate and tier); the app's still count.
    const stopPower = recording ? () => undefined : watchBrowserPower(governor);

    // Power: the low tier while saver or heat asks for it; the tier from before when it lets go.
    governor.onPower = () => {
        const cap = governor.tierCap();
        const tier = ctx.tier();
        if (cap === "low" && tier !== "low") {
            beforePower = tier;
            ctx.applyTier("low");
        } else if (!cap && beforePower) {
            const back = beforePower;
            beforePower = null;
            if (ctx.tier() === "low") ctx.applyTier(back);
        }
    };

    const resetView = () => {
        governor.input(performance.now() / 1000);
        ctx.goHome();
    };

    const enforceBudget = (now: number) => {
        // Twice a second is plenty: the bytes only change when a model comes in.
        if (now - lastBudget < 0.5) return;
        lastBudget = now;
        // (PERF 12-04 r3: the models' memory by the animals' tier: a desktop's low tier keeps medium's models.)
        const tier = ctx.animalTier?.() ?? ctx.tier();
        const budget = arkBudget(tier);
        // (Kept as if drawn near now: the species the reader chose and is flying to, `library.urgent`; and a level in
        // its first three seconds. Neither has been drawn near yet, so each was let go the moment it arrived whenever
        // the budget's check fell on that frame, and loaded again.)
        const used = (level: {slug: string; at: number}) => (level.slug === ctx.library.urgent || now - level.at < 3 ? now : lastNear.get(level.slug) ?? 0);
        const loaded = ctx.library.levels();
        // The far skins first (`budgets.ts` idleFarSkins): one per species seen, never let go, and with the real Ark's
        // 951 species they alone pass the ceiling. A far skin not drawn for a few seconds (the renderer's draws stamp
        // each skin, `hold.ts`) gives up its GPU copy: the model and its picture stay, and the renderer sends the
        // skin again when the kind is next drawn. One sent again since is counted again.
        const onGpu = (slug: string) => {
            const map = ctx.library.get(slug)?.far?.map;
            // (WEBGPU: the node renderer keeps no such record: a far skin is never let go there yet.)
            return Boolean(map && (process.env.ARK_GPU === "webgpu" || (ctx.renderer.properties.get(map) as {__webglTexture?: unknown}).__webglTexture));
        };
        farReleased.forEach((_, slug) => {
            if (onGpu(slug)) farReleased.delete(slug);
        });
        const skinBytes = (level: {slug: string; level: string; texture: number}) => (level.level === "far" && farReleased.has(level.slug) ? 0 : level.texture);
        let skins = 0;
        for (const level of loaded) skins += skinBytes(level);
        const drawnFrames = hold ? hold.frame : 0;
        const idle = !hold ? [] : loaded.filter((level) => level.level === "far" && !farReleased.has(level.slug) && level.slug !== ctx.library.urgent && now - level.at > 3).map((level) => {
            const drawnAt = (ctx.library.get(level.slug)?.far?.map?.userData as {arkDrawn?: number} | undefined)?.arkDrawn;
            return {slug: level.slug, bytes: level.texture, idleFrames: drawnAt === undefined ? Infinity : drawnFrames - drawnAt};
        });
        skinsOnGpu = skins;
        for (const slug of idleFarSkins(idle, skins, budget)) {
            const model = ctx.library.get(slug);
            const map = model?.far?.map;
            // (Never a model whose one skin is both levels, nor the placeholder's.)
            if (!model || !map || model.placeholder || model.near?.map === map) continue;
            map.dispose();
            farReleased.set(slug, loaded.find((level) => level.slug === slug && level.level === "far")?.texture ?? 0);
            farSkinsReleased++;
        }
        const levels = loaded.flatMap((level) => [
            {slug: level.slug, level: level.level, bytes: skinBytes(level), texture: true, lastNear: used(level)},
            {slug: level.slug, level: level.level, bytes: level.geometry, texture: false, lastNear: used(level)}
        ]);
        for (const drop of overBudget(levels, budget, now)) {
            ctx.dropNear(drop.slug);
            if (ctx.library.evict(drop.slug, "near")) {
                evicted++;
                evictedAt.set(drop.slug, now);
            }
        }
    };

    return {
        /** The first frame drawn (`onReady`): the time from mount. */
        get ready(): boolean {
            return firstFrameMs !== null;
        },

        /**
         * The top of each display frame: "draw" (go on), "skip" (this display frame is not drawn: idle cap, the shaders
         * still compiling) or "sleep" (hidden: stop asking for frames; `onWake` asks again).
         */
        frame(nowMs: number, stamp = 0): "draw" | "skip" | "sleep" {
            if (!governor.visible()) {
                lastStamp = 0;
                return "sleep";
            }
            // The display's refresh period, from the animation frames' own times (every callback, drawn or skipped):
            // read again every 30 callbacks, so a display that changes its rate (a window moved to another screen, a
            // phone's low power mode) is followed. A recording is the director's: every frame.
            if (stamp > 0 && !recording) {
                if (lastStamp > 0) {
                    stampGaps[stampAt] = stamp - lastStamp;
                    stampAt = (stampAt + 1) % stampGaps.length;
                    stampCount = Math.min(stampCount + 1, stampGaps.length);
                    if (stampAt % 30 === 0) {
                        refreshMs = refreshPeriod(stampGaps, stampCount);
                        governor.setDisplayInterval(refreshMs);
                    }
                }
                lastStamp = stamp;
            }
            // The rest of the mount, before the first frame: its steps a frame at a time (each its own task), as many as
            // fit in MOUNT_SLICE_MS; a step returns false to go on in the next frame.
            if (mountSteps.length) {
                skipped++;
                return "skip";
            }
            // The first frame (and the first after a tier change, whose shadows and finish are new shader variants)
            // waits for the scene's shaders, compiled in parallel: the last picture stays up meanwhile, and the page
            // keeps answering. Never longer than the warm-up's own limit.
            if (shaders === "pending" && process.env.ARK_GPU !== "webgpu") {
                // ARK-SLOW-3 (12-21): the scene's parts are handed to the compiler a slice a frame (all at once, 211
                // programs after a tier drop were one 160-230 ms frame on the M3 Max, more on a phone), then every program
                // they made is waited for without ever waiting on the driver (`settlePrograms`: compiles over are read
                // ahead within a budget), the last picture staying up and the page answering. The limit counts from
                // the last slice given out, as the single warm-up's did: the first frame's as before, a tier change's
                // longer (drawing before its programs are in waits on the driver inside a frame, the page frozen with the
                // picture: up to 8 s measured under a busy GPU).
                const nowMs = performance.now();
                if (!warming) {
                    warming = true;
                    warmQueue = warmParts(ctx.scene);
                    warmPrograms = new Set();
                    warmSince = lastProgramId(ctx.renderer);
                    warmMaterials = new Set();
                    warmLimit = firstFrameMs === null ? FIRST_WARM_LIMIT_MS : REWARM_LIMIT_MS;
                    // (Given out within the limit too: past it, the slices go on without waiting for the driver.)
                    warmUntil = nowMs + warmLimit;
                }
                if (warmMark && !warmMark.done() && nowMs <= warmUntil) {
                    // (The driver still working through the last slice's compiles: nothing more given or asked of it yet,
                    // `glMark`; each slice waits for the one before, so the GPU's process is never far behind the page.)
                } else if (warmQueue.length) {
                    const target = ctx.renderTarget();
                    const previous = ctx.renderer.getRenderTarget();
                    if (target) ctx.renderer.setRenderTarget(target);
                    const primed = {key: null as string | null};
                    try {
                        while (warmQueue.length && performance.now() - nowMs < WARM_SLICE_MS) {
                            const compiled = compileClipping(ctx.renderer as unknown as ClipCompileRenderer, warmQueue.shift()!, ctx.camera as Camera, ctx.scene, primed);
                            if (compiled) compiled.forEach((material) => warmMaterials.add(material));
                            else warmFailed = true;
                        }
                    } catch {
                        // (A part let go meanwhile, a lost context: the frame draws what it has, as the limit would.)
                        warmQueue = [];
                        warmFailed = true;
                    }
                    ctx.renderer.setRenderTarget(previous);
                    if (!warmQueue.length) {
                        warmPrograms = warmedPrograms(ctx.renderer, warmMaterials, warmSince);
                        // (The limit for the compiles themselves from the last given out, as a single warm-up's was.)
                        warmUntil = performance.now() + warmLimit;
                    }
                    warmMark?.dispose();
                    warmMark = glMark(ctx.renderer);
                } else if (warmPrime && nowMs <= warmPrimeUntil && !primePrograms(warmPrime, WARM_PRIME_MS)) {
                    // (Compiles over: the materials' own programs read ahead a slice a frame, so the first frame drawn
                    // does not read a hundred of them at once; a short while at most.)
                } else if (warmPrime || settlePrograms(warmPrograms) || nowMs > warmUntil) {
                    if (!warmPrime && nowMs <= warmUntil && firstFrameMs !== null) {
                        // (A tier change: the frames are not drawn yet anyway.)
                        warmPrime = [];
                        warmMaterials.forEach((material) => {
                            const program = (ctx.renderer.properties.get(material) as {currentProgram?: WarmProgram}).currentProgram;
                            if (program) warmPrime!.push(program);
                        });
                        warmPrimeUntil = Math.min(warmUntil, nowMs + WARM_PRIME_LIMIT_MS);
                        skipped++;
                        return "skip";
                    }
                    // ("timeout" as before: a material's own program still compiling; another kind of object's left over is not.)
                    let late = false;
                    if (warmPrograms.size) warmMaterials.forEach((material) => {
                        const program = (ctx.renderer.properties.get(material) as {currentProgram?: object | null}).currentProgram;
                        if (program && warmPrograms.has(program)) late = true;
                    });
                    shaders = warmFailed ? "failed" : late ? "timeout" : "ready";
                    warming = false;
                    warmMark?.dispose();
                    warmMark = null;
                    warmPrime = null;
                    warmFailed = false;
                    forgetPending(warmPrograms);
                    warmPrograms = new Set();
                    warmMaterials = new Set();
                }
                skipped++;
                return "skip";
            }
            if (shaders === "pending") {
                // WEBGPU: the node renderer's own parallel compile of the whole scene (`gpu/webgpu/warm.ts`), awaited.
                if (!warming) {
                    warming = true;
                    warmQueue = [ctx.scene];
                    warmPending = [];
                    warmLimit = 1500;
                }
                if (warmQueue.length) {
                    const target = ctx.renderTarget();
                    const previous = ctx.renderer.getRenderTarget();
                    if (target) ctx.renderer.setRenderTarget(target);
                    const sliceStarted = performance.now();
                    while (warmQueue.length && performance.now() - sliceStarted < WARM_SLICE_MS) {
                        warmPending.push(warmShaders(ctx.renderer, warmQueue.shift()!, ctx.camera as Camera, warmLimit, ctx.scene));
                    }
                    ctx.renderer.setRenderTarget(previous);
                    if (!warmQueue.length) {
                        void Promise.all(warmPending).then((results) => {
                            shaders = results.includes("timeout") ? "timeout" : results.includes("failed") ? "failed" : "ready";
                            warming = false;
                        });
                    }
                }
                skipped++;
                return "skip";
            }
            if (!governor.shouldDraw(nowMs, lastDrawn)) {
                skipped++;
                return "skip";
            }
            // (The gap since the last drawn frame, for the background budget while the view is in hand: `input-budget.ts`.)
            if (!recording) input.frameStart(nowMs, stamp, refreshMs, Math.max(governor.interval(nowMs / 1000), governor.displayInterval()));
            return "draw";
        },

        /**
         * The rest of the mount, in steps run before the first frame, each in its own task (a step returns true when it
         * is done, false to be called again next frame). The first frame waits for them, then the shader warm-up.
         */
        mountLater(steps: Array<() => boolean>) {
            const idle = mountSteps.length === 0;
            mountSteps = [...mountSteps, ...steps];
            // Each run is its own task (a message to ourselves), not inside an animation frame, where it would add to
            // every other lane's per-frame slices in one long task.
            const channel = typeof MessageChannel !== "undefined" ? new MessageChannel() : null;
            const next = () => (channel ? channel.port2.postMessage(0) : setTimeout(run, 0));
            const run = () => {
                const sliceStarted = performance.now();
                while (mountSteps.length && performance.now() - sliceStarted < MOUNT_SLICE_MS) {
                    if (mountSteps[0]()) mountSteps.shift();
                    else break;
                }
                if (mountSteps.length) next();
                else channel?.port1.close();
            };
            if (channel) channel.port1.onmessage = run;
            if (idle) next();
        },

        /** Asked by the frame loop when it stops (hidden); called back when visible again. */
        set onWake(callback: () => void) {
            governor.onWake = () => {
                // Unseen until now: the moment to bring the shader time's numbers back down, if they grew.
                shaderClock.rebase();
                callback();
            };
        },

        /** The scene is seen: the page shown, the world on screen, and the app's panel uncovered (`ark:visible`). */
        visible(): boolean {
            return governor.visible();
        },

        /** Called whenever that flips (the ambient sound sleeps with the drawing). */
        set onVisibleChange(callback: () => void) {
            governor.onVisibility = () => callback();
        },

        /** `ARK_TIME.value`: epoch seconds from a whole-window origin, the same phase for every viewer. */
        shaderTime(): number {
            return shaderClock.seconds(arkEpochSeconds());
        },

        /** `ARK_CLOCK.value`: the animals' idle clock, epoch seconds mod an hour. */
        animalClock(): number {
            return arkAnimalClock();
        },

        /** What moves on its own this frame (flights, follow, replay, talking, the opening): full rate while it does. */
        activity(busy: boolean, reducedMotion: boolean) {
            const now = performance.now() / 1000;
            // A recording (clips, golden shots) is the director's: every frame, never idle-capped.
            // Models coming in count as moving: their hand-over runs at the full rate, then the page settles.
            // (On the high tier models coming in count as moving: full rate. On a phone's tiers the reverse: the frames
            // take most of a throttled main thread, so while the view's models come in it may drop to 30 fps and leave
            // the loads the rest; measured on the real backfill, the loads were starved at 60 fps.)
            const loading = ctx.library.pending > 0;
            governor.setActivity({busy: busy || recording || now < busyUntil || wheel.active || (loading && ctx.tier() === "high"), reducedMotion});
        },

        /** Something will move for a while (an arrival's entrance): full rate until then. */
        busyFor(seconds: number) {
            busyUntil = Math.max(busyUntil, performance.now() / 1000 + seconds);
        },

        /** Frames run at the display's own rate (the tier check measures only these). */
        uncapped(): boolean {
            return governor.uncapped(performance.now() / 1000);
        },

        /** Battery saver or heat holds the tier down now (no resolution above the tier's own meanwhile). */
        powerCapped(): boolean {
            return governor.tierCap() !== null;
        },

        /** Full rate but for the frame pacing's own cap (`runtime/pace.ts` measures these). */
        drawsFull(): boolean {
            return governor.drawsFull(performance.now() / 1000);
        },

        /** The frame pacing's cap: 0, or a steady lower rate's ms between frames. */
        setPaceCap(ms: number) {
            governor.setPaceCap(ms);
        },

        /** OrbitControls' damping for this frame (per second, not per frame) and the wheel's glide. */
        controls(dt: number) {
            ctx.controls.dampingFactor = dampingFor(dt);
            wheel.step(dt);
        },

        /**
         * Whether an eye placed there would stand inside something the camera's body knows (a trunk, a crown, a rock, a
         * building), for choosing a close-up's view. What the view's target is inside is not counted (a pet indoors).
         */
        eyeBlocked(eye: {x: number; y: number; z: number}, target: {x: number; y: number; z: number}): boolean {
            const fill = ctx.fillShare(ctx.tier());
            for (const obstacle of obstaclesNow().near(eye.x, eye.z)) {
                if (obstacle.rank !== undefined && obstacle.rank >= fill) continue;
                if (inside(obstacle, target, 0.05)) continue;
                if (inside(obstacle, eye, CAMERA_RADIUS)) return true;
            }
            return false;
        },

        /** The chase camera's pull-in (`cast-eye.ts`): how far toward `to` (0–1) a sphere from `from` gets clear. */
        castEye: (from: {x: number; y: number; z: number}, to: {x: number; y: number; z: number}, radius: number) => castEye(obstaclesNow(), from, to, radius, ctx.fillShare(ctx.tier())),

        /**
         * Whether the straight line from an eye to a point of the animal it looks at passes under the ground: the half of
         * a close-up's line of sight that is asked by heights (`runtime/sight.ts` asks the drawn meshes for the rest). The
         * last `slack` metres before the animal are its own.
         */
        sightBlocked(eye: {x: number; y: number; z: number}, to: {x: number; y: number; z: number}, slack: number): boolean {
            const dx = to.x - eye.x;
            const dy = to.y - eye.y;
            const dz = to.z - eye.z;
            const span = Math.hypot(dx, dy, dz);
            const far = span - slack;
            if (!(far > 0.05)) return false;
            const groundAt = ctx.groundAt ?? heightAt;
            const steps = Math.min(Math.ceil(far / 0.9), 40);
            for (let i = 1; i <= steps; i++) {
                const t = ((i / steps) * far) / span;
                if (groundAt(eye.x + dx * t, eye.z + dz * t) > eye.y + dy * t + 0.05) return true;
            }
            return false;
        },

        /**
         * After the scene keeps the view over the world (its own hard floor): out of trees, rocks and buildings, and
         * over ground rising just round the eye. `closeUp`: by a small animal (only solid things push, by less).
         */
        collide(target: Vector3, dt: number, closeUp: boolean) {
            const obstacles = obstaclesNow();
            const fill = ctx.fillShare(ctx.tier());
            // The scene's rules (keepInWorld): under the sea it keeps its own floor; the eye's height over the ground
            // is a quarter of the view distance, 3 cm to 1.2 m.
            const diving = (ctx.groundAt ?? heightAt)(target.x, target.z) < -0.4 && target.y < -0.15;
            const clearance = Math.min(Math.max(ctx.camera.position.distanceTo(target) * 0.25, 0.03), 1.2);
            if (collideCamera(obstacles, ctx.camera.position, target, {dt, diving, clearance, closeUp, fill, ...(ctx.groundAt ? {ground: ctx.groundAt} : {})}) > 1e-4) collisions++;
        },

        /** The world scrolled into (true) or out of (false) the page's view. */
        onScreen(seen: boolean) {
            governor.setOnScreen(seen);
        },

        /** Following: the step to add to the target and the camera this frame. */
        follow(target: Vector3, aim: Vector3, dt: number) {
            return follow.step(target, aim, dt);
        },

        endFollow() {
            follow.reset();
        },

        /** One animal of a species seen this frame (the load order; a far model asked for once it is in view and near enough). */
        see(slug: string, distance: number, visible: boolean) {
            planner.see(slug, distance, visible);
        },

        /**
         * Who of `live` (the animals that would be drawn one by one) is outside now (`live-budget.ts`): at most the
         * tier's budget (the lighter view's: the low tier's), the same for every viewer, the reader's own and `pins`
         * always. Everyone else rests out of sight; the counts are untouched.
         */
        outside(animals: ReadonlyArray<{id: string; species_profile_id?: string | null; model_slug: string; mine?: boolean; zone: string}>, live: ReadonlySet<string>, pins: ReadonlySet<string>, lite: boolean, restingOf?: (id: string) => boolean): Set<string> {
            const budget = ARK_LIVE_BUDGET[lite ? "low" : (ctx.animalTier?.() ?? ctx.tier())];
            const epoch = arkEpochSeconds();
            restAt = {step: arkRestStep(epoch), budget};
            let candidates: Array<ArkLiveCandidate & {zone: string}> = [];
            const pinned = new Set<string>(pins);
            for (const animal of animals) {
                if (!live.has(animal.id)) continue;
                candidates.push({id: animal.id, group: animal.species_profile_id || `slug:${animal.model_slug}`, zone: animal.zone});
                if (animal.mine) pinned.add(animal.id);
            }
            const resting = restingOf ? (candidate: ArkLiveCandidate) => restingOf(candidate.id) : undefined;
            // Rule E first (the map's visible capacity per zone, the same on every device), then the tier's budget.
            // (From 1,000 animals aboard: a small Ark does not crowd a zone, and the table costs a second to build.)
            const capacity = animals.length >= RULE_E_FROM ? arkZoneCapacity() : null;
            if (capacity) candidates = arkWithinCapacity(candidates, capacity, epoch, pinned, resting);
            return arkOutside(candidates, budget, epoch, pinned, resting);
        },

        /**
         * The ids the rotation at `epoch` asks about first (resting at its roost?), as `outside` would ask at that step
         * with every answer not `known` yet taken as "not resting": a crowded kind's members in ring order until its quota,
         * the crowded zones' likewise. The warm-up's list (mobile performance lane): a few hundred of the Ark's thousands.
         * Should some turn out resting, the rest of what that step asks is asked then, as before. Pure: no state changes.
         * (`zonesFirst`: rule E's questions alone while any is open, `arkRestingAsks`: a relayout's rounds, PERF-WEB FRAME-1.)
         */
        restingAsks(animals: ReadonlyArray<{id: string; species_profile_id?: string | null; model_slug: string; mine?: boolean; zone: string}>, live: ReadonlySet<string>, pins: ReadonlySet<string>, lite: boolean, epoch: number, known: (id: string) => boolean | undefined, zonesFirst = false): string[] {
            const budget = ARK_LIVE_BUDGET[lite ? "low" : (ctx.animalTier?.() ?? ctx.tier())];
            const candidates: Array<ArkLiveCandidate & {zone: string}> = [];
            const pinned = new Set<string>(pins);
            for (const animal of animals) {
                if (!live.has(animal.id)) continue;
                candidates.push({id: animal.id, group: animal.species_profile_id || `slug:${animal.model_slug}`, zone: animal.zone});
                if (animal.mine) pinned.add(animal.id);
            }
            return arkRestingAsks(candidates, budget, epoch, pinned, animals.length >= RULE_E_FROM ? arkZoneCapacity() : null, known, zonesFirst);
        },

        /** Behaviour's world is built (who is resting at home is known now): lay the snapshot out again next frame. */
        restingReady() {
            if (restAt) restAt = {...restAt, step: -1};
        },

        /** The rotation moved on (a new step on the shared clock) or the budget changed: the snapshot is to be laid out again. */
        rotationDue(lite: boolean): boolean {
            if (!restAt) return false;
            return arkRestStep(arkEpochSeconds()) !== restAt.step || ARK_LIVE_BUDGET[lite ? "low" : (ctx.animalTier?.() ?? ctx.tier())] !== restAt.budget;
        },

        /**
         * The rotation moved on to a new step (not merely the budget changed). (PERF 12-18: its relayout waits too while
         * the warm-up has not worked all its answers out ahead, `runtime/relayout-wait.ts`.)
         */
        rotationStepDue(): boolean {
            return restAt !== null && arkRestStep(arkEpochSeconds()) !== restAt.step;
        },

        /** The far models to ask for up front: all, or (a big Ark) the tier's number of kinds nearest the view. */
        upfrontFar(slugs: string[], where: ReadonlyArray<{slug: string; x: number; z: number}>, always: readonly string[] = [], nearestOnly?: number): string[] {
            // (PERF audit 12-04: a touch device asks for its `always` and only this many more, the opening view's nearest.)
            const limit = nearestOnly === undefined ? FAR_UPFRONT[ctx.animalTier?.() ?? ctx.tier()] : new Set(always).size + nearestOnly;
            if (slugs.length <= limit) return slugs;
            const keep = new Set(always);
            for (const slug of always) upfront.add(slug);
            const target = ctx.controls.target;
            const nearest = new Map<string, number>();
            for (const at of where) {
                const d = Math.hypot(at.x - target.x, at.z - target.z);
                if (d < (nearest.get(at.slug) ?? Infinity)) nearest.set(at.slug, d);
            }
            // The herds' kinds always (their figures are drawn from afar), then the nearest.
            const rest = slugs.filter((slug) => !keep.has(slug)).sort((a, b) => (nearest.get(a) ?? Infinity) - (nearest.get(b) ?? Infinity) || (a < b ? -1 : 1));
            const chosen = [...slugs.filter((slug) => keep.has(slug)), ...rest.slice(0, Math.max(limit - keep.size, 0))];
            for (const slug of chosen) upfront.add(slug);
            return chosen;
        },

        /** The species drawn with their near model this frame (the budget lets the others' near levels go first). */
        usedNear(slugs: Set<string>) {
            const now = performance.now() / 1000;
            slugs.forEach((slug) => lastNear.set(slug, now));
        },

        /** The instance caps for the tier (the lighter view's are the low tier's). */
        caps(tier: QualityTier, lite: boolean): ArkCaps {
            return arkCaps(lite ? "low" : tier);
        },

        /**
         * A mesh the scene just added (a species' instances, a rig's): if its material's shader is new, it is not drawn
         * (another layer) until the shader is compiled in parallel, instead of the frame that first draws it stalling
         * on the compile (seconds on a slow phone). A material whose program is already in use is drawn at once.
         */
        prepare(mesh: Mesh) {
            const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            // (WEBGPU: no program record to read: held and compiled ahead (`compileAsync`) like a new shader.)
            const ready = process.env.ARK_GPU !== "webgpu" && materials.every((material) => (ctx.renderer.properties.get(material) as {currentProgram?: {isReady?: () => boolean}}).currentProgram?.isReady?.() === true);
            if (ready) return;
            const layers = mesh.layers.mask;
            mesh.layers.set(HELD_LAYER);
            const target = ctx.renderTarget();
            const previous = ctx.renderer.getRenderTarget();
            if (target) ctx.renderer.setRenderTarget(target);
            void warmShaders(ctx.renderer, mesh, ctx.camera as Camera, 3000, ctx.scene).then(() => {
                mesh.layers.mask = layers;
                // (Shown now, ready or past its limit: the shader hold never leaves it out again, `hold.ts`.)
                if (hold) for (const material of materials) hold.allow(material);
            });
            ctx.renderer.setRenderTarget(previous);
        },

        /**
         * The memory check's reading (`streaming/tiers.ts` stepRenderScale): the JS heap's floor over the last half
         * minute (not one reading: that is mostly garbage a collection is about to take), and the animal models' GPU
         * own geometries and skins, which have their own ceiling (`enforceBudget`) and are no reason to pull the render
         * distance in: left out of the scenery's estimate (`memory.ts` sceneMemory).
         */
        memoryReading(): {heapFloorMB: number | null} {
            return {heapFloorMB: heapFloor.floor(performance.now() / 1000)};
        },

        /** The animal models' own geometries and skins (every loaded level's), for the scenery's estimate to leave out. */
        modelObjects(): {geometries: Set<object>; textures: Set<object>} {
            const geometries = new Set<object>();
            const textures = new Set<object>();
            for (const level of ctx.library.levels()) {
                const model = ctx.library.get(level.slug);
                const own = level.level === "near" ? model?.near : model?.far;
                if (own?.geometry) geometries.add(own.geometry);
                if (own?.map) textures.add(own.map);
            }
            return {geometries, textures};
        },

        /** The tier changed: skins loaded from now on are fitted to it; its new shader variants are compiled before the next draw. */
        tierChanged(tier: QualityTier) {
            ctx.library.fit = fitFor(tier);
            if (firstFrameMs !== null && !warming) shaders = "pending";
        },

        /** After the frame is drawn: the paced hand-over, the budget, the bar and the button. */
        drawnFrame(nowMs: number, inset: number) {
            const now = nowMs / 1000;
            drawn++;
            lastDrawn = nowMs;
            if (firstFrameMs === null) firstFrameMs = Math.round(nowMs - started);
            if (now - heapReadAt >= 0.25) {
                heapReadAt = now;
                const used = (performance as Performance & {memory?: {usedJSHeapSize?: number}}).memory?.usedJSHeapSize;
                if (typeof used === "number") heapFloor.sample(now, used / 2 ** 20);
            }
            // From the first frame on, a new material's shader is compiled beside the frames, never inside one.
            if (hold) {
                hold.active = true;
                compileHeld();
                if (drawn % 120 === 60) warmLate();
                else if (ctx.variantFogSoon?.()) warmFogs(FOG_WARM_SOON_MS);
                else if (drawn % 4 === 2) warmFogs(FOG_WARM_SLICE_MS);
                if (drawn % 2400 === 1200) fogRewarm();
                // (New parts, the town joining, a part streamed in: theirs too.)
                else if (fogsAllWarmed && drawn % 240 === 120 && !ctx.scene.children.every((part) => fogWarmed.has(part))) fogsAllWarmed = false;
            }
            // Far models for what the view draws as models (the tier's nearest kinds in view), nearest first; the rest
            // when the camera comes to them. A few times a second is enough.
            if (drawn % 8 === 1) {
                if (!viewSettled && viewIsComplete()) viewSettled = true;
                // The starting view asks for its nearest 60 kinds first; once those are in, the tier's full number.
                const kinds = FAR_IN_VIEW[ctx.animalTier?.() ?? ctx.tier()];
                inView = planner.nearestVisible(viewSettled ? kinds : Math.min(FIRST_VIEW_KINDS, kinds));
                for (const slug of inView) if (ctx.library.has(slug)) ctx.library.request(slug, "far");
                // Queued far models of kinds the camera has left (the opening flight's path) give way to what is in view.
                if (drawn % 64 === 1) pruned += ctx.library.prune((slug, level) => level === "near" || planner.recent(slug) || upfront.has(slug));
            }
            planner.endFrame();
            pace.begin();
            ctx.library.drain(() => pace.allows(), () => pace.ran());
            enforceBudget(now);
            const pending = ctx.library.pending;
            if (pending === 0) asked = 0;
            else asked = Math.max(asked, pending);
            if (ui) {
                ui.setInset(inset);
                ui.setLoading(pending, asked, now);
                ui.setReset(ctx.awayFromHome());
            }
            if (!recording) queueMicrotask(endFrame);
        },

        /**
         * The reader's hand on the view (`input-budget.ts`): `holdInteraction(reason)` (player control holds "control"),
         * `interacting()` and `backgroundBudgetMs()`. OrbitControls' drags and wheel hold it already.
         */
        input,

        handle: {
            setVisible: (visible: boolean) => governor.setHostVisible(visible),
            setPower: (power: Partial<ArkPower> | null) => governor.setHostPower(power),
            receive: (message: unknown) => {
                const visible = parseVisibleMessage(message);
                if (visible !== null) {
                    governor.setHostVisible(visible);
                    return true;
                }
                const power = parsePowerMessage(message);
                if (power !== undefined) {
                    governor.setHostPower(power);
                    return true;
                }
                return false;
            },
            resetView,
            runtime: (): ArkRuntimeStats => {
                const levels = ctx.library.levels();
                const budget = arkBudget(ctx.tier());
                return {
                    mode: governor.mode(performance.now() / 1000),
                    visible: governor.visible(),
                    power: governor.power(),
                    powerTier: governor.tierCap(),
                    firstFrameMs,
                    shaders,
                    modelTextureMB: Math.round(levels.reduce((sum, level) => sum + level.texture, 0) / 2 ** 20 * 10) / 10,
                    modelGeometryMB: Math.round(levels.reduce((sum, level) => sum + level.geometry, 0) / 2 ** 20 * 10) / 10,
                    budget: {textureMB: budget.textureMB, geometryMB: budget.geometryMB},
                    evicted,
                    farSkins: {released: farReleased.size, releasedMB: Math.round(Array.from(farReleased.values()).reduce((sum, bytes) => sum + bytes, 0) / 2 ** 20 * 10) / 10, everReleased: farSkinsReleased, onGpuMB: Math.round(skinsOnGpu / 2 ** 20 * 10) / 10},
                    pending: ctx.library.pending,
                    drawn,
                    skipped,
                    collisions,
                    viewComplete: viewIsComplete(),
                    viewKinds: inView.length,
                    pruned,
                    shaderHold: hold ? {...hold.stats(), warmedAhead: lateWarmed, fogWarmed: fogWarmedParts} : null,
                    display: {hz: Math.round(1000 / (refreshPeriod(stampGaps, stampCount) || Infinity)), capMs: Math.round(governor.displayInterval() * 10) / 10},
                    interaction: {interacting: input.interacting(), holds: input.reasons(), backgroundMs: Math.round(input.backgroundBudgetMs() * 10) / 10}
                };
            }
        } satisfies ArkRuntimeHandle,

        dispose() {
            for (const name of inputs) ctx.canvas.removeEventListener(name, onInput, {capture: true});
            ctx.controls.removeEventListener("start", holdControls);
            ctx.controls.removeEventListener("end", releaseControls);
            ctx.canvas.removeEventListener("lostpointercapture", releaseControls);
            window.removeEventListener("blur", releaseControls);
            releaseControls();
            stopPower();
            wheel.dispose();
            hold?.dispose();
            ui?.dispose();
            governor.onWake = () => undefined;
            governor.onPower = () => undefined;
        }
    };
}
