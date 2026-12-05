/**
 * LOOK → WebGPU (B20): an animal's reflection in still water (`water-reflect-shader.ts` REFLECT_VERTEX and
 * REFLECT_FRAGMENT, the animal material's `reflect` variant that `water-reflect-render.ts` draws), on RIG-FIX's animal
 * node material ("look:animal").
 *
 * The vertex: after every posed hook, the world point is mirrored about its instance's plane (`arkReflect[instance]`),
 * rippled and slid along the camera's ray onto the plane, as the GLSL. The GLSL then writes gl_Position itself; here
 * the point is taken back into the model's own space instead (the instance's and the model's affine transform
 * inverted), so three's projection, view position, lighting and fog all see the mirrored point, as WebGL's mvPosition
 * after REFLECT_VERTEX. The depth nudge (the mirror's own parts in their mirrored order) goes on the clip position.
 *
 * The normal: the mirror draws back faces (`BackSide`), and the GLSL lights them by the animal's own outward normals;
 * three flips a back face's normal, so the normal is flipped in first.
 *
 * The fragment: below the surface, discarded; the colour darkened and drawn toward the water's own, its alpha the
 * strength faded with height and by Fresnel. After the dim and before the fog, as the GLSL's place (after the dim
 * block, before tone mapping and fog).
 */
import {Discard, Fn, If, cameraPosition, clamp, dot, faceDirection, float, floor, fract, instanceIndex, length, max, min, mix, modelWorldMatrix, normalView, normalize, pow, property, select, sin, smoothstep, uniform, uniformArray, varyingProperty, vec2, vec3, vec4} from "three/tsl";
import type {MeshStandardNodeMaterial, Node, ShaderNodeObject, Vector4} from "three/webgpu";
import type {AnimalRigNodes} from "@/ark-scene/gpu/webgpu/ports/rig/animal";
import type {ReflectUniforms} from "@/ark-scene/water-reflect-shader";

type N = ShaderNodeObject<Node>;
type Outputting = MeshStandardNodeMaterial & {
    setupOutput: (builder: {fogNode?: unknown}, output: N) => N;
    setupPosition: (builder: unknown) => N;
    fog: boolean;
};

const hash = (p: N): N => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));

/** arkReflectNoise: value noise on the lattice. */
function noise(p: N): N {
    const i = floor(p);
    const f = fract(p);
    const u = f.mul(f).mul(float(3).sub(f.mul(2)));
    return mix(mix(hash(i), hash(i.add(vec2(1, 0))), u.x), mix(hash(i.add(vec2(0, 1))), hash(i.add(vec2(1, 1))), u.x), u.y);
}

/** `world` (vec3) back into the space `m` (an affine mat4) maps from: the 3×3's inverse by its rows of cross products. */
function fromAffine(m: N, world: N): N {
    const c0 = m.element(0 as never).xyz, c1 = m.element(1 as never).xyz, c2 = m.element(2 as never).xyz;
    const d = world.sub(m.element(3 as never).xyz);
    const r0 = c1.cross(c2), r1 = c2.cross(c0), r2 = c0.cross(c1);
    return vec3(dot(r0, d), dot(r1, d), dot(r2, d)).div(dot(c0, r0));
}

/**
 * The reflection's height above the water (interpolated) with its plane's strength (0–1) and tint (0, 1 or 2: the
 * same at every vertex of an instance) in one float: whole bands of 128 carry the tint and the strength (8 bits), the
 * height (clamped to ±64 m, then +64) the part within the band; interpolating keeps the band (a convex mix of values in
 * [0, 128) stays there). Height to ~1.5 cm, the strength to 1/255.
 */
export function packReflect(above: N, strength: N, tint: N): N {
    const band = floor(clamp(tint, 0, 3).add(0.5)).add(floor(clamp(strength, 0, 1).mul(255).add(0.5)).mul(4));
    return clamp(above, -64, 63.9).add(64).add(band.mul(128)) as N;
}

/** `packReflect`'s parts again. */
export function unpackReflect(packed: N): {above: N; strength: N; tint: N} {
    const band = floor(packed.div(128));
    const strengthBand = floor(band.div(4));
    return {above: packed.sub(band.mul(128)).sub(64) as N, strength: strengthBand.div(255) as N, tint: band.sub(strengthBand.mul(4)) as N};
}

