// WEBGPU: the types of `three/webgpu` and `three/tsl` (the project resolves modules the "node" way, which never reads
// @types/three's `exports`; a tsconfig `paths` entry would also send tsx's runtime to the .d.ts).
declare module "three/webgpu" {
    export * from "three/build/three.webgpu";
}
declare module "three/tsl" {
    export * from "three/build/three.webgpu";
}
