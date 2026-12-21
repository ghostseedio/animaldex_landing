/**
 * Far switches (ARK-SLOW 12-21, GPU pass; the owner approved "the town drawn in less detail from across the strait, the
 * zoo-house interiors hidden from far away"). A node that three updates as it projects the scene (it says it is an LOD,
 * so `WebGLRenderer` calls `update(camera)` on it before it visits the node's later siblings and its children), and
 * there decides, by the camera's distance to a box, whether a far state holds: past `hide` m it turns far, nearer than
 * `show` m it turns near again (hysteresis, so a camera resting at the edge never flickers). On a change it calls
 * `apply(far)`; nothing else is touched in between, so whatever else shows or hides those objects keeps its say.
 *
 * Put it before the objects it switches (the first child of their parent): its update runs first in the same frame,
 * the shadow pass after it sees the same choice.
 */

import {Box3, Object3D, Vector3, type Camera} from "three";

const eye = new Vector3();
const box = new Box3();

export class FarSwitch extends Object3D {
    /** (three's projection calls `update(camera)` on an LOD that updates itself.) */
    readonly isLOD = true;
    autoUpdate = true;
    far = false;

    /** `local`: the box in the parent's own frame. */
    constructor(private readonly local: Box3, private readonly hide: number, private readonly show: number, private readonly apply: (far: boolean) => void, name = "far-switch") {
        super();
        this.name = name;
        this.matrixAutoUpdate = false;
    }

    /** The camera's distance to the box (m), in the world. */
    distanceTo(camera: Camera): number {
        camera.getWorldPosition(eye);
        box.copy(this.local);
        if (this.parent) box.applyMatrix4(this.parent.matrixWorld);
        return box.distanceToPoint(eye);
    }

    update(camera: Camera): void {
        const d = this.distanceTo(camera);
        const next = this.far ? d >= this.show : d > this.hide;
        if (next === this.far) return;
        this.far = next;
        this.apply(next);
    }

    /** (three asks an LOD for its levels in a few places; this has none.) */
    get levels(): never[] {
        return [];
    }
}

/** The box round some objects' geometry, in their common parent's frame (each object's own matrix applied). */
export function boxOf(objects: readonly Object3D[]): Box3 {
    const out = new Box3();
    const part = new Box3();
    for (const object of objects) {
        object.updateMatrix();
        object.traverse((o) => {
            const geometry = (o as {geometry?: {boundingBox: Box3 | null; computeBoundingBox: () => void}}).geometry;
            if (!geometry) return;
            if (!geometry.boundingBox) geometry.computeBoundingBox();
            part.copy(geometry.boundingBox!);
            // (A child of the object: its own matrix too; the object's from the parent's frame.)
            if (o !== object) part.applyMatrix4(o.matrix);
            part.applyMatrix4(object.matrix);
            out.union(part);
        });
    }
    return out;
}
