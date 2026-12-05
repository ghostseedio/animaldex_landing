/**
 * SURFACES → WebGPU: the sea and the wild island's fresh water ("surfaces:water", `terrain.ts` WATER_VERTEX /
 * WATER_FRAGMENT): depth tint from the bathymetry, the reef and its coral cover, waves, the sky mirrored, the sun's glint
 * and the low sun's glitter path, shore foam and the river's flow, the lake's banks mirrored, the view from under it.
 *
 * Line for line from the GLSL, on a stand-in node material (`stand-in.ts`) with the ShaderMaterial's own uniforms read
 * live. What differs:
 * - The sun's shadow on the water (`SUN_SHADOW_GLSL` arkSunLitAt, a hand-sampled 3×3 of WebGL's RGBA-packed shadow map)
 *   is 1 (in the sun) until PERF's shadow core gives the node renderer's depth-texture shadow: TODO(shadow-core).
 * - The GLSL tone-maps, converts, then fogs; the node material fogs, then the renderer tone-maps and converts (as every
 *   ported look: the scene's fog node, LOOK's air).
 * - The four waves and the six taps toward the far bank are unrolled; the taps are level-0 samples (they sit in a branch,
 *   where WGSL takes no derivatives; the depth map has no mip maps, so the same texels).
 */
import {Discard, Fn, If, attribute, cameraPosition, clamp, cos, distance, dot, exp, float, max, min, mix, modelWorldMatrix, normalize, positionLocal, positionWorld, pow, reflect, select, sin, smoothstep, step, vec2, vec3, vec4} from "three/tsl";
import type {ShaderMaterial} from "three/webgpu";
import {registerGpuPort} from "@/ark-scene/gpu/ports";
import {arkDaylight, arkGlint, arkSkyHorizon, arkSkyZenith, arkSun, arkTime, arkWind} from "@/ark-scene/gpu/webgpu/uniforms";
import {arkFbm, arkNoise} from "@/ark-scene/gpu/webgpu/noise";
import {ref, standInFor, textureRef, type N, type ShaderStandIn} from "@/ark-scene/gpu/webgpu/ports/surfaces/stand-in";

/** `glsl.ts` CLOUD_GLSL arkCloudShade: 1 in sun, about 0.8 under a cloud. */
export const arkCloudShade = (world: N): N => {
    const p = world.xz.mul(0.011).sub(arkWind.mul(arkTime).mul(0.016));
    const cloud = smoothstep(0.5, 0.85, arkFbm(p));
    return float(1).sub(cloud.mul(0.2));
};

const DIRS: [number, number][] = [
    [1.0, 0.35],
    [-0.4, 1.0],
    [0.75, -0.65],
    [-0.9, -0.2]
].map(([x, z]) => {
    const l = Math.hypot(x, z);
    return [x / l, z / l];
});
const FREQS = [0.42, 0.67, 1.13, 1.71];
const OMEGAS = [1.1205, 1.41372, 1.8326, 2.25147];

/** `waves(p, t, calm)`: the swell's slope (dh/dx, dh/dz). */
function waves(p: N, t: N, calm: N): N {
    let slope: N = vec2(0, 0);
    for (let i = 0; i < 4; i++) {
        const d = vec2(DIRS[i][0], DIRS[i][1]);
        const a = calm.mul(0.05 / (1 + i));
        const phase = dot(d, p).mul(FREQS[i]).add(t.mul(OMEGAS[i]));
        slope = slope.add(d.mul(cos(phase)).mul(a).mul(FREQS[i]));
    }
    const e = 0.35;
    const q = p.mul(1.6).add(t.mul(0.4));
    const n0 = arkNoise(q);
    return slope.add(vec2(arkNoise(q.add(vec2(e, 0))).sub(n0), arkNoise(q.add(vec2(0, e))).sub(n0)).mul(0.18).mul(calm));
}

