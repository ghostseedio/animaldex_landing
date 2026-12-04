/**
 * The agreement fixtures (lane PC-LIVE-TERRAIN, lanes.json "Done"): moves on the islands' real terrain that the page's
 * mover and the server's validator must both accept or both refuse.
 *
 * `agreementCases(island, terrain)` builds them from the terrain itself by a fixed search (row by row from the island's
 * corner, the first place that shows each rule), so every view that agrees with the atlas gets the same cases and they
 * never go stale with the island. A judge answers one case, `accept` or `refuse` (with why): `serverJudge` is the
 * validator's (`validate.ts`, a client's 10 Hz poses at 0.8 of the cap), `moverJudge` the core mover's (`movement.ts`,
 * held input at 60 Hz). Lane PC-SCENE-MODULES runs its own mover through `runAgreement`.
 */

import {abilitiesOf} from "@/ark-control/species";
import {capFor, type AnimalFacts} from "@/ark-control/rules";
import {CELL, penKind, standingCell, underEave, type Terrain, type TerrainCell} from "@/ark-control/terrain";
import type {Solid} from "@/ark-control/solids";
import {newMotion, validatePose} from "@/ark-control/validate";
import {NO_INPUT, onWire, startMover, stepMover, wireUnit, type ControlInput, type MoveContext, type MoverState} from "@/ark-control/movement";
import {decodeBinary, encodePose, type Clip, type Mode} from "@/ark-control/protocol";
import {maxSlopeFor} from "@/ark-control/species";
import type {IslandId} from "@/ark-control/islands";

export type AgreementPoint = {x: number; y: number; z: number};

export type AgreementCase = {
    name: string;
    island: IslandId;
    slug: string;
    facts: AnimalFacts;
    mode: Mode;
    clip: Clip;
    from: AgreementPoint;
    to: AgreementPoint;
    expect: "accept" | "refuse";
    /** The rule it shows. */
    rule: string;
};

export type AgreementVerdict = {verdict: "accept" | "refuse"; why: string};
export type AgreementJudge = (c: AgreementCase, terrain: Terrain) => AgreementVerdict;

type Run = {cells: TerrainCell[]; x: number; z: number; dx: number; dz: number};

const DIRS: Array<[number, number]> = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1]
];

/** The first straight run of `len + 1` cell middles (1 m apart) that passes `test`, scanning from the island's corner. */
function findRun(t: Terrain, len: number, test: (cells: TerrainCell[], at: {x: number; z: number; dx: number; dz: number}) => boolean, stride = 2): Run | null {
    const n = Math.round(t.half * 2);
    const middle = (i: number) => -t.half + i + 0.5;
    for (let j = 0; j < n; j += stride) {
        for (let i = 0; i < n; i += stride) {
            for (const [dx, dz] of DIRS) {
                const cells: TerrainCell[] = [];
                for (let k = 0; k <= len; k++) {
                    const c = t.cell(middle(i) + dx * k, middle(j) + dz * k);
                    if (!c) break;
                    cells.push(c);
                }
                if (cells.length === len + 1 && test(cells, {x: middle(i), z: middle(j), dx, dz})) return {cells, x: middle(i), z: middle(j), dx, dz};
            }
        }
    }
    return null;
}

const walkable = (c: TerrainCell) => Boolean(c.flags & CELL.WALK) && c.depth <= 0 && c.slope < 0.4;
const at = (r: Run, k: number) => ({x: r.x + r.dx * k, z: r.z + r.dz * k});

function onGround(t: Terrain, p: {x: number; z: number}): AgreementPoint {
    return {x: p.x, y: standingCell(t, p.x, p.z, "ground").ground, z: p.z};
}

/**
 * Whether a body of this kind walking the straight line touches no solid (`solids.ts`'s own shapes, a hand's breadth
 * wider than the body): the fixtures' runs that must be open are picked by it, so a run's verdict is about the rule it
 * shows, not a hedge it happens to cross.
 */
function clearOfSolids(t: Terrain, slug: string, from: {x: number; z: number}, to: {x: number; z: number}): boolean {
    if (!t.solids) return true;
    const a = abilitiesOf(slug);
    return !t.solids.sweep(from.x, from.z, to.x, to.z, (f) => t.height(from.x + (to.x - from.x) * f, from.z + (to.z - from.z) * f), {radius: a.radius + 0.1, height: a.height});
}

/**
 * A straight walk through the middle of the first solid that passes `pick` (the island's own list, in its order): from
 * `reach` m before it to `reach` m past it, square to a fence or a box's long side, both ends open ground out of pens.
 */
