/**
 * The town's drawn scenery that stood in the walkers' way with no solid (lane SURFACES, coordinator 70 for the owner,
 * 2026-12-04: "town scenery solids drawn with no collider: add colliders"; the drawn town's solid triangles against the
 * walkers' ground and solids, `render/scenery.ts` and `render/downtown.ts`): each as drawn, from the same places.
 *
 * - downtown's Christmas tree's stone ring (5.3 m across its coping, 0.63 m high; the tree in it is up in its season);
 * - the park's bandstand: its octagonal stone floor 0.7 m high, its eight iron posts, its roof from 3.5 m up;
 * - each zoo gate's plaza: the arch's two posts and its sign beam, the ticket kiosk and its gable;
 * - each allotment's three sheds and their water butts;
 * - the countryside's feeders and drinkers, and the riding arena's two show jumps;
 * - the safari's viewing decks (their platforms, posts and railings).
 *
 * World v3 only (v2 to the byte: `ark-world-v2-identical`).
 */

import {local, type Pt} from "@/ark-scene/islands/town/geom";
import {townHeight} from "@/ark-scene/islands/town/ground";
import {spreadPt} from "@/ark-scene/islands/town/spread";
import {allotmentShedsOf} from "@/ark-scene/islands/town/allotments";
import {ruralPropPlaces} from "@/ark-scene/islands/town/render/rural-edges";
import {RURAL_PENS} from "@/ark-scene/islands/town/rural";
import {SAFARI} from "@/ark-scene/islands/town/safari";
import type {TownPlan} from "@/ark-scene/islands/town/plan";
import type {TownSolid} from "@/ark-scene/islands/town/solids";

/** The park's bandstand's middle (`render/scenery.ts` draws it there). */
export function bandstandAt(): Pt {
    return spreadPt({x: -36, z: -56});
}

