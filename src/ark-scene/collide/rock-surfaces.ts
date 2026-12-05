/**
 * The drawn rocks for the walkers' terrain (lane SURFACES, the owner 2026-12-03: "rocks need better collision ... it
 * should be able to stick to all its sides and roundedness"): every solid drawn rock (`map/rocks.ts` drawnRocks, its id
 * `colliders.ts` drawnRockIds) as the shape it is drawn with and the matrix it is drawn with, for
 * `ark-control/rock-surfaces.ts`:
 * - a decor rock: its asset's near level of detail (`rock-meshes.json`, the GLB's own numbers, `scripts/ark-rock-meshes.mts`)
 *   or one made in code (`rock-shapes.ts` cachedRock, worn, its finest detail, as `asset-rocks.ts` loads it), set by
 *   `asset-rocks.ts` drawnDecorRock and placementMatrix (set down on a steep slope, a made one reached down);
 * - a mountain piece: its made shape as drawn, by `props/areas.ts` mountainPieceMatrix.
 * One the renderer leaves undrawn (behind the falls' sheet) keeps its colliders' flat top. The fallen logs too
 * (`drawnLogPlaces`), the jungle's buttress fins (`drawnButtressPlaces`), and the desert's buttes and hoodoos and the sea
 * stacks (`drawnColumnPlaces`), and the rest of WORLD-ART's landforms (`drawnLandformPlaces`).
 */

import {rockMeshes, rockMeshesReady} from "@/ark-scene/collide/rock-meshes-data";
import {Matrix4, Quaternion, Vector3} from "three";
import {BUTTRESS_FINS, buttressGeometry, jungleFeet} from "@/ark-scene/islands/wild/art/canopy-kit";
import {COLUMN_KINDS, columnGeometry, columnTalus, columnVariantOf, landformPieces} from "@/ark-scene/islands/wild/art/landforms";
import {talusGeometry, talusMatrix} from "@/ark-scene/islands/wild/art/sandstone";
import {DRAWN_LANDFORMS, landformMeshKey} from "@/ark-scene/islands/wild/art/landform-meshes";
import type {RockPlace, RockShape} from "@/ark-control/rock-surfaces";
import {RockSurfaces} from "@/ark-control/rock-surfaces";
import {drawnRockIds} from "@/ark-scene/collide/colliders";
import {worldDecor} from "@/ark-scene/decor";
import {floorPlacements} from "@/ark-scene/floor-assets";
import {behindSheet} from "@/ark-scene/islands/wild/falls";
import {drawnDecorRock, generatedShape, mountainPieceMatrix, placementMatrix, rockAssetFor} from "@/ark-scene/rock-assets";
import {allMountainRocks, SOLID_ACROSS} from "@/ark-scene/rock-layout";
import {cachedRock, ROCK_DETAIL, type RockStyle} from "@/ark-scene/rock-shapes";
import {moundMesh, type MoundKind} from "@/ark-scene/mound-shapes";
import {savannaMounds} from "@/ark-scene/mounds";
import {moundMatrix} from "@/ark-scene/props/mound-batch";
import {arkWildWorld} from "@/ark-scene/world";


const decode = (text: string): Uint8Array => (typeof Buffer !== "undefined" ? Uint8Array.from(Buffer.from(text, "base64")) : Uint8Array.from(atob(text), (c) => c.charCodeAt(0)));

/** A shape by its key: `asset:<id>` (its GLB's near detail) or `made:<style>:<variant>:<detail>` (worn, as drawn). */
export function drawnRockShape(name: string): RockShape | null {
    if (name === FINS) {
        // (Drawn without an index: each triangle its own three corners. Capped: solid between a fin's two sides.)
        const p = buttressGeometry(BUTTRESS_FINS, true).getAttribute("position").array as Float32Array;
        const index = new Uint16Array(p.length / 3);
        for (let i = 0; i < index.length; i++) index[i] = i;
        return {positions: Float32Array.from(p), index};
    }
    if (name.startsWith(TALUS)) {
        // (`talus:<variant>`: a fallen block under a butte or a hoodoo, `sandstone.ts` talusGeometry.)
        const g = talusGeometry(Number(name.slice(TALUS.length)));
        const out = {positions: Float32Array.from(g.getAttribute("position").array as Float32Array), index: Uint16Array.from(g.getIndex()!.array)};
        g.dispose();
        return out;
    }
    if (name.startsWith(COLUMN)) {
        // (`column:<kind>:<variant>`: a butte, a hoodoo or a sea stack as `landforms.ts` builds it.)
        const [kind, variant] = name.slice(COLUMN.length).split(":");
        const g = columnGeometry(kind as ColumnKind, Number(variant));
        const p = g.getAttribute("position").array as Float32Array;
        const i = g.getIndex()!.array;
        const out = {positions: Float32Array.from(p), index: p.length / 3 > 65535 ? Uint32Array.from(i) : Uint16Array.from(i)};
        g.dispose();
        return out;
    }
    if (name.startsWith(MOUND)) {
        // (`mound:<form>:<variant>`: a termite mound at the detail it is drawn near, `props/mound-batch.ts`.)
        const [form, variant] = name.slice(MOUND.length).split(":");
        const mesh = moundMesh(form as MoundKind, Number(variant), MOUND_LEVEL);
        return {positions: Float32Array.from(mesh.positions), index: mesh.positions.length / 3 > 65535 ? Uint32Array.from(mesh.index) : Uint16Array.from(mesh.index)};
    }
    if (name.startsWith("asset:")) {
        const s = rockMeshes()[name.slice(6)];
        if (!s) return null;
        const p = decode(s.positions);
        const i = decode(s.index);
        return {positions: new Float32Array(p.buffer, p.byteOffset, p.byteLength / 4), index: new Uint16Array(i.buffer, i.byteOffset, i.byteLength / 2)};
    }
    const [, style, variant, detail] = name.split(":");
    const mesh = cachedRock(style as RockStyle, Number(variant), Number(detail), true);
    return {positions: mesh.positions, index: mesh.index};
}

