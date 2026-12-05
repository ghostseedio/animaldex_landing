/**
 * SURFACES → WebGPU: the zoo's rocks' surface (`islands/town/render/rock-instances.ts` strataRock: the beds, seams and
 * joints, the mottling, pits and cracks close up, lichen, the damp soil-stained foot from the town's height map, the
 * penguin pool's waterline and guano, and the relief on the shading normal) in TSL, "surfaces:strata-rock", line for
 * line from its `color_fragment`, `roughnessmap_fragment` and `lights_fragment_begin` steps.
 * - Under the town's kit ("calls:town-weather", `townWeatherOf`), as the GLSL's patches run: the stone from the colour
 *   before the kit, the kit's tint, cutaway and wet roughness put back on top (as CALLS's `town-buildings.ts`).
 * - The GLSL works on the colour × the vertex colours × the boulder's batch colour (`vColor`): three's own vertex-colour
 *   step is off here, and the batch colour, which three multiplies after `colorNode` whatever it is, is divided back out.
 * - The height map read at level 0 (inside a branch, where WGSL takes no derivatives); the relief's derivatives in the
 *   normal node, at its top.
 */
import {Fn, If, abs, attribute, cross, dFdx, dFdy, dot, float, floor, fract, length, materialColor, materialRoughness, max, min, mix, normalView, normalWorld, normalize, positionView, positionWorld, reference, sign, sin, smoothstep, sqrt, step, varyingProperty, vec2, vec3, vec4, property} from "three/tsl";
import type {MeshStandardNodeMaterial, Node, ShaderNodeObject} from "three/webgpu";
import {registerGpuPort} from "@/ark-scene/gpu/ports";
import {TOWN_GROUND} from "@/ark-scene/islands/town/render/surface-detail";
import {ZOO_POOLS} from "@/ark-scene/islands/town/render/zoo-pools";
import {TOWN_LIGHT} from "@/ark-scene/islands/town/render/materials";
import {arkHash, arkNoise} from "@/ark-scene/gpu/webgpu/noise";
import {townCutDiscard, townTint, townWeatherOf, townWetRoughness} from "@/ark-scene/gpu/webgpu/ports/calls/town-weather";
import {textureRef, type Uniforms} from "@/ark-scene/gpu/webgpu/ports/surfaces/stand-in";

type N = ShaderNodeObject<Node> & any;

const groundRect = reference("value", "vec4", TOWN_GROUND.rect) as N;
const groundOrigin = reference("value", "vec4", TOWN_GROUND.origin) as N;
const detailOn = reference("value", "float", TOWN_GROUND.detail) as N;
const townOrigin = reference("value", "vec2", TOWN_LIGHT.origin) as N;
// (The pools' vectors are set in place: `render/penguin-pool.ts` setZooPools. The rock reads the first pool only.)
const hole0 = reference("0", "vec4", ZOO_POOLS.zooHoles.value) as N;
const turn0 = reference("0", "vec2", ZOO_POOLS.zooHoleTurns.value) as N;
const poolLevel = reference("value", "float", ZOO_POOLS.zooPoolLevel) as N;

const hash3 = (p: N): N => fract(sin(dot(p, vec3(127.1, 311.7, 74.7))).mul(43758.5453));
const noise3 = Fn(([p]: [N]) => {
    const i = floor(p);
    const f0 = fract(p);
    const f = f0.mul(f0).mul(f0.mul(-2).add(3));
    const h = (x: number, y: number, z: number) => hash3(i.add(vec3(x, y, z)));
    return mix(
        mix(mix(h(0, 0, 0), h(1, 0, 0), f.x), mix(h(0, 1, 0), h(1, 1, 0), f.x), f.y),
        mix(mix(h(0, 0, 1), h(1, 0, 1), f.x), mix(h(0, 1, 1), h(1, 1, 1), f.x), f.y),
        f.z
    );
}) as unknown as (p: N) => N;

