/**
 * WEBGPU: the renderer core in the node build. Its ports (`gpu/ports.ts`, names `core:*`) and the fixes three r170's
 * node renderer needs to draw the scene the WebGL renderer draws.
 */
import {AnalyticLightNode, BufferGeometry, DirectionalLight, InstancedBufferGeometry, MeshBasicNodeMaterial, Node, NodeBuilder, PMREMGenerator, type Points, UniformArrayNode, UniformNode, WebGPURenderer, type Material, type Object3D, type Scene} from "three/webgpu";
import {abs, add, float, vec3} from "three/tsl";
import {registerGpuPort, registerGpuService} from "@/ark-scene/gpu/ports";
import {bindArkFogScene} from "@/ark-scene/gpu/webgpu/fog";
import {setArkKeyLight} from "@/ark-scene/gpu/webgpu/lights";
import {emptyDraw} from "@/ark-scene/runtime/empty-draws";
import {sizedPointsFor} from "@/ark-scene/gpu/webgpu/sized-points";
import {installEnvironmentRotation} from "@/ark-scene/gpu/webgpu/env-rotation";
import {sunColour, sunDirectionWorld} from "@/ark-scene/gpu/webgpu/uniforms";

/**
 * r170: a light whose shadow is turned off (the scene's lights do, `lighting.ts` stepShadowMap) has its shadow disposed
 * at every material's setup after, though the first left nothing to dispose (`null.dispose`, the material never built),
 * and one turned on again reused the disposed shadow. Its shadow let go once, and made anew when it is on again.
 */
type LightNodeShadow = {light: {castShadow: boolean}; shadowNode: {dispose: () => void} | null; shadowColorNode: unknown; baseColorNode: unknown; colorNode: unknown};
const lightProto = AnalyticLightNode.prototype as unknown as {setup: (this: LightNodeShadow, builder: unknown) => unknown};
const lightSetup = lightProto.setup;
lightProto.setup = function (this: LightNodeShadow, builder: unknown) {
    if (!this.light.castShadow && this.shadowNode !== null) {
        this.shadowNode.dispose();
        this.shadowNode = null;
        this.shadowColorNode = null;
        if (this.baseColorNode) this.colorNode = this.baseColorNode;
    }
    return lightSetup.call(this, builder);
};

/**
 * A geometry's disposals counted (`arkGen`): a render object drawing one disposed since makes its buffers again
 * (`backend-fixes.ts` fixRenderObjects).
 */
const geometryProto = BufferGeometry.prototype as BufferGeometry & {arkGen?: number};
const disposeGeometry = geometryProto.dispose;
geometryProto.dispose = function (this: BufferGeometry & {arkGen?: number}) {
    this.arkGen = (this.arkGen ?? 0) + 1;
    return disposeGeometry.call(this);
};

/**
 * r170's PMREM `fromScene` before the backend is up (the lighting makes the sky's light as the scene mounts, before the
 * node renderer's async init is done) drew nothing: every `render` before init is dropped. The sky's light, most of the
 * scene's light, was black until the sky next changed enough to be made again (coordinator 70, 12-05: "WebGPU about 32 vs
 * 80 mean brightness"). As r171's `fromSceneAsync`: the target returned at once, drawn as soon as the backend is up.
 */
