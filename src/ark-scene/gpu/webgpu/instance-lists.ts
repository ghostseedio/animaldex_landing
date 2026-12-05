/**
 * WEBGPU: an instanced mesh's lists as three r170's node renderer reads them (`InstanceNode`), one build shared by every
 * instanced mesh of a material.
 *
 * r170 builds each instanced mesh's material on its own (its render object's key takes the mesh's uuid) and bakes the
 * mesh into it: the matrices as a uniform array of its count (each count its own shader), else its own vertex buffer,
 * its colours its own. The first view built ~1,100 materials (961 used by one mesh each) and made ~1,000 pipelines (PERF,
 * 12-05: 55 s of an 82 s first view in the node builds). Here the build reads four per-instance vec4 slots and a colour
 * slot (`instanceColumn`, `instanceColour`: one node each, shared by every build), and each render object binds them to
 * its own mesh's lists as it is drawn (`fixInstanceSlots`: the slots' attributes looked up per object, as a geometry's
 * attributes are): the key drops the uuid and takes "instanced, with or without colours" instead.
 *
 * The scene gives a mesh new lists when they grow (`marks.ts`, `meal-traces.ts`, `herd-specks.ts`, the tongues, the
 * reef) or colours after (`setColorAt` makes them): the slots follow the mesh's current lists at each draw (the
 * matrices' interleaved views made anew, their version kept in step), and a mesh that gains or loses colours has its
 * material built again (`checkInstanceLists`, the renderer's `render`: the build differs).
 */
import {BatchNode, InstanceNode, InstancedBufferAttribute, InstancedInterleavedBuffer, InterleavedBufferAttribute, type BufferAttribute, type InstancedMesh, type Node} from "three/webgpu";
import {arkLightsKey} from "@/ark-scene/gpu/webgpu/lights";
import {Fn, drawIndex, float, instanceIndex, instancedBufferAttribute, int, ivec2, mat3, mat4, normalLocal, positionLocal, tangentLocal, textureLoad, textureSize, transformNormal, varyingProperty, vec3, type ShaderNodeObject} from "three/tsl";

type N = ShaderNodeObject<Node>;
const COLOUR = 4;

/** The slot nodes: built once against stand-in lists, bound per object (`fixInstanceSlots`). */
const standIn = new InstancedInterleavedBuffer(new Float32Array(16), 16, 1);
const standInColour = new InstancedBufferAttribute(new Float32Array(3), 3);
const slotted = <T>(node: T, slot: number): T => {
    (node as {arkSlot?: number}).arkSlot = slot;
    return node;
};
const columns = [0, 1, 2, 3].map((k) => slotted(instancedBufferAttribute(standIn as never, "vec4", 16, k * 4) as unknown as N, k));
const colour = slotted(instancedBufferAttribute(standInColour as never, "vec3") as unknown as N, COLOUR);

/** Column `k` of the drawn instance's matrix (0–2 its axes, scaled; 3 where it stands), object space. */
export const instanceColumn = (k: 0 | 1 | 2 | 3): N => columns[k];
/** The drawn instance's colour (the mesh's instanceColor). */
export const instanceColour = (): N => colour;

type Lists = {matrix: BufferAttribute; array: ArrayLike<number>; buffer: InstancedInterleavedBuffer; views: InterleavedBufferAttribute[]};
const lists = new WeakMap<object, Lists>();
/** The mesh's matrices as four per-instance vec4 views, kept on its current list and in step with its version. */
function listsOf(mesh: InstancedMesh): Lists {
    const matrix = mesh.instanceMatrix;
    let made = lists.get(mesh);
    if (!made || made.matrix !== matrix || made.array !== matrix.array) {
        const buffer = new InstancedInterleavedBuffer(matrix.array as Float32Array, 16, 1);
        buffer.setUsage(matrix.usage);
        const views = [0, 1, 2, 3].map((k) => {
            const view = new InterleavedBufferAttribute(buffer, 4, k * 4);
            // (Stepped per instance, as r170's BufferAttributeNode marks its own.)
            (view as unknown as {isInstancedBufferAttribute: boolean}).isInstancedBufferAttribute = true;
            return view;
        });
        made = {matrix, array: matrix.array, buffer, views};
        lists.set(mesh, made);
    }
    if (made.buffer.version !== matrix.version) made.buffer.version = matrix.version;
    return made;
}

InstanceNode.prototype.setup = function (this: InstanceNode & {instanceMesh: InstancedMesh}, builder) {
    const matrix = mat4(columns[0], columns[1], columns[2], columns[3]);
    positionLocal.assign(matrix.mul(positionLocal).xyz);
    if ((builder as unknown as {hasGeometryAttribute: (name: string) => boolean}).hasGeometryAttribute("normal")) normalLocal.assign(transformNormal(normalLocal, matrix));
    if (this.instanceMesh.instanceColor) varyingProperty("vec3", "vInstanceColor").assign(colour);
};
// (Nothing to keep in step on the node: the lists are the mesh's, each draw's.)
InstanceNode.prototype.update = function () {};

