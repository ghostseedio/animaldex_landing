/**
 * WEBGPU, lane RIG-FIX (the animal stack, A1/A2): an animal mesh's per-instance lists as one float texture, read by the
 * instance's index.
 *
 * WebGPU allows 8 vertex buffers per draw (r170 gives every attribute its own). A rigged animal's WebGL draw has 11 or 12:
 * position, normal, uv, arkJoints, arkWeights; per instance the matrix and arkInstance, arkLook, arkCoat, arkVary, arkRigA,
 * arkRigB (`index.ts` instancedFor, `rig-player.ts`). The six `ark*` instance lists stay as the scene writes them (the
 * WebGL build untouched, every writer unchanged); before each draw the ones whose version moved are copied into this
 * mesh's texture, seven texels per instance, and the port reads them with
 * `textureLoad`. That leaves the draw five vertex buffers and the matrix (`README.md` beside this file).
 */
import {DataTexture, FloatType, NearestFilter, RGBAFormat, type BufferGeometry, type InstancedBufferAttribute, type Node} from "three/webgpu";
import {instanceIndex, int, ivec2, textureLoad, type ShaderNodeObject} from "three/tsl";
import {INSTANCE_LISTS, INSTANCE_SLOTS, instanceTexel, INSTANCE_TEXTURE_WIDTH, type InstanceSlot, type InstanceSlotName} from "@/ark-scene/gpu/webgpu/ports/rig/instance-layout";

type Data = {texture: DataTexture; capacity: number; versions: number[]; lists: Array<InstancedBufferAttribute | null>};
type Drawn = {geometry: BufferGeometry; instanceMatrix?: InstancedBufferAttribute | null};

const byMesh = new WeakMap<object, Data>();
/** (Before any mesh is drawn: one texel, read by nothing.) */
const EMPTY = new DataTexture(new Float32Array(4), 1, 1, RGBAFormat, FloatType);
EMPTY.needsUpdate = true;

/**
 * Room for `capacity` instances. (PERF, high-tier CPU: a mesh's texture is sent whole each frame its lists move; at the
 * full width every animal mesh sent 4,090 texels (64 KB) a frame, ~245 meshes, 15.6 MB a frame on the real snapshot,
 * for a few instances each. A mesh that fits one row has a row as wide as it needs, its capacity rounded up to a power
 * of two; the shader's row and column are the same within one row.)
 */
export function instanceTextureSize(capacity: number): {capacity: number; width: number; rows: number} {
    const slots = INSTANCE_SLOTS.length;
    const rounded = 2 ** Math.ceil(Math.log2(Math.max(1, capacity)));
    if (rounded * slots <= INSTANCE_TEXTURE_WIDTH) return {capacity: rounded, width: rounded * slots, rows: 1};
    const rows = Math.ceil((capacity * slots) / INSTANCE_TEXTURE_WIDTH);
    return {capacity: Math.floor((rows * INSTANCE_TEXTURE_WIDTH) / slots), width: INSTANCE_TEXTURE_WIDTH, rows};
}

function textureFor(width: number, rows: number): DataTexture {
    const texture = new DataTexture(new Float32Array(width * rows * 4), width, rows, RGBAFormat, FloatType);
    texture.magFilter = NearestFilter;
    texture.minFilter = NearestFilter;
    texture.generateMipmaps = false;
    texture.flipY = false;
    texture.needsUpdate = true;
    return texture;
}

/**
 * The drawn mesh's instance texture, its geometry's lists and its matrices' moves copied in where they changed since the
 * last draw. (Per mesh: a fur-shell mesh on the same geometry has matrices of its own.) The matrix is one list in four
 * slots: each slot keeps its own version, so a moved matrix list is copied into all four.
 */
export function syncInstanceData(mesh: Drawn): DataTexture {
    const geometry = mesh.geometry;
    const matrix = mesh.instanceMatrix ?? null;
    const lists = [...INSTANCE_LISTS.map((name) => (geometry.getAttribute(name) as InstancedBufferAttribute | undefined) ?? null), matrix, matrix, matrix, matrix];
    const capacity = lists.reduce((most, list) => Math.max(most, list ? list.count : 0), 0);
    let data = byMesh.get(mesh);
    if (!data || data.capacity < capacity) {
        data?.texture.dispose();
        const size = instanceTextureSize(capacity);
        data = {texture: textureFor(size.width, size.rows), capacity: size.capacity, versions: INSTANCE_SLOTS.map(() => -1), lists: INSTANCE_SLOTS.map(() => null)};
        byMesh.set(mesh, data);
    }
    const out = data.texture.image.data as unknown as Float32Array;
    let changed = false;
    for (let slot = 0; slot < INSTANCE_SLOTS.length; slot++) {
        const list = lists[slot];
        if (!list) continue;
        if (list === data.lists[slot] && list.version === data.versions[slot]) continue;
        data.lists[slot] = list;
        data.versions[slot] = list.version;
        const from = list.array as Float32Array;
        if (slot >= INSTANCE_LISTS.length) {
            // (The matrix's column: four elements, column-major.)
            const column = (slot - INSTANCE_LISTS.length) * 4;
            for (let i = 0; i < list.count; i++) {
                const at = instanceTexel(i, slot as InstanceSlot) * 4;
                for (let k = 0; k < 4; k++) out[at + k] = from[i * 16 + column + k];
            }
        } else {
            const size = list.itemSize;
            for (let i = 0; i < list.count; i++) {
                const at = instanceTexel(i, slot as InstanceSlot) * 4;
                for (let k = 0; k < size; k++) out[at + k] = from[i * size + k];
            }
        }
        changed = true;
    }
    if (changed) data.texture.needsUpdate = true;
    return data.texture;
}

/**
 * The instance lists as nodes (vertex stage): `list("arkRigA")` is this instance's vec4 (a vec2 list in xy). One texture
 * node a material build, kept on the drawn mesh's geometry's texture before each draw.
 */
export function instanceLists() {
    const slots = INSTANCE_SLOTS.length;
    const cache = new Map<string, ShaderNodeObject<Node>>();
    return (name: InstanceSlotName): ShaderNodeObject<Node> => {
        let node = cache.get(name);
        if (!node) {
            const texel = int(instanceIndex).mul(slots).add(INSTANCE_SLOTS.indexOf(name));
            // (Every load names the same texture: one binding (three keys a texture's uniform by the texture), each kept
            // on the drawn geometry's.)
            const row = texel.div(INSTANCE_TEXTURE_WIDTH);
            node = textureLoad(EMPTY, ivec2(texel.sub(row.mul(INSTANCE_TEXTURE_WIDTH)), row))
                .onObjectUpdate(((frame: {object: unknown}) => syncInstanceData(frame.object as Drawn)) as never) as never;
            cache.set(name, node!);
        }
        return node!;
    };
}
