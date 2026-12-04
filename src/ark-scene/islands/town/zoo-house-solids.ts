/**
 * The zoo houses' shells as drawn, for the walkers (lane SURFACES, coordinator 70 for the owner, 2026-12-04: "zoo house
 * interiors drawn with no collider: add them"). A house (`render/zoo-houses.ts` shell) and the aquarium hall
 * (`render/aquarium-hall.ts` hallShell) had only their plot's fence round them (2.6 m) and the hall's dressing inside: their
 * walls (5.2 m, the primates' 7 m, the hall's 14 m), their glass fronts, their porches' canopies and their roofs were
 * nothing to the walkers, so a flyer or a climber went over the fence and through the walls, and the hall's tanks stood
 * on the walkers' open ground.
 *
 * Here, from the same frames and sizes the renderer draws: the back wall and the two side walls, the glass front from its
 * base to its lintel (glass is solid), the porch's canopy, the roof (a hip, or the primates' and insects' flat roof, the
 * hall's glass vault) as three stepped slabs under its slopes, and the aquarium hall's tanks (their glass boxes on their
 * stands, the jellyfish column, the tunnel's banks and glass roof). World v3 only (v2 to the byte:
 * `ark-world-v2-identical`).
 */

import {local, type Box} from "@/ark-scene/islands/town/geom";
import {townHeight} from "@/ark-scene/islands/town/ground";
import {aquariumTanks, zooHouseFrame, ZOO_HOUSE_PORCH, ZOO_HOUSE_WALL} from "@/ark-scene/islands/town/tanks";
import type {AquariumHall} from "@/ark-scene/islands/town/aquarium-hall";
import type {ZooEnclosure} from "@/ark-scene/islands/town/areas";
import type {TownSolid} from "@/ark-scene/islands/town/solids";

/** The hall's porch's depth and its walls' thickness (`render/aquarium-hall.ts`). */
const HALL_PORCH = 1.2;
const HALL_WALL = 0.3;

/** A shell's solid id prefix (`zoo-house:<enclosure>:…`, the hall's `zoo-house:aquarium-hall:…`). */
export const ZOO_HOUSE_SOLID = "zoo-house:";

type Shell = {id: string; box: Box; floor: number; height: number; porch: number; wall: number; canopy: number; roof: "hip" | "flat" | "vault"};

function shellSolids(out: TownSolid[], s: Shell) {
    const {box: b, floor: y, height: h, porch, wall: t} = s;
    const w = b.w;
    const d = b.d;
    const front = d / 2 - porch;
    const inside = front + d / 2;
    const put = (name: string, lx: number, lz: number, sw: number, sd: number, base: number, top: number) => {
        const p = local(b, lx, lz);
        out.push({id: `${s.id}:${name}`, kind: "shelter", shape: "box", x: p.x, z: p.z, hw: sw / 2, hd: sd / 2, rot: b.rot, base, top, gap: 0});
    };
    // (Into the ground under it: the plinth runs 1.6 m down under the floor, `plinth`.)
    const foot = Math.min(y, townHeight(b.x, b.z)) - 0.2;
    put("back", 0, -d / 2 + t / 2, w, t, foot, y + h);
    for (const side of [-1, 1]) put(side < 0 ? "left" : "right", side * (w / 2 - t / 2), -d / 2 + inside / 2, t, inside, foot, y + h);
    // The front: its base, the glass over it to the lintel, the lintel (one wall, the glass solid).
    put("front", 0, front - t / 2, w, t, foot, y + h);
    // The porch's canopy (15 cm thick, out over the porch).
    put("canopy", 0, front + porch / 2, w + 0.06, porch + 0.4, y + s.canopy, y + s.canopy + 0.15);
    // The roof over the walls, its slopes as three slabs (each the roof's footprint halfway up its own band).
    const zc = -porch / 2;
    if (s.roof === "flat") {
        put("roof", 0, zc, w + 0.6, inside + 0.6, y + h, y + h + 0.4);
        return;
    }
    if (s.roof === "hip") {
        // (`kit.ts` hip: 0.45 m over all round, its ridge across, max(hw − hd, 5 cm) each way from the middle; at a share
        // f of its rise up, its outline is hd·(1 − f) deep and the ridge's half plus (hw − it)·(1 − f) across.)
        const rise = Math.min(w, inside) * 0.22;
        const hw = w / 2 + 0.45;
        const hd = inside / 2 + 0.45;
        const ridge = Math.max(hw - hd, 0.05);
        for (let k = 0; k < 3; k++) {
            const f = (k + 0.5) / 3;
            put(`roof-${k}`, 0, zc, 2 * (ridge + (hw - ridge) * (1 - f)), 2 * hd * (1 - f), y + h - 0.12 + (rise * k) / 3, y + h + (rise * (k + 1)) / 3);
        }
        return;
    }
    // The hall's glass vault (`hallShell` ribs: half its inside deep, rising half that, the whole width).
    const rr = inside / 2;
    const rise = rr * 0.5;
    for (let k = 0; k < 3; k++) {
        const f = (k + 0.5) / 3;
        put(`roof-${k}`, 0, zc, w, 2 * rr * Math.sqrt(1 - f * f), y + h + (rise * k) / 3, y + h + (rise * (k + 1)) / 3);
    }
}

