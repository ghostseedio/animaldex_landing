/**
 * CALLS → WebGPU: the markers under and over the animals (`marks.ts`), as their GLSL draws them.
 * - "calls:selection-rings" (`GroundRings`): a thin bright line at 0.86 of the ring with a soft glow either side,
 *   breathing; its colour and strength per instance; fogged.
 * - "calls:find-dots" (`FindDots`): a soft warm dot with a faint dark rim, `pixels` across on screen whatever the
 *   distance (the quad grown round its place by its depth), lit by the hour (`MARKER_LIGHT_GLSL`), fogged. The GLSL's
 *   in-material tone mapping is for WebGL's low tier drawn straight to the screen; this renderer tone-maps in its pass.
 */
import {Discard, Fn, If, abs, attribute, cameraViewMatrix, cameraWorldMatrix, float, length, mix, modelWorldMatrix, positionGeometry, sin, smoothstep, uv, varying, vec3, vec4} from "three/tsl";
import type {ShaderMaterial} from "three/webgpu";
import {arkTime} from "@/ark-scene/gpu/webgpu/uniforms";
import {instanceOrigin, ref, standIn, type CallsStandIn, type N} from "@/ark-scene/gpu/webgpu/ports/calls/shared";

/** `MARKER_LIGHT_GLSL` (`glsl.ts`): the markers' light by the hour. */
export const markerLight = (daylight: N): N => mix(vec3(0.28, 0.325, 0.42), vec3(1), smoothstep(0.46, 1, daylight)) as unknown as N;

export function callsSelectionRings(source: ShaderMaterial): CallsStandIn {
    const m = standIn(source);
    const colour = varying(attribute("ringColor", "vec3"), "vColor");
    const alpha = varying(attribute("ringAlpha", "float"), "vAlpha");
    const r = varying(length(positionGeometry.xz), "vR");
    m.fragmentNode = Fn(() => {
        const line = float(1).sub(smoothstep(0, 0.035, abs(r.sub(0.86))));
        const glow = float(1).sub(smoothstep(0, 0.14, abs(r.sub(0.86))));
        const pulse = sin(arkTime.mul(2.2)).mul(0.18).add(0.82);
        const a = line.mul(0.9).add(glow.mul(0.35)).mul(alpha).mul(pulse);
        return vec4(colour.mul(line.mul(0.6).add(1)), a);
    })();
    return m;
}

export function callsFindDots(source: ShaderMaterial): CallsStandIn {
    const m = standIn(source);
    const u = m.uniforms;
    const worldPerPixel = ref(u, "worldPerPixel", "float"), daylight = ref(u, "daylight", "float");
    const state = attribute("dotState", "vec2");
    // (Pre-instance: the instance's matrix is its place only, the mesh at the scene's root. The GLSL grew the quad in
    // view space round its place by its depth; the same quad here along the camera's right and up.)
    const centre = modelWorldMatrix.mul(instanceOrigin());
    const depth = cameraViewMatrix.mul(centre).z.negate();
    const grow = state.x.mul(worldPerPixel).mul(depth);
    const right = cameraWorldMatrix[0].xyz, up = cameraWorldMatrix[1].xyz;
    m.positionNode = right.mul(positionGeometry.x.mul(grow)).add(up.mul(positionGeometry.y.mul(grow)));
    const alpha = varying(state.y, "vAlpha");
    const vUv = varying(uv(), "vUv");
    m.fragmentNode = Fn(() => {
        const r = length(vUv.sub(0.5)).mul(2);
        const core = float(1).sub(smoothstep(0.38, 0.62, r));
        const rim = float(1).sub(smoothstep(0.62, 1, r)).mul(float(1).sub(core));
        const breathe = sin(arkTime.mul(1.8)).mul(0.15).add(0.85);
        const colour = mix(vec3(0.16, 0.13, 0.08), vec3(1.34, 1.29, 1.15), core).mul(markerLight(daylight));
        const a = core.mul(0.92).add(rim.mul(0.5)).mul(alpha).mul(breathe);
        If(a.lessThan(0.01), () => {
            Discard();
        });
        return vec4(colour, a);
    })();
    return m;
}