type Target = {depthBuffer: boolean; texture: {addEventListener: (type: string, listener: () => void) => void}};
type Pmrem = {
    _renderer: {_initialized: boolean; init: () => Promise<unknown>; getRenderTarget: () => unknown; setRenderTarget: (target: unknown) => void};
    _setSize: (size: number) => void;
    _allocateTargets: () => Target;
    _sceneToCubeUV: (scene: unknown, near: number, far: number, target: Target) => void;
    _blur: (target: Target, lodIn: number, lodOut: number, sigma: number) => void;
    _applyPMREM: (target: Target) => void;
    _cleanup: (target: Target) => void;
    fromScene: (scene: unknown, sigma?: number, near?: number, far?: number) => Target;
};
const pmremProto = PMREMGenerator.prototype as unknown as Pmrem;
const fromScene = pmremProto.fromScene;
pmremProto.fromScene = function (this: Pmrem, scene: unknown, sigma = 0, near = 0.1, far = 100) {
    const renderer = this._renderer;
    if (renderer._initialized) return fromScene.call(this, scene, sigma, near, far);
    this._setSize(256);
    const target = this._allocateTargets();
    target.depthBuffer = true;
    let gone = false;
    target.texture.addEventListener("dispose", () => {
        gone = true;
    });
    // (Drawn later, but of the scene as it is now: the caller may change it the moment this returns. The lighting's day
    // sky shows its dome, makes its light and hides the dome again, all at once: drawn as it was by then, black.)
    const asCalled = sceneState(scene as StateScene, true);
    const draw = () => {
        if (gone) return;
        const before = renderer.getRenderTarget();
        const now = sceneState(scene as StateScene, false);
        applySceneState(asCalled);
        try {
            this._setSize(256);
            this._sceneToCubeUV(scene, near, far, target);
            if (sigma > 0) this._blur(target, 0, 0, sigma);
            this._applyPMREM(target);
            this._cleanup(target);
        } finally {
            applySceneState(now);
            renderer.setRenderTarget(before);
        }
    };
    // (Drawn before anything samples it: the caller puts the texture in the scene at once (scene.environment), and a
    // render target's texture sampled before its first draw is made as a plain texture by r170, every draw into it
    // after lost: the day's light stayed black. So at the start of the renderer's next render (`renderer.ts`), or when
    // init is done, whichever comes first.)
    const pending = pendingPmrem(renderer);
    pending.push(draw);
    void renderer.init().then(() => drawPendingPmrem(renderer));
    return target;
};
/** PMREMs asked for before `renderer` was up, not drawn yet. */
function pendingPmrem(renderer: object): Array<() => void> {
    const holder = renderer as {arkPendingPmrem?: Array<() => void>};
    return (holder.arkPendingPmrem ??= []);
}

/** Draw the PMREMs asked for before `renderer` was up (once it is): before its next render samples them. */
export function drawPendingPmrem(renderer: object): void {
    const holder = renderer as {arkPendingPmrem?: Array<() => void>; _initialized?: boolean};
    if (!holder._initialized || !holder.arkPendingPmrem?.length) return;
    const draws = holder.arkPendingPmrem.splice(0);
    for (const draw of draws) draw();
}

/** The patched `fromScene` (for tests: their three may be another copy of the module). */
export const arkPmremFromScene = pmremProto.fromScene;

type StateObject = {visible: boolean; position: {clone: () => unknown; copy: (v: never) => unknown}; quaternion: {clone: () => unknown; copy: (v: never) => unknown}; scale: {clone: () => unknown; copy: (v: never) => unknown}; material?: unknown};
type StateScene = {traverse: (f: (o: StateObject) => void) => void};
type Held = {value: unknown};
type SceneState = {objects: Array<[StateObject, boolean, unknown, unknown, unknown]>; uniforms: Array<[Held, unknown]>};

/** A uniform's value as it is now: a number as is, a texture by reference, a vector or colour (or a list of them) copied. */
function heldValue(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(heldValue);
    const v = value as {isTexture?: boolean; clone?: () => unknown} | null;
    if (v && typeof v === "object" && !v.isTexture && typeof v.clone === "function") return v.clone();
    return value;
}

/**
 * What a deferred PMREM draw needs of `scene`: each object's visibility and place, each material's uniform values,
 * copied (`copy`: the state it was asked for) or as the objects themselves (to put back after: code keeps those).
 */
function sceneState(scene: StateScene, copy: boolean): SceneState {
    const state: SceneState = {objects: [], uniforms: []};
    const seen = new Set<unknown>();
    scene.traverse((o) => {
        state.objects.push([o, o.visible, o.position.clone(), o.quaternion.clone(), o.scale.clone()]);
        for (const material of ([] as unknown[]).concat(o.material ?? [])) {
            const uniforms = (material as {uniforms?: Record<string, Held>} | null)?.uniforms;
            if (!uniforms || seen.has(uniforms)) continue;
            seen.add(uniforms);
            for (const held of Object.values(uniforms)) if (held && typeof held === "object" && "value" in held) state.uniforms.push([held, copy ? heldValue(held.value) : held.value]);
        }
    });
    return state;
}

