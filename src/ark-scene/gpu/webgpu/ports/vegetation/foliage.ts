/**
 * WEBGPU (RIG-FIX for coordinator 70, 12-05: "island_far trees drawn grey"): `vegetation.ts` foliageMaterial (the
 * island's trees, shrubs, ferns and grass tufts) in TSL, port "vegetation:foliage", with its wrappers `withGrassPress`,
 * `withGrassClear` and `withGrazing` (read from the program key when the material is built, as WebGL's recompile).
 * Unported, the node build multiplied the grey leaf picture over every crown (the GLSL draws it on the cards only,
 * `vArkCard`) and never tinted the leaves by their instance (`arkTint`): grey trees.
 * - color_vertex: the vertex colour × the instance's tint on leaves; map_fragment: the map on cards only → colorNode
 *   (the material's own vertex-colour step turned off: it is applied here).
 * - begin_vertex: the sway with the gusts above `windHeight`, the cards' flutter → positionNode (the plant's own
 *   frame; its place and axes from the instance texture, `rig/instance-data.ts`: no extra vertex buffer).
 * - project_vertex: the grass press, the bare rounds, the grazing (shorter, thinner, drier) → the same positionNode.
 * - normal_fragment_begin: a back face lit as the front → normalNode. The cards' near fade → opacityNode's discard.
 */
import {Break, Discard, Fn, If, Loop, abs, attribute, clamp, cos, distance, dot, float, fract, length, materialOpacity, max, min, mix, modelWorldMatrix, normalView, faceDirection, positionGeometry, positionView, pow, screenCoordinate, sin, smoothstep, texture, uniform, uniformArray, uv, varying, vec2, vec3, vec4, vertexColor, int} from "three/tsl";
import {Vector4, type MeshStandardNodeMaterial, type Node, type ShaderNodeObject, type Texture} from "three/webgpu";
import {registerGpuPort} from "@/ark-scene/gpu/ports";
import {arkNearCone, arkNearFade, arkTime, arkWind} from "@/ark-scene/gpu/webgpu/uniforms";
import {instanceLists} from "@/ark-scene/gpu/webgpu/ports/rig/instance-data";
import {ARK_GRASS_PRESS, ARK_GRASS_PRESS_COUNT, GRASS_PRESS_MAX} from "@/ark-scene/grass-press";
import {ARK_GRASS_CLEAR, ARK_GRASS_CLEAR_COUNT, GRASS_CLEAR_MAX} from "@/ark-scene/grass-clear";
import {ARK_GRAZED} from "@/ark-scene/grass-grazed";
import {ARK_DROUGHT_DRY, ARK_DROUGHT_FLUSH} from "@/ark-scene/env-uniforms";

type N = ShaderNodeObject<Node>;
export type FoliagePortOptions = {windAmount: number; windHeight: number; cards: boolean};

/** A uniform array over a Float32Array the scene writes, refreshed before each upload (`uniforms.ts` vec4ArrayOf). */
function arrayOf(src: {value: Float32Array}, type: "vec4" | "float"): N {
    const n = type === "vec4" ? src.value.length / 4 : src.value.length;
    const values: Array<Vector4 | number> = type === "vec4" ? Array.from({length: n}, () => new Vector4()) : Array.from(src.value);
    const node = uniformArray(values as never, type);
    const own = node as unknown as {update: (frame: unknown) => unknown; array: Array<Vector4 | number>};
    const upload = own.update.bind(node);
    own.update = (frame) => {
        const a = src.value;
        for (let i = 0; i < n; i++) {
            if (type === "vec4") (own.array[i] as Vector4).set(a[i * 4], a[i * 4 + 1], a[i * 4 + 2], a[i * 4 + 3]);
            else own.array[i] = a[i];
        }
        return upload(frame);
    };
    return node as unknown as N;
}

