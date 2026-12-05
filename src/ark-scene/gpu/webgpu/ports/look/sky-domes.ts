/**
 * LOOK → WebGPU: the sky's domes in `lighting.ts`. "look:cloud-dome": drifting fbm clouds over the sky, lit from the
 * sun (or moon) with a silver edge toward it, thicker with the weather's cover, dim and blue at night, the low sun's
 * glow under the deck (`cloud-glow.ts`) and lightning inside it. Both domes sit on the far plane (the GLSL's
 * `gl_Position.z = gl_Position.w`). The ShaderMaterial's uniforms stay the same `{value}` objects (`reference`).
 */
import {Discard, Fn, If, abs, acos, asin, atan2, texture, clamp, cos, cross, dot, exp, float, floor, fract, max, min, mix, modelViewProjection, normalize, positionGeometry, pow, reference, select, sin, smoothstep, sqrt, varying, vec2, vec3, vec4} from "three/tsl";
import {Texture, type Node, type NodeMaterial, type ShaderNodeObject} from "three/webgpu";
import {arkFbm} from "@/ark-scene/gpu/webgpu/noise";

type N = ShaderNodeObject<Node>;
type Uniforms = Record<string, {value: unknown}>;
const ref = (u: Uniforms, name: string, type: string) => reference("value", type, u[name]) as unknown as N;

/** A dome on the far plane, its direction from the eye (the GLSL's NIGHT_VERTEX). */
function farDome(material: NodeMaterial): N {
    material.vertexNode = Fn(() => {
        const clip = modelViewProjection() as unknown as N;
        return vec4(clip.x, clip.y, clip.w, clip.w);
    })();
    return varying(normalize(positionGeometry), "vDirection");
}

export function lookCloudDome(material: NodeMaterial & {uniforms: Uniforms}): void {
    const u = material.uniforms;
    const time = ref(u, "arkTime", "float"), wind = ref(u, "arkWind", "vec2"), sunDirection = ref(u, "sunDirection", "vec3");
    const sunColour = ref(u, "sunColour", "color"), skyTint = ref(u, "skyTint", "color"), cover = ref(u, "cover", "float");
    const daylight = ref(u, "daylight", "float"), realSun = ref(u, "realSun", "vec3"), glow = ref(u, "glow", "color");
    const glowStrength = ref(u, "glowStrength", "float"), lightning = ref(u, "lightning", "vec4");
    const direction = farDome(material);
    material.fragmentNode = Fn(() => {
        const d = normalize(direction);
        If(d.y.lessThan(0), () => {
            Discard();
        });
        // Onto a flat cloud deck: far clouds bunch toward the horizon.
        const p = d.xz.div(d.y.add(0.12)).mul(1.6).add(wind.mul(time).mul(0.004));
        const base = arkFbm(p.mul(0.55)).mul(0.65).add(arkFbm(p.mul(1.7).add(3)).mul(0.35));
        const thresh = mix(0.68, 0.36, cover);
        const density = smoothstep(thresh, thresh.add(0.22), base);
        // Lit side: brighter where the sun is behind the cloud's edge.
        const toward = max(dot(d, normalize(sunDirection)), 0);
        const edge = density.mul(float(1).sub(smoothstep(thresh.add(0.05), thresh.add(0.3), base)));
        const lit = mix(skyTint.mul(0.75), sunColour, smoothstep(thresh, thresh.add(0.4), arkFbm(p.mul(0.55).add(vec2(0.06, 0.04)))).mul(0.45).add(0.55));
        const colour = lit.mul(mix(0.82, 1, float(1).sub(density.mul(cover)))).add(sunColour.mul(edge).mul(pow(toward, 6)).mul(0.8)).mul(mix(0.16, 1, daylight)).toVar();
        // A low sun lights the deck from below (cloud-glow.ts): the thick middles take its orange, then the afterglow's pink.
        If(glowStrength.greaterThan(0), () => {
            const side = dot(normalize(d.xz.add(vec2(1e-4, 1e-4))), normalize(realSun.xz.add(vec2(1e-4, 1e-4))));
            const half = side.mul(0.5).add(0.5);
            const around = half.mul(half).mul(0.7).add(0.3);
            const under = density.mul(smoothstep(thresh, thresh.add(0.4), base).mul(0.6).add(0.4));
            const s = glowStrength.mul(under).mul(around);
            colour.assign(colour.mul(float(1).sub(s.mul(0.55))).add(glow.mul(s).mul(0.95)));
        });
        const fade = smoothstep(0, 0.12, d.y);
        const alpha = density.mul(fade).mul(mix(0.55, 0.95, cover)).toVar();
        // Lightning lights the cloud from inside where it struck (a near one high and wide, a far one low on the horizon).
        If(lightning.w.greaterThan(0), () => {
            const reach = mix(0.16, 0.95, lightning.y);
            const off = acos(clamp(dot(d, lightning.xyz), -1, 1)).div(reach);
            const flash = lightning.w.mul(exp(off.mul(off).mul(-2))).mul(smoothstep(-0.02, 0.06, d.y));
            const inside = smoothstep(thresh.sub(0.1), thresh.add(0.3), base).mul(0.65).add(0.35);
            colour.addAssign(vec3(0.78, 0.82, 1).mul(flash).mul(inside).mul(2.4));
            alpha.assign(max(alpha, flash.mul(inside).mul(0.75).mul(fade)));
        });
        return vec4(colour, alpha);
    })();
}