/**
 * A batch (BatchedMesh) the same way: r170 reads the batch's own textures (its draw order, matrices and colours) into
 * the build and keys the build on them, a build per batch (the town's ground and paving: six each, 400 ms a build).
 * Here each texture the build reads is the drawn batch's, set before each draw (as RIG-FIX's instance lists, `ports/rig/
 * instance-data.ts`); the key is "batched, with colours or not". A batch's new textures (grown) are read as they come.
 */
type Batch = {_indirectTexture: object; _matricesTexture: object; _colorsTexture: object | null};
const batchTexture = (pick: (batch: Batch) => object | null, first: Batch, at?: unknown): N =>
    (textureLoad(pick(first) as never, at as never) as unknown as N).onObjectUpdate(((frame: {object: Batch}) => pick(frame.object) ?? undefined) as never) as unknown as N;
const indirectOf = (b: Batch) => b._indirectTexture;
const matricesOf = (b: Batch) => b._matricesTexture;
const coloursOf = (b: Batch) => b._colorsTexture;
BatchNode.prototype.setup = function (this: BatchNode & {batchMesh: Batch; batchingIdNode: N | null}, builder) {
    const first = this.batchMesh;
    const b = builder as unknown as {getDrawIndex: () => unknown; hasGeometryAttribute: (name: string) => boolean};
    if (this.batchingIdNode === null) this.batchingIdNode = (b.getDrawIndex() === null ? instanceIndex : drawIndex) as unknown as N;
    // (r170's own, each texture read through `batchTexture`.)
    const getIndirectIndex = (Fn(([id]: [N]) => {
        const size = textureSize(batchTexture(indirectOf, first) as never, 0 as never) as unknown as N;
        const x = int(id).modInt(int(size));
        const y = int(id).div(int(size));
        return (batchTexture(indirectOf, first, ivec2(x, y)) as N).x;
    }) as unknown as {setLayout: (l: object) => (id: N) => N}).setLayout({name: "getIndirectIndex", type: "uint", inputs: [{name: "id", type: "int"}]});
    const indirectId = getIndirectIndex(int(this.batchingIdNode) as unknown as N);
    const size = textureSize(batchTexture(matricesOf, first) as never, 0 as never) as unknown as N;
    const j = (float(indirectId).mul(4).toInt() as unknown as N).toVar() as N;
    const x = j.modInt(size);
    const y = j.div(int(size));
    const batchingMatrix = mat4(
        batchTexture(matricesOf, first, ivec2(x, y)) as never,
        batchTexture(matricesOf, first, ivec2(x.add(1), y)) as never,
        batchTexture(matricesOf, first, ivec2(x.add(2), y)) as never,
        batchTexture(matricesOf, first, ivec2(x.add(3), y)) as never
    ) as unknown as N;
    if (first._colorsTexture !== null) {
        const getBatchingColor = (Fn(([id]: [N]) => {
            const width = (textureSize(batchTexture(coloursOf, first) as never, 0 as never) as unknown as N).x;
            const cx = id.modInt(width);
            const cy = id.div(width);
            return (batchTexture(coloursOf, first, ivec2(cx, cy)) as N).rgb;
        }) as unknown as {setLayout: (l: object) => (id: N) => N}).setLayout({name: "getBatchingColor", type: "vec3", inputs: [{name: "id", type: "int"}]});
        varyingProperty("vec3", "vBatchColor").assign(getBatchingColor(indirectId) as never);
    }
    const bm = mat3(batchingMatrix as never) as unknown as N & {[k: number]: N};
    positionLocal.assign(batchingMatrix.mul(positionLocal) as never);
    const transformedNormal = normalLocal.div(vec3(bm[0].dot(bm[0]), bm[1].dot(bm[1]), bm[2].dot(bm[2])) as never);
    normalLocal.assign(bm.mul(transformedNormal) as never);
    if (b.hasGeometryAttribute("tangent")) tangentLocal.mulAssign(bm as never);
};

