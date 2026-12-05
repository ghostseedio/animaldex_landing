/**
 * Progressive loading (runtime lane, docs/ark/runtime.md).
 *
 * - **Order:** the model queue (`models.ts`) takes the next species by
 *   where the camera is: animals in view and close first, then in view and
 *   far, then out of view, then those not seen at all (micro species not yet
 *   drawn, the deep, the underground) last. Re-ranked each time a load ends,
 *   so a turn of the camera changes what comes next.
 * - **Pace:** a finished model is handed to the scene (and its skin uploaded
 *   to the GPU) a few at a time per frame, inside a small time budget, so a
 *   burst of loads never stalls a frame.
 * - **First frame:** the scene's shaders are compiled in parallel
 *   (`compileAsync`, KHR_parallel_shader_compile) before the first draw,
 *   instead of blocking the first frame's first use of each.
 */

import {BufferAttribute, BufferGeometry, Mesh, MeshBasicMaterial, PerspectiveCamera, Plane, Scene, WebGLRenderTarget, type Camera, type Material, type Object3D, type WebGLRenderer} from "three";

import {gpuService, type NodeWarm} from "@/ark-scene/gpu/ports";

type Sighting = {distance: number; visible: boolean; frame: number};

/** Seen within this many frames counts as seen now. */
const FRESH_FRAMES = 30;
/** Out of view weighs this many times its distance. */
const OUT_OF_VIEW = 3;
/** Never seen (or not for a while): after everything that is. */
const UNSEEN = 1e6;

export class LoadPlanner {
    private frame = 0;
    private readonly seen = new Map<string, Sighting>();
    /** One animal of a species this frame: how far from the camera, and whether it is in view. */
    see(slug: string, distance: number, visible: boolean) {
        const known = this.seen.get(slug);
        if (known && known.frame === this.frame) {
            if (visible && !known.visible) {
                known.visible = true;
                known.distance = distance;
            } else if (visible === known.visible && distance < known.distance) {
                known.distance = distance;
            }
            return;
        }
        this.seen.set(slug, {distance, visible, frame: this.frame});
    }

    endFrame() {
        this.frame++;
    }

    /** The kinds seen in view this frame, nearest first, at most `limit` (the ones drawn as models). */
    nearestVisible(limit: number): string[] {
        const list: Array<[string, number]> = [];
        this.seen.forEach((known, slug) => {
            if (known.visible && known.frame === this.frame) list.push([slug, known.distance]);
        });
        list.sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1));
        return list.slice(0, limit).map(([slug]) => slug);
    }

    /** Seen at all lately (in view or not): still wanted by the scene. */
    recent(slug: string, frames = 120): boolean {
        const known = this.seen.get(slug);
        return Boolean(known && this.frame - known.frame <= frames);
    }

    /** The species' nearest animal in view lately (m), or Infinity. */
    nearestInView(slug: string): number {
        const known = this.seen.get(slug);
        return known && known.visible && this.frame - known.frame <= FRESH_FRAMES ? known.distance : Infinity;
    }

    /** Lower first. Near and far of one species rank together (the far one is asked for first). */
    priority(slug: string, level: "near" | "far"): number {
        const known = this.seen.get(slug);
        const base = !known || this.frame - known.frame > FRESH_FRAMES ? UNSEEN : known.distance * (known.visible ? 1 : OUT_OF_VIEW);
        // A near level only ever matters close by; just behind its own far level.
        return base + (level === "near" ? 0.5 : 0);
    }
}

/**
 * Compile every shader the scene has now, in parallel where the browser can (KHR_parallel_shader_compile), and
 * resolve when they are ready or after `timeoutMs` (a driver without the extension: the first frame compiles the
 * rest, as before). Never rejects, and never throws later: three's own `compileAsync` polls `currentProgram.isReady()`
 * on a timer and throws (uncaught) when a material it is waiting on is disposed or loses its program meanwhile (the
 * town joining the one world, decision 153: a release fix). So the polling is done here, guarded: a material with no
 * program (or one whose check throws) is nothing to wait for, and the polling stops when this settles.
 */
