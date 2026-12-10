import "@/lib/ark-world-v3-first";
import {Matrix4, Vector3} from "three";
import {worldSampler} from "@/ark-scene/world-sampler";
import {savannaMounds} from "@/ark-scene/mounds";
import {moundMesh} from "@/ark-scene/mound-shapes";
import {moundMatrix} from "@/ark-scene/props/mound-batch";
const s = worldSampler();
for (const k of [6, 9, 13, 17]) {
    const m = savannaMounds()[k]; const p = moundMesh(m.form, m.variant, 1).positions; const m4 = moundMatrix(m, new Matrix4()); const v = new Vector3();
    const rows: number[][] = [];
    for (let i = 0; i < p.length; i += 3) { v.set(p[i], p[i + 1], p[i + 2]).applyMatrix4(m4); const r = Math.hypot(v.x - m.x, v.z - m.z); rows.push([r, v.y - m.y, v.y - s.heightAt(v.x, v.z)]); }
    const far = rows.filter((q) => q[1] > 0.3).sort((a, b) => b[0] - a[0]);
    const overGround = rows.filter((q) => q[2] > 0.3).sort((a, b) => b[0] - a[0]);
    const pct = (arr: number[][], f: number) => arr.length ? arr[Math.floor(arr.length * (1 - f))][0].toFixed(2) : "-";
    console.log(k, m.form, "foot", m.foot.toFixed(2), "base-rel max", far[0]?.[0].toFixed(2), "p98", pct(far, 0.98), "| ground-rel max", overGround[0]?.[0].toFixed(2), "p98", pct(overGround, 0.98), "| strays (r>foot+0.3): base-rel", far.filter((q) => q[0] > m.foot + 0.3).slice(0, 4).map((q) => q.map((x) => x.toFixed(2)).join("/")).join(" "));
}