const press = arrayOf(ARK_GRASS_PRESS, "vec4");
const pressCount = uniform(0).onRenderUpdate(() => ARK_GRASS_PRESS_COUNT.value) as unknown as N;
const clear = arrayOf(ARK_GRASS_CLEAR, "vec4");
const clearCount = uniform(0).onRenderUpdate(() => ARK_GRASS_CLEAR_COUNT.value) as unknown as N;
const grazed = arrayOf(ARK_GRAZED, "float");
// (The environment layer, lane ark-env-scene: `drought-look.ts` GRASS_GLSL.)
const droughtDry = arrayOf(ARK_DROUGHT_DRY, "float");
const droughtFlush = arrayOf(ARK_DROUGHT_FLUSH, "float");

/** near-fade.ts ARK_NEAR_FADE_CLIP (inside a fragment Fn): beside the lens, dissolved by a screen-space dither. */
export function nearFadeDiscard() {
    const away = length(positionView);
    const keep = smoothstep(arkNearFade.x, arkNearFade.y, away).toVar();
    If(arkNearCone.x.greaterThan(0), () => {
        const off = length(positionView.xy).div(max(positionView.z.negate(), 1e-3));
        const inside = float(1).sub(smoothstep(arkNearCone.x.mul(0.7), arkNearCone.x, off));
        keep.assign(min(keep, mix(1, smoothstep(arkNearCone.y, arkNearCone.z, away), inside)));
    });
    const dither = fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189));
    If(keep.lessThan(0.999).and(keep.lessThanEqual(dither)), () => {
        Discard();
    });
}

/** ARK_GUST_GLSL's arkGustAt and arkGustiness (glsl.ts). */
export const gustAt = (xz: N, wind: N, time: N): N => {
    const down = wind.div(max(length(wind), 1e-3));
    const along = dot(xz, down);
    const across = dot(xz, vec2(down.y.negate(), down.x));
    const g = sin(along.mul(0.08).sub(time.mul(0.62832)).add(sin(across.mul(0.031)).mul(1.7)).add(sin(along.mul(0.023).add(across.mul(0.017))).mul(0.9))).mul(0.5).add(0.5);
    return g.mul(g).mul(g) as N;
};
/** A node built with the builder in hand (r170 calls a Fn without inputs with the builder first). */
const built = <B>(f: (builder: B) => unknown): N => (Fn(f as never) as unknown as () => N)();
export const gustiness = (wind: N): N => smoothstep(0.5, 1.6, length(wind)).mul(0.9).add(0.1) as N;

