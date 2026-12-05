/**
 * WEBGPU (PERF, first view): the scene's warm-up (`runtime/load.ts` `warmShaders`, through `gpuService("core:warm")`) made
 * on the very render objects the frame then draws. r170's `compileAsync(object, camera)` keys what it makes on the
 * object's own lights (a lights node for the object, not the scene's), the canvas (not the scene pass's target) and an
 * empty scene (no environment, no fog), so none of it was the frame's: every node material was built twice and every
 * pipeline made again, synchronously, on its first draw. Here the scene itself is compiled, with only `root` projected,
 * the scene's lights (last frame's, or found), and the target the frame draws the scene into (the post chain's scene
 * pass, else three's own frame-buffer target): the frame's render context, lights node and so its render objects.
 */
import type {Camera, Light, Object3D, RenderTarget, Scene, WebGPURenderer} from "three/webgpu";
import {registerGpuService, type NodeWarm} from "@/ark-scene/gpu/ports";
import {scenePassTarget} from "@/ark-scene/gpu/webgpu/post-chain";

type RenderList = {lightsArray: Light[]; pushLight: (light: Light) => void};
type Internals = WebGPURenderer & {
    _initialized: boolean;
    _renderTarget: RenderTarget | null;
    _renderLists: {get: (scene: Scene, camera: Camera) => RenderList};
    _projectObject: (object: Object3D, camera: Camera, groupOrder: number, list: RenderList) => void;
    _getFrameBufferTarget: () => RenderTarget | null;
};

export function warmNodes(renderer: WebGPURenderer, root: Object3D, camera: Camera, world: Scene | null): Promise<unknown> {
    const r = renderer as Internals;
    if (!world || root === world) return r.compileAsync(root, camera);
    // (compileAsync's own set-up awaits nothing once the renderer is running: what follows is done before it returns.)
    if (!r._initialized) return r.init().then(() => warmNodes(renderer, root, camera, world));
    const lights = r._renderLists.get(world, camera).lightsArray.slice();
    if (lights.length === 0) world.traverseVisible((object) => (object as Light).isLight && object.layers.test(camera.layers) && lights.push(object as Light));
    const own = Object.prototype.hasOwnProperty.call(r, "_projectObject");
    const project = r._projectObject;
    const before = r._renderTarget;
    r._renderTarget = scenePassTarget(renderer) ?? r._getFrameBufferTarget();
    r._projectObject = function (this: Internals, object, view, groupOrder, list) {
        if (object !== world) return project.call(this, object, view, groupOrder, list);
        // (The scene's one top-level call: `root` in its place, then the scene's lights; the rest recurse as three's.)
        if (own) r._projectObject = project;
        else delete (r as Partial<Internals>)._projectObject;
        project.call(this, root, view, groupOrder, list);
        for (const light of lights) list.pushLight(light);
    };
    try {
        return r.compileAsync(world, camera);
    } finally {
        if (own) r._projectObject = project;
        else delete (r as Partial<Internals>)._projectObject;
        r._renderTarget = before;
    }
}

registerGpuService<NodeWarm>("core:warm", (renderer, root, camera, world) => warmNodes(renderer as WebGPURenderer, root as Object3D, camera as Camera, world as Scene | null));