function throughSolid(t: Terrain, slug: string, pick: (s: Solid) => boolean, reach = 3): {from: AgreementPoint; to: AgreementPoint; solid: Solid} | null {
    for (const solid of t.solids?.list ?? []) {
        if (!pick(solid)) continue;
        let x: number, z: number, nx: number, nz: number;
        if (solid.shape === "segment") {
            x = (solid.ax + solid.bx) / 2;
            z = (solid.az + solid.bz) / 2;
            const l = Math.hypot(solid.bx - solid.ax, solid.bz - solid.az) || 1;
            nx = -(solid.bz - solid.az) / l;
            nz = (solid.bx - solid.ax) / l;
        } else if (solid.shape === "box") {
            x = solid.x;
            z = solid.z;
            // (Across its short side: local z, turned back to the world.)
            const shortZ = solid.hz1 - solid.hz0 <= solid.hx1 - solid.hx0;
            nx = shortZ ? solid.sin : solid.cos;
            nz = shortZ ? solid.cos : -solid.sin;
        } else {
            x = solid.x;
            z = solid.z;
            nx = 1;
            nz = 0;
        }
        // (A box's half across the way it is crossed: its start and end outside it, not inside a long rock.)
        const r = solid.shape === "circle" || solid.shape === "segment" ? solid.r : solid.hz1 - solid.hz0 <= solid.hx1 - solid.hx0 ? Math.max(-solid.hz0, solid.hz1) : Math.max(-solid.hx0, solid.hx1);
        const d = reach + r;
        const from = {x: x - nx * d, z: z - nz * d};
        const to = {x: x + nx * d, z: z + nz * d};
        const a = t.cell(from.x, from.z);
        const b = t.cell(to.x, to.z);
        if (!a || !b || !walkable(a) || !walkable(b) || a.pen !== 0 || b.pen !== 0 || Math.abs(a.height - b.height) > 0.6) continue;
        // (Nothing else in the way: the walk up to it, and on from it, is open.)
        const before = {x: x - nx * (r + 0.6), z: z - nz * (r + 0.6)};
        if (!clearOfSolids(t, slug, from, before)) continue;
        return {from: onGround(t, from), to: onGround(t, to), solid};
    }
    return null;
}

function facts(slug: string, more: Partial<AnimalFacts> = {}): AnimalFacts {
    return {id: `agreement-${slug}`, slug, zone: "grassland", area: null, enclosure: null, ...more};
}

/**
 * The cases for one island. On the town, `zoo` names the enclosure its zoo cases use (default: the first big cats'
 * open, then any); every case is skipped (not made up) where the island has no place for it.
 */
