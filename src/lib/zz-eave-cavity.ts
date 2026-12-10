import {townAreas} from "@/ark-scene/islands/town/areas";
import {local, toLocal} from "@/ark-scene/islands/town/geom";
import {townBuildingFloor} from "@/ark-scene/islands/town/ground";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {buildingSolid, surfacesAt} from "@/ark-scene/islands/town/roof-perch";
const plan = townPlan();
const solids = new Map<string, number[]>();
let n = 0, own = 0, sideW = 0, none = 0;
const kinds = new Map<string, string>();
const offs: number[] = [];
for (const s of townAreas().spots) {
    if (s.where !== "eave") continue;
    n++;
    const b = plan.buildings.find((it) => it.id === s.place)!;
    let solid = solids.get(b.id); if (!solid) { solid = buildingSolid(b); solids.set(b.id, solid); }
    const eavesY = townBuildingFloor(b.at) + b.eaves;
    const at = toLocal(b.at, s.x, s.z);
    const side = at.z < 0 ? -1 : 1;
    const depth = 0.2, r = 0.13;
    const tries = [
        {name: "own", p: (o: number, al: number) => local(b.at, al, side * (b.at.d / 2 + o))},
        {name: "side", p: (o: number, al: number) => local(b.at, side * (b.at.w / 2 + o), al)}
    ];
    let got: string | null = null;
    for (const t of tries) {
        const q = t.p(depth, 0);
        const hs = surfacesAt(solid, q.x, q.z).filter((h) => h > eavesY - 0.4 && h < eavesY + 0.9);
        if (!hs.length) continue;
        const soffit = Math.min(...hs);
        // (Under it all along the nest: at the wall and a radius each way.)
        const ok = [t.p(0.03, 0), t.p(depth, r), t.p(depth, -r), t.p(depth + r, 0)].every((p) => surfacesAt(solid!, p.x, p.z).some((h) => Math.abs(h - soffit) < 0.25));
        if (!ok) continue;
        got = t.name;
        offs.push(soffit - eavesY);
        break;
    }
    if (got === "own") own++; else if (got === "side") sideW++; else { none++; kinds.set(b.kind + ":" + (b as any).roof, (kinds.get(b.kind + ":" + (b as any).roof) ?? "") + "x"); }
}
offs.sort((a, b) => a - b);
console.log({n, own, side: sideW, none, soffitOverEaves: [offs[0], offs[Math.floor(offs.length / 2)], offs[offs.length - 1]].map((v) => v?.toFixed(2))});
console.log([...kinds].map(([k, v]) => `${k} ${v.length}`).join(", "));
