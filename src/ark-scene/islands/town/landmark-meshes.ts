/**
 * The town's v3 landmarks as drawn, for its roofs (lane SURFACES, coordinator 70 for the owner, 2026-12-04: "town
 * building collider tops off the drawn tops: match the drawn roofs/tops"). On v3 the lighthouse is its Tripo mesh
 * (`render/landmarks.ts`), not the procedural tower `buildingSolid` gave the roofs, so the town's roofs (`roof-perch.ts`
 * townDrawnRoofs) had none for it: a flyer's floor over it and its collider's top were the plan's 19 m box (18.6 m over
 * the gallery's edge, 15.9 m over the plinth). Its near detail's triangles (`landmark-meshes.json`, the GLB's own
 * numbers, `scripts/ark-rock-meshes.mts`: run it again when the asset changes), placed as `render/assets.ts` draws it,
 * are now its roof: its lantern's top, its gallery, its plinth.
 */

import {Matrix4, Quaternion, Vector3} from "three";
import meshes from "@/ark-scene/islands/town/landmark-meshes.json";
import {townLandmarks} from "@/ark-scene/islands/town/render/landmarks";
import type {TownPlan} from "@/ark-scene/islands/town/plan";

/** The landmarks drawn from their files whose triangles the walkers read (the fountain's basin is the plan's). */
export const TOWN_DRAWN_LANDMARKS: readonly string[] = ["town-lighthouse"];

/** A landmark's key among the stored meshes. */
export const townLandmarkMeshKey = (asset: string): string => `town/${asset}`;

/** The plan's building each landmark is drawn for (its kind). */
const BUILDING_KIND: Record<string, string> = {"town-lighthouse": "lighthouse"};

type Stored = {file: string; sha: string; positions: string; index: string};
const STORED = meshes as unknown as Record<string, Stored>;
const decode = (text: string): Uint8Array => (typeof Buffer !== "undefined" ? Uint8Array.from(Buffer.from(text, "base64")) : Uint8Array.from(atob(text), (c) => c.charCodeAt(0)));

/**
 * Each drawn landmark's triangles in the town's frame (x y z a corner, nine numbers a triangle), by its building's id;
 * none off v3 (`townLandmarks` places none).
 */
export function townLandmarkTriangles(plan: TownPlan): Map<string, number[]> {
    const out = new Map<string, number[]>();
    const m = new Matrix4();
    const v = new Vector3();
    for (const p of townLandmarks(plan)) {
        const stored = TOWN_DRAWN_LANDMARKS.includes(p.asset) ? STORED[townLandmarkMeshKey(p.asset)] : undefined;
        const building = stored && plan.buildings.find((b) => b.kind === BUILDING_KIND[p.asset]);
        if (!stored || !building) continue;
        const pb = decode(stored.positions);
        const ib = decode(stored.index);
        const pos = new Float32Array(pb.buffer, pb.byteOffset, pb.byteLength / 4);
        const index = new Uint16Array(ib.buffer, ib.byteOffset, ib.byteLength / 2);
        // (As `render/assets.ts`: its foot, its turn about up, its scale.)
        m.compose(new Vector3(p.x, p.y, p.z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), p.rotation), new Vector3(p.scale * (p.stretch ?? 1), p.scale, p.scale));
        const tris: number[] = [];
        for (let k = 0; k < index.length; k++) {
            const i = index[k] * 3;
            v.set(pos[i], pos[i + 1], pos[i + 2]).applyMatrix4(m);
            tris.push(v.x, v.y, v.z);
        }
        out.set(building.id, tris);
    }
    return out;
}
