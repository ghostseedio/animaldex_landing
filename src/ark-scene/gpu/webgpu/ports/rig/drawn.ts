/**
 * WEBGPU, lane RIG-FIX (PERF's first view, a0a14e4e1: one node build shared by the animal materials of a key): the
 * values a draw's animal material holds, read as it is drawn, never closed over from the material the build was made
 * for. A shared build (`userData.arkSharedBuild`, `instance-lists.ts`) draws every species of its key: a node kept by
 * `onRenderUpdate` (once a render) from the first material's `{value}` drew the first species' bones, box and look on
 * all of them. Here each is an `onObjectUpdate` node: before each draw, the drawn material's own value.
 *
 * The drawn animal: the draw's material, else (the shadow pass's override material, `shadows.ts`) the mesh's own; a
 * planar or contact twin's (`rig/planar.ts`) its source's (`userData.arkRigSource`).
 */
import {textureLoad, uniform, type ShaderNodeObject} from "three/tsl";
import type {Node, Texture} from "three/webgpu";

type N = ShaderNodeObject<Node>;
type Src = {value: unknown};
type AnimalData = {userData: {arkUniforms?: Record<string, Src>; arkRigSource?: AnimalData; [key: string]: unknown}};
type Frame = {material?: unknown; object?: {material?: unknown} | null};

const isAnimal = (m: unknown): m is AnimalData => {
    const data = (m as AnimalData | null)?.userData;
    return Boolean(data && (data.arkUniforms || data.arkRigSource));
};

/** The animal material this draw is drawn for (null: none, the node keeps its last value). */
export function drawnAnimal(frame: Frame): AnimalData | null {
    let m: unknown = frame.material;
    if (!isAnimal(m)) {
        const own = frame.object?.material;
        m = Array.isArray(own) ? own[0] : own;
    }
    if (!isAnimal(m)) return null;
    return m.userData.arkRigSource ?? m;
}

/** How a node finds its `{value}` on the drawn animal (by default its uniform `name`). */
export type Pick = (animal: AnimalData) => Src | undefined | null;
export const byName = (name: string): Pick => (animal) => animal.userData.arkUniforms?.[name];

/**
 * A uniform node with the drawn animal's value (a number, or a vector, colour or matrix copied into the node's own):
 * `first` its value until the first draw (and its type).
 */
export function drawnValue(first: Src, pick: Pick, type?: string): N {
    if (typeof first.value === "number") {
        return uniform(first.value, type).onObjectUpdate(((frame: Frame) => {
            const animal = drawnAnimal(frame);
            if (!animal) return undefined;
            // (One without it reads 0, as WebGL's unset uniform: never the last species' value.)
            return Number(pick(animal)?.value ?? 0);
        }) as never) as unknown as N;
    }
    type Value = {clone: () => Value; copy: (o: unknown) => unknown; set?: unknown};
    const own = (first.value as Value).clone();
    const zero = (first.value as Value).clone() as Value & {fromArray?: (a: number[]) => unknown; elements?: number[]; toArray?: () => number[]};
    if (zero.toArray && zero.fromArray) zero.fromArray(zero.toArray().map(() => 0));
    return uniform(own as never).onObjectUpdate(((frame: Frame) => {
        const animal = drawnAnimal(frame);
        if (!animal) return own;
        const src = pick(animal);
        own.copy(src?.value ?? zero);
        return own;
    }) as never) as unknown as N;
}

/** `textureLoad` of the drawn animal's texture (its `{value}`, a bone or pose texture the scene may swap). */
export function drawnTextureLoad(first: Src, pick: Pick, at: N): N {
    return textureLoad(first.value as Texture, at).onObjectUpdate(((frame: Frame) => {
        const animal = drawnAnimal(frame);
        const src = animal ? pick(animal) : null;
        return (src?.value as Texture | undefined) ?? undefined;
    }) as never) as unknown as N;
}
