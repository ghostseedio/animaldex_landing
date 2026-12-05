/**
 * WEBGPU (2026-12-05, the owner: "start moving it to WebGPU"): what the scene's `three` is in the WebGPU build
 * (`scripts/build-ark-bundle.mjs` resolves the bare `three` here for `ark-scene-webgpu.js` only; the WebGL bundle and the
 * site never see this file).
 *
 * three r170's `three/webgpu` is the whole core with the node renderer. Under the stock names it gives the node
 * materials, so every material the scene makes is a node material from the start (a stock one would be copied into one
 * at its first draw, `NodeLibrary.fromMaterial`, and its later changes, a fade's opacity or a colour, never reach the
 * copy), and `WebGLRenderer` is the node renderer (WebGPU, or its WebGL2 backend where the browser has no WebGPU): the
 * scene's code makes its renderer as before. The looks' own shading comes in by `gpu/ports.ts`.
 */
export * from "three/webgpu";
// The WebGL shader library (pure data and helpers): the looks' GLSL patches still read and patch it at load in this
// build (drawn only by the WebGL renderer, never here), until each look's TSL port takes its place.
// (Before the renderer below: a bundler evaluates a module's imports in their order, and the renderer's own imports come
// back round to this file (renderer → core → uniforms → air, whose GLSL patch runs at load): everything they read here
// must be in place by then. Under webpack the library came after, and air read `ShaderChunk` of a module not yet
// loaded: "Cannot read properties of undefined (reading 'ShaderChunk')" at load.)
export {ShaderChunk} from "three/src/renderers/shaders/ShaderChunk.js";
export {ShaderLib} from "three/src/renderers/shaders/ShaderLib.js";
export {UniformsLib} from "three/src/renderers/shaders/UniformsLib.js";
export {UniformsUtils} from "three/src/renderers/shaders/UniformsUtils.js";
// (A node material's clone keeps its map, colour and the rest, as the stock one's: `material-copy.ts`.)
import "@/ark-scene/gpu/webgpu/material-copy";
export {
    MeshStandardNodeMaterial as MeshStandardMaterial,
    MeshPhysicalNodeMaterial as MeshPhysicalMaterial,
    MeshBasicNodeMaterial as MeshBasicMaterial,
    MeshLambertNodeMaterial as MeshLambertMaterial,
    MeshPhongNodeMaterial as MeshPhongMaterial,
    MeshToonNodeMaterial as MeshToonMaterial,
    MeshMatcapNodeMaterial as MeshMatcapMaterial,
    MeshNormalNodeMaterial as MeshNormalMaterial,
    PointsNodeMaterial as PointsMaterial,
    SpriteNodeMaterial as SpriteMaterial,
    LineBasicNodeMaterial as LineBasicMaterial,
    LineDashedNodeMaterial as LineDashedMaterial
} from "three/webgpu";
// (Last: its imports come back round to this file; see above.)
export {ArkWebGPURenderer as WebGLRenderer} from "@/ark-scene/gpu/webgpu/renderer";
