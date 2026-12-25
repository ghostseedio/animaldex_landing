/**
 * TOWN-FILM: what of the town an order's replay builds (`film.ts`), from its animals' recorded way: the piece of the
 * town round it (`piece.ts`) and the zoo's open plots. Pure in the plan: the town's worker and the page, should it have
 * no worker, work out the same.
 */

import {launchEnclosures, parseEnclosure, zooLayout, type ZooEnclosure} from "@/ark-scene/islands/town/areas";
import {TOWN_GRID, townChunkOf} from "@/ark-scene/islands/town/chunks";
import {centroid, corners, inBox, inPoly, segmentDistance, type Poly, type Pt} from "@/ark-scene/islands/town/geom";
import {townHeight} from "@/ark-scene/islands/town/ground";
import {townChunksNear} from "@/ark-scene/islands/town/piece";
import {townPlan, type TownPlan} from "@/ark-scene/islands/town/plan";
import {ZOO_ANNEXES, ZOO_SPREAD} from "@/ark-scene/islands/town/zoo-homes";
import {ZOO_ENCLOSURE_TYPES} from "@/ark-scene/islands/town/zoo-types";

export type TownFilmRequest = {
    /** Where its animals are over the whole file (the town's own frame; `y`: the height they were recorded at). */
    path: Array<{x: number; y: number; z: number}>;
    /** The zoo's open plots as the snapshot names them; without them the launch set, and the plot the way lies in. */
    zoo?: readonly string[];
};

/** What the worker answers of a film: the plots open and the chunks built, which the page then sets for itself. */
export type TownFilmPlan = {zoo: string[]; piece: number[]};

/** The town is built this far round the way (m): past it the ground is coarse and the houses stand alone. */
export const FILM_REACH = 90;
/** The most, for an animal high over the roofs, who sees further (four metres of it for each metre up). */
export const FILM_REACH_MOST = 200;
/** A big thing drawn as one (a field, a farmyard, a plot) is whole when it comes this near the way (m). */
const FILM_WHOLE = 60;

function polyDistance(poly: Poly, p: Pt): number {
    if (inPoly(poly, p.x, p.z)) return 0;
    let best = Infinity;
    for (let i = 0; i < poly.length; i++) {
        const [a, b] = [poly[i], poly[(i + 1) % poly.length]];
        best = Math.min(best, segmentDistance(p.x, p.z, a.x, a.z, b.x, b.z));
    }
    return best;
}

/** How far round the way the piece reaches: further for an animal high up. */
export function townFilmReach(path: TownFilmRequest["path"]): number {
    let up = 0;
    for (const p of path) up = Math.max(up, p.y - Math.max(townHeight(p.x, p.z), 0));
    return Math.min(FILM_REACH + 4 * up, FILM_REACH_MOST);
}

/** The plot (its id) a point of the zoo lies in with these open, or null. */
export function openPlotAt(open: readonly string[], x: number, z: number, plan: TownPlan = townPlan()): ZooEnclosure | null {
    return zooLayout(open, plan).enclosures.find((e) => !e.shared && inBox(e.slot.at, x, z)) ?? null;
}

/**
 * The film's open plots: the snapshot's, and whatever plot its animals were recorded in should that not be among them (one
 * closed since; or the list missing, then on top of the launch set). A point no plot holds (a path, a lawn) opens none.
 */
export function townFilmZoo(film: TownFilmRequest, plan: TownPlan = townPlan()): string[] {
    const named = (film.zoo ?? []).filter((id) => parseEnclosure(id) !== null);
    const open = named.length ? Array.from(new Set(named)) : launchEnclosures();
    const plots = [...plan.zoo.slots.map((s) => s.at), ...plan.zoo.spares.map((s) => s.at)];
    let last: ZooEnclosure | null = null;
    for (const p of film.path) {
        if (last && inBox(last.slot.at, p.x, p.z)) continue;
        if (!plots.some((at) => inBox(at, p.x, p.z))) continue;
        last = openPlotAt(open, p.x, p.z, plan);
        if (last) continue;
        // (Its own type's plot first, then a home built on one, then the kinds spread onto a spare, then one more of a type.)
        const maybe = [
            ...plan.zoo.slots.filter((s) => inBox(s.at, p.x, p.z)).map((s) => s.id),
            ...ZOO_ANNEXES.map((a) => a.id),
            ...Object.values(ZOO_SPREAD).flatMap((list) => list!.map((s) => s.id)),
            ...ZOO_ENCLOSURE_TYPES.map((type) => `${type}-${plan.zoo.slots.filter((s) => s.type === type && !s.annex).length + 1}`)
        ];
        for (const id of maybe) {
            if (open.includes(id)) continue;
            last = openPlotAt([...open, id], p.x, p.z, plan);
            if (last?.id !== id) continue;
            open.push(id);
            break;
        }
    }
    return open;
}

/**
 * The chunks a film builds: those within its reach of the way, and those the big things near it are drawn into by their
 * middle (a field, a farmyard, a zoo plot), so none is missing beside the animal because its middle is far.
 */
export function townFilmPiece(film: TownFilmRequest, zoo: readonly string[], plan: TownPlan = townPlan()): number[] {
    // (The way a step of a few metres at a time: a chunk is 52.8 m.)
    const way: Pt[] = [];
    for (const p of film.path) if (!way.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 4)) way.push({x: p.x, z: p.z});
    const keys = new Set(townChunksNear(way, townFilmReach(film.path)));
    const whole = (poly: Poly, middle: Pt): boolean => {
        const size = Math.max(...poly.map((q) => Math.hypot(q.x - middle.x, q.z - middle.z)));
        // (Small enough to lie wholly in the reach: its chunk is there already.)
        if (size < TOWN_GRID.size / 2) return false;
        if (!way.some((p) => polyDistance(poly, p) < FILM_WHOLE)) return false;
        keys.add(townChunkOf(middle.x, middle.z));
        return true;
    };
    for (const g of plan.greens) if (g.kind === "field" || g.kind === "orchard" || g.kind === "allotments") whole(g.poly, centroid(g.poly));
    for (const f of plan.farms) whole(corners(f.at), f.at);
    const plots = zooLayout(zoo, plan).enclosures.filter((e) => !e.shared);
    let hall = false;
    for (const e of plots) if (whole(corners(e.slot.at), e.slot.at) && e.type === "aquarium") hall = true;
    // (The aquarium's two plots are one hall.)
    if (hall) for (const e of plots) if (e.type === "aquarium") keys.add(townChunkOf(e.slot.at.x, e.slot.at.z));
    return Array.from(keys).sort((a, b) => a - b);
}

/** Both at once, for the worker and for a page without one. */
export function townFilmPlan(film: TownFilmRequest, plan: TownPlan = townPlan()): TownFilmPlan {
    const zoo = townFilmZoo(film, plan);
    return {zoo, piece: townFilmPiece(film, zoo, plan)};
}