export function warmShaders(renderer: WebGLRenderer, scene: Object3D, camera: Camera, timeoutMs = 5000, lightsFrom: Object3D | null = null): Promise<"ready" | "timeout" | "failed"> {
    return new Promise((resolve) => {
        let settled = false;
        let poll: ReturnType<typeof setTimeout> | null = null;
        const finish = (how: "ready" | "timeout" | "failed") => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            if (poll !== null) clearTimeout(poll);
            resolve(how);
        };
        const timer = setTimeout(() => finish("timeout"), timeoutMs);
        // WEBGPU: the node renderer's own parallel compile (its pipelines made off the frame), awaited, on the render
        // objects the frame draws (`gpu/webgpu/warm.ts`: not r170's own keys for a part of the scene, all made again).
        if (process.env.ARK_GPU === "webgpu") {
            const warm = gpuService<NodeWarm>("core:warm");
            if (!warm) {
                finish("failed");
                return;
            }
            warm(renderer, scene, camera, lightsFrom).then(() => finish("ready"), () => finish("failed"));
            return;
        }
        try {
            const gl = renderer as unknown as {
                compile?: (scene: Object3D, camera: Camera, target?: Object3D | null) => unknown;
                properties?: {get: (material: object) => {currentProgram?: {isReady?: () => boolean} | null} | undefined};
            };
            if (typeof gl.compile !== "function" || !gl.properties) {
                finish("failed");
                return;
            }
            // (Programs created now, compiling in the driver's own time where it can.)
            const compiled = compileClipping(renderer as unknown as ClipCompileRenderer, scene, camera, lightsFrom);
            if (!(compiled instanceof Set)) {
                finish("failed");
                return;
            }
            const pending = new Set<object>(compiled as Set<object>);
            const check = () => {
                poll = null;
                if (settled) return;
                pending.forEach((material) => {
                    let ready = true;
                    try {
                        const program = gl.properties!.get(material)?.currentProgram;
                        // (Disposed or replaced while it warmed: no program to wait for.)
                        ready = !program || typeof program.isReady !== "function" || program.isReady();
                    } catch {
                        ready = true;
                    }
                    if (ready) pending.delete(material);
                });
                if (pending.size === 0) finish("ready");
                else poll = setTimeout(check, 10);
            };
            poll = setTimeout(check, 0);
        } catch {
            finish("failed");
        }
    });
}

/**
 * PERF 12-05: three's `compile` keys each program on the clipping state the renderer's last draw left behind (only a
 * draw sets it, material by material): the burrow cutaway's clipped materials (the ground, the grass, the plants,
 * `layers-scene.ts` clip: four planes kept for good) were warmed for no planes, and their programs made again in the
 * frame that first drew them for the warmed fog (mid phone, follow-cam dive: the ground's chunks and the foliage, ten
 * programs). So what is compiled together is what clips alike, and the renderer is first left in that clipping state by
 * one draw of nothing of its own (a triangle of no area, a 1×1 target, a camera of its own; the renderer's frame and draw
 * counts given back).
 */
export type ClipCompileRenderer = {
    compile: (scene: Object3D, camera: Camera, target?: never) => unknown;
    render?: (scene: Object3D, camera: Camera) => void;
    getRenderTarget?: () => unknown;
    setRenderTarget?: (target: never) => void;
    info?: {render: object};
    localClippingEnabled?: boolean;
};

/** How a material clips: "" not at all, else its planes and whether it keeps their intersection ("4i"). */
export function clipKeyOf(material: Material | null | undefined, localClipping: boolean): string {
    const planes = localClipping ? material?.clippingPlanes : null;
    return planes && planes.length ? `${planes.length}${material!.clipIntersection ? "i" : ""}` : "";
}

function clipKeysUnder(object: Object3D, localClipping: boolean, into: Set<string>): Set<string> {
    object.traverse((child) => {
        const material = (child as Mesh).material as Material | Material[] | undefined;
        if (!material) return;
        if (Array.isArray(material)) for (const one of material) into.add(clipKeyOf(one, localClipping));
        else into.add(clipKeyOf(material, localClipping));
    });
    return into;
}

type Primer = {target: WebGLRenderTarget; camera: PerspectiveCamera; scenes: Map<string, Scene>};
const primers = new WeakMap<object, Primer>();

