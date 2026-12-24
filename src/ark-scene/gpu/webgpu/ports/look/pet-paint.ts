/**
 * LOOK → WebGPU: a cat's or dog's photo look (`pet-paint.ts`, ARK_PET_PAINT) in TSL, step for step the GLSL's VERTEX and
 * FRAGMENT: the two change together. An albedo hook, put before the older coat's (`lookPetCoat`), which skips such an animal.
 */
import {If, abs, clamp, distance, dot, float, floor, int, min, mix, mod, pow, property, select, smoothstep, step, texture, uniform, uniformArray, uv, varying, vec2, vec3, vec4} from "three/tsl";
import {Texture, type Node, type ShaderNodeObject} from "three/webgpu";
import type {PetPaintUniforms} from "@/ark-scene/pet-paint";

type N = ShaderNodeObject<Node>;
const LUMA = vec3(0.2126, 0.7152, 0.0722);

/** What the paint leaves for the look pass: whether it is painted, its coat's colour under the lids, a black coat's sheen. */
export type PaintMarks = {on: N; lid: N; sheen: N};
export const paintMarks = (): PaintMarks => ({on: property("float", "arkPaintOn") as unknown as N, lid: property("vec3", "arkPaintLid") as unknown as N, sheen: property("float", "arkPaintSheen") as unknown as N});

/** arkVary's two whole numbers as four of twelve bits: exact through the interpolator, as one of twenty-four is not. */
const packed = (vary: N): N => {
    const z = vary.z.negate().sub(1);
    // (No select() here: over a texture read in the vertex stage, as the instance lists are, three r170 cannot build one.)
    const painted = step(vary.z, -0.5).mul(step(abs(vary.x.sub(floor(vary.x.add(0.5)))), 0.02));
    return mix(vec4(-1), vec4(floor(vary.y.div(4096)), mod(vary.y, 4096), floor(z.div(4096)), mod(z, 4096)), painted) as unknown as N;
};

/**
 * `vary`: the instance's arkVary in the vertex shader; `through`: the varying already there, read instead when `spare` is
 * false (a mirror image has no inter-stage slot left; there a part may take its neighbour's colour, under water).
 */
