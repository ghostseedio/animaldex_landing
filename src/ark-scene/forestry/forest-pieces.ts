/**
 * What logging leaves on the ground at a moment, as placed: the stumps (a buttressed emergent's with its fins), the felled
 * logs, their limbs and wilting leaves, the sawdust and the stacked pile (p5 humans; AnimalDex decision 379). One pure
 * function of the stands in play, their trees, the shared Ark day and the ground, read by the renderer
 * (`forest-render.ts`, `forest-logs.ts`: each instance's matrix) and by the walkers' terrain (`ark-control/forest.ts`:
 * the same matrices on the same shapes, lane SURFACES, the owner 2026-12-04: "forest stumps, buttress stumps and branches
 * on the ground: solid as drawn"), so what is drawn is what is stood on and walked round.
 *
 * Its lists are reused from call to call (`ForestPieces`): no allocation per frame once grown.
 */

import {Color, Matrix4, Quaternion, Vector3, type InstancedMesh} from "three";
import {uploadDrawn} from "@/ark-scene/streaming/bounds";
import {cutDay, forestUnit, HAUL_DAYS, inStand, PLANT_FROM, plantDay, type Logging} from "@/ark-scene/positions/forestry";
import {fallHeading, FALL_DAYS, treeFate} from "@/ark-scene/forestry/forest-state";

/** A stand's tree: its foot, how far its foot spreads (`radius`, buttresses and all), its trunk's radius above them and its height (m). */
export type StandTree = {x: number; y: number; z: number; radius: number; trunk: number; height: number; /** A buttressed emergent (its stump keeps its fins). */ buttress?: boolean};

/** The ground's height under a point (the scene's own ground: `standGround`). */
export type GroundAt = (x: number, z: number) => number;

/** Stumps drawn at most (the stands in play hold a few dozen trees between them). */
export const MAX_STUMPS = 160;
/** A stump's height (m). */
export const STUMP_H = 0.42;
/** A buttressed stump's fins (in trunk radii) and its height (m): cut above the buttresses, as loggers cut them. */
export const FINS = 5;
export const FIN_REACH = 5;
export const BUTTRESS_STUMP_H = 1.3;

export const MAX_LOGS = 120;
export const MAX_LIMBS = 600;
export const MAX_LEAVES = 1400;
export const MAX_DUST = 160;
export const MAX_PILE = 60;
/** The pile's rows, bottom up (pieces per row). */
const PILE_ROWS = [7, 6, 5, 4, 3, 2, 1];
/** A bucked length in the pile (m) and its radius. */
const PIECE_LEN = 2.6;
const PIECE_R = 0.26;
/** Pieces each hauled tree adds to the pile. */
const PIECES_PER_TREE = 3;
/** The log's top end radius as a share of its butt's. */
export const TAPER = 0.72;

/** A share of the tree's height that is clear trunk below its crown: the log's length. */
export function logLength(height: number): number {
    return Math.max(height * 0.58, 1.5);
}

/** One kind's placed pieces: the first `n` of `m`. */
export class PieceList {
    n = 0;
    readonly m: Matrix4[] = [];
    constructor(readonly max: number) {}
    /** The next piece's matrix (null: the list is full). */
    next(): Matrix4 | null {
        if (this.n >= this.max) return null;
        if (this.m.length <= this.n) this.m.push(new Matrix4());
        return this.m[this.n++];
    }
}

/** Copy a list's placed pieces into an instanced mesh (and show it only when it has any). */
export function fillInstances(mesh: InstancedMesh, list: PieceList): void {
    for (let i = 0; i < list.n; i++) mesh.setMatrixAt(i, list.m[i]);
    mesh.count = list.n;
    mesh.visible = list.n > 0;
    // (Lane perf-ark-frame: the pieces placed, [0, n), not the list's whole cap: 1,400 slash clumps' matrices a frame.)
    uploadDrawn(mesh.instanceMatrix, list.n);
}

/** Every piece logging leaves, by kind (each list's own cap, as the renderer's instances). */
export class ForestPieces {
    readonly stumps = new PieceList(MAX_STUMPS);
    readonly buttresses = new PieceList(MAX_STUMPS);
    readonly logs = new PieceList(MAX_LOGS);
    readonly limbs = new PieceList(MAX_LIMBS);
    readonly leaves = new PieceList(MAX_LEAVES);
    /** Each leaf clump's colour (by its index in `leaves`). */
    readonly leafColours: Color[] = [];
    readonly dust = new PieceList(MAX_DUST);
    readonly pile = new PieceList(MAX_PILE);
}

