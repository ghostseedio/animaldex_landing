/**
 * WEBGPU core, shadows: the sun's shadow as the WebGL build draws it, in r170's node renderer.
 *
 * - The shadow pass. r170 draws every caster with one override material (its `positionNode`, `depthNode`, `shadowNode`
 *   and `shadowSide` taken from the caster's own), calls `onBeforeRender`/`onAfterRender` with the sun's camera and
 *   never `onBeforeShadow`/`onAfterShadow`, and ignores `customDepthMaterial`. As the WebGL renderer: the shadow hooks
 *   (the view's camera and the sun's), not the render ones; a caster's node `customDepthMaterial` drawn in place of its
 *   material (its motion, cutout and side); a GLSL one (not ported) counted (`__arkGpuUnported`, "depth:<name>") and
 *   the caster drawn as its own material (its `positionNode` moves the shadow with it, as a port's does).
 * - Cutouts. A node material with an `alphaTest` and a map casts the shadow of what it draws (its map's alpha), not its
 *   quad's; a port that cuts with its own nodes sets `material.shadowNode = cutoutShadow(alpha, test)`.
 * - The filter (`shadow-soft.ts` in the WebGL build): `radius` > 1.5 (high tier) percentage-closer soft shadows (a
 *   blocker search, then a filter as wide as the sun's disc makes it at that distance; WebGPU only, the WebGL2 backend
 *   cannot read a compared depth map), PCFSoft otherwise; > 1.1 fades out over the box's last 6%. Other lights:
 *   three's PCFSoft.
 * - The water's sun (`SUN_SHADOW_GLSL`'s `arkSunLitAt`): `sunLitAt(world)`, 1 in the sun, 0 in a caster's shadow.
 */
import {Discard, Fn, If, clamp, dot, float, fract, ivec2, max, min, mix, reference, renderGroup, screenCoordinate, smoothstep, texture, textureLoad, uniform, vec2, vec3, vec4} from "three/tsl";
import {DepthTexture, LessCompare, Matrix4, Object3D, ShadowNode, Vector2, Vector3, WebGPUCoordinateSystem, type Camera, type Material, type Node, type ShaderNodeObject, type Texture} from "three/webgpu";
import {ARK_SUN_SHADOW, PCSS_MAX_TEXELS} from "@/ark-scene/shadow-soft";
import {currentSun} from "@/ark-scene/gpu/webgpu/core";

type N = ShaderNodeObject<Node>;
const node = (value: unknown) => value as N;

const unported = new Set<string>();
/** The casters whose GLSL depth material the node renderer leaves out (each named once). */
export const arkGpuUnportedDepth = (): string[] => Array.from(unported).sort();

/** A shadow pass's fragment that keeps only what `alpha` (at least `test`) leaves: a cutout's shadow. */
export function cutoutShadow(alpha: unknown, test: unknown): N {
    return node(
        Fn(() => {
            If(node(alpha).lessThan(node(test)), () => {
                Discard();
            });
            return vec4(0, 0, 0, 1);
        })()
    );
}

type ShadowMaterial = Material & {isNodeMaterial?: boolean; shadowNode?: unknown; map?: Texture | null; alphaMap?: Texture | null; alphaTest: number; opacity: number};
const cutouts = new WeakMap<Material, {key: string; node: N}>();
/** A node material's own cutout (its `alphaTest`, its alpha map's green or its map's alpha), made once a map. */
function autoCutout(material: ShadowMaterial): N | null {
    const map = material.alphaMap ?? material.map ?? null;
    if (!map || !(material.alphaTest > 0)) return null;
    const key = `${map.uuid}:${material.alphaMap ? "g" : "a"}`;
    const had = cutouts.get(material);
    if (had && had.key === key) return had.node;
    const sample = texture(map);
    const alpha = (material.alphaMap ? sample.g : sample.a).mul(reference("opacity", "float", material));
    const made = cutoutShadow(alpha, reference("alphaTest", "float", material));
    cutouts.set(material, {key, node: made});
    return made;
}

type Hooked = Object3D & {customDepthMaterial?: Material & {isNodeMaterial?: boolean}};
const NOOP = () => {};
const objectProto = Object3D.prototype as unknown as Record<string, unknown>;
type RenderObjectFn = (object: Hooked, scene: {overrideMaterial: Material | null}, camera: Camera, geometry: unknown, material: ShadowMaterial, group: unknown, ...rest: unknown[]) => unknown;
type ShadowFrame = {renderer: {renderObject: RenderObjectFn}; camera: Camera};
type ShadowNodeShape = {shadow: {camera: Camera; filterNode?: unknown}; light: {isDirectionalLight?: boolean}; updateShadow: (frame: ShadowFrame) => unknown; setupShadow: (builder: {renderer: {backend: {isWebGPUBackend?: boolean}}}) => unknown};
const shadowProto = ShadowNode.prototype as unknown as ShadowNodeShape;

/**
 * The view's eye (the main camera's world position), kept through the shadow passes: a posed caster's motion faded by
 * the viewer's distance, not the sun camera's 400 m (`ARK_SHADOW_EYE` in the WebGL build; RIG-FIX's port reads it).
 */