type NodeAttribute = {name: string; node?: {attribute?: BufferAttribute | InterleavedBufferAttribute | null; arkSlot?: number} | null};
type RenderObjectShape = {
    object: InstancedMesh & {isInstancedMesh?: boolean};
    material: Record<string, unknown> & {id: number; isNodeMaterial?: boolean};
    geometry: {getAttribute: (name: string) => BufferAttribute | InterleavedBufferAttribute | undefined};
    attributes: Array<BufferAttribute | InterleavedBufferAttribute> | null;
    vertexBuffers: unknown[] | null;
    staticVao?: unknown;
    initialCacheKey: string | number;
    arkLists?: Lists | null;
    arkColour?: BufferAttribute | null;
    getNodeBuilderState: () => {nodeAttributes: NodeAttribute[]};
    getMaterialCacheKey: () => string | number;
    getAttributes: () => Array<BufferAttribute | InterleavedBufferAttribute>;
    getCacheKey: () => string | number;
};

/**
 * Whether a material's build is its own (shared only by the meshes drawing that material): one with nodes of its own or
 * a key of its own. The Ark keeps its looks' WebGL keys (`customProgramCacheKey`, one string for every tree, rock or
 * animal material of a kind), and a port's graph may take the building material's own values as it is built
 * (`uniform(builder.material.color)`, its options as uniforms): another material on that build drew with the first's.
 * A stock node material (its values read per draw, `materialReference`) is shared by its key alone, as three shares it,
 * and so is a port's that reads them per draw and says so (`userData.arkSharedBuild`).
 */
function ownBuild(material: Record<string, unknown> & {isNodeMaterial?: boolean; userData?: {arkSharedBuild?: boolean}}): boolean {
    // (Asked when a render object is keyed, not each frame: a port's nodes may be set after the material is made.)
    // A port whose graph reads every material's values as each is drawn (`onObjectUpdate(({material}) => ...)`,
    // `materialReference`) says so: `material.userData.arkSharedBuild = true`, its build shared by its key. Its shadow
    // build is shared too (`sharedShadowKey`): drawn with the override material, its nodes read the mesh's own.
    if (material.userData?.arkSharedBuild) return false;
    return Boolean(material.isNodeMaterial) && (Object.prototype.hasOwnProperty.call(material, "customProgramCacheKey") || Object.keys(material).some((key) => key.endsWith("Node") && material[key] != null));
}

const BATCH_KEY = {uuid: "batch"};

/**
 * PERF (first view): the shadow pass draws each mesh with r170's one override material, given the mesh material's
 * positionNode (and its depthNode, its shadowNode as the fragment), and keys it by those nodes' identity: every animal
 * material its own shadow build (110 builds, ~2.7 s of the real snapshot's first view) though their own builds are
 * shared. For a material that shares its build (`userData.arkSharedBuild`: its nodes read the drawn material per
 * draw, the shadow pass's the mesh's own, `ports/rig/drawn.ts`), the override's key is made of that material's key
 * instead, with which of its nodes it was given: the shadow builds shared as its own are.
 */
type ShadowKeyed = {
    customProgramCacheKey: () => string;
    isShadowNodeMaterial?: boolean;
    positionNode?: unknown;
    depthNode?: unknown;
    fragmentNode?: unknown;
    shadowNode?: unknown;
    userData?: {arkSharedBuild?: boolean};
};
function sharedShadowKey<T>(override: ShadowKeyed, source: unknown, run: () => T): T {
    const from = source as ShadowKeyed | null | undefined;
    if (!override.isShadowNodeMaterial || !from || Array.isArray(from) || from === override || !from.userData?.arkSharedBuild) return run();
    if (from.positionNode == null || override.positionNode !== from.positionNode) return run();
    const {positionNode, depthNode, fragmentNode} = override;
    const given = `p${from.depthNode != null && depthNode === from.depthNode ? "d" : ""}${from.shadowNode != null && fragmentNode === from.shadowNode ? "s" : ""}`;
    override.positionNode = null;
    if (given.includes("d")) override.depthNode = null;
    if (given.includes("s")) override.fragmentNode = null;
    let own: string;
    try {
        own = override.customProgramCacheKey();
    } finally {
        Object.assign(override, {positionNode, depthNode, fragmentNode});
    }
    const key = `${own}|shadow-of:${from.customProgramCacheKey()}|${given}`;
    const hadKey = Object.prototype.hasOwnProperty.call(override, "customProgramCacheKey");
    const customProgramCacheKey = override.customProgramCacheKey;
    override.customProgramCacheKey = () => key;
    try {
        return run();
    } finally {
        if (hadKey) override.customProgramCacheKey = customProgramCacheKey;
        else delete (override as Partial<ShadowKeyed>).customProgramCacheKey;
    }
}

