/**
 * WEBGPU: the scene's renderer in the node build (`three-shim.ts` gives it as `WebGLRenderer`): three r170's
 * `WebGPURenderer` (on `?gpu=webgl2` its WebGL2 backend) with its backends' fixes (`backend-fixes.ts`), instanced meshes rebuilt when their lists change
 * (`instance-lists.ts`), and a render that throws gives its target back.
 */
import {WebGPURenderer} from "three/webgpu";
import {checkInstanceLists} from "@/ark-scene/gpu/webgpu/instance-lists";
import {fixBackend, fixGeometries, fixRenderObjects} from "@/ark-scene/gpu/webgpu/backend-fixes";
import {drawPendingPmrem} from "@/ark-scene/gpu/webgpu/core";

export class ArkWebGPURenderer extends WebGPURenderer {
    constructor(parameters?: ConstructorParameters<typeof WebGPURenderer>[0]) {
        // `?gpu=webgl2`: three's WebGL2 backend, where browsers without WebGPU draw (the same TSL, compiled to GLSL).
        const webgl2 = typeof location !== "undefined" && /[?&]gpu=webgl2(&|$)/.test(location.search);
        super(webgl2 ? {...parameters, forceWebGL: true} : parameters);
        fixBackend(this.backend as never);
    }

    private arkDepth = 0;

    render(scene: Parameters<WebGPURenderer["render"]>[0], camera: Parameters<WebGPURenderer["render"]>[1]) {
        // (A frame's own render, not one inside it (a shadow's): the instanced meshes' lists looked at, `instance-lists.ts`.)
        if (this.arkDepth === 0) {
            // (The backend in use now: r170 swaps in its WebGL2 one at `init` where there is no WebGPU.)
            fixBackend(this.backend as never);
            // (Made at `init`: its attributes' lifetime, `fixGeometries`.)
            const geometries = (this as unknown as {_geometries?: object})._geometries;
            if (geometries) fixGeometries(geometries as never);
            const objects = (this as unknown as {_objects?: object})._objects;
            if (objects) fixRenderObjects(objects as never);
            checkInstanceLists();
            // (The PMREMs asked for before init, drawn before this render can sample them: `core.ts`.)
            drawPendingPmrem(this);
        }
        this.arkDepth++;
        const target = this.getRenderTarget();
        const face = this.getActiveCubeFace();
        const level = this.getActiveMipmapLevel();
        try {
            return super.render(scene, camera);
        } catch (error) {
            this.setRenderTarget(target, face, level);
            throw error;
        } finally {
            this.arkDepth--;
        }
    }
}