function applySceneState(state: SceneState): void {
    for (const [o, visible, position, quaternion, scale] of state.objects) {
        o.visible = visible;
        o.position.copy(position as never);
        o.quaternion.copy(quaternion as never);
        o.scale.copy(scale as never);
    }
    for (const [held, value] of state.uniforms) held.value = value;
}

/**
 * r170 binds every sampled texture through a view of all its aspects; a depth texture with a stencil (the scene pass's
 * depth on medium and high, where the planar shadows test the stencil: `post-chain.ts`) can only be sampled through
 * its depth aspect: the bind group was invalid (the photo's depth of field reads it, LOOK 12-05). A binding's view
 * (the only views made with an explicit "all"; render attachments ask for none) of such a texture: its depth.
 */
type ViewDescriptor = {aspect?: string} & Record<string, unknown>;
const gpuTexture = (globalThis as {GPUTexture?: {prototype: {format: string; createView: (descriptor?: ViewDescriptor) => unknown}}}).GPUTexture;
if (gpuTexture) {
    const createView = gpuTexture.prototype.createView;
    gpuTexture.prototype.createView = function (this: {format: string}, descriptor?: ViewDescriptor) {
        const withStencil = this.format === "depth24plus-stencil8" || this.format === "depth32float-stencil8";
        return createView.call(this, withStencil && descriptor?.aspect === "all" ? {...descriptor, aspect: "depth-only"} : descriptor);
    };
}

/**
 * An instanced geometry's `instanceCount` is Infinity until set (three's default); the WebGL renderer draws as many as
 * its instanced attributes hold, r170's node renderer passed Infinity to the draw (a thrown draw). The same limit here.
 */
Object.defineProperty(InstancedBufferGeometry.prototype, "instanceCount", {
    configurable: true,
    get(this: InstancedBufferGeometry & {arkInstanceCount?: number}) {
        const asked = this.arkInstanceCount ?? Infinity;
        if (asked !== Infinity) return asked;
        let most = Infinity;
        for (const name in this.attributes) {
            const attribute = this.attributes[name] as {isInstancedBufferAttribute?: boolean; meshPerAttribute?: number; count: number};
            if (attribute.isInstancedBufferAttribute) most = Math.min(most, attribute.count * (attribute.meshPerAttribute ?? 1));
        }
        return most === Infinity ? 0 : most;
    },
    set(this: InstancedBufferGeometry & {arkInstanceCount?: number}, value: number) {
        this.arkInstanceCount = value;
    }
});

/**
 * A geometry with nothing in it yet (no attribute, no index, an open draw range): a mesh made before its data arrives
 * (WebGL's `renderBufferDirect` returns early on it). r170 would build it, warn of every attribute its material reads
 * ("Vertex attribute position not found on geometry") and draw nothing: left out of the draws and the pre-compile until
 * its attributes exist; its build is made then.
 */
export function noVertices(geometry: object | null | undefined): boolean {
    const g = geometry as {index?: unknown; attributes?: Record<string, unknown>; drawRange?: {count: number}} | null | undefined;
    if (!g || g.index || !g.attributes) return false;
    for (const name in g.attributes) return false;
    return !Number.isFinite(g.drawRange?.count ?? Infinity);
}

/**
 * The unlit look on a geometry without normals (the ports' quads, a sheet of mist, the surf). r170's basic material
 * sets up the scene's lights (`lights = true`) though its lighting model keeps none of them (no light map, ambient
 * occlusion or environment: its light is the colour itself), and the hemisphere light's node reads the normal: a
 * warning on every build ("TSL.NormalNode: Vertex attribute normal not found on geometry"). Built without the lights
 * there: the same colour, no warning.
 */
const basicLighting = MeshBasicNodeMaterial.prototype.setupLighting;
MeshBasicNodeMaterial.prototype.setupLighting = function (this: MeshBasicNodeMaterial, builder: NodeBuilder) {
    const geometry = (builder as unknown as {geometry?: BufferGeometry | null}).geometry;
    const own = this as MeshBasicNodeMaterial & {lightMap?: unknown; aoMap?: unknown; envMap?: unknown; aoNode?: unknown; envNode?: unknown; lightsNode?: unknown};
    const unlit = geometry && !geometry.hasAttribute("normal") && this.lights && !own.lightsNode && !own.lightMap && !own.aoMap && !own.envMap && !own.aoNode && !own.envNode;
    if (!unlit) return basicLighting.call(this, builder);
    this.lights = false;
    try {
        return basicLighting.call(this, builder);
    } finally {
        this.lights = true;
    }
};

