/**
 * LOOK → WebGPU: the canyon scrub's material (`landforms.ts` scrubMaterial, "look:scrub"), its onBeforeCompile patch in
 * TSL: a fine dapple of lit and shaded leaf clusters in world space, faded out with distance before it can shimmer, a
 * little silver where the leaves face up, and the pale leaves' own scattered light (never a black lump in shade).
 * Colour work is all factors and adds on top of the material's colour, so its vertexColors and the instance colours
 * (three applies both after colorNode, multiplying) keep working; it builds on an existing colorNode if another port set one.
 */
import {Fn, cameraPosition, clamp, diffuseColor, faceDirection, floor, fract, length, materialColor, max, mix, modelWorldMatrix, normalGeometry, normalView, normalize, positionWorld, smoothstep, vec3, vec4} from "three/tsl";
import {DoubleSide} from "three/webgpu";
import type {MeshStandardNodeMaterial, Node, ShaderNodeObject} from "three/webgpu";

type N = ShaderNodeObject<Node>;

/** `landforms.ts` scrubHash / scrubNoise (a fract hash, no sin: as the GLSL). */
const scrubHash = (q: N) => {
    const p = fract(q.mul(0.3183099).add(0.1)).mul(17);
    return fract(p.x.mul(p.y).mul(p.z).mul(p.x.add(p.y).add(p.z)));
};
const scrubNoise = Fn(([x]: [N]) => {
    const i = floor(x);
    const f0 = fract(x);
    const f = f0.mul(f0).mul(f0.mul(-2).add(3));
    const h = (a: number, b: number, c: number) => scrubHash(i.add(vec3(a, b, c)));
    return mix(
        mix(mix(h(0, 0, 0), h(1, 0, 0), f.x), mix(h(0, 1, 0), h(1, 1, 0), f.x), f.y),
        mix(mix(h(0, 0, 1), h(1, 0, 1), f.x), mix(h(0, 1, 1), h(1, 1, 1), f.x), f.y),
        f.z
    );
}) as unknown as (x: N) => N;

export function lookScrub(material: MeshStandardNodeMaterial): void {
    // (How much the corner's own normal faces up, by the model matrix only: the GLSL's objectNormal, not the instance's.)
    const up = normalize(modelWorldMatrix.mul(vec4(normalGeometry, 0)).xyz).y.varying("vScrubUp");
    const far = clamp(length(positionWorld.sub(cameraPosition)).div(30), 0, 1);
    const leaf = scrubNoise(positionWorld.mul(46)).mul(0.55).add(scrubNoise(positionWorld.mul(14)).mul(0.45));
    const base = (material.colorNode ? vec4(material.colorNode as N) : materialColor) as N;
    const dappled = base.rgb.mul(mix(leaf.mul(0.75).add(0.58), 1, far));
    const silver = vec3(0.05, 0.05, 0.045).mul(smoothstep(0.55, 0.85, leaf)).mul(max(up, 0)).mul(far.oneMinus());
    // (The GLSL adds the silver to the colour AFTER vertex and instance colours; here it is scaled back by them: the
    // crown's vertex shade is about 0.4–1 and the tint near 1, so the silver reads a little fainter in the shade.)
    material.colorNode = vec4(dappled.add(silver), base.a);
    const emissive = (material.emissiveNode as N | null) ?? vec3(0, 0, 0);
    material.emissiveNode = emissive.add(diffuseColor.rgb.mul(0.09));
    // (LOOK 12-06: the near sagebrush's leaf cards, both faces: lit by their foliage normal from either side, never a
    // back face turned dark. three turns a back face's normal after normalNode; times faceDirection, the two cancel.)
    if (material.side === DoubleSide) material.normalNode = normalize(normalView).mul(faceDirection);
}

