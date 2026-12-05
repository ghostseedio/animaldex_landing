/**
 * WEBGPU: the scene's one fog slot. three's node materials mix every fogged material's colour toward `fogNode.colorNode`
 * by its factor (`scene.fogNode`, part of each program's key), our hand-written ones included once ported. LOOK's air
 * (aerial perspective, `air.ts`) fills it with `setArkFogNode(fog(colour, factor))`; until then the scene's own
 * `THREE.Fog` / `FogExp2` is drawn by three as it is.
 */
import type {Node, Scene} from "three/webgpu";

let fogNode: Node | null = null;
let scene: Scene | null = null;

/** The fog every fogged material is drawn with (null: the scene's own `fog`). */
export function setArkFogNode(node: Node | null) {
    fogNode = node;
    if (scene) (scene as Scene & {fogNode?: Node | null}).fogNode = node;
}

/** The core's scene (at mount). */
export function bindArkFogScene(next: Scene | null) {
    scene = next;
    if (scene) (scene as Scene & {fogNode?: Node | null}).fogNode = fogNode;
}

/** The core's scene (null before mount): a fog node reads the scene's own `fog` from it each frame. */
export function arkFogScene(): Scene | null {
    return scene;
}