/**
 * A look not ported yet (a GLSL ShaderMaterial) is not drawn by the node renderer (three would draw an empty material
 * instead, or fail on its attributes): left out, each counted once (`arkGpuUnported`), until its lane's port takes its place.
 */
const unported = new Set<string>();
type ObjectStep = (object: Object3D, material: Material, ...rest: unknown[]) => unknown;
const renderer = Object.getPrototypeOf(WebGPURenderer.prototype) as {_renderObjectDirect: ObjectStep; _createObjectPipeline: ObjectStep};
const renderDirect = renderer._renderObjectDirect;
renderer._renderObjectDirect = function (this: unknown, object: Object3D, material: Material, ...rest: unknown[]) {
    // (PERF, high-tier CPU: nothing to draw, left out before r170's per-object set-up, its nodes, bindings, uniform
    // writes and pipeline, as `skipEmptyDraws` does in the WebGL build: an instanced mesh with no instance (the animals'
    // planar shadows and recipes, ~20% of a high-tier frame's draws on the real snapshot), a batch with nothing in
    // view, an empty range. Its build is made when it first has something to draw, shared as its key is.)
    if (emptyDraw((object as Object3D & {geometry?: object}).geometry, object, rest[3] as {start: number; count: number} | null)) return;
    if (noVertices((object as Object3D & {geometry?: object}).geometry)) return;
    // (A PointsMaterial cloud: drawn by its sized stand-in, `sized-points.ts`; WebGPU's points are a pixel wide.)
    const cloud = (object as Object3D & {isPoints?: boolean}).isPoints ? sizedPointsFor(object as Points, material) : null;
    if (cloud) {
        if (emptyDraw(cloud.geometry, cloud, null)) return;
        return renderDirect.call(this, cloud, cloud.material as Material, rest[0], rest[1], rest[2], null, ...rest.slice(4));
    }
    const m = material as Material & {isShaderMaterial?: boolean; isNodeMaterial?: boolean};
    if (m.isShaderMaterial && !m.isNodeMaterial) {
        if (!unported.has(m.name || object.name || m.uuid)) unported.add(m.name || object.name || m.uuid);
        return;
    }
    return renderDirect.call(this, object, material, ...rest);
};
// (Nor compiled ahead: `compileAsync` makes each object's pipeline through `_createObjectPipeline`, not the draw.)
const createPipeline = renderer._createObjectPipeline;
renderer._createObjectPipeline = function (this: unknown, object: Object3D, material: Material, ...rest: unknown[]) {
    const m = material as Material & {isShaderMaterial?: boolean; isNodeMaterial?: boolean};
    if (m.isShaderMaterial && !m.isNodeMaterial) return;
    if (noVertices((object as Object3D & {geometry?: object}).geometry)) return;
    const cloud = (object as Object3D & {isPoints?: boolean}).isPoints ? sizedPointsFor(object as Points, material) : null;
    // (r170: object, material, scene, camera, lightsNode, passId: no group here.)
    if (cloud) return createPipeline.call(this, cloud, cloud.material as Material, ...rest);
    return createPipeline.call(this, object, material, ...rest);
};
/**
 * r170's `compileAsync` calls `_renderTransparents(list, camera, scene, lightsNode)`, the old signature from before the
 * double-pass list: the camera went in as that list, the scene as the camera, and `renderObject` read `isShadowNodeMaterial`
 * off the lights node's missing `overrideMaterial`. Every warm-up holding a transparent object threw half-way, before it
 * put the renderer back to drawing (`_handleObjectFunction` left as `_createObjectPipeline`): every render after it, until
 * the next warm-up, made pipelines and drew nothing. On the WebGL2 backend, the photographed day sky's light (made
 * once, as it loads, in that window) stayed black for the whole visit: LOOK's "no environment light" (12-06). Read
 * either way here; the double-pass list is the scene's own when it is the one just filled.
 */
