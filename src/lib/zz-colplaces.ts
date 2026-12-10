// Probe helper (never commit): the buttes, hoodoos and sea stacks as landforms.ts draws them.
import {Matrix4, Quaternion, Vector3} from "three";
import {COLUMN_KINDS, COLUMN_VARIANTS, columnGeometry, landformPieces} from "@/ark-scene/islands/wild/art/landforms";
import {hash} from "@/ark-scene/islands/wild/art/jungle-plants";
import {RockSurfaces, type RockShape} from "@/ark-control/rock-surfaces";
export function colPlaces() {
    const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0);
    const out: Array<{id: string; shape: string; m: number[]; r: number; kind: string; asset: string}> = [];
    landformPieces().forEach((p, n) => {
        const c = COLUMN_KINDS[p.asset as keyof typeof COLUMN_KINDS];
        if (!c || p.float || p.lie) return;
        const v = Math.floor(hash(p.x * 0.131 + p.z * 0.717) * COLUMN_VARIANTS);
        out.push({id: `landform:${p.asset}:${n}`, shape: `t:${c.kind}:${v}`, m: Array.from(m.compose(new Vector3(p.x, p.y, p.z), q.setFromAxisAngle(up, p.yaw), new Vector3(p.scale, p.scale * p.stretch, p.scale)).elements), r: c.radius * 1.35 * p.scale, kind: c.kind, asset: p.asset});
    });
    return out;
}
export function colSurfaces(): RockSurfaces {
    const shapes = new Map<string, RockShape>();
    for (const p of colPlaces()) {
        if (shapes.has(p.shape)) continue;
        const [, k, v] = p.shape.split(":");
        const g = columnGeometry(k as "stack", Number(v));
        shapes.set(p.shape, {positions: Float32Array.from(g.getAttribute("position").array as Float32Array), index: Uint32Array.from(g.getIndex()!.array)});
    }
    return new RockSurfaces(shapes, colPlaces());
}
