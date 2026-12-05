/**
 * WEBGPU (PERF for coordinator 70, 12-06: the unported list, CALLS paused): the props' moving air and light
 * (`props/effects.ts`). The node renderer left their ShaderMaterials out: no chimney smoke, no moths at the porch, no
 * dew or web glints, no blown snow or dust ("effects:props-points"), and no morning mist over the lake, the wetland, the
 * river and the woods ("effects:props-mist").
 *
 * The particle fields are points sized in the GLSL (`gl_PointSize`); WebGPU draws a point a pixel wide, so each becomes
 * a quad facing the screen over the Points' own arrays (`look/points.ts` quadsFor), as many drawing-buffer pixels across
 * as the GLSL's point. Both stay unfogged, as the GLSL is. The uniforms stay the `{value}` objects the scene writes
 * (`reference`); the wind, a Float32Array there, is read into a vec2 each frame.
 */
import {Discard, Fn, If, abs, attribute, cameraPosition, cameraViewMatrix, clamp, cos, dot, float, fract, length, max, mod, modelViewMatrix, modelWorldMatrix, normalize, positionWorld, pow, reference, sin, smoothstep, uniform, varyingProperty, vec2, vec3, vec4} from "three/tsl";
import {Vector2, type Mesh, type MeshBasicNodeMaterial, type Node, type Points, type ShaderMaterial, type ShaderNodeObject} from "three/webgpu";
import {arkFbm} from "@/ark-scene/gpu/webgpu/noise";
import {standInFor} from "@/ark-scene/gpu/webgpu/ports/look/from-shader";
import {quadCorner, quadsFor} from "@/ark-scene/gpu/webgpu/ports/look/points";

type N = ShaderNodeObject<Node>;
type Uniforms = Record<string, {value: unknown}>;
const ref = (u: Uniforms, name: string, type: string) => reference("value", type, u[name]) as unknown as N;
const one = float(1);

/** Which of the GLSL's vertex shaders (SMOKE/MOTH/DEW/DRIFT_VERTEX) and fragment shaders (SOFT/GLINT_FRAGMENT). */
export type PropsPointsKind = {vertex: "smoke" | "moth" | "dew" | "drift"; fragment: "soft" | "glint"};

/** The wind (a Float32Array of two in the scene) as a vec2 uniform. */
const windOf = (u: Uniforms): N => {
    const held = new Vector2();
    return uniform(held).onFrameUpdate(() => {
        const w = u.wind.value as ArrayLike<number>;
        return held.set(w[0], w[1]);
    }) as unknown as N;
};

/** "effects:props-points": one particle field, its points as quads. */
export function effectsPropsPoints(points: Points, kind: PropsPointsKind): Mesh {
    const mesh = quadsFor(points, ["seed"]);
    const u = (points.material as ShaderMaterial).uniforms as Uniforms;
    const time = ref(u, "arkTime", "float"), pixelRatio = ref(u, "pixelRatio", "float"), opacity = ref(u, "opacity", "float"), tint = ref(u, "tint", "color");
    const material = mesh.material as MeshBasicNodeMaterial;
    const vAlpha = varyingProperty("float", "vPropsAlpha");
    const vCorner = varyingProperty("vec2", "vPropsCorner");
    material.vertexNode = Fn(() => {
        const seed = attribute("seed", "float") as unknown as N;
        const position = attribute("aCentre", "vec3") as unknown as N;
        let view: N;
        let size: N;
        if (kind.vertex === "smoke") {
            const wind = windOf(u);
            const t = fract(time.mul(0.11).add(seed));
            const sway = vec2(sin(seed.mul(40).add(time.mul(0.7))), cos(seed.mul(31).add(time.mul(0.6)))).mul(t).mul(0.5);
            const xz = position.xz.add(wind.mul(t).mul(t).mul(5)).add(sway);
            view = modelViewMatrix.mul(vec4(xz.x, position.y.add(t.mul(4.2)), xz.y, 1));
            vAlpha.assign(smoothstep(0, 0.08, t).mul(one.sub(t)).mul(0.55));
            size = float(0.5).add(t.mul(2.2)).mul(300).div(view.z.negate());
        } else if (kind.vertex === "moth") {
            const t = time.mul(float(1.6).add(seed.mul(1.4))).add(seed.mul(60));
            const p = position.add(vec3(sin(t).mul(float(0.18).add(seed.mul(0.2))), sin(t.mul(2.3).add(seed.mul(9))).mul(0.12), cos(t.mul(1.3)).mul(float(0.16).add(seed.mul(0.18)))));
            view = modelViewMatrix.mul(vec4(p, 1));
            vAlpha.assign(float(0.75).add(sin(t.mul(9)).mul(0.25)));
            size = clamp(float(0.9 * 300 * 0.03 * 6).div(view.z.negate()), 1.5, 7);
        } else if (kind.vertex === "dew") {
            const sun = ref(u, "sun", "vec3"), drop = ref(u, "size", "float");
            const world = modelWorldMatrix.mul(vec4(position, 1)).xyz;
            const toCamera = normalize(cameraPosition.sub(world));
            // (reflect(-sun, up): the sun's reflection off a level drop.)
            const facing = float(0.35).add(pow(max(dot(vec3(sun.x.negate(), sun.y, sun.z.negate()), toCamera), 0), 3).mul(0.65));
            const twinkle = float(0.6).add(sin(seed.mul(91).add(dot(world.xz, vec2(3.1, 2.7))).add(time.mul(1.5)).add(cameraPosition.x.mul(4))).mul(0.4));
            const d = length(cameraPosition.sub(world));
            view = cameraViewMatrix.mul(vec4(world, 1));
            vAlpha.assign(facing.mul(twinkle).mul(one.sub(smoothstep(14, 32, d))));
            size = clamp(drop.mul(300).div(view.z.negate()), 1, 6);
        } else {
            const wind = windOf(u);
            const box = ref(u, "box", "vec3"), speed = ref(u, "speed", "float"), flake = ref(u, "size", "float");
            const travel = wind.mul(time).mul(speed).mul(float(0.7).add(seed.mul(0.6)));
            const half = box.xz.mul(0.5);
            const xz = mod(position.xz.add(travel).add(half), box.xz).sub(half);
            const x = xz.x.add(sin(time.mul(2).add(seed.mul(20))).mul(0.3));
            const y = position.y.add(sin(time.mul(one.add(seed)).add(seed.mul(50))).mul(0.4)).add(fract(seed.mul(7).add(time.mul(0.05))).mul(0.5));
            view = modelViewMatrix.mul(vec4(x, y, xz.y, 1));
            const edge = abs(vec2(x, xz.y)).div(half);
            vAlpha.assign(one.sub(smoothstep(0.7, 1, max(edge.x, edge.y))));
            size = clamp(flake.mul(300).div(view.z.negate()), 1, 9);
        }
        vCorner.assign(attribute("position", "vec3").xy);
        return quadCorner(view, pixelRatio.mul(size));
    })();
    material.fragmentNode = Fn(() => {
        // (The corner, ±1, is the GLSL's gl_PointCoord - 0.5 doubled.)
        let a: N;
        if (kind.fragment === "soft") {
            a = one.sub(smoothstep(0.2, 1, length(vCorner))).mul(vAlpha).mul(opacity);
        } else {
            const d = vCorner.mul(0.5);
            const core = one.sub(smoothstep(0.05, 0.32, length(d)));
            const ax = abs(d.x), ay = abs(d.y);
            const cross = one.sub(smoothstep(0, 0.05, ax)).mul(one.sub(smoothstep(0.1, 0.5, ay))).add(one.sub(smoothstep(0, 0.05, ay)).mul(one.sub(smoothstep(0.1, 0.5, ax))));
            a = clamp(core.add(cross.mul(0.5)), 0, 1).mul(vAlpha).mul(opacity);
        }
        If(a.lessThan(0.003), () => {
            Discard();
        });
        return kind.fragment === "soft" ? vec4(tint, a) : vec4(tint.mul(a), a);
    })();
    return mesh;
}

