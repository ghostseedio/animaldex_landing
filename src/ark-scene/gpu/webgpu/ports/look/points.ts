/**
 * LOOK → WebGPU: the glow and speck layers drawn as sized points in WebGL (`gl_PointSize`): the fireflies
 * (`fireflies.ts`, "look:fireflies"), the small life (`small-life.ts`, "look:small-life") and the falling snow
 * (`snow-render.ts`, "look:snow-falling"). WebGPU draws a point one
 * pixel wide whatever its size, so each point becomes a quad facing the screen, as many pixels across as the GLSL's
 * point: one instanced quad over the very arrays the CPU writes (no copy), their versions and the drawn count synced
 * from the Points each frame. The ports return the mesh that stands in for the Points (the caller adds it in their
 * place); the CPU side keeps writing its own geometry.
 *
 * The quad is sized in drawing-buffer pixels (`screenSize`, as gl_PointSize), its corner (±1) is the GLSL's
 * `gl_PointCoord - 0.5` doubled (both shaders are round: the y flip does not matter). A size of 0 draws nothing.
 */
import {
    Discard, Fn, If, abs, attribute, cameraPosition, cameraProjectionMatrix, clamp, cos, dot, exp, float, floor, fract, length, max, min, mix,
    cameraViewMatrix, mod, modelViewMatrix, modelWorldMatrix, normalize, pow, reference, screenSize, select, sin, smoothstep, sqrt, step, uniform, varyingProperty, vec2, vec3, vec4
} from "three/tsl";
import {
    BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, type Node, type Points, type ShaderMaterial,
    type ShaderNodeObject
} from "three/webgpu";

type N = ShaderNodeObject<Node>;
type Uniforms = Record<string, {value: unknown}>;
const ref = (u: Uniforms, name: string, type: string) => reference("value", type, u[name]) as unknown as N;

/**
 * A quad mesh standing in for `points`: the corners in `position`, the point's place in `aCentre`, and each of
 * `perPoint` (the Points' other attributes) under its own name, all per instance over the same arrays.
 */
export function quadsFor(points: Points, perPoint: string[]): Mesh {
    const source = points.geometry;
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    const pairs: Array<[BufferAttribute, InstancedBufferAttribute]> = [];
    for (const [from, to] of [["position", "aCentre"], ...perPoint.map((n) => [n, n])] as Array<[string, string]>) {
        const a = source.getAttribute(from) as BufferAttribute;
        const instanced = new InstancedBufferAttribute(a.array, a.itemSize);
        instanced.setUsage(a.usage);
        geometry.setAttribute(to, instanced);
        pairs.push([a, instanced]);
    }
    const material = (points.material as ShaderMaterial);
    const mesh = new Mesh(geometry, new MeshBasicNodeMaterial({transparent: true, depthWrite: material.depthWrite, depthTest: material.depthTest, blending: material.blending}));
    mesh.material.fog = false;
    mesh.name = points.name;
    mesh.renderOrder = points.renderOrder;
    mesh.frustumCulled = false;
    mesh.visible = points.visible;
    mesh.raycast = () => undefined;
    // (The CPU marks the Points' attributes; the quads' copies follow, and the drawn count is the Points' draw range.)
    mesh.onBeforeRender = () => {
        for (const [a, instanced] of pairs) if (instanced.version !== a.version) instanced.version = a.version;
        geometry.instanceCount = Math.min(source.drawRange.count, (source.getAttribute("position") as BufferAttribute).count);
    };
    return mesh;
}

/** The clip position of a quad's corner round a view-space centre, `sizePx` drawing-buffer pixels across. */
export const quadCorner = (view: N, sizePx: N): N => {
    const clip = cameraProjectionMatrix.mul(view);
    const corner = attribute("position", "vec3").xy;
    return vec4(clip.xy.add(corner.mul(sizePx).div(screenSize).mul(clip.w)), clip.zw);
};