/** The gap to the second-nearest of jittered points (0 on an edge between two cells): a fracture network. */
const edgeOf = Fn(([p]: [N]) => {
    const i = floor(p).toVar();
    const f = fract(p).toVar();
    const d1 = float(8).toVar();
    const d2 = float(8).toVar();
    for (let y = -1; y <= 1; y++) {
        for (let x = -1; x <= 1; x++) {
            const io = i.add(vec2(x, y));
            const r = vec2(x, y).add(vec2(hash3(vec3(io, 1.7)), hash3(vec3(io, 8.3)))).sub(f);
            const d = dot(r, r).toVar();
            If(d.lessThan(d1), () => {
                d2.assign(d1);
                d1.assign(d);
            }).ElseIf(d.lessThan(d2), () => {
                d2.assign(d);
            });
        }
    }
    return sqrt(d2).sub(sqrt(d1));
}) as unknown as (p: N) => N;

type Built = {object?: {isBatchedMesh?: boolean; _colorsTexture?: unknown}; geometry?: {hasAttribute: (name: string) => boolean}};

function portStrataRock(material: object): void {
    const m = material as MeshStandardNodeMaterial & {isNodeMaterial?: boolean};
    if (!m.isNodeMaterial) return;
    const kit = townWeatherOf(m);
    const colourBefore = kit ? kit.colorNode : m.colorNode;
    const roughBefore = kit ? kit.roughnessNode : m.roughnessNode;
    const normalBefore = m.normalNode;
    const vertexColours = m.vertexColors;
    m.vertexColors = false;
    const ground = textureRef(TOWN_GROUND as unknown as Uniforms, "map");
    // (Declared, not `toVar`: r170 emits a shared var's initialiser again in each slot that builds it, so the other
    // slots read its starting value, never the colour step's. Set at the colour step's top. SURFACES 12-06.)
    const relief = property("float", "rkRelief") as unknown as N;
    const wetness = property("float", "rkWet") as unknown as N;
    m.colorNode = (Fn((builder: Built) => {
        relief.assign(0);
        wetness.assign(0);
        const base0 = (colourBefore ? vec4(colourBefore) : vec4(materialColor as N)).toVar();
        if (kit) townCutDiscard();
        let diffuse: N = base0.rgb;
        if (vertexColours && builder.geometry?.hasAttribute("color") === true) diffuse = diffuse.mul(attribute("color", "vec3"));
        const batched = builder.object?.isBatchedMesh === true && builder.object._colorsTexture != null;
        const batchColour = batched ? (varyingProperty("vec3", "vBatchColor") as N) : null;
        if (batchColour) diffuse = diffuse.mul(batchColour);
        const sw = (positionWorld as N).toVar();
        const sn = normalize(normalWorld as N).toVar();
        const near = float(1).sub(smoothstep(10, 40, length(positionView as N))).mul(detailOn).toVar();
        const steep = float(1).sub(smoothstep(0.55, 0.9, abs(sn.y))).toVar();
        const warp = arkNoise(sw.xz.mul(0.31)).mul(1.3).add(arkNoise(sw.xz.mul(1.9)).mul(0.18));
        const bedY = sw.y.mul(2.3).add(warp).add(dot(sw.xz, vec2(0.21, 0.13))).add(arkNoise(sw.xz.mul(4.1).add(sw.y)).mul(0.12)).toVar();
        const bed = floor(bedY).toVar();
        const f = fract(bedY).toVar();
        const tone = arkHash(vec2(bed, 3.7)).mul(0.32).add(0.8);
        const across = normalize(vec2(sn.z.negate(), sn.x).add(vec2(1e-4)));
        const u = dot(sw.xz, across).toVar();
        const broken = smoothstep(0.45, 0.8, arkNoise(vec2(u.mul(0.9), bed.mul(1.3))));
        const seam = smoothstep(0.93, 0.985, f).add(float(1).sub(smoothstep(0, 0.025, f)).mul(0.5)).mul(broken);
        const under = smoothstep(0.6, 0.95, f).mul(0.18);
        const joint = float(1).sub(smoothstep(0, 0.016, abs(arkNoise(vec2(u.mul(1.3), bed.mul(0.37).add(sw.y.mul(0.4)))).sub(0.5)).sub(0.004))).mul(step(0.5, arkHash(vec2(floor(u.mul(0.9)), bed))));
        const grain = arkNoise(sw.xz.mul(9).add(sw.y.mul(7))).mul(0.16).add(0.92);
        const m1 = noise3(sw.mul(1.6)).toVar();
        const m2 = noise3(sw.mul(5.9).add(3.1)).toVar();
        const stone = diffuse.mul(tone).mul(grain).mul(m1.mul(0.22).add(0.84).add(m2.mul(0.1))).toVar();
        stone.mulAssign(float(1).sub(min(seam, 1).mul(0.3).add(under).mul(steep)));
        stone.mulAssign(float(1).sub(joint.mul(0.5).mul(steep)));
        stone.assign(mix(stone, stone.mul(1.1).add(0.008), smoothstep(0.65, 0.92, sn.y)));
        const pits = smoothstep(0.76, 0.88, noise3(sw.mul(17))).mul(near).toVar();
        const fine = noise3(sw.mul(29)).toVar();
        const an = abs(sn);
        const fp0 = an.y.greaterThan(max(an.x, an.z)).select(sw.xz, an.x.greaterThan(an.z).select(sw.zy, sw.xy));
        const fp = fp0.add(vec2(noise3(sw.mul(6)), noise3(sw.mul(6).add(4))).mul(0.06));
        const crack = float(1).sub(smoothstep(0.008, 0.03, edgeOf(fp.mul(1.15)))).mul(smoothstep(0.62, 0.74, noise3(sw.mul(0.9).add(5)))).mul(near).toVar();
        stone.mulAssign(float(1).sub(pits.mul(0.16)).mul(float(1).sub(crack.mul(0.35))).mul(mix(1, fine.mul(0.2).add(0.9), near)));
        const lichen = smoothstep(0.58, 0.72, noise3(sw.mul(2.1).add(7)).mul(0.7).add(noise3(sw.mul(8.7)).mul(0.3))).mul(smoothstep(-0.15, 0.6, sn.y));
        const lichenC = mix(vec3(0.5, 0.52, 0.43), vec3(0.7, 0.5, 0.22), step(0.8, noise3(sw.mul(1.1).add(3))));
        stone.assign(mix(stone, lichenC.mul(fine.mul(0.3).add(0.8)), lichen.mul(0.45)));
        const lum = dot(stone, vec3(0.3, 0.59, 0.11)).toVar();
        stone.mulAssign(mix(1, float(0.34).div(max(lum, 1e-3)), smoothstep(0.34, 0.6, lum)));
        // The foot: damp and soil-stained where it meets the ground (`rkAbove`: 9 off the map or without it).
        const above = float(9).toVar();
        If(near.greaterThan(0).or(detailOn.greaterThan(0.5)).and(groundRect.w.greaterThanEqual(0.5)), () => {
            const uv = sw.xz.sub(groundOrigin.xz).sub(groundRect.xy).div(groundRect.z).toVar();
            If(uv.x.greaterThanEqual(0).and(uv.y.greaterThanEqual(0)).and(uv.x.lessThanEqual(1)).and(uv.y.lessThanEqual(1)), () => {
                above.assign(sw.y.sub(groundOrigin.y).sub(ground(uv, 0).r));
            });
        });
        const foot = float(1).sub(smoothstep(0, m1.mul(0.2).add(0.3), above)).toVar();
        stone.assign(mix(stone, stone.mul(vec3(0.52, 0.46, 0.38)), foot.mul(0.7)));
        const moss = float(1).sub(smoothstep(0.05, m2.mul(0.3).add(0.55), above)).mul(smoothstep(0.55, 0.7, noise3(sw.mul(3.7).add(1)))).mul(float(1).sub(foot.mul(0.5)));
        stone.assign(mix(stone, stone.mul(vec3(0.62, 0.78, 0.42)), moss.mul(0.45)));
        wetness.assign(foot.mul(0.6));
        relief.assign(noise3(sw.mul(3.1)).mul(0.035).add(noise3(sw.mul(9)).mul(0.006)).add(fine.mul(0.003)).sub(pits.mul(0.003)).sub(crack.mul(0.008)).mul(near));
        // ZOO_POOL_ROCK_GLSL: round the first penguin pool, the waterline, algae and guano.
        const d = sw.xz.sub(townOrigin).sub(hole0.xy).toVar();
        const l = vec2(d.x.mul(turn0.x).add(d.y.mul(turn0.y)), d.x.negate().mul(turn0.y).add(d.y.mul(turn0.x))).toVar();
        const poolNear = hole0.z.greaterThan(0).select(float(1).sub(smoothstep(0, 3, max(abs(l.x).sub(hole0.z).sub(5), abs(l.y).sub(hole0.w).sub(5)))), float(0)).toVar();
        If(poolNear.greaterThan(0), () => {
            const dy = sw.y.sub(poolLevel).toVar();
            const edge = arkNoise(sw.xz.mul(2.3)).mul(0.08).add(0.1);
            const wet = float(1).sub(smoothstep(-0.02, edge, dy));
            const below = float(1).sub(smoothstep(-0.25, -0.04, dy));
            const c = stone.mul(float(1).sub(wet.mul(0.42))).toVar();
            c.assign(mix(c, c.mul(vec3(0.72, 0.9, 0.7)), below.mul(0.6)));
            const dry = smoothstep(0.08, 0.3, dy);
            const splat = smoothstep(0.64, 0.8, arkNoise(sw.xz.mul(3.3).add(11)).mul(0.7).add(arkNoise(sw.xz.mul(11)).mul(0.3))).mul(smoothstep(0.6, 0.92, sn.y));
            const streak = smoothstep(0.7, 0.82, arkNoise(vec2(u.mul(9), sw.y.mul(0.35).add(3)))).mul(steep).mul(smoothstep(0.45, 0.9, arkNoise(vec2(u.mul(1.1), 7))));
            const haul = float(1).sub(smoothstep(0.7, 1.4, dy));
            const guano = min(splat.mul(0.6).add(streak.mul(0.8)), 1).mul(dry).mul(haul);
            c.assign(mix(c, vec3(0.76, 0.75, 0.7), guano.mul(0.6)));
            stone.assign(mix(stone, c, poolNear));
        });
        const tint = kit ? townTint(kit.params) : null;
        let out: N = tint ? stone.mul(tint) : stone;
        // (Three multiplies the batch colour in after this node: divided back out, the product is the GLSL's.)
        if (batchColour) out = out.div(max(batchColour, vec3(1e-4)));
        return vec4(out, base0.a);
    }) as unknown as () => N)();
    const rough = mix(float((roughBefore ?? materialRoughness) as N), 0.5, wetness);
    m.roughnessNode = kit && kit.params.roughness !== false ? townWetRoughness(rough, kit.params) : rough;
    // The relief as a bump on the shading normal (three's surface-gradient method), with the detail on.
    m.normalNode = (Fn(() => {
        const normal = vec3((normalBefore ?? normalView) as N).toVar();
        const pv = positionView as N;
        const bdx = dFdx(pv).toVar();
        const bdy = dFdy(pv).toVar();
        const rx = dFdx(relief).toVar();
        const ry = dFdy(relief).toVar();
        If(detailOn.greaterThan(0.5), () => {
            const r1 = cross(bdy, normal).toVar();
            const r2 = cross(normal, bdx).toVar();
            const det = dot(bdx, r1).toVar();
            const grad = sign(det).mul(rx.mul(r1).add(ry.mul(r2)));
            normal.assign(normalize(abs(det).mul(normal).sub(grad)));
        });
        return normal;
    }) as unknown as () => N)();
    m.needsUpdate = true;
}

registerGpuPort("surfaces:strata-rock", (material) => portStrataRock(material));
