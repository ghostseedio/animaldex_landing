/**
 * WEBGPU: an instanced mesh's lists as three r170's node renderer reads them (`InstanceNode`, made anew at each build of
 * the mesh's material).
 *
 * - The matrices are a uniform array of the mesh's `count` when it was built (at most 1000), else a vertex list. The
 *   scene builds its meshes empty or nearly and fills them after: a uniform array of the count then (the instances past
 *   it read its last), or one over a binding's 64 KB (every draw of the frame thrown away); on the WebGL2 backend one
 *   over its 16 KB uniform block (the program refused). Built for the whole list, a uniform array where it fits.
 * - It keeps the arrays it was built with. The scene gives a mesh new lists when they grow (`marks.ts`, `meal-traces.ts`,
 *   `herd-specks.ts`, the tongues, the reef) or its colours after (`setColorAt` makes them): the old buffer drawn past its
 *   end (the frame's command buffer thrown away), or no colours. A mesh whose lists are other than it was built with has
 *   its material built again before the next frame (`checkInstanceLists`, the renderer's `render`).
 */
import {InstanceNode} from "three/webgpu";

type ListMesh = {count: number; instanceMatrix: {count: number} | null; instanceColor: object | null; material: {needsUpdate: boolean} | Array<{needsUpdate: boolean}>};

const built = new WeakMap<ListMesh, {matrix: object | null; color: object | null}>();
let meshes: Array<WeakRef<ListMesh>> = [];

type BackendOwner = {backend: {isWebGLBackend?: boolean; gl?: WebGL2RenderingContext; device?: {limits: {maxUniformBufferBindingSize: number}} | null}};
const blockMatrices = new WeakMap<object, number>();
/** How many 4×4 matrices one uniform block holds on the renderer's backend (at most r170's 1000). */
function matricesInBlock(renderer: BackendOwner): number {
    const backend = renderer.backend;
    let n = blockMatrices.get(backend);
    if (n === undefined) {
        const bytes = backend.isWebGLBackend && backend.gl ? (backend.gl.getParameter(backend.gl.MAX_UNIFORM_BLOCK_SIZE) as number) : (backend.device?.limits.maxUniformBufferBindingSize ?? 65536);
        n = Math.min(1000, Math.floor(bytes / 64));
        blockMatrices.set(backend, n);
    }
    return n;
}

const instanceSetup = InstanceNode.prototype.setup;
InstanceNode.prototype.setup = function (this: InstanceNode & {instanceMesh: ListMesh}, builder) {
    const mesh = this.instanceMesh;
    if (!built.has(mesh)) meshes.push(new WeakRef(mesh));
    built.set(mesh, {matrix: mesh.instanceMatrix, color: mesh.instanceColor});
    const count = mesh.count;
    // (Its uniform array for the whole list where that fits the backend's uniform block (WebGPU 64 KB: 1000, r170's own
    // line; the WebGL2 backend's often 16 KB: 256), else the vertex list (r170 takes that past 1000).)
    const capacity = Math.max(mesh.instanceMatrix?.count ?? count, 1);
    mesh.count = capacity <= matricesInBlock((builder as unknown as {renderer: BackendOwner}).renderer) ? capacity : 1001;
    try {
        return instanceSetup.call(this, builder);
    } finally {
        mesh.count = count;
    }
};

/** Before a frame: every instanced mesh given other lists since its material was built has it built again. */
export function checkInstanceLists() {
    let gone = 0;
    for (const ref of meshes) {
        const mesh = ref.deref();
        if (!mesh) {
            gone++;
            continue;
        }
        const was = built.get(mesh);
        if (!was || (was.matrix === mesh.instanceMatrix && was.color === mesh.instanceColor)) continue;
        built.set(mesh, {matrix: mesh.instanceMatrix, color: mesh.instanceColor});
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.needsUpdate = true;
    }
    if (gone > 64) meshes = meshes.filter((ref) => ref.deref());
}