let shadowing = 0;
export const viewEye = uniform(new Vector3());
viewEye.onRenderUpdate((frame) => {
    if (!shadowing && frame.camera) viewEye.value.setFromMatrixPosition(frame.camera.matrixWorld);
    return viewEye.value;
});

const updateShadow = shadowProto.updateShadow;
shadowProto.updateShadow = function (this: ShadowNodeShape, frame: ShadowFrame) {
    const renderer = frame.renderer;
    const viewCamera = frame.camera;
    const shadowCamera = this.shadow.camera;
    const own = Object.prototype.hasOwnProperty.call(renderer, "renderObject");
    const before = renderer.renderObject;
    const drawn: RenderObjectFn = function (this: unknown, object, scene, camera, geometry, material, group, ...rest) {
        const custom = object.customDepthMaterial;
        if (custom) {
            if (custom.isNodeMaterial) material = custom as ShadowMaterial;
            else unported.add(custom.name || object.name || custom.type);
        }
        if (material.isNodeMaterial && !material.shadowNode && material.alphaTest > 0) {
            const cut = autoCutout(material);
            if (cut) material.shadowNode = cut;
        }
        // (As the WebGL renderer's shadow pass: its own hooks, not the render ones.)
        const ownBefore = Object.prototype.hasOwnProperty.call(object, "onBeforeRender");
        const ownAfter = Object.prototype.hasOwnProperty.call(object, "onAfterRender");
        const onBefore = object.onBeforeRender;
        const onAfter = object.onAfterRender;
        if (ownBefore) object.onBeforeRender = NOOP;
        if (ownAfter) object.onAfterRender = NOOP;
        const depth = scene.overrideMaterial;
        if (object.onBeforeShadow !== objectProto.onBeforeShadow) object.onBeforeShadow(renderer as never, object as never, viewCamera, shadowCamera, geometry as never, depth as never, group as never);
        try {
            return before.call(this, object, scene, camera, geometry, material, group, ...rest);
        } finally {
            if (ownBefore) object.onBeforeRender = onBefore;
            if (ownAfter) object.onAfterRender = onAfter;
            if (object.onAfterShadow !== objectProto.onAfterShadow) object.onAfterShadow(renderer as never, object as never, viewCamera, shadowCamera, geometry as never, depth as never, group as never);
        }
    };
    renderer.renderObject = drawn;
    viewEye.value.setFromMatrixPosition(viewCamera.matrixWorld);
    shadowing++;
    try {
        return updateShadow.call(this, frame);
    } finally {
        shadowing--;
        if (own) renderer.renderObject = before;
        else delete (renderer as Partial<ShadowFrame["renderer"]>).renderObject;
    }
};

/** The Vogel (golden-angle) disc `shadow-soft.ts` samples, 16 points of radius 1. */
const DISC = Array.from({length: 16}, (_, i) => {
    const r = Math.sqrt((i + 0.5) / 16);
    const a = i * 2.399963229728653;
    return [r * Math.cos(a), r * Math.sin(a)] as const;
});

type FilterInputs = {depthTexture: DepthTexture; shadowCoord: N; shadow: object};

/** Three's PCFSoft (`arkPcfSoft`): nine taps, the outer ones weighed by where the point is in its texel. */
function pcfSoft(depthTexture: DepthTexture, size: N, coord: N): N {
    const texel = vec2(1, 1).div(size);
    const dx = texel.x;
    const dy = texel.y;
    const f = fract(coord.xy.mul(size).add(0.5));
    const at = coord.xy.sub(f.mul(texel)).toVar();
    const z = coord.z;
    const tap = (x: N | number, y: N | number) => node(texture(depthTexture, at.add(vec2(x, y))).compare(z));
    const dx2 = dx.mul(2);
    const dy2 = dy.mul(2);
    const nx = dx.negate();
    const ny = dy.negate();
    return tap(0, 0)
        .add(tap(dx, 0))
        .add(tap(0, dy))
        .add(tap(dx, dy))
        .add(mix(tap(nx, 0), tap(dx2, 0), f.x))
        .add(mix(tap(nx, dy), tap(dx2, dy), f.x))
        .add(mix(tap(0, ny), tap(0, dy2), f.y))
        .add(mix(tap(dx, ny), tap(dx, dy2), f.y))
        .add(mix(mix(tap(nx, ny), tap(dx2, ny), f.x), mix(tap(nx, dy2), tap(dx2, dy2), f.x), f.y))
        .mul(1 / 9);
}

/** A shadow's value read once a render (three's own filters' group). */
const grouped = (value: unknown) => (value as {setGroup: (group: unknown) => N}).setGroup(renderGroup);