function portWater(source: ShaderMaterial): ShaderStandIn {
    const m = standInFor(source);
    const u = m.uniforms;
    const depthMap = textureRef(u, "depthMap");
    const islandDepth = textureRef(u, "islandDepth");
    const islandDrawn = textureRef(u, "islandDrawn");
    const coralMap = textureRef(u, "coralMap");
    const halfSize = ref(u, "halfSize", "float");
    const islandPatch = ref(u, "islandPatch", "vec4");
    const openDepth = ref(u, "openDepth", "float");
    const seamBlend = ref(u, "seamBlend", "float");
    const deep = ref(u, "deep", "color");
    const open = ref(u, "open", "color");
    const shallow = ref(u, "shallow", "color");
    const reef = ref(u, "reef", "color");
    const lake = ref(u, "lake", "color");
    const foamColor = ref(u, "foamColor", "color");
    const seaLevel = ref(u, "seaLevel", "float");
    const windStrength = ref(u, "windStrength", "float");
    const freshMode = ref(u, "freshMode", "float");
    // (The shared ones are the scene's own objects, mirrored once by the core.)
    const sunDirection = arkSun;
    const sunColor = arkGlint;
    const skyHorizon = arkSkyHorizon;
    const skyZenith = arkSkyZenith;
    const daylight = arkDaylight;

    // The v2/v3 river's tidal reach (`water-level.ts` tidalFreshLevel): its last stretch eased onto the sea's level. Set
    // after the material is made (`terrain.ts` buildLandscape: `tideLevel` and the geometry's `arkTidal`), so it is
    // decided when the program is built. (The water's meshes are never turned or scaled: world y and local y differ by
    // the mesh's own lift only.)
    // (A Fn called with no inputs is handed the builder first: r170 ShaderCallNodeInternal; its types say otherwise.)
    m.positionNode = (Fn as unknown as (f: (builder: {geometry?: {getAttribute?: (name: string) => unknown}}) => N) => () => N)((builder) => {
        if (!u.tideLevel || !builder.geometry?.getAttribute?.("arkTidal")) return positionLocal;
        const tide = ref(u, "tideLevel", "float");
        const worldY = modelWorldMatrix.mul(vec4(positionLocal, 1)).y;
        return positionLocal.add(vec3(0, tide.sub(worldY).mul(attribute("arkTidal", "float")), 0));
    })();

    m.colorNode = Fn(() => {
        const vWorld = positionWorld;
        const uv = vWorld.xz.add(halfSize).div(halfSize.mul(2));
        const inside = step(0, uv.x).mul(step(uv.x, 1)).mul(step(0, uv.y)).mul(step(uv.y, 1));
        const atFull = depthMap(clamp(uv, 0, 1));
        const at = atFull.rgb;
        // The river flows: ripples carried downstream, streaks of foam over the shallows and stones.
        const flowing = smoothstep(0.42, 0.5, atFull.a).mul(inside);
        const flowAngle = atFull.a.sub(0.5).mul(6.2831853);
        const flowDir = vec2(cos(flowAngle), sin(flowAngle));
        const uvEdge = min(uv, float(1).sub(uv));
        const depth = mix(openDepth, at.r.mul(12), inside.mul(mix(1, smoothstep(0, 0.03, min(uvEdge.x, uvEdge.y)), seamBlend))).add(seaLevel).toVar();
        const uvIsland = vWorld.xz.sub(islandPatch.xy).add(islandPatch.z).div(islandPatch.z.mul(2));
        const onIslandSq = step(0.5, islandPatch.w).mul(step(0, uvIsland.x)).mul(step(uvIsland.x, 1)).mul(step(0, uvIsland.y)).mul(step(uvIsland.y, 1)).mul(float(1).sub(inside));
        const onIsland = onIslandSq.mul(step(0.5, islandDrawn(clamp(uvIsland, 0, 1)).r));
        const uvIslandEdge = min(uvIsland, float(1).sub(uvIsland));
        depth.assign(mix(depth, mix(openDepth, islandDepth(clamp(uvIsland, 0, 1)).r.mul(islandPatch.w), mix(1, smoothstep(0, 0.03, min(uvIslandEdge.x, uvIslandEdge.y)), seamBlend)).add(seaLevel), onIsland));
        const reefy = at.g.mul(inside);
        const fresh = at.b.mul(inside);
        // The lake and the river keep their own level; the sea, with the tide, is drawn everywhere else.
        If(freshMode.mul(fresh.sub(0.5)).lessThan(0), () => {
            Discard();
        });
        const distanceToEye = distance(cameraPosition, vWorld);

        // Fresh water is calmer; far away the waves fade before they shimmer.
        const calm = mix(1, 0.35, fresh).mul(float(1).sub(smoothstep(60, 260, distanceToEye).mul(0.85))).mul(windStrength);
        const slope = waves(vWorld.xz.sub(flowDir.mul(arkTime).mul(1.4).mul(flowing)), arkTime, calm.add(flowing.mul(0.8)));
        const n = normalize(vec3(slope.x.negate(), 1, slope.y.negate()));
        const view = normalize(cameraPosition.sub(vWorld));

        // Colour through the water: shallow turquoise to deep blue, the reef's own, the lake's green.
        const body = mix(shallow, open, smoothstep(0.2, 3.5, depth)).toVar();
        body.assign(mix(body, deep, smoothstep(4, 11, depth)));
        body.assign(mix(body, reef, reefy.mul(float(1).sub(smoothstep(2, 6.5, depth))).mul(0.9)));
        const coral = coralMap(clamp(uv, 0, 1)).mul(inside).mul(float(1).sub(fresh));
        const far = float(1).sub(smoothstep(3, 11, depth)).mul(smoothstep(40, 85, distanceToEye));
        const coralSeen = smoothstep(0.5, 0.75, coral.a).mul(far);
        const halo = smoothstep(0.02, 0.22, coral.a).mul(float(1).sub(smoothstep(0.2, 0.5, coral.a))).mul(far);
        const living = coral.rgb.mul(0.72);
        const coralThrough = living.mul(mix(vec3(0.95, 0.9, 0.85), vec3(0.35, 0.65, 0.8), smoothstep(1.5, 9, depth)));
        body.assign(mix(body, body.mul(1.2).add(vec3(0.03, 0.035, 0.025)), halo.mul(0.4)));
        body.assign(mix(body, coralThrough, coralSeen.mul(0.78)));
        body.assign(mix(body, mix(lake.mul(0.62), vec3(0.03, 0.095, 0.09), smoothstep(1.5, 6, depth)), fresh));
        body.assign(mix(body, vec3(0.012, 0.085, 0.13), smoothstep(4, 8.5, depth).mul(0.82).mul(fresh)));
        const cloudShade = arkCloudShade(vWorld);
        body.mulAssign(cloudShade.mul(mix(0.1, 1, daylight.mul(daylight))));
        // TODO(shadow-core): `arkSunLitAt(vWorld)` (SHADOWS lane: a swimmer's or a tree's shadow on the water).
        const sunLit = float(1);

        // The sky in it (Fresnel), and the low sun's glint.
        const facing = max(dot(n, view), 0);
        const fresnel = float(0.02).add(pow(float(1).sub(facing), 5).mul(0.98));
        const r = reflect(view.negate(), n);
        const skyColour = mix(skyHorizon, skyZenith, pow(clamp(r.y, 0, 1), 0.35));
        const colour = mix(body, skyColour, clamp(fresnel.mul(1.1), 0, 0.72)).toVar();
        const freshAlpha = float(1).toVar();
        If(fresh.greaterThan(0.001), () => {
            const murk = float(1).sub(exp(depth.mul(-0.42).div(max(facing, 0.22))));
            const rFlat = max(r.xz.length(), 1e-3);
            const rDir = r.xz.div(rFlat);
            // (The first of the six taps, 2 to 64 m along the reflected ray, past the water's edge.)
            let shoreAt: N = float(0);
            for (let k = 5; k >= 0; k--) {
                const s = 2 * Math.pow(2, k);
                const ahead = depthMap(clamp(vWorld.xz.add(rDir.mul(s)).add(halfSize).div(halfSize.mul(2)), 0, 1), 0);
                shoreAt = select(ahead.b.lessThan(0.5).or(ahead.r.lessThan(0.004)), float(s), shoreAt);
            }
            const shorePoint = vWorld.xz.add(rDir.mul(shoreAt));
            const crown = float(1).add(smoothstep(0.2, 0.62, arkNoise(shorePoint.mul(0.09))).mul(9.5).mul(float(0.85).add(arkNoise(shorePoint.mul(0.6)).mul(0.3))));
            const rise = r.y.div(rFlat);
            const bankAngle = crown.div(max(shoreAt, 1));
            const bankFar = float(1).sub(smoothstep(bankAngle.mul(0.85), bankAngle.mul(1.05), rise));
            const bankOpen = float(1).sub(smoothstep(0, 0.2, r.y));
            const bank = select(shoreAt.greaterThan(0), bankFar, bankOpen).mul(float(1).sub(smoothstep(0.25, 0.5, rise)));
            const sunBehindEye = clamp(dot(rDir.negate(), normalize(sunDirection.xz.add(1e-4))), 0, 1).mul(smoothstep(-0.02, 0.1, sunDirection.y));
            const banks = mix(vec3(0.03, 0.047, 0.024), vec3(0.09, 0.1, 0.045).mul(sunColor), sunBehindEye).mul(mix(0.12, 1, daylight)).mul(cloudShade);
            const mirrored = mix(banks, skyColour, float(1).sub(bank));
            const mirror = clamp(fresnel, 0, 0.8);
            freshAlpha.assign(mirror.add(float(1).sub(mirror).mul(murk)));
            colour.assign(mix(colour, mirror.mul(mirrored).add(float(1).sub(mirror).mul(murk).mul(body)).div(max(freshAlpha, 1e-3)), fresh));
        });
        const toSun = max(dot(r, sunDirection), 0);
        const glint = pow(toSun, 220);
        const sheen = pow(toSun, 28).mul(0.12);
        const sunOnWaterRaw = glint.mul(2.6).add(sheen);
        const sunCeiling = mix(0.4, 30, float(1).sub(smoothstep(60, 260, distanceToEye)));
        const sunOnWater = sunCeiling.mul(float(1).sub(exp(sunOnWaterRaw.negate().div(sunCeiling))));
        colour.addAssign(sunColor.mul(sunOnWater).mul(cloudShade).mul(sunLit));
        // A low sun's (or moon's) glitter path.
        const lowLight = smoothstep(-0.01, 0.04, sunDirection.y).mul(float(1).sub(smoothstep(0.22, 0.55, sunDirection.y)));
        If(lowLight.greaterThan(0), () => {
            const halfway = normalize(view.add(sunDirection));
            const tilt2 = dot(halfway.xz, halfway.xz).div(max(halfway.y.mul(halfway.y), 1e-4));
            const path = exp(tilt2.negate().div(windStrength.mul(0.03).add(0.02))).mul(lowLight);
            If(path.greaterThan(0.002), () => {
                const sp = vWorld.xz.mul(0.85).add(vec2(arkTime.mul(0.45), arkTime.mul(-0.31)));
                const twinkle = smoothstep(0.5, 0.9, arkNoise(sp)).add(smoothstep(0.55, 0.92, arkNoise(sp.mul(2.3).add(7.1))).mul(0.7));
                const broken = mix(0.7, twinkle.mul(1.5), float(1).sub(smoothstep(150, 900, distanceToEye)));
                colour.addAssign(sunColor.mul(vec3(1, 0.86, 0.62)).mul(path).mul(broken).mul(1.8).mul(float(1).sub(fresh.mul(0.6))).mul(cloudShade).mul(sunLit));
            });
        });

        // Foam: lines that run up the shore and fade, broken by noise; a lacy edge where water meets land.
        const shore = float(1).sub(smoothstep(0, 1.5, depth));
        const lines = smoothstep(0.6, 1, sin(depth.mul(7).sub(arkTime.mul(1.40324)).add(arkNoise(vWorld.xz.mul(0.5)).mul(3))));
        const lace = smoothstep(0.35, 0.75, arkNoise(vWorld.xz.mul(1.8).add(arkTime.mul(0.3))));
        const foam = shore
            .mul(lines.mul(0.55).add(float(1).sub(smoothstep(0, 0.18, depth)).mul(0.9)))
            .mul(mix(0.55, 1, lace))
            .mul(inside)
            .mul(float(1).sub(fresh.mul(0.75)))
            .toVar();
        If(flowing.greaterThan(0.01), () => {
            const q = vec2(dot(vWorld.xz, flowDir), dot(vWorld.xz, vec2(flowDir.y.negate(), flowDir.x)));
            const streak = smoothstep(0.62, 0.9, arkNoise(vec2(q.x.mul(0.35).sub(arkTime.mul(1.6)), q.y.mul(2.6)))).mul(smoothstep(0.7, 0.2, depth));
            const rapids = smoothstep(0.55, 0.85, arkNoise(vWorld.xz.mul(1.3).sub(flowDir.mul(arkTime).mul(2)))).mul(smoothstep(0.55, 0.15, depth));
            foam.assign(max(foam, streak.mul(0.55).add(rapids.mul(0.7)).mul(flowing)));
        });
        colour.assign(mix(colour, foamColor.mul(mix(0.2, 1, daylight)), clamp(foam, 0, 0.9)));

        // Clear in the shallows, so what lives there shows through; opaque where it's deep.
        const alpha = max(mix(0.2, 1, smoothstep(0.1, 5.5, depth)), max(fresnel, foam)).toVar();
        alpha.assign(mix(alpha, max(freshAlpha, max(foam, clamp(sunOnWater.mul(sunLit).mul(0.6), 0, 1))), fresh));
        // Seen from under the water: the bright Snell's window overhead, rippling, and outside it the surface mirrors the
        // dim blue-green below. Opaque, never a hole to the sky.
        If(cameraPosition.y.lessThan(seaLevel.sub(0.02)), () => {
            const up = normalize(vec3(slope.x.mul(-2.5), -1, slope.y.mul(-2.5)));
            const straight = max(dot(view.negate(), up.negate()), 0);
            const window = smoothstep(0.58, 0.82, straight);
            const below = mix(vec3(0.04, 0.2, 0.24), vec3(0.08, 0.3, 0.32), daylight).mul(mix(0.35, 1, daylight)).toVar();
            const tilted = normalize(vec3(slope.x.mul(-7), 1, slope.y.mul(-7)));
            const catchLight = pow(max(dot(tilted, sunDirection), 0), 6);
            const ripple = smoothstep(0.45, 0.85, arkNoise(vWorld.xz.mul(0.9).add(vec2(arkTime.mul(0.21), arkTime.mul(-0.17)))));
            below.mulAssign(float(0.78).add(catchLight.mul(0.55).add(ripple.mul(0.22)).mul(daylight)));
            below.assign(mix(below, below.mul(0.55), smoothstep(8, 45, distanceToEye)));
            const through = mix(skyHorizon, skyZenith, 0.4).mul(float(0.9).add(pow(max(dot(view.negate(), sunDirection), 0), 40).mul(0.6))).mul(mix(0.25, 1.1, daylight));
            colour.assign(mix(below, through, window));
            alpha.assign(1);
        });
        return vec4(colour, alpha);
    })();
    return m;
}

registerGpuPort<undefined>("surfaces:water", (material) => portWater(material as ShaderMaterial));