const madeKey = (style: RockStyle, variant: number) => `made:${style}:${variant}:${ROCK_DETAIL[style][0]}`;
const elements = (m: Matrix4) => Array.from(m.elements);

/** Every solid drawn rock's shape and place (the walkers' rocks, in `drawnRocks`' order and ids). */
export function drawnRockPlaces(): RockPlace[] {
    const ids = drawnRockIds();
    const out: RockPlace[] = [];
    let n = 0;
    const wild = arkWildWorld();
    for (const item of worldDecor()) {
        if (item.kind !== "rock") continue;
        const id = ids[n++];
        const placed = rockAssetFor(item);
        if (!placed) continue;
        if (wild && behindSheet(placed.x, placed.y + 0.5 * placed.scale, placed.z, 0.8 * placed.scale)) continue;
        const made = generatedShape(placed.id);
        const shape = made ? madeKey(made.style, made.variant) : `asset:${placed.id}`;
        if (!made && !rockMeshes()[placed.id]) continue;
        const {drawn, foot} = drawnDecorRock(placed);
        out.push({id, shape, m: elements(placementMatrix({...drawn, foot}))});
    }
    for (const piece of allMountainRocks()) {
        if (piece.across < SOLID_ACROSS) continue;
        const id = ids[n++];
        if (wild && behindSheet(piece.x, piece.y, piece.z, piece.across * 0.6)) continue;
        out.push({id, shape: madeKey(piece.style, piece.variant), m: elements(mountainPieceMatrix(piece))});
    }
    out.push(...drawnLogPlaces(), ...drawnButtressPlaces(), ...drawnColumnPlaces(), ...drawnLandformPlaces(), ...drawnMoundPlaces());
    return out;
}

/** The jungle's buttress fins' shape: `canopy-kit.ts` buttressGeometry, as many fins as `jungle-render.ts` draws (BUTTRESS_FINS). */
const FINS = `fins:${BUTTRESS_FINS}`;

/**
 * The jungle's buttress roots (the owner 2026-12-03, a macaque in the rainforest: "walks straight through the thick
 * buttress fins"): each buttressed foot's fins (`canopy-kit.ts` jungleFeet), set as `jungle-render.ts` draws them (at
 * its foot, turned by its yaw, scaled by its trunk's radius), `buttress:<j>` by the foot's index. The trunk's own collider
 * (a cone, `colliders.ts`) stays; the fins stand round it.
 */
export function drawnButtressPlaces(): RockPlace[] {
    const m = new Matrix4();
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const out: RockPlace[] = [];
    jungleFeet().forEach((f, j) => {
        if (!f.buttress) return;
        out.push({id: `buttress:${j}`, shape: FINS, m: elements(m.compose(new Vector3(f.x, f.y, f.z), q.setFromAxisAngle(up, f.yaw), new Vector3(f.r, f.r, f.r)))});
    });
    return out;
}

const MOUND = "mound:";
/** The detail a mound is drawn at near (`props/mound-batch.ts`: its own variants at level 1, the far batch at 2). */
const MOUND_LEVEL = 1;

/**
 * The savanna's old termite mounds (lane SURFACES, coordinator 70 for the owner, 2026-12-04: "'termite mound' tall props:
 * check the label against what's drawn, fix label and collider"): drawn (`props/areas.ts`, standing and slumped, 1–2.7 m)
 * with nothing for the walkers, who walked through them. Each as `props/mound-batch.ts` draws it (its form's mesh, the
 * matrix `moundMatrix` sets: turned, scaled, sheared to the ground's fall, at its seat), `mound:<k>` by its index in
 * `savannaMounds`. The mounds raised only while termites are aboard (`raisedMounds`) are not here: the server does not
 * know which are drawn.
 */
