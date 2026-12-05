/**
 * CALLS → WebGPU: "calls:dust", the chases' puffs (`dust.ts`): dust kicked up on land, bubbles in the water, soft
 * round points `pixelRatio × clamp(size × 340 / depth, 2, 90)` device pixels across. WebGPU points are a pixel wide:
 * one instanced quad a point over the Points' own arrays (`quadsFor`), shown while the Points is.
 */
import {Discard, Fn, If, attribute, clamp, float, length, mix, modelViewMatrix, smoothstep, varying, vec4} from "three/tsl";
import type {Mesh, Points, ShaderMaterial} from "three/webgpu";
import {arkDaylight} from "@/ark-scene/gpu/webgpu/uniforms";
import {quadCorner, quadsFor, ref, type CallsStandIn, type N} from "@/ark-scene/gpu/webgpu/ports/calls/shared";

export function callsDust(points: Points): Mesh {
    const mesh = quadsFor(points, ["alpha", "size", "tint"]);
    const m = mesh.material as CallsStandIn;
    const pixelRatio = ref((points.material as ShaderMaterial).uniforms, "pixelRatio", "float");
    const vAlpha = varying(float(0), "vAlpha") as unknown as N;
    const vTint = varying(attribute("tint", "vec3"), "vTint") as unknown as N;
    const vCorner = varying(attribute("position", "vec3").xy, "vCorner") as unknown as N;
    m.vertexNode = Fn(() => {
        const view = modelViewMatrix.mul(vec4(attribute("aCentre", "vec3"), 1));
        vAlpha.assign(attribute("alpha", "float"));
        return quadCorner(view as unknown as N, pixelRatio.mul(clamp(attribute("size", "float").mul(340).div(view.z.negate()), 2, 90)) as unknown as N);
    })();
    m.fragmentNode = Fn(() => {
        const a = float(1).sub(smoothstep(0.35, 1, length(vCorner))).mul(vAlpha);
        If(a.lessThan(0.01), () => {
            Discard();
        });
        return vec4(vTint.mul(mix(0.35, 1, arkDaylight)), a);
    })();
    return mesh;
}