function fixRenderObjectClass(proto: RenderObjectShape) {
    const stockKey = proto.getMaterialCacheKey;
    proto.getMaterialCacheKey = function (this: RenderObjectShape) {
        const object = this.object;
        const materialKey = () => sharedShadowKey(this.material as unknown as ShadowKeyed, (object as {material?: unknown}).material, () => stockKey.call(this));
        const own = (ownBuild(this.material) ? `|m${this.material.id}` : "") + arkLightsKey(this.material);
        if ((object as {isBatchedMesh?: boolean}).isBatchedMesh) {
            // (r170 adds the batch's own textures: stand-ins for the call, the build shared; batched, with colours or not.)
            const batch = object as unknown as Batch;
            const matrices = batch._matricesTexture, colours = batch._colorsTexture;
            batch._matricesTexture = BATCH_KEY;
            batch._colorsTexture = colours ? BATCH_KEY : null;
            try {
                return `${materialKey()}|b${colours ? "c" : ""}${own}`;
            } finally {
                batch._matricesTexture = matrices;
                batch._colorsTexture = colours;
            }
        }
        if (!object.isInstancedMesh) return `${materialKey()}${own}`;
        // (r170 adds the mesh's uuid past one instance: left out, the build shared; instanced, with colours or not, instead.)
        const count = object.count;
        object.count = 1;
        try {
            return `${materialKey()}|i${object.instanceColor ? "c" : ""}${own}`;
        } finally {
            object.count = count;
        }
    };
    proto.getAttributes = function (this: RenderObjectShape) {
        const object = this.object;
        const mine = object.isInstancedMesh ? listsOf(object) : null;
        const myColour = (object.isInstancedMesh && object.instanceColor) || null;
        if (this.attributes !== null && (this.arkLists ?? null) === mine && (this.arkColour ?? null) === myColour) return this.attributes;
        const attributes: Array<BufferAttribute | InterleavedBufferAttribute> = [];
        const buffers = new Set<unknown>();
        for (const nodeAttribute of this.getNodeBuilderState().nodeAttributes) {
            const slot = nodeAttribute.node?.arkSlot;
            const attribute =
                slot !== undefined && mine
                    ? slot === COLOUR
                        ? (myColour ?? standInColour)
                        : mine.views[slot]
                    : nodeAttribute.node && nodeAttribute.node.attribute
                      ? nodeAttribute.node.attribute
                      : this.geometry.getAttribute(nodeAttribute.name);
            if (attribute === undefined) continue;
            attributes.push(attribute);
            buffers.add((attribute as InterleavedBufferAttribute).isInterleavedBufferAttribute ? (attribute as InterleavedBufferAttribute).data : attribute);
        }
        this.attributes = attributes;
        this.vertexBuffers = Array.from(buffers);
        this.arkLists = mine;
        this.arkColour = myColour;
        // (The WebGL2 backend's vertex array was made for the old lists.)
        this.staticVao = undefined;
        return attributes;
    };
}

type RenderObjectsLike = {arkSlots?: boolean; createRenderObject: (...args: unknown[]) => RenderObjectShape};
/** Before the renderer's first frame: its render objects bind the slots per object (above). */
export function fixInstanceSlots(objects: object) {
    const proto = Object.getPrototypeOf(objects) as RenderObjectsLike;
    if (proto.arkSlots) return;
    proto.arkSlots = true;
    const create = proto.createRenderObject;
    let fixed = false;
    proto.createRenderObject = function (this: RenderObjectsLike, ...args: unknown[]) {
        const renderObject = create.apply(this, args);
        if (!fixed) {
            fixed = true;
            fixRenderObjectClass(Object.getPrototypeOf(renderObject) as RenderObjectShape);
            // (The first one was keyed before: keyed again.)
            renderObject.initialCacheKey = renderObject.getCacheKey();
        }
        return renderObject;
    };
}

type ListMesh = {instanceColor: object | null; material: {needsUpdate: boolean} | Array<{needsUpdate: boolean}>};
const built = new WeakMap<ListMesh, boolean>();
let meshes: Array<WeakRef<ListMesh>> = [];
const setup = InstanceNode.prototype.setup;
InstanceNode.prototype.setup = function (this: InstanceNode & {instanceMesh: ListMesh}, builder) {
    const mesh = this.instanceMesh;
    if (!built.has(mesh)) meshes.push(new WeakRef(mesh));
    built.set(mesh, Boolean(mesh.instanceColor));
    return setup.call(this, builder);
};

/** Before a frame: every instanced mesh that gained or lost colours since its material was built has it built again. */
export function checkInstanceLists() {
    let gone = 0;
    for (const ref of meshes) {
        const mesh = ref.deref();
        if (!mesh) {
            gone++;
            continue;
        }
        const had = built.get(mesh);
        if (had === undefined || had === Boolean(mesh.instanceColor)) continue;
        built.set(mesh, Boolean(mesh.instanceColor));
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.needsUpdate = true;
    }
    if (gone > 64) meshes = meshes.filter((ref) => ref.deref());
}