export function agreementCases(island: IslandId, t: Terrain): AgreementCase[] {
    const out: AgreementCase[] = [];
    const ground = (name: string, rule: string, slug: string, f: AnimalFacts, r: Run | null, len: number, expect: "accept" | "refuse", clip: Clip = "walk") => {
        if (!r) return;
        out.push({name, island, slug, facts: f, mode: "ground", clip, from: onGround(t, at(r, 0)), to: onGround(t, at(r, len)), expect, rule});
    };
    const air = (name: string, rule: string, slug: string, f: AnimalFacts, r: Run | null, len: number, y: (c: TerrainCell) => number, expect: "accept" | "refuse") => {
        if (!r) return;
        const yy = y(r.cells[0]);
        out.push({name, island, slug, facts: f, mode: "air", clip: "flap", from: {...at(r, 0), y: yy}, to: {...at(r, len), y: yy}, expect, rule});
    };
    const flat = (cells: TerrainCell[]) => Math.max(...cells.map((c) => c.height)) - Math.min(...cells.map((c) => c.height)) < 0.6;

    // Everywhere: open ground, and a wall, a trunk or a rock in the way.
    ground("a fox trots across open ground", "walk on open ground", "red-fox", facts("red-fox"), findRun(t, 6, (c, p) => c.every((x) => walkable(x) && x.pen === 0) && flat(c) && clearOfSolids(t, "red-fox", p, at({cells: c, ...p}, 6))), 6, "accept");
    ground("a fox walks into something solid", "blocked cells (trunks, rocks, walls, buildings)", "red-fox", facts("red-fox"), findRun(t, 3, (c) => c.slice(0, 3).every((x) => walkable(x) && x.pen === 0) && flat(c.slice(0, 3)) && Boolean(c[3].flags & CELL.BLOCKED)), 3, "refuse");
    // A flyer into a roof or a drawn rock lower than its top (the flight floor); not under an overhang, where it is in the
    // air under the roof (PC-FEEL item 4: `underEave`).
    air("a sparrow flies into what stands higher than it", "the flight floor (roofs, rocks)", "house-sparrow", facts("house-sparrow"), findRun(t, 3, (c, p) => c.slice(0, 3).every((x) => walkable(x) && x.pen === 0 && (x.floor ?? x.height) <= x.height + 0.05) && flat(c.slice(0, 3)) && (c[3].floor ?? c[3].height) > Math.max(...c.slice(0, 3).map((x) => x.height)) + 1.6 && penKind(c[3].pen) !== "zoo" && underEave(t, c[3], p.x + p.dx * 3, p.z + p.dz * 3, c[0].height + 0.7) === null), 3, (c) => c.height + 0.7, "refuse");
    // The solids as drawn (review finding 1): a hedge a dog can't push through, a trunk, the falls' cliff.
    const solidCase = (name: string, rule: string, slug: string, hit: ReturnType<typeof throughSolid>) => {
        if (hit) out.push({name: `${name} (${hit.solid.id})`, island, slug, facts: facts(slug), mode: "ground", clip: "walk", from: hit.from, to: hit.to, expect: "refuse", rule});
    };
    const dog = abilitiesOf("domestic-dog");
    solidCase("a dog walks into a hedge", "solids: a hedge's gap is narrower than a dog", "domestic-dog", throughSolid(t, "domestic-dog", (s) => s.kind === "fence" && s.gap > 0 && s.gap < dog.radius * 2 && s.shape === "segment" && s.y1 - s.y0 > 0.6));
    solidCase("a fox walks into a tree's trunk", "solids: trunks", "red-fox", throughSolid(t, "red-fox", (s) => s.kind === "trunk" && s.gap === 0 && s.y1 - s.y0 > 1));
    if (island === "wild") solidCase("a fox walks into the falls' cliff", "solids: the falls' cliff blocks", "red-fox", throughSolid(t, "red-fox", (s) => s.kind === "cliff", 2));
    // A deck (a bridge, a breakwater's walkway, review finding 4): a walker crosses on it, over the water.
    const deckRun = findRun(t, 10, (c, p) => walkable(c[0]) && walkable(c[10]) && c[0].pen === 0 && c[10].pen === 0 && c.slice(1, 10).every((x) => (walkable(x) && !(x.flags & CELL.WATER)) || Boolean(x.flags & CELL.DECK)) && c.some((x) => Boolean(x.flags & CELL.DECK)) && clearOfSolids(t, "domestic-dog", p, {x: p.x + p.dx * 10, z: p.z + p.dz * 10}), 1);
    ground("a dog crosses a deck over the water", "decks: a walker on a bridge or a breakwater", "domestic-dog", facts("domestic-dog"), deckRun, 10, "accept");
    // A fish: open water, and the shore.
    const deep = (c: TerrainCell) => c.depth > 2.5 && Boolean(c.flags & CELL.WATER);
    const fish = facts("atlantic-salmon", {zone: "open_ocean"});
    const sea = findRun(t, 6, (c) => c.every(deep));
    if (sea) out.push({name: "a salmon swims in deep water", island, slug: "atlantic-salmon", facts: fish, mode: "swim", clip: "swim", from: {...at(sea, 0), y: (sea.cells[0].surface ?? 0) - 1}, to: {...at(sea, 6), y: (sea.cells[0].surface ?? 0) - 1}, expect: "accept", rule: "swim under water"});
    const shore = findRun(t, 4, (c) => c.slice(0, 2).every(deep) && c[4].depth <= 0);
    if (shore) out.push({name: "a salmon swims onto the shore", island, slug: "atlantic-salmon", facts: fish, mode: "swim", clip: "swim", from: {...at(shore, 0), y: (shore.cells[0].surface ?? 0) - 1}, to: {...at(shore, 4), y: (shore.cells[0].surface ?? 0) - 1}, expect: "refuse", rule: "fish never leave the water"});

    if (island !== "town" || !t.penInfo) return out;
    const penInfo = t.penInfo.bind(t);
    const pens = (kind: "zoo" | "farm" | "house") => (t.pens ?? []).filter((p) => p.kind === kind).map((p) => p.pen);
    const zooPens = pens("zoo");
    // D4: a zoo animal in its enclosure, at its fence; nobody else in. (The zoo's fences are solid in the colliders too,
    // so the runs across them are 8 m: from the open ground on one side to the other's.)
    const ends = (c: TerrainCell[]) => flat([c[0], c[1], c[c.length - 1]]);
    const across = (len: number, from: (x: TerrainCell) => boolean, to: (x: TerrainCell) => boolean) => findRun(t, len, (c) => c.slice(0, 2).every(from) && to(c[len]) && ends(c));
    const clearSky = (x: TerrainCell) => (x.floor ?? x.height) <= x.height + 0.05;
    const open = zooPens.map((p) => ({p, info: penInfo(p)!})).filter((x) => !x.info.roofed);
    for (const {p, info} of open) {
        const lion = facts("african-lion", {zone: "grassland", area: "zoo", enclosure: info.keys[0], pen: p});
        const inside = findRun(t, 4, (c) => c.every((x) => walkable(x) && x.pen === p) && flat(c));
        const fence = across(8, (x) => walkable(x) && x.pen === p, (x) => walkable(x) && x.pen === 0);
        const into = across(8, (x) => walkable(x) && x.pen === 0 && clearSky(x), (x) => walkable(x) && x.pen === p);
        if (!inside || !fence || !into) continue;
        ground(`a zoo lion walks about its enclosure (${info.keys[0]})`, "D4: a zoo animal within its enclosure", "african-lion", lion, inside, 4, "accept");
        ground(`the zoo lion walks out through its fence (${info.keys[0]})`, "D4: a zoo animal never leaves its enclosure", "african-lion", lion, fence, 8, "refuse");
        ground(`a fox walks into a zoo enclosure (${info.keys[0]})`, "D4: no one else enters an enclosure", "red-fox", facts("red-fox"), into, 8, "refuse");
        air(`a sparrow flies over an open enclosure, clear of its fence (${info.keys[0]})`, "D4: a flyer may cross over an open enclosure", "house-sparrow", facts("house-sparrow"), into, 8, (c) => c.height + info.top + 2.5, "accept");
        air(`a sparrow flies in low over the fence (${info.keys[0]})`, "D4: not into the enclosure under its fence's top", "house-sparrow", facts("house-sparrow"), into, 8, (c) => c.height + info.top * 0.5, "refuse");
        break;
    }
    const roofed = zooPens.map((p) => ({p, info: penInfo(p)!})).find((x) => x.info.roofed && !x.info.cap && x.info.top > 4);
    if (roofed) {
        const {p, info} = roofed;
        const bird = facts("scarlet-macaw", {zone: "rainforest", area: "zoo", enclosure: info.keys[0], pen: p});
        const inside = findRun(t, 4, (c) => c.every((x) => x.pen === p && !(x.flags & CELL.BLOCKED) && x.depth <= 0) && flat(c));
        air(`an aviary's macaw flies under its net (${info.keys[0]})`, "§12.6: zoo flyers fly in aviaries, under the roof", "scarlet-macaw", bird, inside, 4, (c) => c.height + info.top / 2, "accept");
        air(`an aviary's macaw flies at its net (${info.keys[0]})`, "§12.6: never over the net", "scarlet-macaw", bird, inside, 4, (c) => c.height + info.top + 0.5, "refuse");
        const toAviary = across(8, (x) => walkable(x) && x.pen === 0 && clearSky(x), (x) => x.pen === p);
        air(`a sparrow flies into an aviary (${info.keys[0]})`, "D4: no one else into an enclosure, nor in through a net", "house-sparrow", facts("house-sparrow"), toAviary, 8, (c) => c.height + info.top * 0.5, "refuse");
        // (Over its roof, clear of it as over an open enclosure's fence: D4 forbids going in, not flying over: review finding 8.)
        air(`a sparrow flies over an aviary's roof (${info.keys[0]})`, "D4: a flyer may cross over a roofed enclosure", "house-sparrow", facts("house-sparrow"), toAviary, 8, (c) => c.height + info.top + 2.5, "accept");
    }
    // §12.6: a zoo pool's swimmer in its pool (its water at the pool's own level); a walker never in the pool's bed.
    for (const p of zooPens) {
        const info = penInfo(p)!;
        if (!info.keys.some((k) => k.startsWith("penguin_seal_pools"))) continue;
        const pool = findRun(t, 2, (c) => c.every((x) => x.pen === p && Boolean(x.flags & CELL.WATER) && x.depth > 0.25), 1);
        if (!pool) continue;
        const penguin = facts("adelie-penguin", {zone: "polar", area: "zoo", enclosure: info.keys[0], pen: p});
        out.push({name: `a penguin paddles in its pool (${info.keys[0]})`, island, slug: "adelie-penguin", facts: penguin, mode: "paddle", clip: "paddle", from: {...at(pool, 0), y: pool.cells[0].surface ?? pool.cells[0].height}, to: {...at(pool, 2), y: pool.cells[2].surface ?? pool.cells[2].height}, expect: "accept", rule: "§12.6: a zoo swimmer in its pool"});
        break;
    }
    for (const p of zooPens) {
        const info = penInfo(p)!;
        if (!info.keys.some((k) => k.startsWith("bears_wolves"))) continue;
        const bed = findRun(t, 6, (c) => c.slice(0, 2).every((x) => walkable(x) && x.pen === p) && Boolean(c[6].flags & CELL.WATER) && c[6].pen === p && ends([c[0], c[1], c[1]]));
        // (The pool's rim as drawn, 0.6 m over the ground, is stood on and stepped over within a body's step up (lane
        // SURFACES, coordinator 70, 2026-12-03: "match the drawn rim exactly ... every pool kind must be able to get
        // out"): a bear (0.63 m) climbs over it, into the water wading and out again (`ark-control-water.test.ts`, every
        // pose through the server's check); a wolf (0.25 m) is kept out. A bear on its feet, as this case walked it,
        // was the rim's box under the water, not the rim.)
        const wolf = facts("grey-wolf", {zone: "woodland", area: "zoo", enclosure: info.keys[0], pen: p});
        ground(`a wolf walks into the bears' pool (${info.keys[0]})`, "§12.6: the pool's rim keeps out a walker that can't step onto it", "grey-wolf", wolf, bed, 6, "refuse");
        break;
    }
    // DECISIONS #10: a farm animal on its farm's land; a raid's hunter may go in.
    for (const p of pens("farm")) {
        const info = penInfo(p)!;
        const goat = facts("domestic-goat", {zone: "farm_garden", area: "farm", pen: p});
        const inside = findRun(t, 4, (c) => c.every((x) => walkable(x) && x.pen === p) && flat(c));
        const off = findRun(t, 4, (c) => c.slice(0, 2).every((x) => walkable(x) && x.pen === p) && walkable(c[4]) && c[4].pen === 0 && c.every(walkable) && flat(c));
        const into = findRun(t, 4, (c, q) => c.slice(0, 2).every((x) => walkable(x) && x.pen === 0) && c[4].pen === p && c.every(walkable) && flat(c) && clearOfSolids(t, "red-fox", q, {x: q.x + q.dx * 4, z: q.z + q.dz * 4}));
        if (!inside || !off || !into) continue;
        ground(`a goat walks across its farm's land (${info.keys[0]})`, "#10: a farm animal on its farm", "domestic-goat", goat, inside, 4, "accept");
        ground(`the goat walks off its farm (${info.keys[0]})`, "#10: a farm animal stays on its farm", "domestic-goat", goat, off, 4, "refuse");
        ground(`a fox walks onto a farm (${info.keys[0]})`, "a farm raid's hunter goes in (§8.4)", "red-fox", facts("red-fox"), into, 4, "accept", "run");
        break;
    }
    // Pets roam the town: a garden bounds no one.
    for (const p of pens("house").slice(0, 400)) {
        const out1 = findRun(t, 4, (c) => c.slice(0, 2).every((x) => walkable(x) && x.pen === p) && c[4].pen === 0 && c.every(walkable) && flat(c), 1);
        if (!out1) continue;
        ground("a dog walks out of its garden into the street", "D4: pets roam their gardens and the town", "domestic-dog", facts("domestic-dog", {zone: "farm_garden", area: "house"}), out1, 4, "accept");
        break;
    }
    return out;
}

