/**
 * STRUGGLE: the darkened mark at the bite on a caught animal's coat (`ActPose.blood`, `meal-acts.ts` subdueAt), drawn
 * behind the `arkBlood` setting (`blood-setting.ts`). Small and dark (dried, not bright): a flattened blot laid on the
 * coat's uppermost side at the throat or neck (or the rump, where a dog seized it), from the body as drawn this frame
 * (its matrix and its model's measured cross-section at the bite), so it stays on it as it kicks, rolls and lies. One draw call; none drawn when off.
 */
import {type BufferGeometry, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, SphereGeometry, Vector3} from "three";
import type {BiteSpot} from "@/ark-scene/subdue";
import {BLOOD_FRESH_HEX} from "@/ark-scene/blood-setting";

const MAX = 48;

/** A model's cross-section at a bite: its centre line, top, two sides and size (model units), at `z` along it. */
type Slice = {z: number; cx: number; cy: number; top: number; left: number; right: number; wide: number; high: number};

/**
 * The cross-section where the bite is (the neck a quarter back from the front; the rump a fifth from the back), from
 * the model's vertices: taken at its back's height (its mid-back's top, measured), so a head held up over the neck's
 * base or the legs under the rump are not counted as the coat there.
 */
function measureSlice(geometry: BufferGeometry, bite: BiteSpot): Slice | null {
    const position = geometry.getAttribute("position");
    if (!position) return null;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    const len = box.max.z - box.min.z;
    const band = len * 0.03;
    const mid = (box.min.z + box.max.z) / 2;
    let back = -Infinity;
    for (let i = 0; i < position.count; i++) if (Math.abs(position.getZ(i) - mid) <= band * 2) back = Math.max(back, position.getY(i));
    if (!Number.isFinite(back)) return null;
    const z = bite === "rump" ? box.min.z + len * 0.2 : box.max.z - len * 0.26;
    const y0 = back - len * 0.07;
    const cap = back + len * 0.05;
    let top = -Infinity;
    let minX = Infinity;
    let maxX = -Infinity;
    let n = 0;
    for (let i = 0; i < position.count; i++) {
        if (Math.abs(position.getZ(i) - z) > band) continue;
        const y = position.getY(i);
        if (y <= cap && y > top) top = y;
        if (Math.abs(y - y0) > len * 0.05) continue;
        const x = position.getX(i);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        n++;
    }
    if (n < 3 || !Number.isFinite(top)) return null;
    const wide = maxX - minX;
    return {z, cx: (minX + maxX) / 2, cy: y0, top, left: minX, right: maxX, wide, high: Math.max(top - y0, wide * 0.5) * 2};
}

/** Dark, dried red; a fresh mark starts at `BLOOD_FRESH_HEX` and darkens to these (`bloodFresh`). */
const TINTS = [0x5e0d0a, 0x4f0b09, 0x661410];
const FRESH = new Color(BLOOD_FRESH_HEX);

export class BloodMarks {
    readonly mesh: InstancedMesh;
    private n = 0;
    private readonly local = new Vector3();
    private readonly world = new Vector3();
    private readonly q = new Quaternion();
    private readonly s = new Vector3();
    private readonly m = new Matrix4();
    private readonly color = new Color();

    constructor() {
        const blot = new SphereGeometry(1, 12, 8);
        this.mesh = new InstancedMesh(blot, new MeshLambertMaterial({color: 0xffffff}), MAX);
        this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        this.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
        this.mesh.frustumCulled = false;
        this.mesh.count = 0;
        this.mesh.visible = false;
    }

    begin(): void {
        this.n = 0;
    }

    /** Each model's cross-section at the bite (model units), measured once from its vertices. */
    private readonly slices = new WeakMap<BufferGeometry, Map<BiteSpot, Slice | null>>();

    private sliceOf(geometry: BufferGeometry, bite: BiteSpot): Slice | null {
        let byBite = this.slices.get(geometry);
        if (!byBite) this.slices.set(geometry, (byBite = new Map()));
        if (byBite.has(bite)) return byBite.get(bite)!;
        const found = measureSlice(geometry, bite);
        byBite.set(bite, found);
        return found;
    }

    /**
     * One mark on a body drawn with `matrix` (model units to the world, scale `s` in it), its model's `geometry` (+z
     * ahead): on the coat at the bite (the neck's or the rump's cross-section, measured from the model), on whichever
     * side faces up now (its top standing, its flank lying), sized by that cross-section and how far come (`amount`).
     */
    add(matrix: Matrix4, geometry: BufferGeometry, s: number, blood: {amount: number; bite: BiteSpot; /** 1 fresh … 0 dried (`bloodFresh`); absent: dried. */ fresh?: number}, seed: number): void {
        if (this.n >= MAX || blood.bite === "none" || blood.amount <= 0.01) return;
        const slice = this.sliceOf(geometry, blood.bite);
        if (!slice) return;
        // The three candidates on the coat (its top and its two sides), in the world; the highest is the one facing up.
        let best = -Infinity;
        for (const [x, y] of [[slice.cx, slice.top], [slice.left, slice.cy], [slice.right, slice.cy]]) {
            this.local.set(x, y, slice.z).applyMatrix4(matrix);
            if (this.local.y > best) {
                best = this.local.y;
                this.world.copy(this.local);
            }
        }
        // (SEE-IT, coordinator 70: "no red ball on small prey": by the cross-section alone a cottontail's neck slice took
        // in its head, and the blot was a red ball half its head's size. Scaled to the body: at most 5% of its length, and
        // less on a small one (half that under half a metre), so a rabbit's is a fleck and a deer's a patch, not a hole.)
        const length = geometry.boundingBox ? (geometry.boundingBox.max.z - geometry.boundingBox.min.z) * s : Infinity;
        // (The owner, 12-05: "no blood" on a buzzard's rabbit at a normal distance: up to 9% of its length now, a rabbit's
        // a patch of about 7 cm, still flat on the coat, never a ball.)
        const cap = length * 0.09;
        const r = Math.min(Math.min(slice.wide, slice.high) * s * 0.42, cap) * (0.45 + 0.55 * Math.min(blood.amount, 1));
        this.q.setFromAxisAngle(new Vector3(0, 1, 0), (seed % 628) / 100);
        this.s.set(r * 1.2, r * 0.25, r);
        this.m.compose(this.world, this.q, this.s);
        this.mesh.setMatrixAt(this.n, this.m);
        this.mesh.setColorAt(this.n, this.color.setHex(TINTS[seed % TINTS.length]).lerp(FRESH, Math.min(Math.max(blood.fresh ?? 0, 0), 1)));
        this.n++;
    }

    end(): void {
        this.mesh.count = this.n;
        this.mesh.visible = this.n > 0;
        if (this.n) {
            this.mesh.instanceMatrix.needsUpdate = true;
            if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
        }
    }

    dispose(): void {
        this.mesh.geometry.dispose();
        (this.mesh.material as MeshLambertMaterial).dispose();
    }
}