/** "look:fireflies": the flashing glow sprites (a core of a few pixels, a faint halo), added to the scene. */
export function lookFireflies(points: Points): Mesh {
    const mesh = quadsFor(points, ["seed", "shown"]);
    const u = (points.material as ShaderMaterial).uniforms as Uniforms;
    const time = ref(u, "arkTime", "float"), amount = ref(u, "amount", "float"), pixelScale = ref(u, "pixelScale", "float");
    const material = mesh.material as MeshBasicNodeMaterial;
    const vFlash = varyingProperty("float", "vFlash");
    const vSize = varyingProperty("float", "vSize");
    const vCorner = varyingProperty("vec2", "vCorner");
    material.vertexNode = Fn(() => {
        const seed = attribute("seed", "float"), shown = attribute("shown", "float");
        const view = modelViewMatrix.mul(vec4(attribute("aCentre", "vec3"), 1));
        // Its rhythm: a flash every 2-5 s, rising and dying over about half a second, some doubled.
        const period = fract(seed.mul(7.31)).mul(3).add(2);
        const t = mod(time.add(seed.mul(41)), period);
        const flash = smoothstep(0, 0.2, t).mul(float(1).sub(smoothstep(0.35, 0.7, t)))
            .add(step(0.55, fract(seed.mul(3.7))).mul(smoothstep(0.8, 1, t)).mul(float(1).sub(smoothstep(1.15, 1.5, t))));
        vFlash.assign(flash.mul(shown).mul(step(fract(seed.mul(13.1)), amount)));
        vSize.assign(clamp(pixelScale.mul(0.5).div(max(view.z.negate(), 0.5)), 7, 22).mul(min(vFlash, 1).mul(0.25).add(0.75)));
        vCorner.assign(attribute("position", "vec3").xy);
        return quadCorner(view, vSize.mul(step(0.001, vFlash)));
    })();
    material.fragmentNode = Fn(() => {
        const r = length(vCorner);
        If(r.greaterThan(1).or(vFlash.lessThan(0.001)), () => {
            Discard();
        });
        const px = r.mul(vSize).mul(0.5);
        const core = exp(pow(px.div(min(vFlash, 1).mul(0.8).add(1).mul(max(pixelScale.div(900), 1))), 2).negate());
        const halo = exp(r.mul(r).mul(-4)).mul(float(1).sub(r)).mul(0.22);
        // (The GLSL's ×0.6 under in-material tone mapping is for WebGL's tier drawn straight to the screen; WebGPU adds
        // in linear light before its tone-mapping pass, as WebGL's post-chain tiers.)
        return vec4(vec3(0.82, 1, 0.35).mul(core).mul(2.2).add(vec3(0.6, 1, 0.15).mul(halo)).mul(vFlash), 1);
    })();
    return mesh;
}

