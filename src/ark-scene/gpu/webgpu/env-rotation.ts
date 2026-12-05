/**
 * WEBGPU (LOOK 12-05, the environment light): the scene's environment turned by `scene.environmentRotation`, as WebGL
 * turns it. r170's node renderer reads the environment (its PMREM, `EnvironmentNode`) unturned, never reading the
 * rotation; WebGL turns every lookup of it, the light from the sky and its reflections (`envMapRotation`). The Ark turns
 * its sky's light with the hour (`lighting.ts`): unturned, the bright side of the day sky lit the wrong side of things,
 * and the ground and walls took a dim part of it (scene-wide ~0.55× WebGL's: the forest floor's environment-only frame,
 * lower half, WebGL 116, WebGPU 75; WebGL with its rotation zeroed 82.6).
 *
 * A lit material lighting from the scene's environment (no `envMap` of its own: WebGL then uses the material's rotation,
 * which the Ark leaves at zero) reads its PMREM through the turned direction; the scene's background and every other
 * read of a PMREM (an explicit direction, an unlit material) are left as they are.
 */
import {Matrix3, Matrix4, PMREMNode, type Scene} from "three/webgpu";
import {uniform} from "three/tsl";

type Builder = {material?: {lights?: boolean; envMap?: unknown} | null; context: {getUV?: (node: unknown) => unknown}};
type Rotatable = {uvNode: unknown; setup: (builder: Builder) => unknown};

const turn = new Matrix4();
const mirrorX = new Matrix4().makeScale(-1, 1, 1);

/**
 * The turn of `scene`'s environment as this renderer reads it (identity with none). WebGL reads its PMREM in a
 * left-handed cube frame, the node renderer's `textureCubeUV` in the right-handed one: the same texel is x-mirrored
 * between them (Mx). WebGL samples R(-θ)·d (its uniform: the rotation negated); here that texel is Mx·R(-θ)·d =
 * R(θ)·Mx·d. Measured, environment-only frames: the gecko wall WebGL 187.8, here 183.1 (98.3 unturned); the forest
 * floor's lower half WebGL 116, here 106.9 (75 unturned). (The Ark's environment is always a PMREM: a plain cube
 * texture's own flip, which WebGL adds, is not ported.)
 */
export function environmentTurn(scene: Pick<Scene, "environment" | "environmentRotation"> | null | undefined, out: Matrix3): Matrix3 {
    if (!scene?.environment) return out.identity();
    return out.setFromMatrix4(turn.makeRotationFromEuler(scene.environmentRotation).multiply(mirrorX));
}

/** The rendered scene's turn: one uniform, set at each render from the scene being drawn. */
const turned = new Matrix3();
const sceneTurn = uniform(turned).onRenderUpdate((frame) => {
    environmentTurn((frame as {scene?: Scene | null}).scene, turned);
});

/** Whether `builder`'s read of a PMREM is a lit material's light from the scene's environment. */
export function turnsWithScene(node: {uvNode: unknown}, builder: Builder): boolean {
    const material = builder.material;
    return node.uvNode === null && typeof builder.context.getUV === "function" && material?.lights === true && !material.envMap;
}

let installed = false;
/** The turn, on every PMREM read `turnsWithScene` names (once). */
export function installEnvironmentRotation(): void {
    if (installed) return;
    installed = true;
    const proto = PMREMNode.prototype as unknown as Rotatable;
    const setup = proto.setup;
    proto.setup = function (this: Rotatable, builder: Builder) {
        if (!turnsWithScene(this, builder)) return setup.call(this, builder);
        this.uvNode = (sceneTurn as unknown as {mul: (v: unknown) => unknown}).mul(builder.context.getUV!(this));
        try {
            return setup.call(this, builder);
        } finally {
            this.uvNode = null;
        }
    };
}
