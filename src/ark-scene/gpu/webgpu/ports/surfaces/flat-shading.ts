/**
 * WEBGPU (r170 trap, found by the town's parity, 12-05): a flat-shaded node material drawn where anything reads
 * `normalWorld` (the hemisphere light, a port's wet roughness) has no picture at all, nor has the frame it is in. r170's
 * `normalWorld` is a varying of `normalView`, and with `flatShading` that is `normalFlat` (`dpdx`/`dpdy` of the view
 * position), which WGSL refuses in a vertex shader ("built-in cannot be used by vertex pipeline stage"): the pipeline is
 * invalid, the command buffer it is encoded in is invalid, and the canvas keeps its last good frame. (The town's cars:
 * every town spot drew the same stale frame.)
 *
 * "surfaces:flat-shading": the same faces flat, without the trap: flat shading off, and the shading normal the faces'
 * own (`normalFlat`) as the material's `normalNode`, which the fragment stage alone reads. The vertex stage's normal
 * (`normalWorld` for the hemisphere light, the weather's wet faces) is the geometry's own, so the geometry needs its
 * normals.
 */
import {normalFlat} from "three/tsl";
import type {MeshStandardNodeMaterial} from "three/webgpu";
import {registerGpuPort} from "@/ark-scene/gpu/ports";

registerGpuPort("surfaces:flat-shading", (material) => {
    const m = material as MeshStandardNodeMaterial & {isNodeMaterial?: boolean};
    if (!m.isNodeMaterial || !m.flatShading) return;
    m.flatShading = false;
    // (A port before this one with a normal of its own keeps it.)
    if (!m.normalNode) m.normalNode = normalFlat;
    m.needsUpdate = true;
});
