/**
 * WEBGPU: the scene's renderer in the node build (`three-shim.ts` gives it as `WebGLRenderer`): three r170's
 * `WebGPURenderer` with its WebGPU backend's fixes (`backend-fixes.ts`), instanced meshes rebuilt when their lists change
 * (`instance-lists.ts`), and a render that throws gives its target back.
 */
import {WebGPURenderer} from "three/webgpu";
import {checkInstanceLists} from "@/ark-scene/gpu/webgpu/instance-lists";
import {fixAttributeUpload, fixUnindexedBatches, type RenderObjectLike, type Utils} from "@/ark-scene/gpu/webgpu/backend-fixes";
import {fixPolygonOffset, type OffsetBackend} from "@/ark-scene/gpu/webgpu/polygon-offset";

export class ArkWebGPURenderer extends WebGPURenderer {
    constructor(parameters?: ConstructorParameters<typeof WebGPURenderer>[0]) {
        super(parameters);
        const backend = (this as unknown as {backend: {isWebGPUBackend?: boolean; attributeUtils?: Utils; draw: (renderObject: RenderObjectLike, info: unknown) => unknown}}).backend;
        if (backend.isWebGPUBackend && backend.attributeUtils) {
            fixAttributeUpload(backend.attributeUtils);
            fixUnindexedBatches(backend);
            fixPolygonOffset(backend as unknown as OffsetBackend);
        }
    }

    private arkDepth = 0;

    render(scene: Parameters<WebGPURenderer["render"]>[0], camera: Parameters<WebGPURenderer["render"]>[1]) {
        // (A frame's own render, not one inside it (a shadow's): the instanced meshes' lists looked at, `instance-lists.ts`.)
        if (this.arkDepth === 0) checkInstanceLists();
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
