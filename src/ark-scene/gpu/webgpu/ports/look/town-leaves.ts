/**
 * LOOK → WebGPU: the town's foliage (`nature.ts` foliageMaterial: hedges, beds, crops; "look:town-foliage") and the
 * zoo's broad leaves (`nature.ts` leafMaterial; "look:town-leaves"), their onBeforeCompile patches in TSL.
 *
 * Composable: both materials are also wrapped by the town's weather (`materials.ts` townWeather), so each port builds
 * on whatever node the material already has (colour factors multiply, offsets add, emissive adds) and the weather's
 * port can run before or after. Their colour work is all factors, so the material's own vertexColors step stays on.
 */
import {
    Fn, abs, attribute, clamp, diffuseColor, dot, faceDirection, float, floor, fract, length, materialColor, max, min, mix,
    modelWorldMatrix, normalView, normalize, positionGeometry, positionView, pow, select, sin, smoothstep, step, vec2, vec3, vec4,
    cameraViewMatrix
} from "three/tsl";
import type {MeshStandardNodeMaterial, Node, ShaderNodeObject} from "three/webgpu";
import {arkTime, arkWind, sunColour, sunDirectionWorld} from "@/ark-scene/gpu/webgpu/uniforms";

type N = ShaderNodeObject<Node>;

/** The town foliage's 3D value noise (`nature.ts` gcHash/gcNoise, sin-hash: as the GLSL, for parity). */
const gcHash = (p: N) => fract(sin(dot(p, vec3(127.1, 311.7, 74.7))).mul(43758.5453));
const gcNoise = Fn(([p]: [N]) => {
    const i = floor(p);
    const f0 = fract(p);
    const f = f0.mul(f0).mul(f0.mul(-2).add(3));
    const h = (x: number, y: number, z: number) => gcHash(i.add(vec3(x, y, z)));
    return mix(
        mix(mix(h(0, 0, 0), h(1, 0, 0), f.x), mix(h(0, 1, 0), h(1, 1, 0), f.x), f.y),
        mix(mix(h(0, 0, 1), h(1, 0, 1), f.x), mix(h(0, 1, 1), h(1, 1, 1), f.x), f.y),
        f.z
    );
}) as unknown as (p: N) => N;

/** What the material already draws, for a port to build on (another port's node, or three's default). */
const colourSoFar = (m: MeshStandardNodeMaterial) => (m.colorNode ? vec4(m.colorNode as N) : materialColor) as N;
const positionSoFar = (m: MeshStandardNodeMaterial) => (m.positionNode ?? positionGeometry) as N;
const emissiveSoFar = (m: MeshStandardNodeMaterial) => (m.emissiveNode as N | null) ?? vec3(0, 0, 0);

/** "look:town-foliage": a world-space leaf grain (dark gaps between clusters, lit tips) and a sway by `aTag`. */
export function lookTownFoliage(material: MeshStandardNodeMaterial): void {
    const tag = attribute("aTag", "float");
    const local = positionSoFar(material);
    const world = modelWorldMatrix.mul(vec4(local, 1)).xyz;
    const gust = length(arkWind);
    const wave = sin(arkTime.mul(1.9).add(world.x.mul(0.45)).add(world.z.mul(0.31))).mul(0.6).add(sin(arkTime.mul(4.3).add(world.x.mul(1.7))).mul(0.4));
    const push = arkWind.div(max(gust, 1e-3)).mul(wave.mul(tag).mul(0.035).mul(gust.add(0.3)));
    material.positionNode = vec3(local.x.add(push.x), local.y, local.z.add(push.y));
    // (The grain by where the corner stands, before the sway: the GLSL's vGcLeaf.)
    const leafAt = world.varying("vGcLeaf");
    const leaves = gcNoise(leafAt.mul(8.5)).mul(0.65).add(gcNoise(leafAt.mul(23)).mul(0.35));
    const mottle = gcNoise(leafAt.mul(1.3));
    const grain = mix(0.55, 1.22, smoothstep(0.18, 0.78, leaves)).mul(mottle.mul(0.24).add(0.88));
    const base = colourSoFar(material);
    material.colorNode = vec4(base.rgb.mul(grain), base.a);
}

/** "look:town-leaves": veins and margins, the back face lit as the front, the sun through the leaf, a sway by `aTag`. */
export function lookLeaves(material: MeshStandardNodeMaterial, params: {indoor: boolean}): void {
    const tag = attribute("aTag", "float");
    const local = positionSoFar(material);
    const world = modelWorldMatrix.mul(vec4(local, 1)).xyz;
    const windLength = length(arkWind);
    const gust = params.indoor ? float(0) : min(windLength, 3);
    const dir = select(gust.greaterThan(1e-3), arkWind.div(max(windLength, 1e-3)), vec2(0.8, 0.6));
    // (aTag: the distance along the leaf, plus 8 at the blade's margin, `zoo-leaves.ts` EDGE.)
    const edge = step(7.75, tag);
    const along = tag.sub(edge.mul(8));
    const k = along.mul(along);
    const sway = sin(arkTime.mul(1.3).add(world.x.mul(0.37)).add(world.z.mul(0.29))).mul(0.6)
        .add(sin(arkTime.mul(2.9).add(world.x.mul(1.1)).sub(world.z.mul(0.8))).mul(0.4));
    const flutter = sin(arkTime.mul(7).add(world.x.mul(3.1)).add(world.z.mul(2.3)).add(along.mul(4)));
    const amp = params.indoor ? float(0.012) : gust.mul(0.03).add(0.012);
    const xz = dir.mul(sway.mul(k).mul(amp));
    material.positionNode = vec3(local.x.add(xz.x), local.y.add(flutter.mul(k).mul(amp).mul(0.4)), local.z.add(xz.y));

    // Across the blade (0 at the midrib, 1 at its margin): a pale midrib, darker margins, fine veins slanting out.
    const leaf = vec2(along, edge).varying("vLeaf");
    const across = clamp(leaf.y, 0, 1);
    const vein = abs(fract(leaf.x.mul(9).sub(across.mul(1.8))).sub(0.5));
    const veined = mix(1.06, 0.84, across).mul(smoothstep(0.04, 0.14, vein).mul(0.1).add(0.9));
    const rib = float(1).add(float(1).sub(smoothstep(0, 0.07, across)).mul(0.22));
    const base = colourSoFar(material);
    material.colorNode = vec4(base.rgb.mul(veined).mul(rib), base.a);

    material.normalNode = normalView.mul(faceDirection);

    // The sun through the leaf: a little seen from any side, much more seen against the sun.
    const back = max(dot(normalize(positionView), normalize(cameraViewMatrix.mul(vec4(sunDirectionWorld, 0)).xyz)), 0);
    material.emissiveNode = emissiveSoFar(material).add(diffuseColor.rgb.mul(sunColour).mul(pow(back, 4).mul(0.35).add(0.03)));
}