type TransparentsStep = (list: unknown[], doubles: unknown[], camera: unknown, scene: unknown, lightsNode: unknown, ...rest: unknown[]) => unknown;
type CompileRenderer = {
    _renderTransparents: TransparentsStep;
    _renderLists: {get: (scene: unknown, camera: unknown) => {transparent: unknown[]; transparentDoublePass: unknown[]}};
    _handleObjectFunction: unknown;
    _renderObjectDirect: unknown;
    _createObjectPipeline: unknown;
    _currentRenderContext: unknown;
    _currentRenderObjectFunction: unknown;
    _compilationPromises: unknown;
    compileAsync: (...args: unknown[]) => Promise<unknown>;
};
const compiling = renderer as unknown as CompileRenderer;
const renderTransparents = compiling._renderTransparents;
compiling._renderTransparents = function (this: CompileRenderer, list, doubles, camera, scene, lightsNode, ...rest) {
    if (Array.isArray(doubles)) return renderTransparents.call(this, list, doubles, camera, scene, lightsNode, ...rest);
    // (The old call: (list, camera, scene, lightsNode).)
    const own = (camera as {isScene?: boolean} | null)?.isScene ? this._renderLists.get(camera, doubles) : null;
    const pairs = own && own.transparent === list ? own.transparentDoublePass : [];
    return renderTransparents.call(this, list, pairs, doubles, camera, scene);
};
/** Whatever else throws inside a warm-up: the renderer put back to drawing as three does when it does not. */
export function restoreAfterCompile(r: object, saved: {context: unknown; objectFunction: unknown; promises: unknown}): void {
    const c = r as CompileRenderer;
    if (c._handleObjectFunction !== c._createObjectPipeline) return;
    c._currentRenderContext = saved.context;
    c._currentRenderObjectFunction = saved.objectFunction;
    c._compilationPromises = saved.promises;
    c._handleObjectFunction = c._renderObjectDirect;
}
const compileAsync = compiling.compileAsync;
compiling.compileAsync = function (this: CompileRenderer, ...args: unknown[]) {
    const saved = {context: this._currentRenderContext, objectFunction: this._currentRenderObjectFunction, promises: this._compilationPromises};
    return compileAsync.apply(this, args).catch((error: unknown) => {
        restoreAfterCompile(this, saved);
        throw error;
    });
};

/** The looks the node renderer leaves out (not ported yet), by name. */
export const arkGpuUnported = (): string[] => Array.from(unported).sort();
(globalThis as {__arkGpuUnported?: () => string[]}).__arkGpuUnported = arkGpuUnported;

/** The sun: the scene's first shadow-casting directional light (`lighting.ts`), read at each render. */
let sun: DirectionalLight | null = null;
let sceneNow: Scene | null = null;
const findSun = () => {
    if (sun && sun.parent) return sun;
    sun = null;
    sceneNow?.traverse((object) => {
        if (!sun && (object as DirectionalLight).isDirectionalLight && object.castShadow) sun = object as DirectionalLight;
    });
    return sun;
};
/** The sun as the core finds it (null before the scene has one). */
export const currentSun = (): DirectionalLight | null => findSun();
// (The lighting hook's key light (`lights.ts`): the sun, as the GLSL's directLight after the directional lights.)
setArkKeyLight(currentSun);
// (The scene's environment turned by its rotation, as WebGL turns it: `env-rotation.ts`.)
installEnvironmentRotation();
sunDirectionWorld.onRenderUpdate(() => {
    const light = findSun();
    const value = sunDirectionWorld.value;
    if (light) value.copy(light.position).sub(light.target.position).normalize();
    return value;
});
sunColour.onRenderUpdate(() => {
    const light = findSun();
    const value = sunColour.value;
    // (As the WebGL shaders' directionalLights[0].color: the colour times the intensity.)
    if (light) value.copy(light.color).multiplyScalar(light.intensity);
    return value;
});

registerGpuPort("core:scene", (scene) => {
    sceneNow = scene as Scene;
    sun = null;
    bindArkFogScene(scene as Scene);
});

/** How many node materials the renderer has built so far (the desktop's tier check leaves out frames that built one). */
registerGpuService<(renderer: unknown) => number>("core:builds", (renderer) => (renderer as {_nodes?: {nodeBuilderCache?: Map<unknown, unknown>}})._nodes?.nodeBuilderCache?.size ?? 0);

