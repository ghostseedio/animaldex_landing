import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import test from "node:test";
import base from "@/ark-scene/fixtures/snapshot-v2.json";
import {withArkIslandsFixture} from "@/ark-scene/fixtures/islands";
import {decodeArkSnapshot} from "@/ark-scene/snapshot";
import {arkIslandSnapshot} from "@/lib/ark-islands";
import {hashText, hashTextOn, hashTextPrefix, polylineDistance, polylineNearest, polylineWithin, type Poly, type Pt} from "@/ark-scene/islands/town/geom";
import {CANAL, CANAL_WIDTH, townPlan} from "@/ark-scene/islands/town/plan";

/**
 * The town's prebuild made fast (T3, after the islands release: the town's worker took 35-102 s on the dev page under
 * load): the same town, to the bit. The polyline searches skip by bounds and must answer exactly as the plain scan
 * did; FNV-1a's shared prefixes are hashed once and must hash the same; and the town's prebuild (plan, areas, ground,
 * scenery and buildings, zoo, places) on the fixture must digest as it did before the change.
 */

/** The plain scan `polylineNearest` was before (ark-next bcb5eca9): the definition the fast one must match to the bit. */
function plainNearest(line: Poly, x: number, z: number): {distance: number; along: number; dir: Pt; point: Pt} {
    let best = {distance: Infinity, along: 0, dir: {x: 1, z: 0}, point: {x: line[0].x, z: line[0].z}};
    let walked = 0;
    for (let i = 1; i < line.length; i++) {
        const a = line[i - 1];
        const b = line[i];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const length = Math.hypot(dx, dz);
        const t = length > 0 ? Math.min(Math.max(((x - a.x) * dx + (z - a.z) * dz) / (length * length), 0), 1) : 0;
        const px = a.x + dx * t;
        const pz = a.z + dz * t;
        const distance = Math.hypot(x - px, z - pz);
        if (distance < best.distance) best = {distance, along: walked + length * t, dir: {x: dx / (length || 1), z: dz / (length || 1)}, point: {x: px, z: pz}};
        walked += length;
    }
    return best;
}

/** The town's lines: the canal and every street, path and track. */
function townLines(): Array<{id: string; line: Poly; limits: number[]}> {
    const plan = townPlan();
    return [
        {id: "canal", line: CANAL, limits: [CANAL_WIDTH / 2 + 0.55, CANAL_WIDTH / 2 + 0.6, CANAL_WIDTH / 2 + 6, CANAL_WIDTH / 2]},
        ...plan.streets.map((s) => ({id: s.id, line: s.line, limits: [s.width / 2 + s.pavement + 0.4, s.width / 2 + s.pavement + 3, s.width / 2 + s.pavement]}))
    ];
}

/** Points to ask about: a grid over the town, each vertex and middle, and points just off them. */
function pointsNear(line: Poly): Pt[] {
    const out: Pt[] = [];
    for (let i = 0; i < line.length; i++) {
        const p = line[i];
        out.push({x: p.x, z: p.z});
        for (const d of [1e-9, 0.01, 0.37, 1.9, 4.6, 11]) out.push({x: p.x + d, z: p.z - d * 0.7}, {x: p.x - d * 0.4, z: p.z + d});
        if (i > 0) {
            const q = line[i - 1];
            out.push({x: (p.x + q.x) / 2, z: (p.z + q.z) / 2}, {x: (p.x + q.x) / 2 + 0.8, z: (p.z + q.z) / 2 - 2.2});
        }
    }
    return out;
}

const GRID: Pt[] = [];
for (let x = -230; x <= 230; x += 3.7) for (let z = -230; z <= 230; z += 3.7) GRID.push({x, z});

