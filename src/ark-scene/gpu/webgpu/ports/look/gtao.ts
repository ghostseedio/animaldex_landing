/**
 * LOOK → WebGPU: the high tier's ambient occlusion (`post.ts` GTAOPass) in the node post chain ("look:gtao"): three's
 * GTAO node on the scene pass's depth, with WebGL's settings (radius 1.2, distance exponent 1.4, thickness 1.2, scale
 * 1, 12 samples), denoised as GTAOPass denoises it (Poisson: luma 10, depth 2, normal 3, radius 8, 16 samples in 2
 * rings, radius exponent 2, its simplex noise), and laid on the scene's linear colour as GTAOPass's blend: the colour
 * times mix(1, ao, 0.85).
 *
 * What differs: the normals are made from the depth (GTAOPass draws a normal pass), and the depth is the scene's own
 * (GTAOPass draws its own, leaving out what `gtaoLeavesOut` names: points, lines and the like, which write little depth
 * here; the alpha-cut leaves are cut in this depth, solid in GTAOPass's).
 */
import {DataTexture, RGBAFormat, RepeatWrapping, UnsignedByteType, Vector3, type Camera, type Node, type ShaderNodeObject, type TextureNode} from "three/webgpu";
import {mix, texture, uniformArray} from "three/tsl";
import {ao} from "three/examples/jsm/tsl/display/GTAONode.js";
import {denoise} from "three/examples/jsm/tsl/display/DenoiseNode.js";
import {SimplexNoise} from "three/examples/jsm/math/SimplexNoise.js";

type N = ShaderNodeObject<Node>;

/** The Poisson denoise's sample points (DenoiseNode's own helper, not exported): `samples` round `rings` turns. */
function denoiseSamples(samples: number, rings: number, radiusExponent: number): Vector3[] {
    return Array.from({length: samples}, (_, i) => {
        const angle = (2 * Math.PI * rings * i) / samples;
        return new Vector3(Math.cos(angle), Math.sin(angle), Math.pow(i / (samples - 1), radiusExponent));
    });
}

/** GTAOPass's `generateNoise`: four channels of simplex noise, 64 texels, repeating. */
function denoiseNoise(size = 64): DataTexture {
    const simplex = new SimplexNoise();
    const data = new Uint8Array(size * size * 4);
    for (let i = 0; i < size; i++) {
        for (let j = 0; j < size; j++) {
            const at = (i * size + j) * 4;
            data[at] = (simplex.noise(i, j) * 0.5 + 0.5) * 255;
            data[at + 1] = (simplex.noise(i + size, j) * 0.5 + 0.5) * 255;
            data[at + 2] = (simplex.noise(i, j + size) * 0.5 + 0.5) * 255;
            data[at + 3] = (simplex.noise(i + size, j + size) * 0.5 + 0.5) * 255;
        }
    }
    const noise = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
    noise.wrapS = RepeatWrapping;
    noise.wrapT = RepeatWrapping;
    noise.needsUpdate = true;
    return noise;
}

/** The occlusion laid on `colour` (the scene's linear colour) from `depth` (its depth); `made` for the chain to let go. */
export function lookGtao(colour: N, depth: ShaderNodeObject<TextureNode>, camera: Camera): {colour: N; made: Array<{dispose?: () => void}>} {
    const occlusion = ao(depth, null as never, camera) as unknown as N & {radius: {value: number}; distanceExponent: {value: number}; thickness: {value: number}; scale: {value: number}; SAMPLES: {value: number}; getTextureNode: () => N; dispose: () => void};
    occlusion.radius.value = 1.2;
    occlusion.distanceExponent.value = 1.4;
    occlusion.thickness.value = 1.2;
    occlusion.scale.value = 1;
    occlusion.SAMPLES.value = 12;
    const noise = denoiseNoise();
    const smooth = denoise(occlusion.getTextureNode(), depth, null as never, texture(noise), camera) as unknown as N & {lumaPhi: {value: number}; depthPhi: {value: number}; normalPhi: {value: number}; radius: {value: number}; _sampleVectors: unknown; dispose: () => void};
    smooth.lumaPhi.value = 10;
    smooth.depthPhi.value = 2;
    smooth.normalPhi.value = 3;
    smooth.radius.value = 8;
    smooth._sampleVectors = uniformArray(denoiseSamples(16, 2, 2));
    return {colour: colour.mul(mix(1, (smooth as N).r, 0.85)) as N, made: [occlusion, smooth, noise]};
}
