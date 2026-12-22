/**
 * One fog program for above and under the water (ARK-SLOW 12-21, GPU pass).
 *
 * three keys a program on the fog's kind: a linear `Fog` and a `FogExp2` are two programs for every material that takes
 * fog. Under the water the scene switched to a `FogExp2` haze, so every material of the world had a second program, made
 * in the background after the first frame (`runtime/load.ts` warmFogVariants, PERF 12-05) or, before that was done, in
 * the frame the camera went under: on the live snapshot 182 of the 737 programs a visit linked (25 %) were the haze's.
 *
 * Now the haze is a linear `Fog` in three's eyes (`UnderFog`), its density carried as a negative `near`, and three's fog
 * chunk works out either curve in the one program: the exponential one where `fogNear < 0`, the linear one otherwise.
 * The same formula as three's own `FOG_EXP2` branch (1 - exp(-d² z²)), so the picture under the water is unchanged; a
 * linear fog's near is never negative, so the picture above it is unchanged too. One uniform branch a pixel.
 *
 * WebGL only: the node renderer (WEBGPU) builds its fog from the fog object's kind, so it keeps a real `FogExp2`.
 */

import {Color, Fog, FogExp2, ShaderChunk, type ColorRepresentation} from "three";

const PATCHED = "/* ark-one-fog */";
const LINEAR = "float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );";

/** The exponential haze where the fog's near is negative (its density, negated), else three's linear fog. */
export const ONE_FOG_FACTOR = "float fogFactor = fogNear < 0.0 ? 1.0 - exp( - fogNear * fogNear * vFogDepth * vFogDepth ) : smoothstep( fogNear, fogFar, vFogDepth );";

/** For custom fragment code that works the fog out itself (the planar shadows, the sea caves): the same factor. */
export const oneFogFactor = (name: string) => `${name} = fogNear < 0.0 ? 1.0 - exp( - fogNear * fogNear * vFogDepth * vFogDepth ) : smoothstep( fogNear, fogFar, vFogDepth );`;

/** Once per page, before any program is built: three's fog chunk takes either curve. True when the chunk is patched. */
export function installOneFog(): boolean {
    if (ShaderChunk.fog_fragment.includes(PATCHED)) return true;
    if (!ShaderChunk.fog_fragment.includes(LINEAR)) return false;
    ShaderChunk.fog_fragment = `${PATCHED}\n${ShaderChunk.fog_fragment.replace(LINEAR, ONE_FOG_FACTOR)}`;
    return true;
}

const installed = process.env.ARK_GPU === "webgpu" ? false : installOneFog();

/** The underwater haze as a linear fog to three (one program), its `density` read and set as before. */
export class UnderFog extends Fog {
    constructor(color: ColorRepresentation, density: number) {
        super(color, -density, 1);
    }
    get density(): number {
        return -this.near;
    }
    set density(value: number) {
        this.near = -Math.max(value, 1e-6);
    }
}

/** The scene's underwater haze: one program with the air's fog where the chunk could be patched; three's own FogExp2 otherwise. */
export function makeUnderFog(color: Color, density: number): UnderFog | FogExp2 {
    return installed ? new UnderFog(color, density) : new FogExp2(color, density);
}

/** Whether the haze shares the air's programs (no fog variants to warm). */
export function underFogShared(fog: unknown): boolean {
    return fog instanceof UnderFog;
}