/** The sun's filter (see the head): `soft` adds the blocker search and the wide filter (the WebGPU backend). */
function arkShadowFilter(soft: boolean) {
    return Fn(({depthTexture, shadowCoord, shadow}: FilterInputs) => {
        const size = grouped(reference("mapSize", "vec2", shadow));
        const radius = grouped(reference("radius", "float", shadow));
        const coord = node(shadowCoord);
        const lit = node(pcfSoft(depthTexture, size, coord)).toVar();
        if (soft) {
            If(radius.greaterThan(1.5), () => {
                const texel = vec2(1, 1).div(size);
                // (A turn of the disc per pixel, interleaved gradient noise: a few rings of grain, never bands.)
                const turn = fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189)).mul(6.28318530718);
                const c = turn.cos();
                const s = turn.sin();
                const spun = (i: number, reach: N) => vec2(c.mul(DISC[i][0]).sub(s.mul(DISC[i][1])), s.mul(DISC[i][0]).add(c.mul(DISC[i][1]))).mul(reach).mul(texel);
                const last = size.sub(1);
                const found = float(0).toVar();
                const depth = float(0).toVar();
                for (let i = 0; i < 16; i += 2) {
                    const where = clamp(coord.xy.add(spun(i, float(PCSS_MAX_TEXELS))).mul(size), vec2(0, 0), last);
                    const d = node(textureLoad(depthTexture, ivec2(where))).toVar();
                    If(d.lessThan(coord.z), () => {
                        found.addAssign(1);
                        depth.addAssign(d);
                    });
                }
                const penumbra = clamp(coord.z.sub(depth.div(max(found, 1))).mul(radius), 0, PCSS_MAX_TEXELS);
                If(found.greaterThan(0.5).and(penumbra.greaterThanEqual(1.5)), () => {
                    let sum = node(float(0));
                    for (let i = 0; i < 16; i++) sum = sum.add(node(texture(depthTexture, coord.xy.add(spun(i, penumbra))).compare(coord.z)));
                    lit.assign(sum.div(16));
                });
            });
        }
        // (Out over the box's last 6%: never a straight edge.)
        const edge = min(coord.xy, vec2(1, 1).sub(coord.xy));
        If(radius.greaterThan(1.1), () => {
            lit.assign(mix(1, lit, smoothstep(0, 0.06, min(edge.x, edge.y))));
        });
        return lit;
    });
}
const filters = {webgpu: arkShadowFilter(true), webgl: arkShadowFilter(false)};

const setupShadow = shadowProto.setupShadow;
shadowProto.setupShadow = function (this: ShadowNodeShape, builder) {
    if (this.light.isDirectionalLight && !this.shadow.filterNode) this.shadow.filterNode = builder.renderer.backend.isWebGPUBackend ? filters.webgpu : filters.webgl;
    return setupShadow.call(this, builder);
};

/** The sun's depth map for `sunLitAt` (a 1×1 stand-in until the renderer has drawn one). */
const standIn = new DepthTexture(1, 1);
standIn.compareFunction = LessCompare;
const sunMap = texture(standIn);
const sunMatrix = uniform(new Matrix4());
const sunSize = uniform(new Vector2(2048, 2048));
const sunStrength = uniform(0);
/** WebGPU's depth is 0..1 where the shadow matrix gives 0.5..1 (`ShadowNode`): z·2 − 1 there, z on WebGL2. */
const sunDepthScale = uniform(1);
sunStrength.onRenderUpdate((frame) => {
    const light = currentSun();
    const map = light?.castShadow ? ((light.shadow.map as {depthTexture?: DepthTexture} | null)?.depthTexture ?? null) : null;
    sunMap.value = map ?? standIn;
    sunMatrix.value.copy(ARK_SUN_SHADOW.arkSunShadowMatrix.value);
    sunSize.value.copy(ARK_SUN_SHADOW.arkSunShadowSize.value);
    sunDepthScale.value = (frame.renderer as {coordinateSystem?: number} | null)?.coordinateSystem === WebGPUCoordinateSystem ? 2 : 1;
    return map ? ARK_SUN_SHADOW.arkSunShadowStrength.value : 0;
});

/** How much of the sun reaches `world` (`arkSunLitAt`): 1 in the sun, 0 in a caster's shadow, faded at the box's edge. */
export const sunLitAt = Fn(([world]: [N]) => {
    const c = sunMatrix.mul(vec4(world, 1));
    const p = c.xyz.div(c.w);
    const z = p.z.mul(sunDepthScale).sub(sunDepthScale.sub(1)).sub(0.0004);
    const at = vec3(p.x, p.y.oneMinus(), z);
    const t = vec2(1.5, 1.5).div(sunSize);
    let sum = node(float(0));
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) sum = sum.add(node((sunMap as unknown as {sample: (uv: N) => {compare: (z: N) => N}}).sample(at.xy.add(vec2(i, j).mul(t))).compare(at.z)));
    const e = min(at.xy, vec2(1, 1).sub(at.xy));
    const faded = mix(1, sum.div(9), smoothstep(0, 0.06, min(e.x, e.y)));
    const outside = p.x.lessThanEqual(0).or(p.x.greaterThanEqual(1)).or(p.y.lessThanEqual(0)).or(p.y.greaterThanEqual(1)).or(p.z.greaterThanEqual(1));
    return sunStrength.lessThanEqual(0).or(outside).select(float(1), faded);
});
/** How much of the light in clear water is the sun's (`arkSunShadowStrength`; 0 with no map). */
export const sunShadowStrength = sunStrength;
