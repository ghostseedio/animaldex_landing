/**
 * LOOK → WebGPU: the snow island's floes (`snow-render.ts` floeMaterial, "look:snow-floe"): each floe rides the swell,
 * up and down with a slight roll, and drifts round a little loop of its own, a whole number of times a window. In the
 * floe's own frame (positionNode is pre-instance, as the GLSL's `transformed`); the drift is a world offset taken back
 * through the inverse of the instance's 3×3 (cofactors of its columns, as the GLSL's inverse(mat3(instanceMatrix))).
 */
import {cos, cross, dot, positionGeometry, sin, vec3} from "three/tsl";
import type {MeshStandardNodeMaterial} from "three/webgpu";
import {arkTime} from "@/ark-scene/gpu/webgpu/uniforms";
import {instanceColumnOf} from "@/ark-scene/gpu/webgpu/ports/look/foliage";

/** `snow-render.ts` WINDOW (s): the swell's and drift's periods divide it. */
const WINDOW = 600;
const w = (cycles: number) => (2 * Math.PI * cycles) / WINDOW;

export function lookSnowFloe(material: MeshStandardNodeMaterial): void {
    const c0 = instanceColumnOf(0)().xyz, c1 = instanceColumnOf(1)().xyz, c2 = instanceColumnOf(2)().xyz, origin = instanceColumnOf(3)();
    const ph = origin.x.mul(0.21).add(origin.z.mul(0.17));
    const driftBy = vec3(sin(arkTime.mul(w(3)).add(ph)).mul(0.9), 0, cos(arkTime.mul(w(2)).add(ph.mul(0.7))).mul(0.7));
    // inverse(M)·v with M = [c0 c1 c2]: the rows of the inverse are the columns' pairwise crosses over the determinant.
    const r0 = cross(c1, c2), r1 = cross(c2, c0), r2 = cross(c0, c1);
    const det = dot(c0, r0);
    const back = vec3(dot(r0, driftBy), dot(r1, driftBy), dot(r2, driftBy)).div(det);
    const p = positionGeometry.add(back);
    const swell = sin(arkTime.mul(w(70)).add(ph)).mul(0.05).add(p.x.mul(0.03).mul(sin(arkTime.mul(w(55)).add(ph.mul(1.3)))));
    material.positionNode = vec3(p.x, p.y.add(swell), p.z);
}