/** The validator's verdict on a case: a client's poses at 10 Hz, at 0.8 of its cap, from `from` to `to`. */
export const serverJudge: AgreementJudge = (c, terrain) => {
    const a = abilitiesOf(c.slug);
    const ctx = {a, facts: c.facts, terrain, sig: null};
    const yaw = Math.atan2(c.to.x - c.from.x, c.to.z - c.from.z);
    const t0 = 1_000_000;
    const m = newMotion({x: c.from.x, y: c.from.y, z: c.from.z, yaw, pitch: 0, roll: 0, mode: c.mode, clip: c.clip, speed: 0}, t0);
    const d = Math.hypot(c.to.x - c.from.x, c.to.z - c.from.z);
    const v = Math.max(capFor(a, c.mode, c.clip, null) * 0.8, 0.2);
    const steps = Math.max(1, Math.ceil(d / (v * 0.1)));
    for (let i = 1; i <= steps; i++) {
        const f = i / steps;
        const x = c.from.x + (c.to.x - c.from.x) * f;
        const z = c.from.z + (c.to.z - c.from.z) * f;
        const y = c.mode === "ground" ? standingCell(terrain, x, z, "ground").ground : c.from.y + (c.to.y - c.from.y) * f;
        const now = t0 + Math.round((i * d) / steps / v * 1000);
        const verdict = validatePose(m, {seq: i & 0xffff, t: now, x, y, z, yaw, pitch: 0, roll: 0, mode: c.mode, clip: c.clip, speed: v, flags: 0}, now, ctx);
        if (verdict.kind === "reject") return {verdict: "refuse", why: `${verdict.reason} at ${(f * d).toFixed(1)} m`};
    }
    return {verdict: "accept", why: `${steps} poses`};
};