/** "look:small-life": midges, small flies, hopping specks, aphids, plankton and a meal's specks, each a soft dot. */
export function lookSmallLife(points: Points): Mesh {
    const mesh = quadsFor(points, ["kindSeed", "on"]);
    const u = (points.material as ShaderMaterial).uniforms as Uniforms;
    const time = ref(u, "arkTime", "float"), pixelScale = ref(u, "pixelScale", "float"), sunDir = ref(u, "sunDir", "vec3");
    const glint = ref(u, "glint", "float"), debug = ref(u, "debug", "float");
    // (`amounts` is a JS array the CPU replaces each frame: six uniforms reading it.)
    const amounts = [0, 1, 2, 3, 4, 5].map((k) => uniform(0).onFrameUpdate(() => (u.amounts.value as number[])[k] ?? 0));
    const material = mesh.material as MeshBasicNodeMaterial;
    const vAlpha = varyingProperty("float", "vAlpha");
    const vColour = varyingProperty("vec3", "vColour");
    const vCorner = varyingProperty("vec2", "vCorner");
    const TAU = 6.2831853;
    material.vertexNode = Fn(() => {
        const kindSeed = attribute("kindSeed", "float"), on = attribute("on", "float");
        const kind = floor(kindSeed);
        const s = fract(kindSeed);
        const s2 = fract(s.mul(91.7)), s3 = fract(s.mul(53.3)), s4 = fract(s.mul(17.9));
        const p = vec3(attribute("aCentre", "vec3")).toVar();
        const alpha = float(1).toVar();
        const size = float(0.003).toVar();
        const far = float(25).toVar();
        const colour = vec3(0.07, 0.065, 0.055).toVar();
        const amount = float(0).toVar();
        const t = time;
        const hop = (period: N, shift: number) => {
            const k = t.div(period).add(s.mul(shift));
            const cycle = floor(k);
            const h1 = fract(sin(cycle.add(s.mul(100)).mul(12.9898)).mul(43758.5453));
            const h2 = fract(sin(cycle.add(s.mul(100)).mul(78.233)).mul(43758.5453));
            return {u: fract(k), h1, h2};
        };
        If(kind.lessThan(0.5), () => {
            // Midges: a loose ball, each dancing up and down and to and fro, fast.
            amount.assign(amounts[0]);
            const w = s2.mul(1.6).add(1.6);
            const rr = sqrt(s2).mul(0.3);
            const th = s3.mul(TAU).add(sin(t.mul(0.11).add(s)).mul(0.6));
            p.x.addAssign(cos(th).mul(rr).add(sin(t.mul(w).add(s.mul(40))).mul(0.1)).add(sin(t.mul(7.1).add(s.mul(9))).mul(0.02)).add(sin(t.mul(0.13)).mul(0.12)));
            p.z.addAssign(sin(th).mul(rr).add(cos(t.mul(w).mul(0.83).add(s.mul(17))).mul(0.1)).add(cos(t.mul(6.3).add(s.mul(5))).mul(0.02)).add(cos(t.mul(0.1)).mul(0.12)));
            p.y.addAssign(sin(t.mul(s3.mul(2).add(2.4)).add(s.mul(23))).mul(0.18).add(s4.sub(0.5).mul(0.7)));
            size.assign(0.0025);
            far.assign(45);
            colour.assign(vec3(0.34, 0.33, 0.3));
        }).ElseIf(kind.lessThan(1.5), () => {
            // Small flies: loops round what draws them, low, fast, settling on it now and then.
            amount.assign(amounts[1]);
            const r = s2.mul(0.55).add(0.25).mul(on);
            const a = t.mul(s3.mul(2.4).add(2.2)).mul(select(s4.lessThan(0.5), float(1), float(-1))).add(s.mul(TAU));
            const q = fract(t.div(s.mul(4).add(5)).add(s2));
            const settle = smoothstep(0.62, 0.7, q).mul(float(1).sub(smoothstep(0.92, 1, q)));
            const y = s3.mul(0.7).add(0.12).add(sin(t.mul(3.1).add(s.mul(11))).mul(0.12));
            const loose = float(1).sub(settle.mul(0.75));
            p.x.addAssign(sin(a).mul(r).mul(loose).add(sin(t.mul(9).add(s.mul(3))).mul(0.02)));
            p.z.addAssign(cos(a).mul(r).mul(loose));
            p.y.addAssign(mix(y, 0.02, settle));
            size.assign(0.0048);
        }).ElseIf(kind.lessThan(2.5), () => {
            // Specks lifting from the grass round a walker: a hop up and off, then down again.
            amount.assign(amounts[2]);
            const {u: k, h1, h2} = hop(s2.mul(1.1).add(1.3), 7);
            const from = vec2(h1.sub(0.5), h2.sub(0.5)).mul(2).mul(on);
            const dir = normalize(from.add(0.001));
            p.x.addAssign(from.x.add(dir.x.mul(k).mul(s3.mul(0.6).add(0.4))));
            p.z.addAssign(from.y.add(dir.y.mul(k).mul(s3.mul(0.6).add(0.4))));
            p.y.addAssign(sin(k.mul(3.14159)).mul(s4.mul(0.5).add(0.18)).add(0.03));
            alpha.assign(smoothstep(0, 0.08, k).mul(float(1).sub(smoothstep(0.85, 1, k))));
            colour.assign(vec3(0.32, 0.3, 0.2));
            size.assign(0.003);
        }).ElseIf(kind.lessThan(3.5), () => {
            // Aphids: still dots on the plant, a few clustered on a stem.
            amount.assign(amounts[3].mul(step(0.01, on)));
            p.x.addAssign(s2.sub(0.5).mul(0.07));
            p.z.addAssign(s4.sub(0.5).mul(0.07));
            p.y.addAssign(s3.mul(0.004));
            colour.assign(vec3(0.3, 0.42, 0.14));
            size.assign(0.002);
            far.assign(7);
        }).ElseIf(kind.lessThan(4.5), () => {
            // Plankton: pale motes drifting just under the surface.
            amount.assign(amounts[4].mul(on));
            p.x.addAssign(s2.sub(0.5).mul(1.6).add(sin(t.mul(0.21).add(s.mul(30))).mul(0.12)));
            p.z.addAssign(s3.sub(0.5).mul(1.6).add(cos(t.mul(0.17).add(s.mul(20))).mul(0.12)));
            p.y.subAssign(s4.mul(0.25).add(0.03).add(sin(t.mul(0.3).add(s.mul(9))).mul(0.02)));
            colour.assign(vec3(0.86, 0.93, 0.78));
            size.assign(0.0015);
            far.assign(6);
        }).Else(() => {
            // A small-life meal: specks where the eater's mouth goes down, or motes at a filter feeder's mouth.
            amount.assign(amounts[5]);
            const water = step(on, -0.001);
            const r = abs(on);
            const {u: k, h1, h2} = hop(s2.mul(0.9).add(0.9), 5);
            p.x.addAssign(h1.sub(0.5).mul(2).mul(r));
            p.z.addAssign(h2.sub(0.5).mul(2).mul(r));
            p.y.addAssign(mix(sin(k.mul(3.14159)).mul(s3.mul(0.16).add(0.04)).add(0.01), s4.mul(-0.15).sub(0.05), water));
            alpha.assign(mix(smoothstep(0, 0.1, k).mul(float(1).sub(smoothstep(0.85, 1, k))), 1, water));
            colour.assign(mix(vec3(0.3, 0.28, 0.18), vec3(0.86, 0.93, 0.78), water));
            size.assign(mix(0.003, 0.0015, water));
            far.assign(mix(20, 6, water));
        });
        const view = modelViewMatrix.mul(vec4(p, 1));
        const depth = max(view.z.negate(), 0.05);
        // Its size on screen from its true size; under a pixel it stays a pixel and fades by its coverage.
        const px = size.mul(pixelScale).div(depth);
        alpha.mulAssign(min(px, 1).mul(step(fract(s.mul(13.1)), amount)).mul(float(1).sub(smoothstep(far.mul(0.7), far, depth))));
        alpha.mulAssign(select(kind.lessThan(1.5).and(kind.greaterThan(0.5)), step(0.01, on), float(1)));
        alpha.mulAssign(select(kind.lessThan(0.5), on, float(1)));
        // Backlit by a low sun, a midge's wings catch the light (warm), the others a little.
        const toEye = normalize(cameraPosition.sub(modelWorldMatrix.mul(vec4(p, 1)).xyz));
        const back = pow(max(dot(toEye.negate(), sunDir), 0), 6).mul(glint);
        vColour.assign(mix(colour, vec3(1, 0.86, 0.62), back.mul(select(kind.lessThan(0.5), float(0.9), float(0.4)))));
        vAlpha.assign(alpha);
        const sizePx = select(alpha.greaterThan(0.002), max(px, 1), float(0)).toVar();
        // (Development: every speck red and large, to see where each layer is.)
        If(debug.greaterThan(0.5).and(alpha.greaterThan(0.002)), () => {
            vAlpha.assign(1);
            vColour.assign(vec3(1, 0, 0));
            sizePx.assign(6);
        });
        vCorner.assign(attribute("position", "vec3").xy);
        return quadCorner(view, sizePx);
    })();
    material.fragmentNode = Fn(() => {
        const r = length(vCorner);
        const a = vAlpha.mul(float(1).sub(smoothstep(0.55, 1, r)));
        If(a.lessThan(0.002), () => {
            Discard();
        });
        return vec4(vColour, a);
    })();
    return mesh;
}