export function lookPetPaint(paint: PetPaintUniforms, input: {vary: N; through: N; spare: boolean}, marks: PaintMarks): (c: N) => N {
    const placeholder = new Texture();
    const read = (at: N): N => {
        const map = texture(placeholder, at as never);
        (map as unknown as {updateMatrix: boolean}).updateMatrix = false;
        (map as unknown as {onRenderUpdate: (f: () => void) => void}).onRenderUpdate(() => {
            (map as unknown as {value: Texture}).value = paint.arkPaintMap.value ?? placeholder;
        });
        return map as unknown as N;
    };
    // (Its own array node a material: one shared between materials is bound for the first only.)
    const colours = uniformArray(paint.arkPaintColours.value.map((c) => c.clone()), "color") as unknown as {element: (i: N) => N};
    const colour = (i: N): N => colours.element(int(i) as unknown as N);
    const cat = uniform(paint.arkPaintCat.value) as unknown as N;
    const pack = input.spare ? (varying(packed(input.vary) as never, "vArkPaint") as unknown as N) : packed(input.through);
    const pu = clamp(uv(), vec2(0.001), vec2(0.999)).mul(0.5) as unknown as N;
    const maps = [vec2(0), vec2(0.5, 0), vec2(0, 0.5), vec2(0.5)].map((at) => read(pu.add(at) as unknown as N));
    return (skin: N) => {
        // (Read before the branch: WGSL takes no mip-mapped read inside one that differs from pixel to pixel.)
        const [fur, head, body, mark] = maps.map((map) => vec4(map as never).toVar() as unknown as N);
        const out = vec3(skin).toVar() as unknown as N;
        marks.on.assign(0);
        marks.lid.assign(0);
        marks.sheen.assign(0);
        If(pack.x.greaterThan(-0.5), () => {
            const clear = (a: N) => clamp(float(1).sub(a).div(0.75), 0, 1) as unknown as N;
            const keep = clear(fur.a), ears = clear(head.a), tail = clear(body.a), root = clear(mark.a);
            const k = floor(pack.add(0.5)).toVar() as unknown as N;
            const main = colour(floor(k.x.div(256))).toVar() as unknown as N;
            const second = colour(mod(floor(k.x.div(16)), 16)).toVar() as unknown as N;
            const third = colour(mod(k.x, 16)).toVar() as unknown as N;
            const white = colour(float(4));
            const pattern = floor(k.y.div(256));
            const four0 = mod(k.y, 256), four1 = floor(k.z.div(16)), four2 = mod(k.z, 16).mul(16).add(floor(k.w.div(256))), four3 = mod(k.w, 256);
            const code = (four: N, i: N | number): N => mod(floor(four.div(pow(4, float(3).sub(i as never))).add(0.001)), 4) as unknown as N;
            const part = (four: N, i: N | number): N => {
                const at = code(four, i);
                return select(at.lessThan(0.5), vec4(main, 1), select(at.lessThan(1.5), vec4(second, 0), select(at.lessThan(2.5), vec4(third, 0), vec4(white, 0)))) as unknown as N;
            };
            const e = fur.b.sub(0.5).mul(0.16).add(mark.r.sub(0.5).mul(0.1)).toVar() as unknown as N;
            const along = body.r, up = body.g;
            const c = part(four0, 0).toVar() as unknown as N;
            const lay = (to: N, amount: N) => c.assign(mix(c, to, amount));
            const less = (a: number, b: number, v: N): N => float(1).sub(smoothstep(a, b, v)) as unknown as N;
            lay(part(four0, 1), less(0.58, 0.68, up.add(e)));
            lay(part(four1, 0), smoothstep(0.8, 0.86, along.add(e.mul(0.7))) as unknown as N);
            lay(part(four0, 2), less(0.18, 0.25, up.add(e.mul(0.8)).add(root.mul(0.6))));
            lay(part(four0, 3), smoothstep(0.76, 0.83, along.add(e.mul(0.5))).mul(less(0.44, 0.51, up.add(e.mul(0.8)).add(root.mul(0.4)))) as unknown as N);
            const hind = step(along, 0.5) as unknown as N;
            const four = mix(four2, four3, hind) as unknown as N;
            lay(part(four, mix(2, 0, hind) as unknown as N), smoothstep(0.1, 0.22, body.b.add(e.mul(0.6))) as unknown as N);
            lay(part(four, mix(3, 1, hind) as unknown as N), smoothstep(0.7, 0.75, body.b.add(e.mul(0.5))) as unknown as N);
            lay(part(four3, 2), smoothstep(0.05, 0.14, tail) as unknown as N);
            lay(part(four3, 3), smoothstep(0.74, 0.8, tail.add(e.mul(0.4))) as unknown as N);
            lay(part(four1, 3), smoothstep(0.12, 0.34, head.b) as unknown as N);
            lay(part(four2, 0), smoothstep(0.66, 0.74, head.b.add(e.mul(0.4))) as unknown as N);
            lay(part(four2, 1), smoothstep(0.35, 0.6, ears) as unknown as N);
            lay(part(four1, 2), select(abs(code(four1, 2).sub(code(four1, 3))).greaterThan(0.5), smoothstep(0.8, 0.86, head.g.add(e.mul(0.3))).mul(less(0.4, 0.7, ears)), 0) as unknown as N);
            lay(part(four1, 1), smoothstep(0.34, 0.46, min(head.r, 0.8).add(e.mul(0.3))) as unknown as N);
            const own = c.rgb.toVar() as unknown as N;
            const two = distance(second, main).greaterThan(0.01);
            const dark = select(two, second, main.mul(0.42)) as unknown as N;
            If(pattern.greaterThan(6.5), () => {
                own.assign(mix(own, second, select(two, less(0.36, 0.4, fur.b.add(mark.r.sub(0.5).mul(0.08))), 0)));
                own.assign(mix(own, white, smoothstep(0.66, 0.7, fur.b.add(mark.r.sub(0.5).mul(0.08)))));
            }).ElseIf(pattern.greaterThan(5.5), () => void own.assign(mix(own, second, smoothstep(0.46, 0.6, mark.r.mul(0.62).add(mark.b.mul(0.24)).add(fur.b.mul(0.14))))))
                .ElseIf(pattern.greaterThan(4.5), () => void own.assign(mix(own, dark, smoothstep(0.6, 0.68, mark.r.mul(0.6).add(fur.b.mul(0.4))))))
                .ElseIf(pattern.greaterThan(3.5), () => void own.assign(mix(own, dark, smoothstep(0.5, 0.8, mark.g).mul(0.55))))
                .ElseIf(pattern.greaterThan(2.5), () => void own.assign(mix(own, dark, smoothstep(0.8, 0.86, mark.b))))
                .ElseIf(pattern.greaterThan(0.5), () => void own.assign(mix(own, dark, smoothstep(0.38, 0.72, fur.g).mul(select(pattern.lessThan(1.5), 0.72, 0.3)))));
            const coat = mix(c.rgb, own, c.a).toVar() as unknown as N;
            const y = dot(coat, LUMA).toVar();
            const light = fur.r.mul(2);
            coat.mulAssign(select(light.greaterThan(1), min(light, mix(1.5, 1.12, smoothstep(0.15, 0.45, y))), light));
            const leather = select(
                cat.greaterThan(0.5),
                mix(vec3(0.03, 0.025, 0.024), vec3(0.42, 0.2, 0.16), smoothstep(0.12, 0.2, dot(main, LUMA))),
                select(distance(main, colour(float(5))).lessThan(0.01), vec3(0.055, 0.03, 0.02), vec3(0.018, 0.016, 0.016))
            );
            coat.assign(mix(coat, leather, smoothstep(0.86, 0.95, head.r)));
            marks.on.assign(1);
            marks.lid.assign(coat);
            marks.sheen.assign(float(1).sub(smoothstep(0.02, 0.06, y)).mul(float(1).sub(keep)));
            out.assign(mix(coat, skin, keep));
        });
        return out;
    };
}

/** The paint's ROUGHNESS: a black coat a little glossier. */
export const lookPetPaintRoughness = (r: N, sheen: N): N => mix(r, min(r, 0.55), sheen) as unknown as N;