const position = new Vector3();
const scale = new Vector3();
const turn = new Quaternion();
const q2 = new Quaternion();
const p = new Vector3();
const xAxis = new Vector3(1, 0, 0);
const yAxis = new Vector3(0, 1, 0);
const zAxis = new Vector3(0, 0, 1);
const leafFresh = new Color("#46632a");
const leafDry = new Color("#7d6a3c");

/** The stand in play a tree is in (the last of them that holds it), or null. */
function standOf(loggings: readonly Logging[], t: {x: number; z: number}): Logging | null {
    let g: Logging | null = null;
    for (const l of loggings) if (inStand(l, t.x, t.z)) g = l;
    return g;
}

/**
 * Everything logging leaves on the ground at `day`, into `out` (its lists emptied first): the stands in play
 * (`loggingsAround`), the trees the renderer felled in them (`ForestTrees.allTrees`), the ground under them.
 */
export function forestPieces(loggings: readonly Logging[], trees: readonly StandTree[], day: number, ground: GroundAt, out = new ForestPieces()): ForestPieces {
    for (const list of [out.stumps, out.buttresses, out.logs, out.limbs, out.leaves, out.dust, out.pile]) list.n = 0;
    // The stumps: every tree past its cut whose sapling has not yet grown.
    for (const t of trees) {
        if (out.stumps.n >= MAX_STUMPS || out.buttresses.n >= MAX_STUMPS) break;
        const g = standOf(loggings, t);
        if (!g) continue;
        const fate = treeFate(g, t.x, t.z, day);
        const stump = fate.state === "log" || fate.state === "stump" || (fate.state === "falling" && fate.fall > 0.02);
        if (!stump) continue;
        if (t.buttress) {
            // Fins turned so the feller's side (away from the fall) is a gap between two of them.
            const away = fallHeading(g, t.x, t.z) + Math.PI;
            turn.setFromAxisAngle(yAxis, Math.PI / FINS - away);
            out.buttresses.next()!.compose(position.set(t.x, ground(t.x, t.z) - 0.05, t.z), turn, scale.set(t.trunk, BUTTRESS_STUMP_H, t.trunk));
            continue;
        }
        const r = Math.min(Math.max(t.radius, 0.15), 2.2);
        turn.setFromAxisAngle(yAxis, (t.x * 7.1 + t.z * 3.3) % (Math.PI * 2));
        out.stumps.next()!.compose(position.set(t.x, ground(t.x, t.z) - 0.05, t.z), turn, scale.set(r, STUMP_H * (r > 1 ? 1.8 : 1), r));
    }
    for (const t of trees) {
        const g = standOf(loggings, t);
        if (!g) continue;
        const cut = cutDay(g, t.x, t.z);
        if (day < cut) continue;
        const planted = plantDay(g, t.x, t.z);
        if (day >= planted) continue;
        const gy = ground(t.x, t.z);
        const unit = (k: string) => forestUnit(`${k}#${g.k}#${Math.round(t.x * 10)}#${Math.round(t.z * 10)}`);
        // Sawdust round the fresh stump (on the feller's side), until the planters grub it out.
        const dust = out.dust.next();
        if (dust) {
            const away = fallHeading(g, t.x, t.z) + Math.PI;
            const r = t.trunk * 1.5 + 0.25;
            turn.setFromAxisAngle(yAxis, unit("dust") * Math.PI * 2);
            dust.compose(p.set(t.x + Math.cos(away) * t.trunk * 0.8, gy + 0.01, t.z + Math.sin(away) * t.trunk * 0.8), turn, scale.set(r, 1, r * 0.8));
        }
        if (day < cut + FALL_DAYS) continue;
        const dir = fallHeading(g, t.x, t.z);
        const cx = Math.cos(dir), cz = Math.sin(dir);
        const length = logLength(t.height);
        const r = Math.min(t.trunk, 1.1);
        // (Cut above a buttressed tree's fins, its trunk falls clear of them.)
        const butt = t.buttress ? t.radius * 0.75 : t.trunk + 0.3;
        const x0 = t.x + cx * butt, z0 = t.z + cz * butt;
        const x1 = x0 + cx * length, z1 = z0 + cz * length;
        const y0 = ground(x0, z0) + r, y1 = ground(x1, z1) + r * TAPER;
        // The log (until hauled): along its fall, lying on the ground's slope.
        if (day < cut + HAUL_DAYS) {
            const log = out.logs.next();
            if (log) {
                turn.setFromAxisAngle(yAxis, -dir);
                turn.multiply(q2.setFromAxisAngle(zAxis, Math.atan2(y1 - y0, length)));
                turn.multiply(q2.setFromAxisAngle(xAxis, unit("roll") * Math.PI * 2));
                log.compose(p.set(x0, y0 - r * 0.12, z0), turn, scale.set(length, r, r));
            }
        }
        // The crown's limbs, cut off where the trunk forks, splayed at its top end, and its leaves, wilting.
        const n = t.height >= 20 ? 6 : 4;
        for (let i = 0; i < n; i++) {
            const limb = out.limbs.next();
            if (!limb) break;
            const along = length * (0.85 + 0.25 * unit(`la${i}`));
            const side = (unit(`ls${i}`) - 0.5) * 2.4;
            const heading = dir + side;
            const bx = t.x + cx * (butt + along) + Math.cos(dir + Math.PI / 2) * side * r * 1.5;
            const bz = t.z + cz * (butt + along) + Math.sin(dir + Math.PI / 2) * side * r * 1.5;
            const len = t.height * (0.14 + 0.12 * unit(`ll${i}`));
            const lr = Math.max(r * (0.22 + 0.14 * unit(`lr${i}`)), 0.04);
            turn.setFromAxisAngle(yAxis, -heading);
            turn.multiply(q2.setFromAxisAngle(zAxis, 0.01 + 0.05 * unit(`lp${i}`)));
            limb.compose(p.set(bx, ground(bx, bz) + lr * 0.8, bz), turn, scale.set(len, lr, lr));
            // Its leaves: small ragged clumps along the limb's outer half, low on the ground.
            for (let c = 0; c < 5; c++) {
                const k = out.leaves.n;
                const leaf = out.leaves.next();
                if (!leaf) break;
                const along2 = 0.35 + 0.16 * c + 0.08 * unit(`lk${i}${c}`);
                const lx = bx + Math.cos(heading) * len * along2, lz = bz + Math.sin(heading) * len * along2;
                const size = Math.min(0.28 + t.height * 0.011, 0.75) * (0.65 + 0.5 * unit(`lz${i}${c}`));
                turn.setFromAxisAngle(yAxis, unit(`lq${i}${c}`) * 6.28);
                leaf.compose(p.set(lx, ground(lx, lz) + size * 0.3, lz), turn, scale.set(size * 1.3, size * 0.55, size));
                // (Green when fresh, brown over the days to planting.)
                if (out.leafColours.length <= k) out.leafColours.push(new Color());
                out.leafColours[k].copy(leafFresh).lerp(leafDry, Math.min((day - cut) / 3, 1)).multiplyScalar(0.8 + 0.35 * unit(`lc${i}${c}`));
            }
        }
    }
    // The pile at the stand's edge: the hauled trees' logs bucked into lengths, stacked, until planting begins.
    for (const g of loggings) {
        if (day < g.start || day >= g.start + PLANT_FROM) continue;
        let hauled = 0;
        for (const t of trees) if (inStand(g, t.x, t.z) && day >= cutDay(g, t.x, t.z) + HAUL_DAYS) hauled++;
        const want = Math.min(hauled * PIECES_PER_TREE, PILE_ROWS.reduce((a, b) => a + b, 0));
        if (!want) continue;
        const outR = Math.max(g.stand.r - 3, 2);
        const px = g.stand.x + Math.cos(g.bearing) * outR, pz = g.stand.z + Math.sin(g.bearing) * outR;
        const py = ground(px, pz);
        // The pieces lie across the way in (along the stand's edge), the rows stepping up, each row's logs in the hollows below.
        const tx = -Math.sin(g.bearing), tz = Math.cos(g.bearing);
        const rx = Math.cos(g.bearing), rz = Math.sin(g.bearing);
        let placed = 0;
        for (let row = 0; row < PILE_ROWS.length && placed < want; row++) {
            const count = PILE_ROWS[row];
            for (let i = 0; i < count && placed < want; i++) {
                const piece = out.pile.next();
                if (!piece) break;
                const off = (i - (count - 1) / 2) * PIECE_R * 2.02;
                const jitter = (forestUnit(`pile#${g.k}#${row}#${i}`) - 0.5) * 0.3;
                const x = px + rx * off - tx * (PIECE_LEN / 2 + jitter);
                const z = pz + rz * off - tz * (PIECE_LEN / 2 + jitter);
                turn.setFromUnitVectors(xAxis, p.set(tx, 0, tz));
                turn.multiply(q2.setFromAxisAngle(xAxis, forestUnit(`pr#${g.k}#${row}#${i}`) * 6.28));
                const r = PIECE_R * (0.85 + 0.3 * forestUnit(`ps#${g.k}#${row}#${i}`));
                piece.compose(p.set(x, py + PIECE_R + row * PIECE_R * 1.73, z), turn, scale.set(PIECE_LEN, r, r));
                placed++;
            }
        }
    }
    return out;
}