/** `snow-render.ts` WINDOW (s) and SNOW_BOX (m): the flakes fall and drift on whole cycles of the window, in a box. */
const SNOW_WINDOW = 600;
const SNOW_BOX = 40;

/** "look:snow-falling": flakes in a box round the camera, falling about 1 m/s, drifting; faded at the box's edge. */
export function lookSnowFalling(points: Points): Mesh {
    const mesh = quadsFor(points, ["aSeed"]);
    const u = (points.material as ShaderMaterial).uniforms as Uniforms;
    const time = ref(u, "uTime", "float"), cam = ref(u, "uCam", "vec3"), size = ref(u, "uSize", "float");
    const strength = ref(u, "uStrength", "float"), daylight = ref(u, "uDaylight", "float");
    const material = mesh.material as MeshBasicNodeMaterial;
    const vFade = varyingProperty("float", "vFade");
    const vCorner = varyingProperty("vec2", "vCorner");
    material.vertexNode = Fn(() => {
        const seed = attribute("aSeed", "vec3");
        const p = vec3(
            seed.x.add(sin(time.mul((2 * Math.PI * 40) / SNOW_WINDOW).add(seed.z.mul(6.28))).mul(0.06)).add(time.mul(2 / SNOW_WINDOW)),
            seed.y.sub(time.mul(15 / SNOW_WINDOW)),
            seed.z.add(sin(time.mul((2 * Math.PI * 31) / SNOW_WINDOW).add(seed.x.mul(6.28))).mul(0.05))
        );
        // (Wrapped round the camera: the box moves with it, the flakes stay put in the world.)
        const world = cam.add(fract(p.sub(cam.div(SNOW_BOX))).sub(0.5).mul(SNOW_BOX));
        const view = cameraViewMatrix.mul(vec4(world, 1));
        vFade.assign(float(1).sub(smoothstep(SNOW_BOX * 0.3, SNOW_BOX * 0.5, length(world.sub(cam)))));
        vCorner.assign(attribute("position", "vec3").xy);
        return quadCorner(view, clamp(size.div(max(view.z.negate(), 0.5)), 1, 9));
    })();
    material.fragmentNode = Fn(() => {
        const a = smoothstep(0.5, 0.2, length(vCorner).mul(0.5)).mul(vFade).mul(strength);
        If(a.lessThan(0.01), () => {
            Discard();
        });
        return vec4(vec3(0.92, 0.95, 1).mul(daylight.mul(0.75).add(0.25)), a.mul(0.85));
    })();
    return mesh;
}