/** The solids (see the file's note), in the town's frame. */
export function townScenerySolids(plan: TownPlan): TownSolid[] {
    const out: TownSolid[] = [];
    const box = (id: string, kind: TownSolid["kind"], p: Pt, rot: number, w: number, d: number, base: number, top: number) => out.push({id, kind, shape: "box", x: p.x, z: p.z, hw: w / 2, hd: d / 2, rot, base, top, gap: 0});
    const circle = (id: string, kind: TownSolid["kind"], p: Pt, r: number, base: number, top: number) => out.push({id, kind, shape: "circle", x: p.x, z: p.z, r, base, top, gap: 0});
    // Downtown's Christmas tree's ring (`render/downtown.ts`: 5.2 m round, 0.55 m, its coping 5.3 m to 0.63 m).
    if (plan.downtown) {
        const p = plan.downtown.tree;
        const g = townHeight(p.x, p.z);
        circle("scenery:xmas-ring", "shelter", p, 5.3, g - 0.2, g + 0.63);
    }
    // The bandstand (an octagon 4 m to its corners: 3.7 m to its sides, so 3.85 m round).
    {
        const p = bandstandAt();
        const g = townHeight(p.x, p.z);
        circle("scenery:bandstand", "shelter", p, 3.85, g - 0.2, g + 0.7);
        for (let k = 0; k < 8; k++) circle(`scenery:bandstand:post-${k}`, "post", {x: p.x + Math.cos((k / 8) * Math.PI * 2) * 3.6, z: p.z + Math.sin((k / 8) * Math.PI * 2) * 3.6}, 0.1, g + 0.6, g + 3.5);
        circle("scenery:bandstand:roof", "shelter", p, 4.4, g + 3.5, g + 5.3);
    }
    // Each zoo gate's plaza (`render/scenery.ts` gatePlaza: its floor 0.1 m over the ground at its middle).
    [plan.zoo.plaza, ...(plan.zoo.gates ?? [])].forEach((q, n) => {
        const y = townHeight(q.x, q.z) + 0.1;
        for (const lx of [-3.2, 3.2]) box(`scenery:zoo-gate-${n}:post${lx > 0 ? "R" : "L"}`, "post", local(q, lx, -q.d / 2 + 1), q.rot, 0.9, 0.9, y - 0.3, y + 5.2);
        box(`scenery:zoo-gate-${n}:sign`, "shelter", local(q, 0, -q.d / 2 + 1), q.rot, 8.0, 1.1, y + 5.2, y + 6.4);
        box(`scenery:zoo-gate-${n}:kiosk`, "shelter", local(q, 4.2, 2), q.rot, 3.2, 2.4, y - 0.3, y + 2.6 + 0.9);
    });
    // The allotments' sheds (2.0 by 1.6 m, 1.9 m and its gable's 0.5 m) and their water butts (0.35 m round, 0.9 m).
    for (const g of plan.greens) {
        if (g.kind !== "allotments") continue;
        allotmentShedsOf(g).sheds.forEach((s, k) => {
            const y = townHeight(s.x, s.z);
            box(`scenery:${g.id}:shed-${k}`, "shelter", s, s.rot, 2.0, 1.6, y - 0.2, y + 2.4);
            const f = {x: s.x, z: s.z, w: 0, d: 0, rot: s.rot};
            circle(`scenery:${g.id}:butt-${k}`, "trough", local(f, 1.4, 0.3), 0.35, y - 0.2, y + 0.9);
        });
    }
    // The countryside's feeders and drinkers (`render/rural-edges.ts`: a feeder 0.32 m round to 0.83 m, its drinker 0.9 m
    // along, 0.26 m round to 0.43 m) and the riding arena's show jumps (its wings 1.5 m tall at ±1.9 m, its poles 3.2 m
    // between them from a third of its height to its height: a small animal passes under the lowest, a horse jumps it).
    const props = ruralPropPlaces(RURAL_PENS);
    props.feeders.forEach((q, k) => {
        const y = townHeight(q.x, q.z);
        circle(`scenery:rural-feeder-${k}`, "trough", q, 0.32, y - 0.2, y + 0.83);
        const d = {x: q.x + Math.cos(q.rot) * 0.9, z: q.z + Math.sin(q.rot) * 0.9};
        const yd = townHeight(d.x, d.z);
        circle(`scenery:rural-drinker-${k}`, "trough", d, 0.26, yd - 0.2, yd + 0.43);
    });
    props.jumps.forEach((q, k) => {
        const y = townHeight(q.x, q.z);
        const f = {x: q.x, z: q.z, w: 0, d: 0, rot: q.rot};
        for (const lx of [-1.9, 1.9]) box(`scenery:show-jump-${k}:wing${lx > 0 ? "R" : "L"}`, "post", local(f, lx, 0), q.rot, 0.5, 0.6, y - 0.2, y + 1.5);
        box(`scenery:show-jump-${k}:poles`, "rail", q, q.rot, 3.3, 0.15, y + q.h / 3 - 0.05, y + q.h + 0.09);
    });
    // The safari's viewing decks (`render/safari.ts` viewingDeck: a platform 0.6 m up on four posts, over its ground's
    // highest corner; a railing 1 m over it on three sides, open at the back; a bench on it): a small animal under it.
    SAFARI.decks.forEach((d, k) => {
        let g = -Infinity;
        for (const [lx, lz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g = Math.max(g, townHeight(d.x + (lx * d.w) / 2, d.z + (lz * d.d) / 2));
        const f = {x: d.x, z: d.z, w: d.w, d: d.d, rot: d.turn};
        const y = g + 0.6;
        box(`scenery:safari-deck-${k}`, "deck", d, d.turn, d.w, d.d, y - 0.14, y);
        for (const [lx, lz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) box(`scenery:safari-deck-${k}:post-${lx}${lz}`, "post", local(f, (lx * (d.w - 0.3)) / 2, (lz * (d.d - 0.3)) / 2), d.turn, 0.18, 0.18, g - 1, y);
        box(`scenery:safari-deck-${k}:rail-front`, "rail", local(f, 0, d.d / 2), d.turn, d.w, 0.1, y, y + 1.05);
        for (const side of [-1, 1]) box(`scenery:safari-deck-${k}:rail-${side}`, "rail", local(f, (side * d.w) / 2, 0), d.turn, 0.1, d.d, y, y + 1.05);
    });
    return out;
}
