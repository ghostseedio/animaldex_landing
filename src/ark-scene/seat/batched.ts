/**
 * A batched mesh read as what it draws (lane CONTACT, 2026-12-01). three's `BatchedMesh` draws many geometries in one
 * call, each instance one of them with its own matrix. The zoo's rockwork and the zoo houses' boulders are drawn so
 * (`islands/town/render/rock-instances.ts`: a few unit rock shapes, each boulder an instance scaled and turned where it
 * stands). Read as one plain mesh, its arrays are the unit shapes at the batch's origin: the seat pass, its audit probe
 * and the census scan saw none of the boulders where they are drawn (a rhino on the safari's rock pile with nothing under
 * it, the pile's collider "with nothing drawn").
 *
 * A batch whose instances all stand where their geometry was built (the town's chunk batches, `render/batches.ts`: one
 * instance per chunk, its matrix the identity) is still read as one mesh, as before (its ground-sheet mask is the whole
 * batch's). Any other is read as slices: per geometry, the instances drawing it now (active and shown), each with its
 * matrix, over a view of the batch's arrays limited to that geometry's range and bounds.
 */

import {Box3, BufferGeometry, Matrix4, type BatchedMesh} from "three";

type InstanceInfo = {active: boolean; visible: boolean; geometryIndex: number};
type GeometryInfo = {active: boolean; vertexStart: number; vertexCount: number; indexStart: number; indexCount: number};
type Batch = {geometry: BufferGeometry; name: string; _instanceInfo: InstanceInfo[]; _geometryInfo: GeometryInfo[]; _matricesTexture: {version: number; image: {data: Float32Array}}};

/** The instances of one geometry of a batch drawn now: read as an instanced mesh's (`count`, `getMatrixAt`, a version that goes up when they change). */
export class BatchSlice {
    readonly isBatchSlice = true;
    ids: number[] = [];
    readonly instanceMatrix = {version: 0};
    constructor(readonly mesh: BatchedMesh, readonly geometryId: number, readonly geometry: BufferGeometry) {}
    get count(): number {
        return this.ids.length;
    }
    getMatrixAt(i: number, matrix: Matrix4): Matrix4 {
        return this.mesh.getMatrixAt(this.ids[i], matrix);
    }
}

type Held = {slices: BatchSlice[]; geometries: number; matrices: number; placed: boolean; stamp: number; sig: number};
const held = new WeakMap<BatchedMesh, Held>();

export function isBatched(object: unknown): object is BatchedMesh {
    return Boolean((object as {isBatchedMesh?: boolean})?.isBatchedMesh);
}

/** A view of a batch's arrays drawing only one of its geometries (its range, its bounds). */
function viewOf(mesh: Batch, id: number): BufferGeometry {
    const info = mesh._geometryInfo[id];
    const view = new BufferGeometry();
    view.setAttribute("position", mesh.geometry.getAttribute("position"));
    const index = mesh.geometry.getIndex();
    if (index && info.indexStart >= 0) {
        view.setIndex(index);
        view.setDrawRange(info.indexStart, info.indexCount);
    } else view.setDrawRange(info.vertexStart, info.vertexCount);
    view.boundingBox = (mesh as unknown as BatchedMesh).getBoundingBoxAt(id, new Box3());
    view.name = `${mesh.name}#${id}`;
    return view;
}

/**
 * The batch's slices as drawn now (null: read it as one mesh). `stamp`: the caller's frame; the instances are read once
 * per stamp (a stamp that changes every call reads them every call).
 */
export function batchSlices(object: BatchedMesh, stamp: number): BatchSlice[] | null {
    const mesh = object as unknown as Batch;
    const infos = mesh._instanceInfo;
    const geometries = mesh._geometryInfo;
    if (!Array.isArray(infos) || !Array.isArray(geometries) || !mesh._matricesTexture) return null;
    let h = held.get(object);
    if (h && h.stamp === stamp) return h.placed ? h.slices : null;
    if (!h || h.geometries !== geometries.length) {
        h = {slices: [], geometries: geometries.length, matrices: -1, placed: false, stamp, sig: NaN};
        held.set(object, h);
    }
    h.stamp = stamp;
    const matrices = mesh._matricesTexture.version;
    if (matrices !== h.matrices) {
        h.matrices = matrices;
        // (Placed: some instance stands anywhere but where its geometry was built.)
        const data = mesh._matricesTexture.image.data;
        let placed = false;
        for (let i = 0; i < infos.length && !placed; i++) {
            if (!infos[i]?.active) continue;
            const o = i * 16;
            for (let k = 0; k < 16; k++) {
                if (Math.abs(data[o + k] - (k % 5 === 0 ? 1 : 0)) > 1e-6) {
                    placed = true;
                    break;
                }
            }
        }
        h.placed = placed;
    }
    if (!h.placed) return null;
    if (!h.slices.length) for (let g = 0; g < geometries.length; g++) if (geometries[g]?.active) h.slices.push(new BatchSlice(object, g, viewOf(mesh, g)));
    // Who draws what now: a boulder hidden with its chunk is no surface.
    const byGeometry = new Map<number, BatchSlice>();
    for (const slice of h.slices) {
        byGeometry.set(slice.geometryId, slice);
        slice.ids.length = 0;
    }
    let sig = matrices;
    for (let i = 0; i < infos.length; i++) {
        const info = infos[i];
        if (!info?.active || !info.visible) continue;
        byGeometry.get(info.geometryIndex)?.ids.push(i);
        sig = (sig * 31 + i + 1) | 0;
    }
    if (sig !== h.sig) {
        h.sig = sig;
        for (const slice of h.slices) slice.instanceMatrix.version++;
    }
    return h.slices;
}
