// Probe still (never commit): the lighthouse, side on; drawn vs the walkers' top and flight floor, before/after.
import "@/lib/ark-world-v3-first";
import sharp from "sharp";
import {LazyTerrain, standingCell} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {townLandmarkTriangles} from "@/ark-scene/islands/town/landmark-meshes";
(async () => {
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler"); const {townColliderSet} = await import("@/ark-scene/islands/town/colliders"); const OPEN: string[] = (await import("@/ark-scene/islands/town/areas")).launchEnclosures();
    const source: any = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "probe"});
    const t: any = new LazyTerrain(source, 1 << 21);
    const plan = townPlan(); const b = plan.buildings.find((q) => q.id === "lighthouse")!;
    const tris = townLandmarkTriangles(plan).get("lighthouse")!;
    const box = source.solids.find((s: any) => s.id === "town:lighthouse");
    const W = 900, H = 900, S = 40, cx = b.at.x, base = -3;
    const X = (x: number) => W / 2 + (x - cx) * S, Y = (y: number) => H - 40 - (y - base) * S;
    let svg = "";
    for (let i = 0; i < tris.length; i += 9) svg += `<polygon points="${[0, 3, 6].map((k) => `${X(tris[i + k]).toFixed(1)},${Y(tris[i + k + 1]).toFixed(1)}`).join(" ")}" fill="#9c9488" stroke="#9c9488" stroke-width="0.5"/>`;
    // Before: the plan's box (its collider and the flight floor over it: its top + 0.3).
    svg += `<rect x="${X(cx - 2.5)}" y="${Y(box.y1)}" width="${5 * S}" height="${(box.y1 - box.y0) * S}" fill="none" stroke="#d0281e" stroke-width="3" stroke-dasharray="9,6"/>`;
    let before = "", after = "", top = "";
    for (let x = cx - 4.5; x <= cx + 4.5; x += 0.05) {
        const z = b.at.z;
        const fl = standingCell(t, x, z, "fly").cell?.floor;
        if (fl !== undefined) after += `${X(x).toFixed(1)},${Y(fl).toFixed(1)} `;
        const old = Math.abs(x - cx) <= 2.5 + 0.15 ? box.y1 + 0.3 + 0.15 : fl;
        if (old !== undefined) before += `${X(x).toFixed(1)},${Y(old).toFixed(1)} `;
        const st = t.solids.topAt(box, x, z); top += `${X(x).toFixed(1)},${Y(st).toFixed(1)} `;
    }
    svg += `<polyline points="${before}" fill="none" stroke="#d0281e" stroke-width="3"/>`;
    svg += `<polyline points="${after}" fill="none" stroke="#1aa52a" stroke-width="3"/>`;
    const full = `<svg width="${W}" height="${H + 60}" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#e9e2cf"/>${svg}
<rect width="${W}" height="64" fill="rgba(0,0,0,.65)"/>
<text x="10" y="24" font-family="Helvetica" font-size="16" fill="#fff">The town's lighthouse side on (grey: its drawn Tripo mesh). Red dashed: the plan's 5 m box, 19 m tall (its collider's top before)</text>
<text x="10" y="48" font-family="Helvetica" font-size="15" fill="#fff">red line: a flyer's floor before (18.55 m over all of it); green: now, 0.3 m over the drawn lantern, gallery and the deck</text></svg>`;
    await sharp(Buffer.from(full)).png().toFile(process.argv[2]);
    console.log("ok");
})();