/** The flipped-in normal, for the look's normal (or alone): call before the look sets its own. */
export function lookReflectNormal(material: MeshStandardNodeMaterial): void {
    material.normalNode = (((material.normalNode as N | null) ?? normalView) as N).mul(faceDirection) as never;
}

/** The reflection's vertex and fragment on `material`: call after the other ports' posed hooks are in. */
export function lookReflect(material: MeshStandardNodeMaterial, nodes: AnimalRigNodes, reflect: ReflectUniforms): void {
    const planes = uniformArray(reflect.arkReflect.value as Vector4[], "vec4") as unknown as N;
    const time = uniform(0).onRenderUpdate(() => reflect.arkReflectTime.value) as unknown as N;
    const daylight = uniform(0).onRenderUpdate(() => reflect.arkReflectDaylight.value) as unknown as N;
    // (One varying: the point on the water, and in w the height above it with the plane's strength and tint packed in
    // (`packReflect`): a mirrored animal with the look, the sun's shadow and the fog passes 14 vertex outputs with it, of
    // the 16 allowed (one more is an invalid pipeline, the frame frozen on high, 12-06). Guarded: ark-webgpu-reflect-varyings.)
    const vAt = varyingProperty("vec4", "vArkReflectAt") as unknown as N;
    const nudge = property("float", "arkReflectNudge") as unknown as N;
    nodes.posed.push((v) => {
        const plane = planes.element(instanceIndex as never);
        const h = plane.x;
        const toWorld = modelWorldMatrix.mul(nodes.instanceMatrix());
        const w = toWorld.mul(vec4(v.p, 1)).xyz;
        const above = w.y.sub(h);
        const lift = max(above, 0);
        const at = w.xz.mul(0.8);
        const wobble = vec2(noise(at.add(vec2(time.mul(0.45), lift.mul(1.7)))), noise(at.yx.add(vec2(lift.mul(1.3), time.mul(-0.38))))).sub(0.5);
        const shift = wobble.mul(min(lift, 3).mul(0.07).add(0.03)).mul(select(plane.z.greaterThan(1.5), float(1.8), float(1)));
        const m = vec3(w.x.add(shift.x), h.mul(2).sub(w.y), w.z.add(shift.y));
        const ray = m.sub(cameraPosition);
        const t = clamp(h.sub(cameraPosition.y).div(min(ray.y, -1e-4)), 0, 1);
        const q = cameraPosition.add(ray.mul(t)).toVar();
        nudge.assign(length(m.sub(q)).mul(5e-6));
        vAt.assign(vec4(q, packReflect(above, plane.y, plane.z)));
        v.p.assign(fromAffine(toWorld, q));
    });
    const target = material as Outputting;
    const position = target.setupPosition;
    target.setupPosition = function (this: Outputting, builder: unknown) {
        const clip = position.call(this, builder);
        return clip.add(vec4(0, 0, nudge.mul(clip.w), 0)) as N;
    };
    const output = target.setupOutput;
    const base = Object.getPrototypeOf(target).setupOutput as Outputting["setupOutput"];
    target.setupOutput = function (this: Outputting, builder: {fogNode?: unknown}, out: N) {
        // (The ports' output (the finish, the dim) without the fog; the reflection's colour; then the fog.)
        const fog = this.fog;
        this.fog = false;
        const dimmed = output.call(this, builder, out);
        this.fog = fog;
        const reflected = Fn(() => {
            const {above, strength, tint: kind} = unpackReflect(vAt.w);
            If(above.lessThan(0), () => {
                Discard();
            });
            const tint = select(kind.lessThan(0.5), vec3(0.17, 0.26, 0.2), select(kind.lessThan(1.5), vec3(0.16, 0.42, 0.36), vec3(0.16, 0.52, 0.52))).mul(daylight.mul(0.65).add(0.35));
            const eye = normalize(cameraPosition.sub(vAt.xyz));
            const fresnel = pow(float(1).sub(clamp(eye.y, 0, 1)), 5).mul(0.98).add(0.02);
            const fade = float(1).sub(smoothstep(0, 3, above).mul(0.55));
            return vec4(mix(dimmed.rgb.mul(0.78), tint, 0.16), clamp(strength.mul(fade).mul(fresnel.mul(0.28).add(0.72)), 0, 1));
        })() as unknown as N;
        return base.call(this, builder, reflected);
    };
}