/** The core mover's verdict on a case: its input held toward `to` at 60 Hz until it gets there or is stopped. */
export const moverJudge: AgreementJudge = (c, terrain) => {
    const a = abilitiesOf(c.slug);
    const ctx = {a, facts: c.facts, terrain, sig: null};
    const dx = c.to.x - c.from.x;
    const dz = c.to.z - c.from.z;
    const d = Math.hypot(dx, dz);
    let s = startMover({x: c.from.x, y: c.from.y, z: c.from.z, yaw: Math.atan2(dx, dz), mode: c.mode}, ctx);
    const input = {...NO_INPUT, dirX: dx / d, dirZ: dz / d, amount: 1, run: c.clip === "run" || c.clip === "sprint", sprint: c.clip === "sprint", flap: c.mode === "air"};
    const limit = Math.ceil((d / Math.max(capFor(a, c.mode, c.clip, null) * 0.3, 0.1) + 2) * 60);
    for (let i = 0; i < limit; i++) {
        s = stepMover(s, input, 1 / 60, ctx);
        if (s.blocked) return {verdict: "refuse", why: `${s.blocked} at ${(((s.x - c.from.x) * dx + (s.z - c.from.z) * dz) / d).toFixed(1)} m`};
        if (((s.x - c.from.x) * dx + (s.z - c.from.z) * dz) / d >= d) return {verdict: "accept", why: `${i + 1} steps`};
    }
    return {verdict: "refuse", why: `stopped short at ${(((s.x - c.from.x) * dx + (s.z - c.from.z) * dz) / d).toFixed(1)} of ${d.toFixed(1)} m`};
};

/** Every case a judge gets wrong (its verdict against the case's), with why. */
export function runAgreement(cases: readonly AgreementCase[], terrain: Terrain, judge: AgreementJudge): Array<{name: string; expect: string; got: string; why: string}> {
    const out: Array<{name: string; expect: string; got: string; why: string}> = [];
    for (const c of cases) {
        const v = judge(c, terrain);
        if (v.verdict !== c.expect) out.push({name: c.name, expect: c.expect, got: v.verdict, why: v.why});
    }
    return out;
}

// MARK: Edges (lane PC-EDGES)

/**
 * An edge case: a player who keeps steering into an edge (a shore, a wall, a trunk, a rock, the cliff, a bank too steep,
 * a pen's fence, the paddle limit, a fish at the shore, a flyer low at a rock's side). The page's mover runs at a page's
 * uneven frame rate with its input held toward `toward`, swinging `slant` either side (so it slides along the edge),
 * running (or sprinting) for a moment then walking, again and again (a player tapping run at the shore), and
 * sends a pose every 0.1 s through the wire (`encodePose` / `decodeBinary`: the centimetre grid) to the server's validator,
 * taking each correction as the page does. It must be stopped by the edge (or the fixture shows nothing) and never
 * corrected: pushing into an edge is never a rejection.
 */