/** `night-sky.ts` starHash / starHash3 / skyNoise (sin hashes: as the GLSL, so the same stars come out). */
const starHash = (p: N) => fract(sin(dot(p, vec3(127.1, 311.7, 74.7))).mul(43758.5453));
const starHash3 = (p: N) => fract(sin(vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)))).mul(43758.5453));
const skyNoise = Fn(([p]: [N]) => {
    const i = floor(p);
    const f0 = fract(p);
    const f = f0.mul(f0).mul(f0.mul(-2).add(3));
    const h = (x: number, y: number, z: number) => starHash(i.add(vec3(x, y, z)));
    return mix(
        mix(mix(h(0, 0, 0), h(1, 0, 0), f.x), mix(h(0, 1, 0), h(1, 1, 0), f.x), f.y),
        mix(mix(h(0, 0, 1), h(1, 0, 1), f.x), mix(h(0, 1, 1), h(1, 1, 1), f.x), f.y),
        f.z
    );
}) as unknown as (p: N) => N;

/**
 * "look:night-dome": the night sky (`night-sky.ts` NIGHT_FRAGMENT): two hashed star layers turning with `starFrame`, the
 * Milky Way near its band, the moon in its real phase with its seas, and its glow; faded in by `night` (the alpha).
 */
export function lookNightDome(material: NodeMaterial & {uniforms: Uniforms}): void {
    const u = material.uniforms;
    const horizon = ref(u, "horizon", "color"), zenith = ref(u, "zenith", "color"), night = ref(u, "night", "float");
    const time = ref(u, "arkTime", "float"), moonDirection = ref(u, "moonDirection", "vec3"), realSun = ref(u, "realSun", "vec3");
    const moonPhase = ref(u, "moonPhase", "float"), moonLight = ref(u, "moonLight", "float"), cover = ref(u, "cover", "float");
    const starFrame = ref(u, "starFrame", "mat3");
    const direction = farDome(material);

    // One layer of stars: a point at a jittered place in a share of the grid's cells, white to blue or orange, twinkling.
    const starLayer = (s: N, scale: number, share: N | number, sharpness: number, gain: number): N => {
        const out = vec3(0, 0, 0).toVar();
        const q = s.mul(scale);
        const cell = floor(q);
        const h = starHash3(cell);
        If(h.x.lessThan(share), () => {
            const t = float(1).sub(h.x.div(share));
            const bright = t.mul(t).mul(0.45).add(0.1).add(pow(t, 14).mul(2.4));
            const centre = cell.add(0.28).add(starHash3(cell.add(17)).mul(0.44));
            const off = q.sub(centre);
            const point = exp(dot(off, off).negate().mul(sharpness).div(bright.mul(0.3).add(0.7)));
            const tint = select(h.z.lessThan(0.5), mix(vec3(1, 0.72, 0.5), vec3(1, 1, 1), h.z.mul(2)), mix(vec3(1, 1, 1), vec3(0.7, 0.82, 1), h.z.mul(2).sub(1)));
            const twinkle = sin(time.mul(h.y.mul(5).add(2)).add(h.z.mul(60))).mul(0.22).add(0.78);
            out.assign(mix(vec3(1, 1, 1), tint, 0.55).mul(point.mul(bright).mul(twinkle).mul(gain)));
        });
        return out;
    };

    material.fragmentNode = Fn(() => {
        const d = normalize(direction);
        const up = clamp(d.y, 0, 1);
        const colour = mix(horizon, zenith, pow(up, 0.55)).toVar();
        const moon = normalize(moonDirection);
        const m = dot(d, moon);
        const mPos = max(m, 0);
        const dark = smoothstep(0.55, 0.97, night).mul(float(1).sub(smoothstep(0.25, 0.85, cover))).mul(smoothstep(0, 0.22, d.y))
            .mul(float(1).sub(moonLight.mul(0.9).mul(pow(mPos, 30))));
        If(dark.greaterThan(0.002), () => {
            const s = starFrame.mul(d);
            const band = dot(s, normalize(vec3(0.32, 0.81, 0.49)));
            const near = exp(band.mul(band).mul(-28));
            const field = near.mul(0.05).add(0.012);
            const stars = starLayer(s, 150, 0.03, 70, 1.3).mul(float(1.25).sub(moonLight.mul(0.55)))
                .add(starLayer(s, 380, field, 32, 0.45).mul(float(1.2).sub(moonLight.mul(0.9))));
            colour.addAssign(stars.mul(dark));
            If(near.greaterThan(0.02), () => {
                // The Milky Way: a glow along the band, brightest toward its core, mottled, split by a dark rift of dust.
                const core = normalize(vec3(0.84, -0.12, -0.53));
                const sc = s.sub(core);
                const bulge = exp(dot(sc, sc).mul(-3));
                const mottle = skyNoise(s.mul(6)).mul(0.55).add(skyNoise(s.mul(15)).mul(0.3)).add(skyNoise(s.mul(34)).mul(0.15));
                // (The GLSL's pow(x, 2.0) of a signed x: a square.)
                const lane = band.sub(skyNoise(s.mul(4)).sub(0.5).mul(0.06));
                const rift = float(1).sub(exp(lane.mul(lane).mul(-900)).mul(0.75).mul(smoothstep(0.35, 0.75, mottle.add(bulge.mul(0.3)))));
                const glow = near.mul(mottle.mul(mottle).mul(0.95).add(0.25)).mul(bulge.mul(1.6).add(1)).mul(rift);
                colour.addAssign(mix(vec3(0.62, 0.68, 0.85), vec3(0.95, 0.85, 0.7), bulge).mul(glow).mul(0.085).mul(dark).mul(float(1).sub(moonLight.mul(0.85))));
            });
        });
        // The moon: its disc in the real phase, lit toward the sun, the dark side only earthshine; seas and a bright crater.
        const disc = float(0).toVar();
        If(m.greaterThan(0.999), () => {
            const radius = 0.0332;
            const toSun = realSun.sub(moon.mul(dot(realSun, moon)));
            const down = vec3(0, -1, 0).add(moon.mul(moon.y));
            const e1 = normalize(toSun.add(down.mul(0.05)));
            const e2 = cross(moon, e1);
            const uu = dot(d, e1).div(radius);
            const vv = dot(d, e2).div(radius);
            const r = sqrt(uu.mul(uu).add(vv.mul(vv)));
            disc.assign(float(1).sub(smoothstep(0.97, 1, r)));
            If(disc.greaterThan(0), () => {
                const z = sqrt(max(float(1).sub(r.mul(r)), 0));
                const angle = moonPhase.mul(6.283185307);
                const lit = smoothstep(-0.03, 0.07, uu.mul(abs(sin(angle))).sub(z.mul(cos(angle))));
                const east = normalize(cross(vec3(0, 1, 0), moon));
                const f = vec2(dot(d, east), dot(d, cross(moon, east))).div(radius);
                const sea = (cx: number, cy: number, k: number, sx = 1, sy = 1) => {
                    const o = f.sub(vec2(cx, cy)).mul(vec2(sx, sy));
                    return exp(dot(o, o).mul(-k));
                };
                const seas = sea(-0.28, 0.42, 22).add(sea(0.18, 0.38, 40)).add(sea(0.3, 0.1, 30)).add(sea(0.66, 0.3, 90))
                    .add(sea(-0.55, 0, 9, 1, 0.6)).add(sea(-0.15, -0.38, 45)).add(sea(0.55, -0.12, 60));
                const face = float(1).sub(min(seas, 1).mul(0.38)).mul(skyNoise(vec3(f.mul(9), 3)).mul(0.2).add(0.9)).add(sea(-0.1, -0.72, 600).mul(0.35));
                const surface = vec3(1, 0.96, 0.88).mul(1.25).mul(face).mul(lit)
                    .add(colour.mul(0.8).add(vec3(0.03, 0.035, 0.05).mul(face).mul(float(1).sub(moonLight))).mul(float(1).sub(lit)));
                colour.assign(mix(colour, surface, disc));
            });
        });
        colour.addAssign(vec3(0.55, 0.65, 0.9).mul(pow(mPos, 220)).mul(0.35).add(vec3(0.3, 0.38, 0.6).mul(pow(mPos, 12)).mul(0.08))
            .mul(moonLight.mul(moonLight).mul(0.95).add(0.05)).mul(float(1).sub(disc.mul(0.8))));
        return vec4(colour, night);
    })();
}

/**
 * "look:day-dome": the photographed day sky as a dome in the scene the sky's light is made from (an equirectangular
 * map, as it lies), at `gain`, cross-faded in by `weight` (the alpha). The map arrives late (loaded, then swapped
 * in): the texture node follows `uniforms.map.value` once a render (a placeholder until it is in; the dome is hidden
 * till then).
 */
export function lookDayDome(material: NodeMaterial & {uniforms: Uniforms}): void {
    const u = material.uniforms;
    const gain = ref(u, "gain", "float"), weight = ref(u, "weight", "float");
    const placeholder = new Texture();
    const direction = farDome(material);
    const d = normalize(direction);
    const uv = vec2(atan2(d.z, d.x).mul(0.15915494309189535).add(0.5), asin(clamp(d.y, -1, 1)).mul(0.3183098861837907).add(0.5));
    const map = texture(placeholder, uv);
    map.updateMatrix = false;
    // (Replaces the node's own update, which only kept a uv matrix this node does not use.)
    map.onRenderUpdate(() => {
        map.value = (u.map.value as Texture | null) ?? placeholder;
    });
    material.fragmentNode = vec4(map.rgb.mul(gain), weight);
}