test("the fast polyline searches answer exactly as the plain scan, on every town line", () => {
    let asked = 0;
    const misses: string[] = [];
    for (const {id, line, limits} of townLines()) {
        for (const p of [...GRID, ...pointsNear(line)]) {
            const plain = plainNearest(line, p.x, p.z);
            const fast = polylineNearest(line, p.x, p.z);
            asked++;
            if (!Object.is(fast.distance, plain.distance) || !Object.is(fast.along, plain.along) || !Object.is(fast.dir.x, plain.dir.x) || !Object.is(fast.dir.z, plain.dir.z) || !Object.is(fast.point.x, plain.point.x) || !Object.is(fast.point.z, plain.point.z)) misses.push(`${id} nearest at ${p.x},${p.z}`);
            if (!Object.is(polylineDistance(line, p.x, p.z), plain.distance)) misses.push(`${id} distance at ${p.x},${p.z}`);
            // The limits the town asks with, and the answer's own distance (and either side of it): the edge itself.
            const edge = plain.distance;
            for (const limit of [...limits, edge, edge + 1e-12, edge - 1e-12, edge * (1 + Number.EPSILON), 0, -1]) {
                if (polylineWithin(line, p.x, p.z, limit) !== plain.distance < limit) misses.push(`${id} within ${limit} at ${p.x},${p.z}`);
            }
        }
        if (misses.length > 20) break;
    }
    assert.deepEqual(misses.slice(0, 20), [], `${misses.length} of ${asked} points answered differently`);
    assert.ok(asked > 300_000, `asked at ${asked} points`);
});

test("the fast polyline searches on odd lines: one point, repeated points, zero-length segments, NaN", () => {
    const lines: Poly[] = [
        [{x: 3, z: 4}],
        [{x: 0, z: 0}, {x: 0, z: 0}],
        [{x: 0, z: 0}, {x: 0, z: 0}, {x: 5, z: 0}, {x: 5, z: 0}, {x: 5, z: 5}],
        [{x: -2, z: 1}, {x: 2, z: 1}, {x: -2, z: 1}, {x: 2, z: 1}],
        [{x: 0, z: 0}, {x: NaN, z: 1}, {x: 4, z: 4}],
        [{x: 1e6, z: -1e6}, {x: 1e6 + 1e-7, z: -1e6}]
    ];
    const points: Pt[] = [{x: 0, z: 0}, {x: 3, z: 4}, {x: 2.5, z: 0}, {x: -7, z: 9}, {x: NaN, z: 0}, {x: 1e6, z: -1e6}, {x: 0, z: 1}];
    for (const line of lines) {
        for (const p of points) {
            const plain = plainNearest(line, p.x, p.z);
            assert.deepStrictEqual(polylineNearest(line, p.x, p.z), plain, `nearest on ${JSON.stringify(line)} at ${p.x},${p.z}`);
            assert.ok(Object.is(polylineDistance(line, p.x, p.z), plain.distance), `distance on ${JSON.stringify(line)} at ${p.x},${p.z}`);
            for (const limit of [0, 0.5, 3, 1e9, Infinity, NaN, -2]) assert.equal(polylineWithin(line, p.x, p.z, limit), plain.distance < limit, `within ${limit} on ${JSON.stringify(line)} at ${p.x},${p.z}`);
        }
    }
    assert.throws(() => polylineNearest([], 0, 0), "an empty line throws, as before");
});

test("a shared prefix hashed once hashes exactly as the whole text", () => {
    const words = ["", "a", "fox", "e7c1a2b4-0000-4f00-8000-00000000abcd", "house-12#3", "zoo|penguin_pool-2", "Ünïcödé✓", "x".repeat(300)];
    for (const prefix of words) {
        const state = hashTextPrefix(prefix);
        for (const rest of words) assert.equal(hashTextOn(state, rest), hashText(prefix + rest), `${prefix} + ${rest}`);
    }
});

/**
 * The grid every float is rounded to before it is hashed: 1e-4 (a tenth of a millimetre in the town's metres).
 * Why: the town's numbers come through Math.sin and Math.cos, and V8 returns last-bit different values for them on
 * macOS arm64 and on Linux x64 (seen 2026-11-17: cos(pi/16) differs in the last bit, and geometry built on it differs
 * by up to ~2e-12 in 51 of 58,885 scenery and building arrays, so the bit-exact digest passed on a Mac and failed on
 * GitHub). Hashing the exact bits therefore tested the CPU, not the town. A tenth of a millimetre is far below
 * anything drawn or walked on, far above that float noise, and a real change to the town moves things by far more.
 */
const DIGEST_GRID = 1e4;