/** "effects:props-mist": a soft sheet of morning mist draped over the ground (MIST_VERTEX/MIST_FRAGMENT). */
export function effectsPropsMist(source: ShaderMaterial): MeshBasicNodeMaterial {
    const material = standInFor(source);
    const u = material.uniforms as Uniforms;
    const time = ref(u, "arkTime", "float"), opacity = ref(u, "opacity", "float"), tint = ref(u, "tint", "color");
    const centre = ref(u, "centre", "vec3"), radius = ref(u, "radius", "float");
    material.fragmentNode = Fn(() => {
        const world = positionWorld;
        const p = world.xz.mul(0.08).add(vec2(time.mul(0.012), time.mul(0.007)));
        const n = arkFbm(p).mul(0.7).add(arkFbm(p.mul(2.3).sub(4)).mul(0.3));
        // Soft at its edges, the rim broken by the noise; faded as the camera comes down to it or sees it edge-on.
        const edge = one.sub(smoothstep(radius.mul(0.3), radius, length(world.xz.sub(centre.xz)).mul(float(0.85).add(n.mul(0.3)))));
        const toEye = cameraPosition.sub(world);
        const above = smoothstep(0.6, 4, toEye.y);
        const faceOn = smoothstep(0.12, 0.45, abs(toEye.y).div(max(length(toEye), 1e-3)));
        const a = smoothstep(0.32, 0.72, n).mul(edge).mul(above).mul(faceOn).mul(opacity);
        If(a.lessThan(0.003), () => {
            Discard();
        });
        return vec4(tint, a.mul(0.55));
    })();
    return material;
}

/** "effects:motes": the pollen drifting over the meadows and glades (`life.ts` VERTEX/FRAGMENT), soft additive dots. */
export function effectsMotes(points: Points): Mesh {
    const mesh = quadsFor(points, ["seed"]);
    const u = (points.material as ShaderMaterial).uniforms as Uniforms;
    const time = ref(u, "arkTime", "float"), pixelRatio = ref(u, "pixelRatio", "float"), tint = ref(u, "tint", "color");
    const material = mesh.material as MeshBasicNodeMaterial;
    const vGlow = varyingProperty("float", "vMoteGlow");
    const vCorner = varyingProperty("vec2", "vMoteCorner");
    material.vertexNode = Fn(() => {
        const seed = attribute("seed", "float") as unknown as N;
        const position = attribute("aCentre", "vec3") as unknown as N;
        const t = time.mul(float(0.25).add(seed.mul(0.25))).add(seed.mul(40));
        const p = position.add(vec3(sin(t).mul(1.6).add(sin(t.mul(2.3)).mul(0.4)), sin(t.mul(1.7)).mul(0.5), cos(t.mul(0.8)).mul(1.6)));
        const view = modelViewMatrix.mul(vec4(p, 1));
        vGlow.assign(float(0.55).add(sin(time.mul(2).add(seed.mul(30))).mul(0.45)));
        vCorner.assign(attribute("position", "vec3").xy);
        return quadCorner(view, pixelRatio.mul(clamp(float(26).div(view.z.negate()), 1.2, 5)));
    })();
    material.fragmentNode = Fn(() => {
        const a = one.sub(smoothstep(0, 1, length(vCorner))).mul(vGlow);
        If(a.lessThan(0.003), () => {
            Discard();
        });
        return vec4(tint.mul(a), a);
    })();
    return mesh;
}