/**
 * Flat shading (SURFACES' trap, coordinator 70, 12-05). r170's `normalView` for a `flatShading` material is the
 * surface's derivatives (`normalFlat`: dFdx/dFdy of the view position), and `normalWorld` is a varying of it: a graph
 * that reads either in the vertex stage (a port's positionNode, a varying of the normal) puts derivatives in a vertex
 * shader, an invalid pipeline (WGSL and GLSL alike), on WebGPU the frame's whole command buffer lost. The material's
 * build sees `flatShading` off while the vertex stage is built (the smooth normal there) and on for the fragment stage:
 * a flat material reading no normal in its vertex stage is drawn exactly as r170 draws it (checked: no pixel differs),
 * one that does is valid, its normal as the vertex stage made it.
 */
type FlatBuilder = {material?: {flatShading?: boolean} | null; arkFlat?: boolean};
const nodeBuild = NodeBuilder.prototype.build;
const setShaderStage = NodeBuilder.prototype.setShaderStage;
NodeBuilder.prototype.setShaderStage = function (this: NodeBuilder & FlatBuilder, stage: Parameters<NodeBuilder["setShaderStage"]>[0]) {
    if (this.arkFlat && this.material) this.material.flatShading = stage !== "vertex";
    return setShaderStage.call(this, stage);
};
NodeBuilder.prototype.build = function (this: NodeBuilder & FlatBuilder) {
    const material = this.material;
    if (!material || material.flatShading !== true) return nodeBuild.call(this);
    this.arkFlat = true;
    try {
        return nodeBuild.call(this);
    } finally {
        this.arkFlat = false;
        material.flatShading = true;
    }
};

/**
 * PERF (first view): r170 works an operator's, a math call's or a swizzle's type out from its operands' each time it is
 * asked, and generating a graph asks at every use: a long chain (`a.add(b).mul(c)...`) asked again from each link,
 * quadratic in its length (OperatorNode's getNodeType was 21 of the 37 s of node builds on the real snapshot's first
 * view). Kept once worked out, per node and output, for one flow of one build stage and shader stage (the builder's
 * cache, made anew for each flow, and its stages): within those a node's type is its operands', which do not change.
 * The setup stage is left as it was (the graph still being made).
 */
type TypeBuilder = {cache: object; getBuildStage: () => string; shaderStage: string};
const typeCaches = new WeakMap<object, {stage: string; types: Map<object, Map<unknown, string>>}>();
function rememberTypes(proto: {getNodeType: (builder: TypeBuilder, output?: unknown) => string}) {
    const getNodeType = proto.getNodeType;
    proto.getNodeType = function (this: object, builder: TypeBuilder, output?: unknown) {
        const buildStage = builder.getBuildStage?.();
        if (buildStage !== "analyze" && buildStage !== "generate") return getNodeType.call(this, builder, output);
        const stage = `${buildStage}:${builder.shaderStage}`;
        let cache = typeCaches.get(builder.cache);
        if (!cache || cache.stage !== stage) {
            cache = {stage, types: new Map()};
            typeCaches.set(builder.cache, cache);
        }
        let byOutput = cache.types.get(this);
        if (!byOutput) cache.types.set(this, (byOutput = new Map()));
        const key = output ?? null;
        let type = byOutput.get(key);
        if (type === undefined) {
            type = getNodeType.call(this, builder, output);
            byOutput.set(key, type);
        }
        return type;
    };
}
for (const made of [add(float(1), float(2)), abs(float(1)), vec3(1).xy]) rememberTypes(Object.getPrototypeOf((made as unknown as {self: object}).self));

/**
 * PERF (first view): r170's builder keeps a build's nodes in arrays and asks `includes` before each push, quadratic in
 * the graph's size (addNode and addSequentialNode were ~1 of the ~8 s of node builds on the real snapshot's first view).
 * A set beside each array answers the same question; keyed by the array, so one the builder makes anew starts empty.
 */