registerGpuPort<FoliagePortOptions>("vegetation:foliage", (target, options) => {
    const material = target as MeshStandardNodeMaterial & {customProgramCacheKey: () => string; defines?: Record<string, unknown>};
    if (material.userData.arkFoliagePorted) return material;
    material.userData.arkFoliagePorted = true;
    const leaf = attribute("arkLeaf", "float") as unknown as N;
    const card = attribute("arkCard", "float") as unknown as N;
    const tint = attribute("arkTint", "vec3") as unknown as N;
    const windAmount = uniform(options.windAmount);
    const windHeight = uniform(options.windHeight);
    const list = instanceLists() as unknown as (name: string) => N;
    const wind = arkWind as unknown as N;
    const time = arkTime as unknown as N;

    // MARK: Colour (the vertex colour, tinted on leaves; the map on cards only)
    material.vertexColors = false;
    // (materialColor carries the map in r170: the stock colour alone, the map on cards below.)
    material.colorNode = built((builder: {material: {map?: Texture | null; color: unknown}; geometry: {hasAttribute: (n: string) => boolean}; object?: {isInstancedMesh?: boolean}}) => {
        const own = vec4(uniform(builder.material.color as never), materialOpacity) as unknown as N;
        const vc = builder.geometry.hasAttribute("color") ? (vertexColor(0) as unknown as N) : (vec4(1) as unknown as N);
        let tinted = builder.geometry.hasAttribute("arkTint") ? vc.rgb.mul(mix(vec3(1), tint, leaf)) : vc.rgb;
        if (builder.object?.isInstancedMesh && (builder.material as {defines?: Record<string, unknown>}).defines?.ARK_GRAZED && builder.geometry.hasAttribute("arkGrassZone")) {
            // withGrazing's colour: drier, yellower as the zone is grazed down (its level, from the vertex).
            const level = varying(grazed.element(int(attribute("arkGrassZone", "float").add(0.5)))) as unknown as N;
            tinted = mix(tinted, tinted.mul(vec3(1.18, 1, 0.55)).add(vec3(0.06, 0.04, 0)), float(1).sub(smoothstep(0.1, 0.6, level)));
            if ((builder.material as {defines?: Record<string, unknown>}).defines?.ARK_DROUGHT) {
                // The environment layer's straw and green flush (`drought-look.ts` GRASS_GLSL), the dead grey tufts left out.
                const zone = int(attribute("arkGrassZone", "float").add(0.5));
                const dry = varying(droughtDry.element(zone)) as unknown as N;
                const flush = varying(droughtFlush.element(zone)) as unknown as N;
                const luma = dot(tinted, vec3(0.299, 0.587, 0.114));
                tinted = mix(tinted, vec3(luma).mul(vec3(1.62, 1.34, 0.6)).add(vec3(0.05, 0.035, 0)), dry.mul(0.92));
                tinted = mix(tinted, tinted.mul(vec3(0.76, 1.18, 0.6)).add(vec3(0, 0.03, 0)), flush.mul(0.7));
            }
        }
        const base = vec4(own.rgb.mul(tinted), vc.a) as unknown as N;
        const map = builder.material.map;
        return map ? base.mul(mix(vec4(1), texture(map, uv()), card)) : base;
    }) as never;

    // MARK: Normal (a back face lit as the front: three multiplies by faceDirection again, the flips cancel)
    material.normalNode = normalView.mul(faceDirection) as never;

    // MARK: Position (the plant's own frame; its place and axes from the instance texture)
    material.positionNode = built((builder: {object: {isInstancedMesh?: boolean}}) => {
        const key = material.customProgramCacheKey();
        const p = vec3(positionGeometry).toVar() as unknown as N;
        const instanced = builder.object?.isInstancedMesh === true;
        const c0 = instanced ? list("arkM0") : (vec4(1, 0, 0, 0) as unknown as N);
        const c1 = instanced ? list("arkM1") : (vec4(0, 1, 0, 0) as unknown as N);
        const c2 = instanced ? list("arkM2") : (vec4(0, 0, 1, 0) as unknown as N);
        const c3 = instanced ? list("arkM3") : (vec4(0, 0, 0, 1) as unknown as N);
        const root = modelWorldMatrix.mul(vec4(c3.xyz, 1)).xyz.toVar() as unknown as N;
        // Sway (begin_vertex).
        const sway = sin(time.mul(1.49749).add(root.x.mul(0.21)).add(root.z.mul(0.17))).add(sin(time.mul(2.90074).add(root.x.mul(0.53)).sub(root.z.mul(0.31))).mul(0.45));
        const bend = pow(max(p.y, 0).div(windHeight), 2).mul(windAmount).mul(leaf);
        const gust = gustAt(root.xz, wind, time);
        const gusty = gustiness(wind);
        const push = wind.mul(bend).mul(sway.mul(gust.mul(gusty).mul(0.6).add(1)).add(gust.mul(1.1).add(0.25).mul(gusty).mul(0.6)));
        p.xz.addAssign(push);
        const strength = length(wind);
        p.addAssign(vec3(sin(time.mul(6.30413).add(p.y.mul(3.1)).add(root.x)), sin(time.mul(5.09985).add(p.x.mul(2.7)).add(root.z)).mul(0.6), cos(time.mul(5.69675).add(p.z.mul(2.9)))).mul(card.mul(strength).mul(0.035)));
        if (instanced && /-press\b/.test(key)) {
            // withGrassPress (project_vertex): blades bowed down and away from the frame's press points.
            If(pressCount.greaterThan(0.5), () => {
                const turn0 = modelWorldMatrix.mul(vec4(c0.xyz, 0)).xyz;
                const turn1 = modelWorldMatrix.mul(vec4(c1.xyz, 0)).xyz;
                const turn2 = modelWorldMatrix.mul(vec4(c2.xyz, 0)).xyz;
                const scale = max(dot(turn0, turn0), 1e-6);
                const tip = clamp(p.y.div(0.5), 0, 1);
                const pushed = vec3(0).toVar();
                const down = float(0).toVar();
                Loop({start: int(0), end: int(GRASS_PRESS_MAX), type: "int", condition: "<"}, ({i}: {i: N}) => {
                    If(float(i).greaterThanEqual(pressCount), () => {
                        Break();
                    });
                    const at = press.element(i);
                    const away = root.xz.sub(at.xz);
                    const d = length(away);
                    const k = float(1).sub(smoothstep(at.w.mul(0.25), at.w, d)).mul(float(1).sub(smoothstep(0.4, 1, abs(root.y.sub(at.y)))));
                    If(k.greaterThan(0), () => {
                        pushed.addAssign(vec3(away.x, 0, away.y).div(max(d, 1e-3)).mul(k).mul(at.w).mul(0.5));
                        down.assign(max(down, k));
                    });
                });
                // (transpose(mat3) × v: the dot of v with each of the instance's turned axes.)
                p.addAssign(vec3(dot(turn0, pushed), dot(turn1, pushed), dot(turn2, pushed)).div(scale).mul(tip));
                p.y.mulAssign(float(1).sub(down.mul(tip).mul(0.55)));
            });
        }
        if (instanced && material.defines?.ARK_GRAZED && material.defines?.ARK_DROUGHT) {
            // The environment layer (`drought-look.ts` GRASS_GLSL): shorter and sparser tufts in a zone in drought.
            const dry = droughtDry.element(int(attribute("arkGrassZone", "float").add(0.5)));
            If(dry.greaterThan(0.001), () => {
                const hash = fract(sin(dot(root.xz, vec2(41.31, 17.77))).mul(23421.631));
                p.y.mulAssign(mix(1, 0.66, dry));
                If(hash.lessThan(dry.mul(0.5)), () => {
                    p.assign(vec3(0));
                });
            });
        }
        if (instanced && material.defines?.ARK_GRAZED) {
            // withGrazing: thinner, shorter tufts by their zone's level (the colour's dryness below).
            const level = grazed.element(int(attribute("arkGrassZone", "float").add(0.5)));
            If(level.lessThan(0.999), () => {
                const hash = fract(sin(dot(root.xz, vec2(12.9898, 78.233))).mul(43758.5453));
                const keep = smoothstep(0.05, 0.5, level).mul(0.85).add(0.15);
                p.y.mulAssign(mix(0.3, 1, smoothstep(0.08, 0.6, level)));
                If(hash.greaterThan(keep), () => {
                    p.assign(vec3(0));
                });
            });
        }
        if (instanced && /-clear\b/.test(key)) {
            // withGrassClear: shrunk toward the root inside the bare rounds.
            If(clearCount.greaterThan(0.5), () => {
                const keep = float(1).toVar();
                Loop({start: int(0), end: int(GRASS_CLEAR_MAX), type: "int", condition: "<"}, ({i}: {i: N}) => {
                    If(float(i).greaterThanEqual(clearCount), () => {
                        Break();
                    });
                    const round = clear.element(i);
                    keep.assign(min(keep, smoothstep(round.z, round.w, distance(root.xz, round.xy))));
                });
                p.mulAssign(keep);
            });
        }
        return p;
    }) as never;

    // MARK: The cards' near fade (near-fade.ts ARK_NEAR_FADE_CLIP)
    if (options.cards) {
        material.opacityNode = Fn(() => {
            nearFadeDiscard();
            return materialOpacity;
        })() as never;
    }
    return material;
});
