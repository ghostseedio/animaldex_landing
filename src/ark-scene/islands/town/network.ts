/**
 * WORLD-TOWN (docs/ark/world-layout/PLAN.md §3.2, stage 4): the town's streets as one network. Every end of every
 * street, walk, track and zoo path is one of:
 *
 * - a **junction**: on another street's line (a T or a cross; the side road gives way, `street-clip.ts`);
 * - a **continuation**: two streets meeting end to end in line (Sea View into its south part), drawn as one;
 * - a **corner**: two streets ending at one point at an angle (Tower Row's ends). Today's renderer cuts each strip
 *   flat there and leaves the outside of the corner as grass (the owner's notch, 2026-12-01). In the new layout the
 *   outside is drawn round (`render/streets.ts` cornerFills): a **filled corner**;
 * - a **destination**: inside a place the street leads to (the quay's water, a plaza, a car park, the churchyard, the
 *   dome's lobby, a gate: `TownPlan.destinations`);
 * - else it ends **in grass**: what the new layout has none of (`src/lib/ark-town-network.test.ts`).
 *
 * Pure: the plan's streets only.
 */

import {inBox, inPoly, polylineDistance, type Box, type Poly, type Pt} from "@/ark-scene/islands/town/geom";
import type {Street, TownPlan} from "@/ark-scene/islands/town/plan";

export type StreetEndKind = "junction" | "continuation" | "corner" | "destination" | "grass";

export type StreetEnd = {
    street: string;
    end: "start" | "end";
    x: number;
    z: number;
    /** Unit direction from the end into its street. */
    ux: number;
    uz: number;
    kind: StreetEndKind;
    /** The street it meets (junction, continuation, corner) or the place it ends at (destination). */
    with: string | null;
};

/** A place a street may end at: its ground (a box or an outline). */
export type TownDestination = {id: string; what: string; at?: Box; poly?: Poly};

/** Within this many metres of a line beyond its half width (and its pavement, for a walk) an end is on it. */
const ON = 0.5;
/** Two ends meet when this close (m) beyond the wider street's half width. */
const MEET = 0.5;
/** Two ends meet in line when their directions are at least this far apart (radians): 150°. */
const IN_LINE = (150 * Math.PI) / 180;
/** A continuation bent less than this (2°) from straight needs nothing drawn where its strips meet. */
const STRAIGHT = (178 * Math.PI) / 180;

function endOf(s: Street, which: "start" | "end"): {p: Pt; u: Pt} {
    const line = s.line;
    const p = which === "start" ? line[0] : line[line.length - 1];
    // (The direction from the end into the street, over its first metre or two: a bend's arc points count.)
    let q = which === "start" ? line[1] : line[line.length - 2];
    for (let i = 1; i < line.length; i++) {
        const c = which === "start" ? line[i] : line[line.length - 1 - i];
        q = c;
        if (Math.hypot(c.x - p.x, c.z - p.z) >= 1) break;
    }
    const d = Math.hypot(q.x - p.x, q.z - p.z) || 1;
    return {p, u: {x: (q.x - p.x) / d, z: (q.z - p.z) / d}};
}

/** Another street's end within `near` m of this end: a continuation (in line) or a corner; null if none. */
function meeting(streets: readonly Street[], s: Street, p: Pt, u: Pt, near: (o: Street) => number): {kind: "continuation" | "corner"; with: string} | null {
    let best: {kind: "continuation" | "corner"; with: string} | null = null;
    for (const o of streets) {
        if (o === s) continue;
        for (const ow of ["start", "end"] as const) {
            const e = endOf(o, ow);
            if (Math.hypot(e.p.x - p.x, e.p.z - p.z) > near(o)) continue;
            const angle = Math.acos(Math.max(-1, Math.min(1, u.x * e.u.x + u.z * e.u.z)));
            const found = angle >= IN_LINE ? "continuation" : "corner";
            // (A continuation wins over a corner, should two meet here.)
            if (!best || (best.kind === "corner" && found === "continuation")) best = {kind: found, with: o.id};
        }
    }
    return best;
}