export type EdgeCase = {
    name: string;
    island: IslandId;
    slug: string;
    facts: AnimalFacts;
    mode: Mode;
    from: AgreementPoint;
    toward: {x: number; z: number};
    run: boolean;
    sprint?: boolean;
    /** Deep water already paddled (m), on both sides (a fox far out on the lake). */
    paddled?: number;
    /** False: it runs along the edge, in and out of it, and need not be stopped by it. */
    mustStop?: boolean;
    /** How far either side of straight at it the steering swings (rad). */
    slant: number;
    seconds: number;
    edge: "wall" | "solid" | "cliff" | "steep" | "shore" | "paddle" | "fish" | "fence" | "air";
    rule: string;
};

export type EdgeResult = {poses: number; rejections: string[]; stumbles: number; ended: boolean; stopped: boolean};

/**
 * A page's frames: about 60 a second, unevenly, with a busy phone's hitches (a tenth of a second, a quarter: the load
 * test's bots step at 10 Hz), the same every run.
 */
const FRAMES_S = [1 / 60, 1 / 60, 1 / 48, 1 / 72, 1 / 60, 1 / 30, 1 / 60, 1 / 90, 1 / 55, 1 / 66, 0.1, 1 / 60, 1 / 60, 0.1, 0.1, 1 / 45, 0.25, 1 / 60];
/** Its 10 Hz pose timer, as unevenly (a late timer, then one early), the same every run (s). */
const SENDS_S = [0.1, 0.1, 0.14, 0.06, 0.1, 0.17, 0.05, 0.1, 0.12, 0.08];

export type EdgeStep = (s: MoverState, input: ControlInput, dt: number, ctx: MoveContext) => MoverState;

/**
 * One edge case through the mover (`step`: the core's, or a page's) and the validator, as `EdgeCase` says: the mover on
 * `terrain` (a page's own view of the island), the validator on `server` (the server's; the same by default).
 */
export function pushEdge(c: EdgeCase, terrain: Terrain, step: EdgeStep = stepMover, server: Terrain = terrain): EdgeResult {
    const a = abilitiesOf(c.slug);
    const ctx = {a, facts: c.facts, terrain, sig: null};
    const serverCtx = {...ctx, terrain: server};
    const unit = wireUnit(terrain);
    const heading = Math.atan2(c.toward.x - c.from.x, c.toward.z - c.from.z);
    let s: MoverState = {...startMover({x: c.from.x, y: c.from.y, z: c.from.z, yaw: heading, mode: c.mode}, ctx), paddled: c.paddled ?? 0};
    const t0 = 1_000_000;
    const m = newMotion({x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: 0, roll: 0, mode: s.mode, clip: s.clip, speed: 0}, t0);
    m.paddled = c.paddled ?? 0;
    const out: EdgeResult = {poses: 0, rejections: [], stumbles: 0, ended: false, stopped: false};
    let t = 0;
    let since = 0;
    let seq = 0;
    for (let k = 0; t < c.seconds; k++) {
        const dt = FRAMES_S[k % FRAMES_S.length];
        t += dt;
        const yaw = heading + c.slant * Math.cos(t * 0.8);
        s = step(s, {...NO_INPUT, dirX: Math.sin(yaw), dirZ: Math.cos(yaw), amount: 1, run: c.run && k % 50 < 32, sprint: Boolean(c.sprint) && k % 50 < 32, flap: c.mode === "air"}, dt, ctx);
        if (s.blocked) out.stopped = true;
        since += dt;
        if (since < SENDS_S[seq % SENDS_S.length]) continue;
        since = 0;
        seq = (seq + 1) & 0xffff;
        const clientMs = t0 + Math.round(t * 1000);
        const sent = decodeBinary(encodePose({...s, seq, t: clientMs, flags: 0}, unit), unit);
        if (sent?.type !== "pose") throw new Error("the wire refused a pose");
        const now = clientMs + 40;
        const v = validatePose(m, {...sent.pose, t: clientMs}, now, serverCtx);
        out.poses++;
        if (v.kind !== "reject") continue;
        out.rejections.push(`${v.reason} at ${t.toFixed(2)} s (${s.mode} ${s.x.toFixed(3)}, ${s.z.toFixed(3)})`);
        if (v.stumble) out.stumbles++;
        if (v.end) out.ended = true;
        // (The page puts its animal where the server kept it: the correction, on the wire.)
        const kept = onWire(m.last, unit);
        s = {...s, x: kept.x, y: kept.y, z: kept.z, yaw: m.last.yaw, mode: m.last.mode, speed: 0};
    }
    return out;
}

/** Every edge case that went wrong: corrected, ended, or never stopped by its edge (then it shows nothing). */
export function runEdges(cases: readonly EdgeCase[], terrain: Terrain, step: EdgeStep = stepMover, server: Terrain = terrain): Array<{name: string; problem: string}> {
    const out: Array<{name: string; problem: string}> = [];
    for (const c of cases) {
        const r = pushEdge(c, terrain, step, server);
        if (r.rejections.length) out.push({name: c.name, problem: `${r.rejections.length} corrections in ${r.poses} poses: ${r.rejections.slice(0, 3).join("; ")}`});
        else if (r.ended) out.push({name: c.name, problem: "the session ended"});
        else if (!r.stopped && c.mustStop !== false) out.push({name: c.name, problem: "never stopped by its edge"});
    }
    return out;
}

/**
 * The edge cases for one island, found on its own terrain by the same fixed search as the agreement cases (skipped,
 * never made up, where the island has no such place). Each edge is leaned on walking and running, straight at it and
 * at a slant.
 */
