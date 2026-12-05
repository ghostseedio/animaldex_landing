/**
 * WEBGPU: the TSL ports, registered before the scene mounts (imported by `embed-entry-webgpu.ts` only). One line a port:
 * `registerGpuPort("lane:name", port)` with the port in `gpu/webgpu/ports/<lane>/<name>.ts` (`gpu/ports.ts`).
 */
import "@/ark-scene/gpu/webgpu/core";
import "@/ark-scene/gpu/webgpu/post-chain";
import "@/ark-scene/gpu/webgpu/warm";
import "@/ark-scene/gpu/webgpu/shadows";
import "@/ark-scene/gpu/webgpu/ports/look/register";
import "@/ark-scene/gpu/webgpu/ports/calls/register";
import "@/ark-scene/gpu/webgpu/ports/effects/register";
// Lane RIG-FIX: the animals' material (A1, A2, A6, A7, A10) and their planar and contact shadows (A4; ports/rig/README.md).
import "@/ark-scene/gpu/webgpu/ports/rig/animal";
import "@/ark-scene/gpu/webgpu/ports/rig/planar";
// Lane SURFACES: the sea and fresh water (B3, B4, C20); the islands' ground and fields (B1, B2, A16); the rocks (B5);
// the bedded stone (the falls' cliff, the wild rocks' lift, the decor rocks, the zoo's strata rocks); the town's water (C20).
import "@/ark-scene/gpu/webgpu/ports/surfaces/water";
import "@/ark-scene/gpu/webgpu/ports/surfaces/ground";
import "@/ark-scene/gpu/webgpu/ports/surfaces/rock";
import "@/ark-scene/gpu/webgpu/ports/surfaces/strata";
import "@/ark-scene/gpu/webgpu/ports/surfaces/strata-rock";
import "@/ark-scene/gpu/webgpu/ports/surfaces/town-water";
import "@/ark-scene/gpu/webgpu/ports/surfaces/flat-shading";
// (For CALLS, paused: the town's window panes, the zoo's mesh, netting and clear panels, the town's lights and lamp glow.)
import "@/ark-scene/gpu/webgpu/ports/surfaces/panes";
import "@/ark-scene/gpu/webgpu/ports/surfaces/net";
import "@/ark-scene/gpu/webgpu/ports/surfaces/town-lights";
import "@/ark-scene/gpu/webgpu/ports/surfaces/fans-and-wings";
import "@/ark-scene/gpu/webgpu/ports/surfaces/bug-blades";
// Lane RIG-FIX: the island's trees, shrubs, ferns and grass (vegetation.ts foliageMaterial, with the press, clear and grazing).
import "@/ark-scene/gpu/webgpu/ports/vegetation/foliage";
// Lane RIG-FIX: the library trees (asset-trees.ts windMaterial): their leaves' cut-out in the picture and the shadow.
import "@/ark-scene/gpu/webgpu/ports/vegetation/asset-tree";
