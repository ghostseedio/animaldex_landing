/**
 * CALLS → WebGPU: what the lane's ports share.
 * - `standIn`: a ShaderMaterial look's node stand-in. The node renderer leaves ShaderMaterials out (`core.ts`); the port
 *   hands back a node material with the same blending (`keepFrameAlpha`'s separate alpha factors too), sides, depth,
 *   polygon offset (`polygon-offset.ts` draws it) and fog flag, and the very `uniforms` object, so the scene's code goes
 *   on writing `material.uniforms.x.value` and the port's nodes read those `{value}`s live (`ref`).
 * - `instanceOrigin`: an instance's place (its matrix's last column) for a look sized on screen by its depth. Read from
 *   the mesh's own list as built: a list grown is a new attribute, the material built again (`instance-lists.ts`).
 * - `quadsFor`: a point cloud as instanced quads over the very arrays the CPU writes (WebGPU points are one pixel
 *   wide), as LOOK's `points.ts`.
 */
import {Fn, cameraProjectionMatrix, attribute, instancedBufferAttribute, reference, screenSize, vec4} from "three/tsl";
import {
    BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, InstancedInterleavedBuffer, Mesh, MeshBasicNodeMaterial, type InstancedMesh, type Node,
    type Object3D, type Points, type ShaderMaterial, type ShaderNodeObject
} from "three/webgpu";

export type N = ShaderNodeObject<Node>;
export type Uniforms = Record<string, {value: unknown}>;
export type CallsStandIn = MeshBasicNodeMaterial & {uniforms: Uniforms};

/** A `{value}` uniform of the source material, read live. */
export const ref = (u: Uniforms, name: string, type: string) => reference("value", type, u[name]) as unknown as N;

export function standIn(source: ShaderMaterial): CallsStandIn {
    const m = new MeshBasicNodeMaterial() as CallsStandIn;
    m.name = source.name;
    m.side = source.side;
    m.transparent = source.transparent;
    m.depthWrite = source.depthWrite;
    m.depthTest = source.depthTest;
    m.depthFunc = source.depthFunc;
    m.blending = source.blending;
    m.blendEquation = source.blendEquation;
    m.blendSrc = source.blendSrc;
    m.blendDst = source.blendDst;
    m.blendEquationAlpha = source.blendEquationAlpha;
    m.blendSrcAlpha = source.blendSrcAlpha;
    m.blendDstAlpha = source.blendDstAlpha;
    m.premultipliedAlpha = source.premultipliedAlpha;
    m.polygonOffset = source.polygonOffset;
    m.polygonOffsetFactor = source.polygonOffsetFactor;
    m.polygonOffsetUnits = source.polygonOffsetUnits;
    m.colorWrite = source.colorWrite;
    m.toneMapped = source.toneMapped;
    // (A ShaderMaterial is unfogged unless it says so; a node material is fogged by default.)
    m.fog = source.fog === true;
    m.visible = source.visible;
    m.uniforms = source.uniforms as Uniforms;
    return m;
}

const origins = new WeakMap<object, InstancedInterleavedBuffer>();

/** The drawn instance's place (object space), from the mesh's list as the material is built. */
export const instanceOrigin = Fn((builder: {object: Object3D}) => {
    const mesh = builder.object as InstancedMesh;
    if (!mesh?.isInstancedMesh) return vec4(0, 0, 0, 1);
    const list = mesh.instanceMatrix;
    let buffer = origins.get(list);
    if (!buffer) {
        buffer = new InstancedInterleavedBuffer(list.array as Float32Array, 16, 1);
        origins.set(list, buffer);
    }
    const value = instancedBufferAttribute(buffer, "vec4", 16, 12);
    // (Sent again when the instances move: the list's version, as three's own InstanceNode.)
    value.onObjectUpdate((frame: {object: Object3D | null}) => {
        const m = frame.object as InstancedMesh | null;
        const b = m && origins.get(m.instanceMatrix);
        if (m && b && b.version !== m.instanceMatrix.version) b.version = m.instanceMatrix.version;
    });
    return value;
}) as unknown as () => N;

/**
 * A quad mesh standing in for `points`: the corners in `position`, the point's place in `aCentre`, each of `perPoint`
 * under its own name, all per instance over the Points' arrays; the drawn count is the Points' draw range.
 */
export function quadsFor(points: Points, perPoint: string[]): Mesh {
    const source = points.geometry;
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    const pairs: Array<[BufferAttribute, InstancedBufferAttribute]> = [];
    for (const [from, to] of [["position", "aCentre"], ...perPoint.map((n) => [n, n])] as Array<[string, string]>) {
        const a = source.getAttribute(from) as BufferAttribute;
        const instanced = new InstancedBufferAttribute(a.array, a.itemSize);
        instanced.setUsage(a.usage);
        geometry.setAttribute(to, instanced);
        pairs.push([a, instanced]);
    }
    const material = points.material as ShaderMaterial;
    const mesh = new Mesh(geometry, standIn(material));
    mesh.name = points.name;
    mesh.renderOrder = points.renderOrder;
    mesh.frustumCulled = false;
    mesh.raycast = () => undefined;
    // (The scene shows and hides its Points (a puff alive or not): the quads follow it.)
    Object.defineProperty(mesh, "visible", {configurable: true, get: () => points.visible, set: () => undefined});
    // (The CPU marks the Points' attributes; the quads' copies follow. Drawn: the Points' draw range.)
    mesh.onBeforeRender = () => {
        for (const [a, instanced] of pairs) if (instanced.version !== a.version) instanced.version = a.version;
        geometry.instanceCount = Math.min(source.drawRange.count, (source.getAttribute("position") as BufferAttribute).count);
    };
    return mesh;
}

/** The clip position of a quad's corner round a view-space centre, `sizePx` drawing-buffer pixels across. */
export const quadCorner = (view: N, sizePx: N): N => {
    const clip = cameraProjectionMatrix.mul(view);
    const corner = attribute("position", "vec3").xy;
    return vec4(clip.xy.add(corner.mul(sizePx).div(screenSize).mul(clip.w)), clip.zw) as unknown as N;
};