/** A float on the digest's grid, as the exact integer it rounds to (-0 and 0 alike); NaN and the infinities as they are. */
function onDigestGrid(v: number): number {
    return Number.isFinite(v) ? Math.round(v * DIGEST_GRID) + 0 : v;
}

/** A digest of a value: integer typed arrays by their bytes, floats (arrays or numbers) on the digest's grid. */
function digest(value: unknown): string {
    const hash = createHash("sha256");
    const walk = (v: unknown): void => {
        if (v instanceof Float32Array || v instanceof Float64Array) {
            hash.update(`<${v.constructor.name}:`);
            hash.update(new Uint8Array(Float64Array.from(v, onDigestGrid).buffer));
            hash.update(">");
        } else if (ArrayBuffer.isView(v)) {
            hash.update(`<${v.constructor.name}:`);
            hash.update(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
            hash.update(">");
        } else if (v instanceof Map) {
            hash.update("M{");
            v.forEach((x, k) => {
                walk(k);
                walk(x);
            });
            hash.update("}");
        } else if (Array.isArray(v)) {
            hash.update(`[${v.length}:`);
            for (const x of v) walk(x);
            hash.update("]");
        } else if (v && typeof v === "object") {
            hash.update("{");
            for (const k of Object.keys(v)) {
                hash.update(k + ":");
                walk((v as Record<string, unknown>)[k]);
            }
            hash.update("}");
        } else if (typeof v === "number") {
            hash.update(new Uint8Array(new Float64Array([onDigestGrid(v)]).buffer));
        } else hash.update(`${typeof v}:${String(v)};`);
    };
    walk(value);
    return hash.digest("hex").slice(0, 16);
}

test("the digest ignores last-bit float noise (a Mac's and a Linux machine's trig) but sees a real change", () => {
    const town = (x: number, y: number) => ({pos: [x, y, 3.25], nor: new Float32Array([x, y, 1]), ids: new Uint16Array([1, 2, 3]), seed: 7, tag: "a"});
    const base = digest(town(14.01962850938253, -131.50123714687516));
    // Differences of the size seen between the two machines (1e-16 to 2e-12) leave the digest alone.
    assert.equal(digest(town(14.01962850938253 + 2e-12, -131.50123714687516 - 1.5e-13)), base);
    assert.equal(digest(town(14.01962850938253 - 1.8e-15, -131.50123714687516 + 9e-13)), base);
    // A tenth of a millimetre and more is a different town; so is an integer, a tag, a seed or the order of things.
    assert.notEqual(digest(town(14.01962850938253 + 2e-4, -131.50123714687516)), base);
    assert.notEqual(digest(town(14.01962850938253, -131.50123714687516 - 1e-3)), base);
    assert.notEqual(digest({...town(14.01962850938253, -131.50123714687516), ids: new Uint16Array([1, 2, 4])}), base);
    assert.notEqual(digest({...town(14.01962850938253, -131.50123714687516), seed: 8}), base);
    assert.notEqual(digest({...town(14.01962850938253, -131.50123714687516), tag: "b"}), base);
    assert.notEqual(digest({...town(14.01962850938253, -131.50123714687516), pos: [14.01962850938253, 3.25, -131.50123714687516]}), base);
    assert.equal(digest([0]), digest([-0]));
    assert.notEqual(digest([NaN]), digest([0]));
    assert.notEqual(digest([Infinity]), digest([-Infinity]));
});

/**
 * The town's prebuild on the fixture, digested before the speed work (ark-next bcb5eca9, the plain scans): the same
 * town after it. When the town is changed on purpose (the town lane), these are updated with the change.
 * Lane GA (town-ground): the ground's texture weights and no per-vertex shade, the street surfaces and furniture, the
 * drapes' tags (the plan, areas and places are unchanged: nothing moved).
 * Lane town birds: the roofs', ledges', towers' and belfry's spots on their building's drawn floor (`townBuildingFloor`):
 * the areas only (their heights).
 */
// (Graphics pass 1, lane PROPS: a house's front wall or hedge along its lawn, not across its drive (the plan); the
// bins by the window, the garden rooms clear of the back doors (areas, places); the paths to the doors, the gardens'
// fences, walls, railings and gates (`doors.ts`, `render/fences.ts`), the open porches, the benches (`render/bench.ts`;
// the park's off the pond's water) (scenery and buildings).)
// (Pass 4, lane TOWNFIX: the church's footprint holds its west tower (it was drawn on Park Road) and the yew on Church
// Walk is gone: plan, areas, scenery and buildings; the places are unchanged. Then the canal's humpbacked bridges and
// the canal boats' berths off them: plan (moorings), scenery. Then the enclosures' dressing drawn anew (flush muddy
// waterholes, eroded termite mounds; logs, dead trees, bushes, ferns and reeds now library assets): zoo; the dressing's
// positions and colliders are unchanged. Then the waterholes' banks in the textured ground with hoof prints, the dry
// logs bleached, the big rockwork as bedded crags: zoo.)
// (2026-11-17, ci-unit-green: every digest was recomputed once, when the digest began rounding floats to `DIGEST_GRID`
// instead of hashing their exact bits: a Mac's and a Linux machine's Math.sin/cos differ in the last bit, so the exact
// digests passed locally and failed on GitHub. Nothing in the town changed: the same plan and scenery as the digests
// before it. Branches that merge this: take main's TOWN_DIGESTS block whole, run this test, paste what it prints,
// then re-apply your own comment lines.)
// (2026-11-17, ark-p7-green: all six recomputed on that rounding over today's main: the countryside's, the safari's and the dome's town.)
const TOWN_DIGESTS = {
    // (p4 (safari): the safari park: its land, streets, areas as zoo slots, buildings and trees.)
    // (p5 (zoospace): the free-flight dome: its lobe's lawn, its walk, its plot as a zoo slot, palms round it.)
    // (Merged origin/main (TOWNFIX: church, canal bridges, library dressing) into p5 (zoospace): both changes, plan, areas, scenery, zoo.)
    // (p5 (rural): the countryside: its lobe's land, lane, fields, pond and buildings. p6 (zoo merge): both lobes, the dome's west and the fields' east.)
    // (ark-world-2: the street limes in the middle of their slabs with their tree pits (`treePits`), none where a pit would not lie on a slab; the plan only.)
    // (Lane SURFACES, canal item 12-05: the millpond's shore in coves (`millpondShore`) and the canal's outfall (`outfall.ts`):
    // the plan's pond sheet, its spots, the ground's bowl and mouth, the wing walls, stones and reeds, the pond's places.)
    // (Then the millpond's water a ring 2.5 m in from its shore at the canal's 1.5 m, its middle too: one water with the
    // canal it joins, coordinator 70's look note; was "f0048490588b52ff".)
    // (Lane SURFACES, the owner 12-05: no raised pool in a hall (the primate houses' outdoor one, under their floor): the
    // areas; was "4334ac76b3c10593".)
    plan: "56752be89490fd32",
    // (Lane ark-its-day: the nocturnal house's day round 15:00, its night residents fed at dusk; the areas carry the times.)
    // (3.3 fix, roof-perch.ts: the roofs', eaves' and ledges' perches lifted onto the drawn roofs: their heights only.)
    // (Merged 3.3 fixes + graphics pass 1: the wall climbers' places, the props lane's doors/fences/benches, the water
    // lane's street grade and boats, the place lane's pens. Each lane changed these on purpose; recomputed on the merge.)
    // (3.3 fix (wall), wall-climb.ts: the lamp-lit walls' places on the wall's face with its normal; the eaves' wall faces.)
    // (Pass 2, lane LAND: the millpond's bank meets its water, its wetland spots and stones, pond life at the wetland; the
    // downtown headland: its streets, three towers, the plaza, billboards.)
    // (p4 (safari): the safari areas' spots, the car park's bays.)
    // (ZOO-PENGUINS: the penguin exhibit's pool box and its land and water spots, `penguin-pool.ts`.)
    // (ZOO-GRAPHICS m7: the barns' roof perches 5 cm up, onto the new steel ridge cap, `sheds.ts` sheetRoof; nothing else.)
    // (Lane SURFACES, canal item 12-05: the millpond's shore in coves (`millpondShore`) and the canal's outfall (`outfall.ts`):
    // the plan's pond sheet, its spots, the ground's bowl and mouth, the wing walls, stones and reeds, the pond's places.)
    // (Lane SURFACES, canal item 12-06: the land spots in the canal's channel, under its coping or under a bridge's deck
    // onto the towpath or the deck (`areas.ts` clearOfCanal); was "542aa7477848c2a7".)
    areas: "1a0715b16e4e6d59",
    // (Lane GA: the ground's surface weights.)
    // (p4 (safari): the 12 × 12 grid, the safari's savanna, desert, mud, ditches and waterholes, the deeper strait.)
    // (p5 (zoospace): the dome's lobe of land west of the zoo, its lagoon cut into the ground.)
    // (p6 (zoo merge): the countryside's lobe east and the dome's lobe west, both in the one coast.)
    // (WORLD-TOWN streaming (a), a227261b: the grid now carries its block's `col0`, `row0` and `columns` (0, 0, the grid's size
    // for the whole grid), which the digest sees; every vertex's height, colour and surface weights are unchanged: the
    // digest of `{size, heights, colours, surfaces}` alone is still "0f189f45a6738ae7", checked when this was re-pinned.)
    // (Lane SURFACES, canal item 12-05: the millpond's shore in coves (`millpondShore`) and the canal's outfall (`outfall.ts`):
    // the plan's pond sheet, its spots, the ground's bowl and mouth, the wing walls, stones and reeds, the pond's places.)
    ground: "33109477181058ef",
    // (Lane GA's street surfaces; lane TB: the zoo houses drawn with the zoo's day, `render/zoo-houses.ts`; the pets
    // kept at home in their displays, the aquarium's in its tanks, the ground animals clear of buildings. Lane GC: the
    // leafy hedges, flower beds, crops, farm things and gates, the canal's walls and lock, the zoo's barriers and
    // aviaries, the zoo's trees drawn by the asset library, not merged. Lane GB: the buildings' facades, surfaces and
    // panes, `render/buildings.ts`. Merged on ark-next; then GB's plain colours kept off the surface markers (a few blues
    // a quarter step, `kit.ts` plainColour).)
    // (p4 (safari): its paving, gate, waters, boardwalk, decks, boards, rails and buildings.)
    // (p5 (homes): the towers' fronts: open loggia apartments (front and back, railed, no glass so the rooms show) from the 4th storey, their windows homes'.)
    // (p5 (rural): the countryside's buildings, boundaries and props; then the homes merged in: both together.)
    // (p5 (zoospace): the dome's building: drum, lattice and netting, lobby, paths, boardwalk, lagoon, lamps, `render/dome.ts`.)
    // (p6 (zoo merge): the countryside and the dome together.)
    // (ark-world, decision 447: the safari truck's round wheels are not in this hash (an instanced mesh), but the gate arch square to its road, the hen houses' wheels, the smooth-shaded bushes (`Geo.bush`) and the new bush lumps changed the scenery's geometry; refreshed.)
    // (ark-world-2: the tree pits on the slabs; the street lamps wholly on a walkway and out of the pits; then every slab's edge face down to the verge, `slabEdge`.)
    // (ark-world round 2: the bushes' leaves tagged as their own surface, one colour a face; refreshed.)
    // (Lane SEAT: the millpond's edge stones kept by chunk once more for the seat pass's proxies, `scenery.stones`; nothing drawn changed.)
    // (ZOO-GRAPHICS: the town's boundaries (walls, rails, railings, dry stone) carry their materials' surface kinds in their colours.)
    // (ZOO-GRAPHICS milestone 7: the barns and stables boarded with battens on a plinth, sheet roofs, braced doors; the
    // farms' bales as straw.)
    // (ZOO-FIX, c12352ef: the dome's boardwalk drawn in timber, `render/dome.ts` + `dome-boardwalk.ts` (66d0f40f236874a7). Then the quay
    // over the lock's tail a culvert, its headwalls and no gates on the road, 668f02e1 (6cc91b51c4ccec5e). Then WORLD-TOWN, cfb91dd3:
    // the street furniture's output also lists where each thing stands (`spots`, for the spacing measure); nothing drawn moved:
    // the scenery digest without `furniture.spots` is still "6cc91b51c4ccec5e", checked when this was re-pinned.)
    // (SURFACES, 2026-12-05: no street furniture in another street's carriageway, `render/furniture.ts` put: a bin in
    // east_road's lane and two signs left out; was "74a94bb8b18c5d6b".)
    // (Lane SURFACES, canal item 12-05: the millpond's shore in coves (`millpondShore`) and the canal's outfall (`outfall.ts`):
    // the plan's pond sheet, its spots, the ground's bowl and mouth, the wing walls, stones and reeds, the pond's places.)
    // (Motto everywhere, 2026-12-10, `render/downtown.ts`: the plaza billboard's third face reads "EVERY ANIMAL HAS A LESSON" on two
    // rows, not "TALK TO ANIMALS" (owner, commit 2d4d2569f); with that one file at its older version the digest is "fcc926b56c9ee868" again.)
    // (ARK-SLOW-3: each chunk's solid in order of its pieces' size, `far-pieces.ts` orderBySize: the same triangles in a new
    // order, with their counts and sheets; was "ab98720848eb6e86".)
    sceneryAndBuildings: "d5686013dec57185",
    // (Graphics pass 1, lane PROPS: the zoo plaza's and closed plots' benches.)
    // (p2 (zoo): the aviaries' barrel-vault frame, netting and porch; every outdoor enclosure dressed as its habitat.)
    // (p3 (zoofix): the habitats' ground cover kept for the walk surfaces; the zoo's boulders recorded for instancing.)
    // (p4 (safari): the safari areas dressed as their habitats, `render/safari-habitat.ts`.)
    // (p5 (zoospace): the zoo's new homes on the freed plots dressed as their kinds' exhibits, `render/zoo-habitat.ts`.)
    // (p5 (zoospace): the dome's birds out of the aviaries; the vulture aviary and the stork flight wider.)
    // (ark-world, decision 447: kopjes as piles of fourteen granite blocks, soft three-ring earth patches, the dome's waterfall curtain, smooth bushes; refreshed.)
    // (ark-world round 2: the earth patches in the paving, the dome's still waterfall strands out of the solids, leaf-tagged bushes; refreshed.)
    // (SIG4: the solids' ground-cover patches and grass tufts recorded as open sheets for the seat pass, `Geo.sheets`; nothing drawn changed.)
    // (ZOO-GRAPHICS: the barriers' materials as surface kinds in their colours, post caps, the glazing shoe, the copings'
    // crowns, the bears' sculpted rockwork.)
    // (ZOO-PENGUINS: the penguin exhibit's sunk pool, rockwork, beach and enrichment, `penguin-pool.ts`; its stone wall with piers.)
    // (ZOO-GRAPHICS milestone 5: a patch on a textured floor drawn in the floor's decal, shaded smooth, with its skirt
    // into the floor.)
    // (ZOO-GRAPHICS milestone 6: round barked poles, sawn decks on bearers.)
    // (ZOO-GRAPHICS milestone 7: the keeper sheds and shelters boarded, sheet roofs, doors and windows; round bales.)
    // (ZOO-GRAPHICS m8: the desert plants by region, `desert-plants.ts`: the posts' tops follow what is drawn.)
    // (ZOO-GRAPHICS pass 2, m10: the savanna's ha-ha wall in mortared rubble under dressed coping stones; the small mammals'
    // brick plinth drawn without the glazing's concrete one over it.)
    // (ZOO-GRAPHICS pass 2, m11: round fence posts, morticed rails per bay, field gates on strap hinges, galvanised stock mesh.)
    // (Lane SURFACES: the ground patches, the grass tufts and the enclosures' floor cut out of the waterholes, `waterKeep`.)
    // (ARK-FOOD 898ede768: the dome snags' broken tops capped, a quad each, `zoo-habitat.ts`; re-pinned by lane SURFACES, 12-04,
    // with only the zoo's digest changed. SURFACES a05fe83b8's snag and tray solids are not in this digest: it is unchanged by them.)
    // (LOOK 12-05, the owner's crude foreground plants: the broad-leaved plants' real leaves in the chunks' leaf layers,
    // `zoo-leaves.ts`, and the grass blades' foliage normals; nothing placed changed.)
    // (ARK-SLOW-3: the zoo's solids ordered the same way; was "faf37a7886f7e0e8".)
    zoo: "4fd24a4fd42435e6",
    // (p4 (zoolive): outdoor zoo residents' spots keep their whole body clear of the fence, `enclosureMargin`.)
    // (p4 (safari): the herbivores, big cats, hyenas and crocodilians moved to the safari by the rule, `town/safari.ts`.)
    // (Pass 5 rural lane: pass 4 merged into the safari; these recomputed on that merge. Then p5 (rural): the countryside
    // lobe's land, lane, fields, pond and buildings (plan, ground, areas, scenery); the livestock and poultry moved to
    // its fields, the farms' and the children's farm's kept few, a roof cluster spread along its roof (places). Then the
    // duck pond's bowl with its rim just over its water (ground; areas: the pond's spots on it). Then no
    // wildlife roof spots on the pig arks and mobile hen houses (areas), and a roof cluster along its ridge and faces (places).)
    // (p5 (zoospace): the crowded residents moved to new homes or spread over their type's plots, kept apart, `zoo-homes.ts`.)
    // (p5 (zoospace): the waterbirds and the big kinds moved to the free-flight dome by the rule, each in its zone.)
    // (p6 (zoo merge): both lobes' animals: the fields' livestock and poultry and the dome's birds, the zoo residents' new homes.)
    // (Container breeding, 2026-11-20: a kept animal's middle keeps `penMarginOf` from its pen's rails (0.625 x its length + 0.3 m, was
    // 0.5 x + 0.15) and out of the walls by 0.55 x its length: the coordinator's "no body through a rail or into the barn".)
    // (p3 (solid), the seat audit's squirrel: a walker out of its enclosure's raised pool by its drawn body, a swimmer's step
    // kept on its pool, `raised-pool.ts`.)
    // (Lane SEAT: a raised pool's swimmer kept inside its rim's inner faces by half its drawn length, not its middle alone,
    // `placement.ts` raisedPoolWater: the sea lion's two metres across the seal pool's rim.)
    // (ZOO-PENGUINS: a share of the penguins ashore on the exhibit's land spots, the seals on its water, `penguin-pool.ts`.)
    // (Lane SURFACES, canal item 12-05: the millpond's shore in coves (`millpondShore`) and the canal's outfall (`outfall.ts`):
    // the plan's pond sheet, its spots, the ground's bowl and mouth, the wing walls, stones and reeds, the pond's places.)
    // (Lane SURFACES, canal item 12-06: the canal spots moved (`clearOfCanal`); no fixture animal's place moved; was "32a7cf93e382d331".)
    places: "671d7b803e306cd4"
};

test("the town's prebuild on the fixture: the same plan, areas, ground, scenery, buildings, zoo and places as before", async () => {
    const {townAreas} = await import("@/ark-scene/islands/town/areas");
    const {townBuildData} = await import("@/ark-scene/islands/town/render/index");
    const {placeTownAnimals} = await import("@/ark-scene/islands/town/placement");
    const {enclosuresIn, launchEnclosures} = await import("@/ark-scene/islands/town/areas");
    const snapshot = decodeArkSnapshot(withArkIslandsFixture(base))!;
    const animals = arkIslandSnapshot(snapshot, "town").animals;
    const found = enclosuresIn(animals);
    const open = found.length ? found : launchEnclosures();
    const built = townBuildData(open);
    const placed = placeTownAnimals(animals);
    const got = {
        plan: digest(townPlan()),
        areas: digest(townAreas()),
        ground: digest(built.grid),
        sceneryAndBuildings: digest([built.scenery, built.perChunk]),
        zoo: digest(built.zoo),
        places: digest([Array.from(placed.places.entries()), Array.from(placed.town.entries()), placed.open])
    };
    assert.ok(animals.length > 0, "the fixture has town animals");
    // (When the town is changed on purpose: run this test, check the failing area is the one meant, and paste these.)
    if ((Object.keys(got) as Array<keyof typeof got>).some((k) => got[k] !== TOWN_DIGESTS[k])) {
        console.log(`TOWN_DIGESTS as they are now:\n${Object.entries(got).map(([k, v]) => `    ${k}: "${v}"`).join(",\n")}`);
    }
    assert.deepEqual(got, TOWN_DIGESTS);
});
