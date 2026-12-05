/**
 * WEBGPU ports (2026-12-05): where a look's shading for the node renderer comes in, without the WebGL build or the site
 * ever loading three's node code.
 *
 * Each lane keeps its WebGL shading as it is (`onBeforeCompile`, its ShaderMaterials) and, where the material is made,
 * calls `gpuPort("lane:name", material, params)`. In the WebGPU build (`ark-scene-webgpu.js`) the entry registers the
 * TSL ports (`gpu/webgpu/register.ts`, each in `gpu/webgpu/ports/<lane>/<name>.ts`): the port sets the node material's
 * `colorNode` / `positionNode` / `normalNode` / `outputNode` (or hands back another material). Everywhere else nothing is
 * registered and the call returns the material it was given.
 */

/** A port: shades `material` (a node material in the WebGPU build) as the WebGL look does, or returns its replacement. */
export type GpuPort<P = unknown> = (material: object, params: P) => object | void;

const ports = new Map<string, GpuPort<never>>();

/** Whether this build draws with the node renderer (`ark-scene-webgpu.js`). */
export const gpuNodes = (): boolean => process.env.ARK_GPU === "webgpu";

/** Register a port (the WebGPU entry only). */
export function registerGpuPort<P>(name: string, port: GpuPort<P>) {
    ports.set(name, port as GpuPort<never>);
}

/** The material as the node renderer is to draw it: its port's (where one is registered), else the material itself. */
export function gpuPort<M extends object, P = undefined>(name: string, material: M, params?: P): M {
    const port = ports.get(name) as GpuPort<P | undefined> | undefined;
    if (!port) return material;
    return (port(material, params) as M | undefined) ?? material;
}

/**
 * An object as the node renderer is to draw it: its port's replacement (another object made on its arrays: r170's
 * WebGPU points are a pixel wide, so a point cloud comes back as instanced quads), else the object itself. Typed as
 * either: a caller keeps its own references to what it updates, never reading them back from the object returned.
 */
export function gpuObject<O extends object, R extends object = O>(name: string, object: O, params?: unknown): O | R {
    const port = ports.get(name) as GpuPort<unknown> | undefined;
    if (!port) return object;
    return (port(object, params) as R | undefined) ?? object;
}

/**
 * A service the node build gives the scene's shared code (the post chain, `core:post`; LOOK's grade, `look:grade`):
 * registered by the WebGPU entry's modules, null everywhere else.
 */
const services = new Map<string, unknown>();
export function registerGpuService<T>(name: string, service: T) {
    services.set(name, service);
}
export function gpuService<T>(name: string): T | null {
    return (services.get(name) as T | undefined) ?? null;
}

/** The node build's post chain (`gpu/webgpu/post-chain.ts`), as `post.ts` drives it. */
export type NodePostChain = {
    /** The tier's chain (low: none, the scene drawn straight to the canvas). */
    build(tier: "high" | "medium" | "low"): void;
    /** Whether the chain grades the picture (LOOK's `look:grade`); else the lights carry the hour's balance. */
    readonly grades: boolean;
    /** The tilt-shift's blur across and down (in picture widths and heights) and whether it is drawn. */
    setTilt(across: number, down: number, on: boolean): void;
    setBloom(strength: number, radius: number): void;
    /** Photo mode (LOOK): framed, with its depth of field or not, or off (the chain built again after); its focus. */
    setPhoto(photo: {dof: boolean} | null): void;
    setPhotoFocus(focus: {distance: number; aperture: number}): void;
    /** The light shafts (high, LOOK): the sun's place on the picture (uv), their strength (off at 0.01 or less), the aspect. */
    setShafts(x: number, y: number, strength: number, aspect: number): void;
    /** Draws the frame through the chain; false when the tier has none. */
    render(): boolean;
    dispose(): void;
};
export type NodePostFactory = (renderer: unknown, scene: unknown, camera: unknown) => NodePostChain;
/** The node build's warm-up of `root` (`gpu/webgpu/warm.ts`): made on the render objects the frame draws (`world`, its scene). */
export type NodeWarm = (renderer: unknown, root: unknown, camera: unknown, world: unknown) => Promise<unknown>;

/** Which ports are registered (the parity page lists what is still drawn stock). */
export function gpuPortNames(): string[] {
    return Array.from(ports.keys()).sort();
}

/** The renderer's anisotropy limit (WebGL: its capabilities; the node renderer: its own method). */
export function maxAnisotropy(renderer: unknown): number {
    const r = renderer as {capabilities?: {getMaxAnisotropy?: () => number}; getMaxAnisotropy?: () => number};
    return r.capabilities?.getMaxAnisotropy?.() ?? r.getMaxAnisotropy?.() ?? 1;
}

/** The largest texture side the renderer takes (WebGL: its capabilities; WebGPU: the device's limit). */
export function maxTextureSize(renderer: unknown): number {
    const r = renderer as {capabilities?: {maxTextureSize?: number}; backend?: {device?: {limits?: {maxTextureDimension2D?: number}} | null}};
    return r.capabilities?.maxTextureSize ?? r.backend?.device?.limits?.maxTextureDimension2D ?? 4096;
}
