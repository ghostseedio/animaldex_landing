/**
 * WEBGPU (PERF for coordinator 70, 12-06: the unported list, CALLS paused): the far animals' icon tokens (`icons.ts`
 * VERTEX/FRAGMENT, "effects:icon-tokens"), each species' icon from the atlas with a soft shadow of its own shape, facing
 * the camera, a readable size on screen at any distance. The node renderer left their ShaderMaterial out.
 *
 * The quad is grown round the instance's place along the camera's right and up (the GLSL's view-space `mvPosition.xy
 * +=`), as `positionNode`: before the instance's matrix (its place and a uniform scale, the token's size), so the
 * offset is divided by that scale. Coloured through `colorNode` so the Ark's air fogs it, as the GLSL's fog chunk did;
 * the GLSL's in-material tone mapping is for WebGL's low tier drawn straight to the screen (this renderer tone-maps in
 * its pass). WGSL samples with a bias only in uniform control flow: both cells are sampled for every fragment and
 * masked after, where the GLSL returned early.
 */
import {Discard, Fn, If, attribute, cameraViewMatrix, cameraWorldMatrix, clamp, dot, float, fwidth, length, max, mix, modelWorldMatrix, positionGeometry, select, smoothstep, step, texture, uv, varying, vec2, vec3, vec4} from "three/tsl";
import type {Texture, ShaderMaterial} from "three/webgpu";
import {instanceColumn} from "@/ark-scene/gpu/webgpu/instance-lists";
import {markerLight} from "@/ark-scene/gpu/webgpu/ports/calls/marks";
import {instanceOrigin, ref, standIn, type CallsStandIn, type N} from "@/ark-scene/gpu/webgpu/ports/calls/shared";

const one = float(1);

/** "effects:icon-tokens": the material is given with its atlas and daylight already set. */
export function effectsIconTokens(source: ShaderMaterial): CallsStandIn {
    const m = standIn(source);
    const u = m.uniforms;
    const worldPerPixel = ref(u, "worldPerPixel", "float"), minPixels = ref(u, "minPixels", "float"), maxPixels = ref(u, "maxPixels", "float");
    const daylight = ref(u, "daylight", "float"), dimTint = ref(u, "dimTint", "color"), mineRing = ref(u, "mineRing", "color"), selectedRing = ref(u, "selectedRing", "color");
    const atlas = u.atlas.value as Texture;
    const state = attribute("tokenState", "vec4") as unknown as N;

    // The vertex stage: the token's size in metres, kept between min and max pixels on screen, grown by its entrance.
    const scale = max(length(instanceColumn(0).xyz), 1e-6);
    const centre = modelWorldMatrix.mul(instanceOrigin());
    const perPixel = worldPerPixel.mul(max(cameraViewMatrix.mul(centre).z.negate(), 0.001));
    const size = clamp(scale, minPixels.mul(perPixel), maxPixels.mul(perPixel)).mul(state.w);
    const right = cameraWorldMatrix[0].xyz, up = cameraWorldMatrix[1].xyz;
    m.positionNode = right.mul(positionGeometry.x).add(up.mul(positionGeometry.y.add(0.5))).mul(size).div(scale);
    const vUv = varying(uv(), "vTokenUv");
    const vCell = varying(attribute("tokenCell", "vec4"), "vTokenCell") as unknown as N;
    const vState = varying(state, "vTokenState") as unknown as N;

    m.colorNode = Fn(() => {
        const p = vUv.sub(0.5);
        const r = length(p).mul(2);
        const aa = fwidth(r).mul(1.2);
        const at = p.div(0.9).add(0.5);
        const inside = (q: N) => step(1e-6, q.x).mul(step(1e-6, q.y)).mul(step(q.x, 1 - 1e-6)).mul(step(q.y, 1 - 1e-6));
        const cell = (q: N, bias: number) => texture(atlas, vCell.xy.add(clamp(q, 0, 1).mul(vCell.zw))).bias(bias).mul(inside(q));
        const has = vCell.z.greaterThan(0);
        const icon = select(has, cell(at, 0), vec4(0, 0, 0, 0));
        // A soft shadow from the icon's own shape, cast a little down.
        const below = at.add(vec2(0, 0.07));
        const shadow = select(has, cell(below, 2.5).a.mul(0.42), one.sub(smoothstep(0.1, 0.35, r)).mul(0.5));
        const alpha0 = icon.a.add(shadow.mul(one.sub(icon.a)));
        const colour0 = mix(vec3(0.05, 0.05, 0.04), icon.rgb, icon.a.div(max(alpha0, 0.001)));
        const grey = dot(colour0, vec3(0.299, 0.587, 0.114));
        const colour1 = mix(colour0, mix(vec3(grey, grey, grey), dimTint, 0.5), vState.x.mul(0.7));
        // Lit by the hour as the dots are; the viewer's own or the selected one ringed with light.
        const light = markerLight(daylight);
        const lit = colour1.mul(light);
        const ring = smoothstep(aa.negate().add(0.86), 0.9, r).mul(one.sub(smoothstep(0.94, aa.add(0.98), r))).mul(step(0.5, vState.y));
        const ringColour = select(vState.y.greaterThan(1.5), selectedRing, mineRing).mul(max(light, vec3(0.4, 0.4, 0.4)));
        const colour = mix(lit, ringColour, ring);
        const alpha = max(alpha0, ring).mul(one.sub(vState.x.mul(0.5)));
        If(alpha.lessThan(0.01), () => {
            Discard();
        });
        return vec4(colour, alpha);
    })();
    return m;
}