export function edgeCases(island: IslandId, t: Terrain): EdgeCase[] {
    const out: EdgeCase[] = [];
    const add = (name: string, edge: EdgeCase["edge"], rule: string, slug: string, f: AnimalFacts, mode: Mode, from: AgreementPoint | null, toward: {x: number; z: number} | null, seconds = 4, variants: Array<[boolean, number]> = [[false, 0], [true, 0.35]], more: Partial<EdgeCase> = {}) => {
        if (!from || !toward) return;
        for (const [run, slant] of variants) out.push({name: `${name}${run ? ", running" : ""}${slant ? ", at a slant" : ""}`, island, slug, facts: f, mode, from, toward, run, slant, seconds, edge, rule, ...more});
    };
    const fox = facts("red-fox", {zone: "woodland"});
    const flat = (cells: TerrainCell[]) => Math.max(...cells.map((c) => c.height)) - Math.min(...cells.map((c) => c.height)) < 0.6;
    const open = (c: TerrainCell) => walkable(c) && c.pen === 0;
    const runTo = (r: Run | null, k: number) => (r ? at(r, k) : null);
    const startOf = (r: Run | null) => (r ? onGround(t, at(r, 0)) : null);

    // A wall: a blocked cell (a building's, a trunk's) three metres on, blocked across its width (a cell blocks only at a
    // point inside a solid, `terrain.ts` cellAtPoint: a slant, a metre off at the wall, must still meet it).
    const across = (q: {x: number; z: number}, dx: number, dz: number) => [-1.2, -0.6, 0, 0.6, 1.2].every((o) => Boolean((t.cell(q.x - dz * o, q.z + dx * o)?.flags ?? 0) & CELL.BLOCKED));
    const wall = findRun(t, 3, (c, p) => c.slice(0, 3).every(open) && flat(c.slice(0, 3)) && Boolean(c[3].flags & CELL.BLOCKED) && across(at({cells: c, ...p}, 3), p.dx, p.dz) && clearOfSolids(t, "red-fox", p, at({cells: c, ...p}, 2)));
    add("a fox leans on a blocked cell", "wall", "blocked cells: stopped, never corrected", "red-fox", fox, "ground", startOf(wall), runTo(wall, 3));
    // The solids: a trunk, a rock, the falls' cliff (the body against the shape, not the cell).
    const solidAt = (pick: (s: Solid) => boolean) => throughSolid(t, "red-fox", pick);
    const trunk = solidAt((s) => s.kind === "trunk" && s.gap === 0 && s.y1 - s.y0 > 1);
    add("a fox leans on a tree's trunk", "solid", "solids: stopped at the body's edge, never corrected", "red-fox", fox, "ground", trunk?.from ?? null, trunk ? {x: (trunk.from.x + trunk.to.x) / 2, z: (trunk.from.z + trunk.to.z) / 2} : null, 4, [[false, 0], [true, 0.25]]);
    const rock = solidAt((s) => s.kind === "rock" && s.gap === 0 && s.y1 - s.y0 > 0.8);
    add("a fox leans on a rock", "solid", "solids: stopped at the body's edge, never corrected", "red-fox", fox, "ground", rock?.from ?? null, rock ? {x: (rock.from.x + rock.to.x) / 2, z: (rock.from.z + rock.to.z) / 2} : null);
    if (island === "wild") {
        const cliff = throughSolid(t, "red-fox", (s) => s.kind === "cliff", 2);
        add("a fox leans on the falls' cliff", "cliff", "the cliff: stopped, never corrected", "red-fox", fox, "ground", cliff?.from ?? null, cliff ? {x: (cliff.from.x + cliff.to.x) / 2, z: (cliff.from.z + cliff.to.z) / 2} : null);
    }
    // A bank too steep to walk up (its rise over a metre more than the zone's slope allows).
    const up = maxSlopeFor("woodland");
    const steep = findRun(t, 4, (c, p) => c.slice(0, 3).every(open) && flat(c.slice(0, 3)) && !(c[3].flags & CELL.BLOCKED) && c[3].depth <= 0 && c[3].pen === 0 && c[3].height - c[2].height > up * 1.6 && clearOfSolids(t, "red-fox", p, at({cells: c, ...p}, 4)));
    add("a fox runs up a bank too steep", "steep", "the slope limit: stopped, never corrected", "red-fox", fox, "ground", startOf(steep), runTo(steep, 4));
    // The shore: a fox sprints into the lake (it brakes into the water, wades, paddles); far out, it paddles on past its
    // limit (then it may only turn back).
    const deep = (c: TerrainCell) => Boolean(c.flags & CELL.WATER) && c.depth > 0.6 && c.pen === 0 && !(c.flags & CELL.DECK);
    const lake = findRun(t, 12, (c, p) => c.slice(0, 4).every(open) && flat(c.slice(0, 4)) && c.slice(7, 12).every(deep) && clearOfSolids(t, "red-fox", p, at({cells: c, ...p}, 12)), 1);
    add("a fox sprints into the lake", "shore", "into the water at a sprint: braked, never corrected", "red-fox", fox, "ground", startOf(lake), runTo(lake, 12), 4, [[true, 0], [true, 0.6]], {sprint: true, mustStop: false});
    const far = findRun(t, 8, (c) => c.every(deep) && c.every((x, k) => k === 0 || x.depth > c[k - 1].depth + 0.02), 1);
    const paddler = abilitiesOf("red-fox");
    if (far) add("a fox paddles on past its paddle limit", "paddle", "the paddle limit: stopped, never corrected", "red-fox", fox, "paddle", {...at(far, 0), y: (far.cells[0].surface ?? far.cells[0].height) - Math.min(0.35 * paddler.D, far.cells[0].depth - 0.05)}, at(far, 8), 5, [[false, 0], [true, 0.7]], {paddled: 14});
    // A kind that can't swim at all walks into the water: stopped at its wading depth.
    const chicken = facts("domestic-chicken", {zone: "farm_garden"});
    const pond = findRun(t, 6, (c, p) => c.slice(0, 2).every(open) && c.slice(3, 6).every(deep) && clearOfSolids(t, "domestic-chicken", p, at({cells: c, ...p}, 6)), 1);
    add("a chicken walks into deep water", "shore", "a kind that can't swim stops at the shore, never corrected", "domestic-chicken", chicken, "ground", startOf(pond), runTo(pond, 6));
    // A deer at a river's edge, slanting along it (in and out of the shallows).
    const deer = facts("roe-deer", {zone: "woodland"});
    add("a deer runs along the water's edge", "shore", "the shore: ground, wade and paddle along it, never corrected", "roe-deer", deer, "ground", startOf(pond), runTo(pond, 6), 5, [[true, 1.2], [false, 1.4]], {mustStop: false});
    // A fish at the shore.
    const fishFacts = facts("atlantic-salmon", {zone: "open_ocean"});
    const sea = (c: TerrainCell) => c.depth > 2.5 && Boolean(c.flags & CELL.WATER);
    const beach = findRun(t, 5, (c) => c.slice(0, 2).every(sea) && c[5].depth <= 0);
    if (beach) add("a salmon swims at the shore", "fish", "fish never leave the water: stopped, never corrected", "atlantic-salmon", fishFacts, "swim", {...at(beach, 0), y: (beach.cells[0].surface ?? 0) - 1}, at(beach, 5));
    // A flyer low over the ground into what stands higher than it (a rock's side, a roof's edge).
    const sparrow = facts("house-sparrow");
    const rise = findRun(t, 3, (c) => c.slice(0, 3).every((x) => open(x) && (x.floor ?? x.height) <= x.height + 0.05) && flat(c.slice(0, 3)) && (c[3].floor ?? c[3].height) > Math.max(...c.slice(0, 3).map((x) => x.height)) + 1.6 && penKind(c[3].pen) !== "zoo");
    if (rise) add("a sparrow flies low into a rock's side", "air", "the flight floor: stopped, never corrected", "house-sparrow", sparrow, "air", {...at(rise, 0), y: rise.cells[0].height + 0.7}, at(rise, 3), 4, [[false, 0], [true, 0.15]]);

    if (island !== "town" || !t.penInfo) return out;
    const penInfo = t.penInfo.bind(t);
    for (const pen of (t.pens ?? []).filter((p) => p.kind === "zoo" && !p.roofed).map((p) => p.pen)) {
        const info = penInfo(pen)!;
        const lion = facts("african-lion", {zone: "grassland", area: "zoo", enclosure: info.keys[0], pen});
        const fence = findRun(t, 6, (c) => c.slice(0, 3).every((x) => walkable(x) && x.pen === pen) && flat(c.slice(0, 3)) && c[6].pen !== pen);
        const into = findRun(t, 6, (c, p) => c.slice(0, 3).every((x) => open(x)) && flat(c.slice(0, 3)) && c[6].pen === pen && clearOfSolids(t, "red-fox", p, at({cells: c, ...p}, 2)));
        if (!fence || !into) continue;
        add(`a zoo lion leans on its fence (${info.keys[0]})`, "fence", "D4: kept in, never corrected", "african-lion", lion, "ground", startOf(fence), runTo(fence, 6));
        add(`a fox leans on a zoo's fence from outside (${info.keys[0]})`, "fence", "D4: kept out, never corrected", "red-fox", fox, "ground", startOf(into), runTo(into, 6));
        break;
    }
    for (const pen of (t.pens ?? []).filter((p) => p.kind === "farm").map((p) => p.pen)) {
        const info = penInfo(pen)!;
        const goat = facts("domestic-goat", {zone: "farm_garden", area: "farm", pen});
        const off = findRun(t, 5, (c) => c.slice(0, 3).every((x) => walkable(x) && x.pen === pen) && flat(c.slice(0, 3)) && c[5].pen !== pen);
        if (!off) continue;
        add(`a goat leans on its farm's edge (${info.keys[0]})`, "fence", "#10: kept on its farm, never corrected", "domestic-goat", goat, "ground", startOf(off), runTo(off, 5));
        break;
    }
    const dog = abilitiesOf("domestic-dog");
    const hedge = throughSolid(t, "domestic-dog", (s) => s.kind === "fence" && s.gap > 0 && s.gap < dog.radius * 2 && s.shape === "segment" && s.y1 - s.y0 > 0.6);
    add("a dog leans on a hedge", "solid", "solids: a hedge stops a dog, never corrected", "domestic-dog", facts("domestic-dog"), "ground", hedge?.from ?? null, hedge ? {x: (hedge.from.x + hedge.to.x) / 2, z: (hedge.from.z + hedge.to.z) / 2} : null);
    return out;
}
