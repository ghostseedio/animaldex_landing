/**
 * LOOK → WebGPU: the air (`air.ts`, aerial perspective), the low mist (`mist.ts`) and the scene's own fog, as the
 * scene's one fogNode (`gpu/webgpu/fog.ts` setArkFogNode). The GLSL patched three's fog chunks, so every fogged material
 * mixed, in turn: the air's light along the view ray, then the low mist (post-chain tiers only), then three's fog
 * (linear above the sea, exp² under it). A node fog is one mix, `mix(rgb, colour, factor)`, so the three are folded:
 *   keep = (1−a)(1−m)(1−f),  factor = 1 − keep,  colour = (A·a·(1−m)(1−f) + M·m·(1−f) + F·f) / factor,
 * which is the same colour exactly. WebGPURenderer fogs in linear light before its tone mapping pass, so the air's
 * linear colours are used on every tier (the GLSL's tone-mapped "screen" colours, arkAir[4] and [5], were for the
 * WebGL tier drawn straight to the screen; that tier's white balance must come from the core's grade instead).
 */
import {abs, cameraPosition, dot, exp, float, fog, length, max, min, mix, positionView, positionWorld, select, smoothstep, uniform, varying} from "three/tsl";
import {Color, type Fog, type FogExp2} from "three/webgpu";
import {arkAir} from "@/ark-scene/gpu/webgpu/uniforms";

export type LookAirOptions = {
    /** The scene's fog now (the linear Fog above the sea, the FogExp2 under it, or none). */
    fog: () => Fog | FogExp2 | null;
    /** The low mist drawn (the GLSL drew it only on the tiers with a post chain: high and medium). */
    mist: () => boolean;
};

export function lookAirFog(options: LookAirOptions) {
    // The scene's fog, read once a frame from whichever fog the scene has.
    const fogColour = uniform(new Color()).onFrameUpdate(() => {
        const f = options.fog();
        if (f) fogColour.value.copy(f.color);
        return undefined;
    });
    const fogNear = uniform(0).onFrameUpdate(() => {
        const f = options.fog();
        return f && "near" in f ? f.near : 0;
    });
    const fogFar = uniform(1).onFrameUpdate(() => {
        const f = options.fog();
        return f && "far" in f ? f.far : 1;
    });
    const fogDensity = uniform(0).onFrameUpdate(() => {
        const f = options.fog();
        return f && "density" in f ? f.density : 0;
    });
    /** 0 none, 1 linear, 2 exp². */
    const fogMode = uniform(0).onFrameUpdate(() => {
        const f = options.fog();
        return !f ? 0 : "density" in f ? 2 : 1;
    });
    const mistOn = uniform(0).onFrameUpdate(() => (options.mist() ? 1 : 0));

    const a0 = arkAir.element(0), a1 = arkAir.element(1), a2 = arkAir.element(2), a3 = arkAir.element(3);
    const a6 = arkAir.element(6), a7 = arkAir.element(7);

    // The ray, camera to the point (world), and the air's mean density along it: per vertex, as the GLSL (exact on flat
    // ground and the sea: it depends on the two ends' heights only).
    const ray = positionWorld.sub(cameraPosition);
    const airH = max(a2.w, 1);
    const airY = cameraPosition.y.sub(a3.y);
    const dyV = positionWorld.y.sub(cameraPosition.y);
    const f0 = exp(max(airY, 0).negate().div(airH));
    const f1 = exp(max(airY.add(dyV), 0).negate().div(airH));
    const meanDensity = varying(select(abs(dyV).greaterThan(0.5), max(f0.sub(f1).mul(airH).div(dyV), min(f0, f1)), f0), "vArkAirMean");

    // The air.
    const d = length(ray);
    const run = d.sub(a3.x);
    const airAmount = select(a0.w.greaterThan(0).and(run.greaterThan(0)), a3.z.mul(float(1).sub(exp(a1.w.negate().mul(run).mul(meanDensity)))).mul(min(a0.w, 1)), float(0));
    const mu = max(dot(ray, a2.xyz).div(max(d, 1e-4)), 0);
    const mu2 = mu.mul(mu);
    const mu4 = mu2.mul(mu2);
    const airLight = a0.rgb.add(a1.rgb.mul(mu4.mul(mu4)));

    // The low mist (its own layer: base a7.x, thickness a7.y, density a7.z, start a7.w; colour a6.rgb, amount a6.w).
    const mistRun = d.sub(a7.w);
    const mistH = max(a7.y, 0.5);
    const mistY0 = cameraPosition.y.sub(a7.x);
    const dy = ray.y;
    const m0 = exp(max(mistY0, 0).negate().div(mistH));
    const m1 = exp(max(mistY0.add(dy), 0).negate().div(mistH));
    const mistMean = select(abs(dy).greaterThan(0.05), max(m0.sub(m1).mul(mistH).div(dy), min(m0, m1)), m1);
    const mistAmount = select(mistOn.greaterThan(0.5).and(a6.w.greaterThan(0)).and(mistRun.greaterThan(0)), a6.w.mul(float(1).sub(exp(a7.z.negate().mul(mistRun).mul(mistMean)))), float(0));

    // three's own fog, by the view depth.
    const depth = positionView.z.negate();
    const linearFog = smoothstep(fogNear, fogFar, depth);
    const exp2Fog = float(1).sub(exp(fogDensity.mul(fogDensity).mul(depth).mul(depth).negate()));
    const fogAmount = select(fogMode.equal(1), linearFog, select(fogMode.equal(2), exp2Fog, float(0)));

    // Folded into one mix.
    const keepMist = float(1).sub(mistAmount);
    const keepFog = float(1).sub(fogAmount);
    const factor = float(1).sub(float(1).sub(airAmount).mul(keepMist).mul(keepFog));
    const added = airLight.mul(airAmount.mul(keepMist).mul(keepFog)).add(a6.rgb.mul(mistAmount.mul(keepFog))).add(fogColour.mul(fogAmount));
    const colour = mix(fogColour, added.div(max(factor, 1e-5)), select(factor.greaterThan(1e-5), float(1), float(0)));
    return fog(colour, factor);
}