export function drawnMoundPlaces(): RockPlace[] {
    const m = new Matrix4();
    return savannaMounds().map((mound, k) => ({id: `mound:${k}`, shape: `${MOUND}${mound.form}:${mound.variant}`, m: elements(moundMatrix(mound, m))}));
}

type ColumnKind = (typeof COLUMN_KINDS)[keyof typeof COLUMN_KINDS]["kind"];
const COLUMN = "column:";
const TALUS = "talus:";

/**
 * The desert's buttes and hoodoos and the sea stacks (the owner 2026-12-03, an ibis walking into a butte's foot: the giant
 * canyon stacks "have NO collision"): each as `landforms.ts` draws it (columnGeometry, its variant by its place, at its
 * seat, turned by its yaw, scaled and stretched), `landform:<asset>:<n>` by its index in landformPieces, the id of its
 * collider (`colliders.ts`: a circle a little inside its widest, from its seat to its top), which the drawn shape replaces;
 * and the blocks fallen onto a butte's or a hoodoo's talus (`landforms.ts` columnTalus, `landform:talus:<n>:<k>`).
 */
export function drawnColumnPlaces(): RockPlace[] {
    const m = new Matrix4();
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const out: RockPlace[] = [];
    landformPieces().forEach((p, n) => {
        const column = COLUMN_KINDS[p.asset as keyof typeof COLUMN_KINDS];
        if (!column || p.float || p.lie) return;
        const shape = `${COLUMN}${column.kind}:${columnVariantOf(p)}`;
        out.push({id: `landform:${p.asset}:${n}`, shape, m: elements(m.compose(new Vector3(p.x, p.y, p.z), q.setFromAxisAngle(up, p.yaw), new Vector3(p.scale, p.scale * p.stretch, p.scale)))});
    });
    // (And the blocks fallen onto the sandstone columns' talus, as drawn.)
    for (const t of columnTalus()) out.push({id: t.id, shape: `${TALUS}${t.block.variant}`, m: elements(talusMatrix(t.block, m))});
    return out;
}

/**
 * WORLD-ART's landforms drawn from their files (`landform-meshes.ts` DRAWN_LANDFORMS: the outcrops and boulders, lava
 * rocks, termite mounds, the crater's crags and ridges, the jungle's logs and roots, driftwood; the owner 2026-12-03, an
 * animal "in mid air" off a big open-land boulder): each as `landforms.ts` draws it (its yaw, then laid over about x if it
 * lies; scaled, stretched if it stands), `landform:<asset>:<n>`, its collider's id (a crater ridge's three circles are
 * its parts), which the drawn shape replaces.
 */
export function drawnLandformPlaces(): RockPlace[] {
    const m = new Matrix4();
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const lieTurn = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);
    const out: RockPlace[] = [];
    landformPieces().forEach((p, n) => {
        if (p.float || !DRAWN_LANDFORMS.includes(p.asset) || !rockMeshes()[landformMeshKey(p.asset)]) return;
        q.setFromAxisAngle(up, p.yaw);
        if (p.lie) q.multiply(lieTurn);
        m.compose(new Vector3(p.x, p.y, p.z), q, p.lie ? new Vector3(p.scale, p.scale, p.scale) : new Vector3(p.scale, p.scale * p.stretch, p.scale));
        out.push({id: `landform:${p.asset}:${n}`, shape: `asset:${landformMeshKey(p.asset)}`, m: elements(m)});
    });
    return out;
}

/**
 * The forest floor's fallen logs (the owner 2026-12-03, steering a bearded dragon: "just walked through a fallen log"):
 * each as its asset's near detail, set as `asset-rocks.ts` AssetFloor draws it (placementMatrix: its yaw, its scale, laid
 * along the ground's slope), `log:<k>` in the floor's order of logs (`colliders.ts`: its circles are `log:<k>:<n>`).
 */
export function drawnLogPlaces(): RockPlace[] {
    return floorPlacements()
        .filter((p) => p.id.startsWith("log-"))
        .map((p, k) => ({id: `log:${k}`, shape: `asset:${p.id}`, m: elements(placementMatrix(p))}))
        .filter((p) => rockMeshes()[p.shape.slice(6)]);
}

/** The walkers' drawn rocks (`ark-control/rock-surfaces.ts`): every solid drawn rock's triangles where it is drawn. */
export function drawnRockSurfaces(): RockSurfaces {
    const places = drawnRockPlaces();
    const shapes = new Map<string, RockShape>();
    for (const p of places) {
        if (shapes.has(p.shape)) continue;
        const s = drawnRockShape(p.shape);
        if (s) shapes.set(p.shape, s);
    }
    return new RockSurfaces(shapes, places);
}

/** `drawnRockSurfaces` once the rocks' meshes are in (the embed reads them beside its bundle: `rock-meshes-data.ts`). */
export async function drawnRockSurfacesWhenIn(): Promise<RockSurfaces> {
    await rockMeshesReady();
    return drawnRockSurfaces();
}
