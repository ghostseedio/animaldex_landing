/**
 * SURFACES → WebGPU (RIG-FIX's flip readiness report, coordinator 70, 12-06: bee_flower 8.1/5.3% at medium, 13.0/13.1%
 * at high, "the bug-ground blades"): the grass blades of the ground at bug scale (`bug-ground.ts` bladeMaterial,
 * "surfaces:bug-blades"). Their vertex code, which r170's node renderer never runs (`onBeforeCompile`), sways them in
 * the wind, bows them down and away round each small animal's body (the clear points) and stoops them under the sight
 * line from the camera to it. Without it every blade stood straight up through the bee, the flower and the gecko's
 * view. In TSL, line for line from the GLSL's `project_vertex`: worked in the world as there, the change taken back to
 * the blade's own frame through the inverse of its instance's 3×3 (positionNode is pre-instance), as
 * `look/snow-floe.ts` does. Both faces lit alike, as the sward (`normal * faceDirection` again: the flips cancel).
 */
import {Break, Fn, If, Loop, abs, clamp, cos, cross, dot, faceDirection, float, int, length, max, mix, modelWorldMatrix, normalView, normalize, positionGeometry, sign, sin, smoothstep, step, uniform, uniformArray, vec2, vec3, vec4, cameraPosition} from "three/tsl";
import {Vector4, type MeshStandardNodeMaterial, type Node, type ShaderNodeObject} from "three/webgpu";
import {registerGpuPort} from "@/ark-scene/gpu/ports";
import {arkEnv, arkTime, arkWind} from "@/ark-scene/gpu/webgpu/uniforms";
import {instanceColumnOf} from "@/ark-scene/gpu/webgpu/ports/look/foliage";

type N = ShaderNodeObject<Node> & any;
export type BugBladeParams = {clear: {value: Float32Array}; count: {value: number}};

/** The clear points as a vec4 uniform array refreshed from the scene's Float32Array before each upload. */
function clearArray(src: {value: Float32Array}): N {
    const n = src.value.length / 4;
    const node = uniformArray(Array.from({length: n}, () => new Vector4()), "vec4");
    const own = node as unknown as {update: (frame: unknown) => unknown; array: Vector4[]};
    const upload = own.update.bind(node);
    own.update = (frame) => {
        const a = src.value;
        for (let i = 0; i < n; i++) own.array[i].set(a[i * 4], a[i * 4 + 1], a[i * 4 + 2], a[i * 4 + 3]);
        return upload(frame);
    };
    return node as unknown as N;
}

function portBugBlades(material: object, params: BugBladeParams | undefined): void {
    const m = material as MeshStandardNodeMaterial & {isNodeMaterial?: boolean};
    if (!m.isNodeMaterial || !params) return;
    const max_ = params.clear.value.length / 4;
    const clear = clearArray(params.clear);
    const count = uniform(0).onRenderUpdate(() => params.count.value) as unknown as N;
    const time = arkTime as unknown as N;
    const wind = arkWind as unknown as N;
    const envWind = arkEnv.wind as unknown as N;
    m.normalNode = (normalView as N).mul(faceDirection) as never;
    m.positionNode = (Fn(() => {
        const p = vec3(positionGeometry).toVar() as N;
        const t0 = modelWorldMatrix.mul(vec4(instanceColumnOf(0)().xyz, 0)).xyz.toVar() as N;
        const t1 = modelWorldMatrix.mul(vec4(instanceColumnOf(1)().xyz, 0)).xyz.toVar() as N;
        const t2 = modelWorldMatrix.mul(vec4(instanceColumnOf(2)().xyz, 0)).xyz.toVar() as N;
        const root = modelWorldMatrix.mul(vec4(instanceColumnOf(3)().xyz, 1)).xyz.toVar() as N;
        const w0 = root.add(t0.mul(p.x)).add(t1.mul(p.y)).add(t2.mul(p.z)).toVar() as N;
        const w = vec3(w0).toVar() as N;
        const up = w.y.sub(root.y).toVar() as N;
        // The wind: each blade its own phase; whole cycles in the shared clock's 600 s window.
        const gust = envWind.mul(0.65).add(0.35);
        const swayK = sin(time.mul(2.0944).add(root.x.mul(3.1)).add(root.z.mul(2.3))).mul(0.6).add(sin(time.mul(3.6652).add(root.z.mul(5.3))).mul(0.25));
        const sway = normalize(wind.add(vec2(1e-4))).mul(swayK);
        w.xz.addAssign(sway.mul(up).mul(up).mul(2.2).mul(gust));
        const bladeH = max(length(t1), 1e-3);
        If(count.greaterThan(0.5), () => {
            Loop({start: int(0), end: int(max_), type: "int", condition: "<"}, ({i}: {i: N}) => {
                If(float(i).greaterThanEqual(count), () => {
                    Break();
                });
                const c = clear.element(i);
                const away = root.xz.sub(c.xz).toVar();
                const d = length(away);
                const near = float(1).sub(smoothstep(0.25, 0.6, abs(root.y.sub(c.y)))).toVar();
                const k = float(1).sub(smoothstep(c.w.mul(0.7), c.w.mul(1.8), d)).mul(near).toVar();
                If(k.greaterThan(0), () => {
                    // Bowed down and out round the body: the tip lies low beyond its edge.
                    w.y.assign(root.y.add(w.y.sub(root.y).mul(float(1).sub(k.mul(0.75)))));
                    w.xz.addAssign(away.div(max(d, 1e-3)).mul(up).mul(0.9).mul(k));
                });
                // And the sight line from the camera to it kept open: a blade in that corridor stoops under the line.
                const toEye = cameraPosition.xz.sub(c.xz);
                const run = length(toEye).toVar();
                If(run.greaterThanEqual(0.02), () => {
                    const dir = toEye.div(run).toVar();
                    const across = vec2(dir.y.negate(), dir.x);
                    const along = clamp(dot(away, dir), 0, run);
                    const sideSigned = dot(away, across);
                    const side = abs(sideSigned);
                    const width = c.w.mul(along.div(max(run, 1e-3)).mul(1.5).add(1.1)).add(0.02).toVar();
                    const inCorridor = float(1).sub(smoothstep(width, width.mul(1.6), side)).mul(step(0, dot(away, dir))).mul(near).toVar();
                    If(inCorridor.greaterThan(0), () => {
                        const lineY = mix(c.y.add(c.w.mul(0.6)), cameraPosition.y, along.div(run));
                        const room = clamp(lineY.sub(root.y).sub(0.004).div(bladeH), 0.08, 1).toVar();
                        w.y.assign(root.y.add(w.y.sub(root.y).mul(mix(1, room, inCorridor))));
                        w.xz.addAssign(across.mul(sign(sideSigned.add(1e-4))).mul(up).mul(float(1).sub(room)).mul(0.6).mul(inCorridor));
                    });
                });
            });
        });
        // inverse(T)·(w − w0), T = [t0 t1 t2]: the inverse's rows are the columns' pairwise crosses over the determinant.
        const delta = w.sub(w0);
        const r0 = cross(t1, t2), r1 = cross(t2, t0), r2 = cross(t0, t1);
        const det = dot(t0, r0);
        return p.add(vec3(dot(r0, delta), dot(r1, delta), dot(r2, delta)).div(det));
    }) as unknown as () => N)();
    m.needsUpdate = true;
}

registerGpuPort<BugBladeParams>("surfaces:bug-blades", (material, params) => portBugBlades(material, params));