/** The renderer left in the clipping state a material clipping as `key` draws with (one draw of nothing). */
export function primeClipping(renderer: ClipCompileRenderer, key: string) {
    if (!renderer.render || !renderer.getRenderTarget || !renderer.setRenderTarget || !renderer.info) return;
    let primer = primers.get(renderer);
    if (!primer) primers.set(renderer, (primer = {target: new WebGLRenderTarget(1, 1, {depthBuffer: false}), camera: new PerspectiveCamera(), scenes: new Map()}));
    let scene = primer.scenes.get(key);
    if (!scene) {
        const material = new MeshBasicMaterial({colorWrite: false, depthWrite: false, depthTest: false, fog: false});
        const planes = parseInt(key, 10) || 0;
        if (planes) {
            material.clippingPlanes = Array.from({length: planes}, () => new Plane());
            material.clipIntersection = key.endsWith("i");
        }
        // One triangle of no area (no fragment drawn): an empty range is left out before three's set-up
        // (`empty-draws.ts`), which is where the clipping state is set.
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new BufferAttribute(new Float32Array(9), 3));
        const mesh = new Mesh(geometry, material);
        mesh.frustumCulled = false;
        primer.scenes.set(key, (scene = new Scene()));
        scene.add(mesh);
    }
    const info = renderer.info.render;
    const counts = {...info};
    const previous = renderer.getRenderTarget();
    try {
        renderer.setRenderTarget(primer.target as never);
        renderer.render(scene, primer.camera);
    } finally {
        renderer.setRenderTarget(previous as never);
        // (The scene keys caches on the renderer's frame count: this draw is not a frame.)
        Object.assign(info, counts);
    }
}

/**
 * `renderer.compile(object, camera, lightsFrom)` with each program keyed on the clipping its material draws with: a
 * part that clips one way is compiled at once, a mixed one child by child (a mixed object with a material of its own,
 * once for each way). The materials compiled, as `compile` returns them.
 */
export function compileClipping(renderer: ClipCompileRenderer, object: Object3D, camera: Camera, lightsFrom: Object3D | null, primed: {key: string | null} = {key: null}): Set<object> | null {
    if (renderer.localClippingEnabled !== true) {
        const compiled = renderer.compile(object, camera, lightsFrom as never);
        return compiled instanceof Set ? (compiled as Set<object>) : null;
    }
    const out = new Set<object>();
    let failed = false;
    const compile = (part: Object3D, key: string) => {
        if (primed.key !== key) {
            primeClipping(renderer, key);
            primed.key = key;
        }
        const compiled = renderer.compile(part, camera, lightsFrom as never);
        if (compiled instanceof Set) compiled.forEach((material) => out.add(material as object));
        else failed = true;
    };
    const walk = (part: Object3D) => {
        const keys = clipKeysUnder(part, true, new Set());
        if (keys.size === 0) return;
        if (keys.size === 1) {
            compile(part, keys.values().next().value as string);
            return;
        }
        if ((part as Mesh).material) {
            keys.forEach((key) => compile(part, key));
            return;
        }
        for (const child of part.children) walk(child);
    };
    walk(object);
    return failed ? null : out;
}

/** A per-frame time budget: `spend(work)` runs work while the budget lasts (always at least once a frame). */
export class FrameBudget {
    private started = 0;
    private runs = 0;

    constructor(private readonly ms: number, private readonly now: () => number = () => performance.now()) {}

    begin() {
        this.started = this.now();
        this.runs = 0;
    }

    /** May one more piece of work run this frame? */
    allows(): boolean {
        return this.runs === 0 || this.now() - this.started < this.ms;
    }

    ran() {
        this.runs++;
    }
}

/**
 * PERF 12-05 (`runtime/index.ts` warmFogs): the programs of a scene's parts for each fog it switches to (under water,
 * `FogExp2`: three keys a program on the fog's kind), then for the fog it has now, so every material is left with the
 * program it draws with. Parts begun while within `budgetMs`, each once (`done`); the scene's fog always given back.
 * Returns whether every part of the scene is done.
 */
export function warmFogVariants<S extends Object3D & {fog: unknown}>(
    renderer: ClipCompileRenderer,
    scene: S,
    camera: Camera,
    fogs: ReadonlyArray<unknown>,
    done: WeakSet<Object3D>,
    budgetMs: number,
    now: () => number = () => performance.now()
): boolean {
    const own = scene.fog;
    // (Under one of them now: those programs are the ones drawn.)
    if (!fogs.length || (own && fogs.includes(own))) return false;
    const started = now();
    // (Each part compiled as its materials clip, `compileClipping`.)
    const primed = {key: null as string | null};
    try {
        for (const part of scene.children) {
            if (now() - started > budgetMs) break;
            if (done.has(part)) continue;
            done.add(part);
            for (const fog of fogs) {
                scene.fog = fog;
                compileClipping(renderer, part, camera, scene, primed);
            }
            scene.fog = own;
            compileClipping(renderer, part, camera, scene, primed);
        }
    } catch {
        // (A part disposed meanwhile: the rest next time.)
    } finally {
        scene.fog = own;
    }
    return scene.children.every((part) => done.has(part));
}