/** An open zoo house's shell (not the aquarium hall's: `aquariumHallSolids`), and a lone aquarium's tanks. */
export function zooHouseSolids(e: ZooEnclosure): TownSolid[] {
    const out: TownSolid[] = [];
    const f = zooHouseFrame(e);
    const flat = e.type === "primate_house" || e.type === "insect_house";
    shellSolids(out, {id: `${ZOO_HOUSE_SOLID}${e.id}`, box: f.box, floor: f.floor, height: f.height, porch: ZOO_HOUSE_PORCH, wall: ZOO_HOUSE_WALL, canopy: f.height - 0.49, roof: flat ? "flat" : "hip"});
    if (e.type === "aquarium") {
        // (`render/zoo-houses.ts` tank: its stand 12 cm out round the glass, the rim 9 cm over the water.)
        for (const t of aquariumTanks(e)) out.push({id: `${ZOO_HOUSE_SOLID}${t.id}:tank`, kind: "shelter", shape: "box", x: t.x, z: t.z, hw: t.w / 2 + 0.12, hd: t.d / 2 + 0.12, rot: t.rot, base: f.floor - 0.2, top: t.top + 0.12, gap: 0});
    }
    return out;
}

/** The aquarium hall's shell and its tanks. */
export function aquariumHallSolids(hall: AquariumHall): TownSolid[] {
    const out: TownSolid[] = [];
    const f = hall.frame;
    const id = `${ZOO_HOUSE_SOLID}aquarium-hall`;
    shellSolids(out, {id, box: f.box, floor: f.floor, height: f.height, porch: HALL_PORCH, wall: HALL_WALL, canopy: f.height - 0.64, roof: "vault"});
    for (const t of hall.tanks) {
        const g = t.glass;
        const tid = `${id}:${t.tank.id}`;
        if (t.look === "jelly") {
            // (The column's foot ring 25 cm out round the glass, its top ring 12 cm out and 25 cm over the glass.)
            out.push({id: tid, kind: "shelter", shape: "circle", x: g.x, z: g.z, r: (t.radius ?? g.w / 2) + 0.25, base: f.floor - 0.2, top: t.glassTop + 0.25, gap: 0});
            continue;
        }
        if (t.look === "tunnel") {
            // The banks either side of the walkway to the glass's top, and the river over the walkway (its glass roof at
            // the river's bed): a body walks the tunnel under it.
            const walk = 2.3;
            const bank = (g.w - walk) / 2;
            for (const side of [-1, 1]) {
                const p = local(g, side * (g.w / 2 - bank / 2), 0);
                out.push({id: `${tid}:bank-${side < 0 ? "L" : "R"}`, kind: "shelter", shape: "box", x: p.x, z: p.z, hw: bank / 2, hd: g.d / 2, rot: g.rot, base: f.floor - 0.2, top: t.glassTop, gap: 0});
            }
            out.push({id: `${tid}:river`, kind: "shelter", shape: "box", x: g.x, z: g.z, hw: walk / 2, hd: g.d / 2, rot: g.rot, base: t.tank.floor - 0.06, top: t.glassTop, gap: 0});
            continue;
        }
        // A glass box on its stand (the frame 8 cm out round the glass, 10 cm over its top).
        out.push({id: tid, kind: "shelter", shape: "box", x: g.x, z: g.z, hw: g.w / 2 + 0.08, hd: g.d / 2 + 0.08, rot: g.rot, base: f.floor - 0.2, top: t.glassTop + 0.1, gap: 0});
    }
    return out;
}