function inDestination(d: TownDestination, x: number, z: number): boolean {
    if (d.at && inBox(d.at, x, z, 1)) return true;
    return Boolean(d.poly && inPoly(d.poly, x, z));
}

/** Every street end of the plan, classified (towpaths aside: they run beside the canal, under its bridges). */
export function townStreetEnds(plan: Pick<TownPlan, "streets"> & {destinations?: TownDestination[]}, destinations: readonly TownDestination[] = plan.destinations ?? []): StreetEnd[] {
    const streets = plan.streets.filter((s) => s.kind !== "towpath");
    const out: StreetEnd[] = [];
    for (const s of streets) {
        for (const which of ["start", "end"] as const) {
            const {p, u} = endOf(s, which);
            let kind: StreetEndKind = "grass";
            let other: string | null = null;
            // Inside a place it leads to (a plaza paved round its ends, the quay's water, a gate).
            const d = destinations.find((q) => inDestination(q, p.x, p.z));
            if (d) {
                kind = "destination";
                other = d.id;
            }
            // Another street's end on this one's: two streets meeting end to end.
            if (kind === "grass") {
                const m = meeting(streets, s, p, u, () => 0.75);
                if (m) {
                    kind = m.kind;
                    other = m.with;
                }
            }
            // On another street's line, that street running on past it by its own half width either way (a T, or a path
            // run on past the corner it turns: its end square covered).
            if (kind === "grass") {
                for (const o of streets) {
                    if (o === s) continue;
                    const reach = o.width / 2 + (s.kind === "path" || s.kind === "zoo_path" ? o.pavement : 0) + ON;
                    if (polylineDistance(o.line, p.x, p.z) > reach) continue;
                    const a = o.line[0];
                    const b = o.line[o.line.length - 1];
                    if (Math.min(Math.hypot(a.x - p.x, a.z - p.z), Math.hypot(b.x - p.x, b.z - p.z)) < s.width / 2 - 0.01) continue;
                    kind = "junction";
                    other = o.id;
                    break;
                }
            }
            // Another street's end close by (within the wider's half width): still two ends meeting.
            if (kind === "grass") {
                const m = meeting(streets, s, p, u, (o) => Math.max(s.width, o.width) / 2 + MEET);
                if (m) {
                    kind = m.kind;
                    other = m.with;
                }
            }
            out.push({street: s.id, end: which, x: p.x, z: p.z, ux: u.x, uz: u.z, kind, with: other});
        }
    }
    return out;
}

/**
 * The corners to draw round: each pair of ends meeting at an angle once (the first street's end, the second's), with
 * both streets, for `render/streets.ts`; and each continuation bent by more than 2° (the wedge on its outside).
 */
export function townCorners(plan: Pick<TownPlan, "streets"> & {destinations?: TownDestination[]}): Array<{a: StreetEnd; b: StreetEnd; sa: Street; sb: Street}> {
    const ends = townStreetEnds(plan);
    const byId = new Map(plan.streets.map((s) => [s.id, s]));
    const out: Array<{a: StreetEnd; b: StreetEnd; sa: Street; sb: Street}> = [];
    const seen = new Set<string>();
    for (const a of ends) {
        if ((a.kind !== "corner" && a.kind !== "continuation") || !a.with) continue;
        const b = ends.find((e) => e.street === a.with && e.kind === a.kind && e.with === a.street && Math.hypot(e.x - a.x, e.z - a.z) < 6);
        if (!b) continue;
        // (Two strips in line, cut flat, butt together; bent by more than 2°, the wedge between them is drawn too.)
        if (a.kind === "continuation" && Math.acos(Math.max(-1, Math.min(1, a.ux * b.ux + a.uz * b.uz))) > STRAIGHT) continue;
        const key = [`${a.street}:${a.end}`, `${b.street}:${b.end}`].sort().join("|");
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({a, b, sa: byId.get(a.street)!, sb: byId.get(b.street)!});
    }
    return out;
}