type ListedBuilder = {nodes: unknown[]; sequentialNodes: unknown[]; setHashNode: (node: unknown, hash: string) => void};
const listed = new WeakMap<unknown[], Set<unknown>>();
function inList(list: unknown[], node: unknown) {
    let seen = listed.get(list);
    if (!seen || seen.size !== list.length) listed.set(list, (seen = new Set(list)));
    if (seen.has(node)) return true;
    seen.add(node);
    list.push(node);
    return false;
}
const builderProto = NodeBuilder.prototype as unknown as ListedBuilder & {addNode: (node: {getHash: (builder: unknown) => string}) => void; addSequentialNode: (node: unknown) => void};
builderProto.addNode = function (this: ListedBuilder, node: {getHash: (builder: unknown) => string}) {
    if (!inList(this.nodes, node)) this.setHashNode(node, node.getHash(this));
};
builderProto.addSequentialNode = function (this: ListedBuilder, node: unknown) {
    inList(this.sequentialNodes, node);
};

/**
 * PERF (first view): a node's children (r170's `getChildren`, read by every node's default setup and by traverse) as a
 * plain list from the node's own keys, the same nodes in the same order as r170's generator (its `for...in` over a
 * node, then into each array or plain object), which was the single largest self time of the node builds (~1.3 s), read
 * from the node itself rather than through the proxy r170 calls it on.
 */
type NodeLike = {isNode?: boolean};
(Node.prototype as unknown as {getChildren: () => NodeLike[]}).getChildren = function (this: {getSelf: () => Record<string, unknown>}) {
    // r170 asks through the TSL proxy (`nodeObject`): its traps answer each key and each read; the node itself is plain.
    const node = this.getSelf();
    const children: NodeLike[] = [];
    for (const property of Object.keys(node)) {
        if (property.startsWith("_")) continue;
        const object = node[property] as unknown;
        if (Array.isArray(object)) {
            for (const child of object) if (child && (child as NodeLike).isNode === true) children.push(child);
        } else if (object && (object as NodeLike).isNode === true) {
            children.push(object as NodeLike);
        } else if (object && typeof object === "object" && !ArrayBuffer.isView(object)) {
            for (const key in object) {
                const child = (object as Record<string, unknown>)[key] as NodeLike | null;
                if (child && child.isNode === true) children.push(child);
            }
        }
    }
    return children;
};

/**
 * PERF (high-tier CPU): a uniform's per-draw value (`onObjectUpdate`, `onRenderUpdate`...: the ports' per-material and
 * per-instance reads) was set by r170 through the TSL proxy it was made with, `this.value = value` (its `set` trap, the
 * setter run on the proxy again): ~5% of a high-tier frame on the real snapshot. Set on the node itself, as r170's own
 * setter would end up doing; the callback still gets the node itself, as r170 gives it.
 */
type Updating = {getSelf: () => {value: unknown}};
const nodeOnUpdate = Node.prototype.onUpdate;
(UniformNode.prototype as unknown as {onUpdate: (callback: (frame: unknown, self: unknown) => unknown, updateType: unknown) => unknown}).onUpdate = function (
    this: Updating,
    callback: (frame: unknown, self: unknown) => unknown,
    updateType: unknown
) {
    const self = this.getSelf();
    const bound = callback.bind(self);
    return nodeOnUpdate.call(
        this as never,
        ((frame: unknown) => {
            const value = bound(frame, self);
            if (value !== undefined) self.value = value;
        }) as never,
        updateType as never
    );
};

/**
 * RIG-FIX's trap (coordinator 70, 12-06): one `uniformArray` node read by several materials (a module-level table: the
 * leaf cells, the town ground means, `uniforms.ts`'s arkAir/arkLowGrade, foliage's press/clear/grazed) read zeros in
 * builds after the first. r170 makes the node's upload array anew, zeros, at each build that sets the node up, and
 * fills it only at its next update. The array is kept across builds (same length and kind: the bindings read the
 * node's array as they upload it) and a new one is filled at once, so no build sees a table it has not been given.
 */
type ArrayUpload = {value: ArrayLike<number> & {constructor: unknown}; update: (frame?: unknown) => void};
const arraySetup = UniformArrayNode.prototype.setup;
UniformArrayNode.prototype.setup = function (this: UniformArrayNode & ArrayUpload, builder: Parameters<UniformArrayNode["setup"]>[0]) {
    const kept = (this as ArrayUpload).value as ArrayUpload["value"] | null | undefined;
    const out = arraySetup.call(this, builder);
    const made = (this as ArrayUpload).value;
    if (kept && kept.length === made.length && kept.constructor === made.constructor) (this as ArrayUpload).value = kept;
    else (this as ArrayUpload).update();
    return out;
};
