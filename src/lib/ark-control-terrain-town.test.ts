import "@/lib/ark-control-world-v2";
import assert from "node:assert/strict";
import test, {before} from "node:test";
import {CELL, FARM_PEN_BASE, HOUSE_PEN_BASE, inPenOf, LazyTerrain, penCeiling, penKind, WATER_KIND, type CellSource} from "@/ark-control/terrain";
import {ISLANDS, islandSource, openIsland} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {cellAllows} from "@/ark-control/rules";
import {parityReport, seededRandom} from "@/lib/ark-control-parity";
import {agreementCases, edgeCases, moverJudge, runAgreement, runEdges, serverJudge} from "@/lib/ark-control-agreement";
import {launchEnclosures, townHouseholds, zooLayout} from "@/ark-scene/islands/town/areas";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {RURAL_PENS} from "@/ark-scene/islands/town/rural";
import {inBox, inPoly} from "@/ark-scene/islands/town/geom";
import {DOME, DOME_ID, domeShell} from "@/ark-scene/islands/town/dome";
import {domeFloor} from "@/ark-scene/islands/town/placement";
import {townWaterSurface} from "@/ark-scene/islands/town/drawn-ground";
import {homeSites} from "@/ark-scene/islands/town/tanks";
import {gardenRoomOf, towerApartments} from "@/ark-scene/islands/town/home-rooms";
import {resolveContainer} from "@/ark-scene/islands/town/containers";
import {setSeaLevelSource} from "@/ark-control/sea-level";

// (The sea at its mean, as these fixtures were made for: at the wall clock's high water (+0.2 to +0.35 m) a fixture walked by the harbour
// is under 0.1 m of water and the validator refuses it ("depth at 0.1 m"),
// on main some hours of the day. PC-FEEL for coordinator 70, 12-06; the tide's own cases: ark-sea-tide, ark-tide-shore.)
setSeaLevelSource(() => 0);

/**
 * Lane PC-LIVE-TERRAIN, the town: Part C's island in its own frame, through `townWorldSampler` and `setIslandWater`.
 * Its pens are the town's own zoo enclosures, farms and households (not the farm_garden zone, which the town gives to
 * gardens and lawns while its paddocks and fields are grassland): the D4 bounds and the farm raid's attestation.
 */

let source: CellSource;
let lazy: LazyTerrain;
const open = launchEnclosures().sort();

before(async () => {
    source = await openIsland("town", {code: "test", open});
    lazy = new LazyTerrain(source, 1 << 20);
});

test("town: its square as ARK_ISLANDS has it, in its own frame, the zoo's launch set", async () => {
    const {ARK_ISLANDS} = await import("@/ark-scene/islands");
    assert.equal(source.half, ARK_ISLANDS.town.half);
    assert.equal(ISLANDS.town.half, ARK_ISLANDS.town.half, "the control table's square is the scene's");
    assert.ok(source.half * 2 * 100 < 65536, "1 cm units cover the island on the wire's i16");
    assert.match(source.version, /^atlas3\|town\|test\|town@0,0:/, "the sampler's own version, origin 0 (the local frame)");
    assert.match(source.version, new RegExp(`\\|open:${open.join(",")}\\|solids:\\d+:`), "the open set and the solids are in the version");
});

test("town PARITY: cellAt is the scene's samplers at 2,500 random points; the stored cells are cellAt at their middles", () => {
    const r = parityReport(source, lazy, 2500, 20261201);
    console.log(`town parity ${JSON.stringify(r)}`);
    assert.equal(r.exactMismatches, 0, r.firstMismatch ?? "");
    assert.equal(r.storedMismatches, 0, r.firstMismatch ?? "");
    assert.ok(r.counts.water > 500 && r.counts.fresh > 2 && r.counts.roof > 50 && r.counts.pens > 50, JSON.stringify(r.counts));
    assert.ok(r.heightAbs.p95 < 0.08, `height p95 ${r.heightAbs.p95}`);
    // The flight floor's 1 m grid against the exact floor (a roof's or a rock's edge is the most a cell misses by).
    assert.ok(r.floorAbsP95 < 0.6 && r.floorAbsP99 < 2.5, `floor p95 ${r.floorAbsP95}, p99 ${r.floorAbsP99}`);
    assert.ok(r.waterAgree > 0.97, `water there or not ${r.waterAgree}`);
    assert.ok(r.waterKindAgree > 0.97, `salt or fresh ${r.waterKindAgree}`);
    assert.ok(r.isWaterAgree > 0.97, `the sampler's isWater against its depth ${r.isWaterAgree}`);
});

test("town: the canal and ponds are fresh, the harbour and the sea salt; roofs raise the flight floor", () => {
    let fresh = 0;
    let freshOk = 0;
    let roofs = 0;
    for (let z = -source.half + 0.5; z < source.half; z += 2) {
        for (let x = -source.half + 0.5; x < source.half; x += 2) {
            const c = lazy.cell(x, z)!;
            if (c.depth > 0) {
                // (The canal, its ponds and the zoo's raised pools are fresh.)
                const want = townWaterSurface(x, z) !== null || source.poolAt?.(x, z) ? WATER_KIND.FRESH : WATER_KIND.SALT;
                if (c.water === WATER_KIND.FRESH) fresh++;
                if (c.water === want) freshOk++;
                else assert.fail(`water kind at ${x},${z}`);
            }
            if (c.flags & CELL.ROOF && c.flags & CELL.BLOCKED) roofs++;
        }
    }
    assert.ok(fresh > 50 && freshOk > 1000, `fresh ${fresh}, checked ${freshOk}`);
    assert.ok(roofs > 500, `buildings under roofs: ${roofs}`);
});

test("town PENS: each open enclosure's fence, each farm plot and field, each household, from the town's own data", () => {
    const plan = townPlan();
    const random = seededRandom(7);
    const layout = zooLayout(open, plan);
    const placePen = new Map<string, number>();
    for (const e of layout.enclosures) {
        const pen = lazy.penOf(e.id);
        assert.ok(pen !== null && penKind(pen) === "zoo", `${e.id}: ${pen}`);
        const known = placePen.get(e.place);
        if (known !== undefined) assert.equal(pen, known, `${e.id} shares ${e.place}'s pen`);
        placePen.set(e.place, pen!);
        // Points inside the fence (and, for the dome, its drum) are its pen; well outside it, never.
        const xs = e.mask.map((p) => p.x);
        const zs = e.mask.map((p) => p.z);
        let inside = 0;
        for (let k = 0; k < 400; k++) {
            const x = Math.min(...xs) + random() * (Math.max(...xs) - Math.min(...xs));
            const z = Math.min(...zs) + random() * (Math.max(...zs) - Math.min(...zs));
            const dome = e.slot.annex === "dome";
            const want = inPoly(e.mask, x, z) && (!dome || Math.hypot(x - DOME.x, z - DOME.z) <= DOME.r - 0.5);
            assert.equal(source.penAt(x, z) === pen, want, `${e.id} at ${x.toFixed(2)},${z.toFixed(2)}`);
            if (want) inside++;
        }
        assert.ok(inside > 50, `${e.id}: ${inside} points inside`);
    }
    assert.equal(new Set(placePen.values()).size, new Set(layout.enclosures.map((e) => e.place)).size, "one pen a plot");
    for (const f of plan.farms) {
        const pen = lazy.penOf(f.id)!;
        assert.ok(pen >= FARM_PEN_BASE && pen < HOUSE_PEN_BASE, `${f.id}: ${pen}`);
        for (const b of [f.paddock, f.yard, ...(f.run ? [f.run] : [])]) assert.equal(source.penAt(b.x, b.z), pen, `${f.id}'s paddock, yard and run are its pen`);
        assert.notEqual(source.penAt(f.at.x + f.at.w * 1.5, f.at.z), pen, `${f.id}: a plot's width beyond it is not its pen`);
        assert.equal(resolveContainer(f.id)?.kind, "farm", `${f.id} is the town's farm container`);
    }
    for (const field of RURAL_PENS) {
        const pen = lazy.penOf(field.id)!;
        assert.equal(penKind(pen), "farm", field.id);
        assert.equal(source.penAt(field.at.x, field.at.z), pen, `${field.id}'s middle`);
        assert.equal(resolveContainer(field.id)?.kind, "field");
    }
    // Households: every home answers with a home's pen, its displays and garden room through it; a tower flat has none.
    const households = townHouseholds(plan);
    let homes = 0;
    for (const h of households) {
        const pen = lazy.penOf(h.id);
        if (pen === null) continue;
        assert.equal(penKind(pen), "house", h.id);
        homes++;
    }
    assert.ok(homes / households.length > 0.95, `${homes} of ${households.length} homes have their ground`);
    const sites = homeSites(households, plan);
    let displays = 0;
    for (const h of households) {
        const site = sites.get(h.id);
        if (!site) continue;
        for (const d of [site.displays.tank, site.displays.cage, site.displays.vivarium, site.displays.pond]) {
            if (!d) continue;
            assert.equal(resolveContainer(d.id)?.kind, "display");
            assert.equal(lazy.penOf(d.id), lazy.penOf(h.id), `${d.id} answers through ${h.id}`);
            displays++;
        }
        const room = gardenRoomOf(site, h.kind);
        if (room) assert.equal(lazy.penOf(room.id), lazy.penOf(h.id), `${room.id}`);
    }
    assert.ok(displays > 50, `${displays} displays`);
    const tower = towerApartments(plan)[0];
    if (tower) assert.equal(lazy.penOf(tower.id), null, "a tower apartment has no ground of its own");
    // Gardens are the town's farm_garden zone, but a farm's paddock is grassland: the pens, not the zone, bound them.
    const paddock = plan.farms[0].paddock;
    assert.notEqual(lazy.cell(paddock.x, paddock.z)!.zone, "farm_garden");
});

test("town: fences and roofs from the town's barriers; the dome's shell is its roof", async () => {
    const layout = zooLayout(open, townPlan());
    const cats = layout.enclosures.find((e) => e.type === "big_cats")!;
    const aviary = layout.enclosures.find((e) => e.type === "aviaries" && e.slot.annex !== "dome")!;
    const open2 = layout.enclosures.find((e) => e.type === "hoofstock_paddocks")!;
    assert.equal(lazy.penInfo(lazy.penOf(cats.id)!)!.top, 4.5, "the big cats' 4.5 m fence");
    assert.deepEqual({top: lazy.penInfo(lazy.penOf(aviary.id)!)!.top, roofed: lazy.penInfo(lazy.penOf(aviary.id)!)!.roofed}, {top: 8, roofed: true}, "an aviary's 8 m net");
    assert.deepEqual({top: lazy.penInfo(lazy.penOf(open2.id)!)!.top, roofed: lazy.penInfo(lazy.penOf(open2.id)!)!.roofed}, {top: 2.6, roofed: false}, "a paddock's 2.6 m fence, open to the sky");
    // The free-flight dome (not in the launch set): its pen's roof is the dome's own shell over its floor.
    const withDome = await islandSource("town", source.sampler, {code: "test", open: [...open, DOME_ID]});
    const domePen = withDome.pens.find((p) => p.keys.includes(DOME_ID));
    assert.ok(domePen && domePen.cap && domePen.roofed, "the dome is a roofed pen with its cap");
    for (const rho of [0, 5, 12, 20, 28, 32.5]) close(penCeiling(domePen, DOME.x + rho, DOME.z, 0), domeFloor() + domeShell(rho), `the shell at ${rho} m`);
    let inside = 0;
    for (let rho = 0; rho < DOME.r + 6; rho += 1.7) {
        for (let k = 0; k < 12; k++) {
            const x = DOME.x + rho * Math.cos(k * 0.52);
            const z = DOME.z + rho * Math.sin(k * 0.52);
            if (rho > DOME.r - 0.5) assert.notEqual(withDome.penAt(x, z), domePen.pen, `outside the drum at ${rho.toFixed(1)} m`);
            else if (withDome.penAt(x, z) === domePen.pen) inside++;
        }
    }
    assert.ok(inside > 150, `inside the drum: ${inside}`);
});

const close = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a} vs ${b}`);

test("town: the farm raid's attestation (the hunter's pose inside that farm's pen) and the D4 bounds", () => {
    const plan = townPlan();
    for (const f of plan.farms) {
        assert.ok(inPenOf(lazy, f.id, f.paddock.x, f.paddock.z), `${f.id}: a pose in its paddock`);
        assert.ok(!inPenOf(lazy, f.id, f.at.x + f.at.w * 2, f.at.z), `${f.id}: a pose off the farm`);
    }
    for (const field of RURAL_PENS) assert.ok(inPenOf(lazy, field.id, field.at.x, field.at.z), field.id);
    assert.ok(!inPenOf(lazy, "smallholding-404", plan.farms[0].at.x, plan.farms[0].at.z), "an unknown farm attests nothing");
    // A wild fox may walk onto a farm (a raid's hunter goes in), not into the zoo; a farm goat only on its own farm.
    const fox = abilitiesOf("red-fox");
    const goat = abilitiesOf("domestic-goat");
    const f0 = plan.farms[0];
    const cell = lazy.cell(f0.paddock.x, f0.paddock.z)!;
    const g = lazy.height(f0.paddock.x, f0.paddock.z);
    const wild = {id: "f", slug: "red-fox", zone: "woodland" as const, area: null, enclosure: null};
    assert.ok(cellAllows(fox, wild, "ground", cell, g, g).ok, "a fox in a farm's paddock");
    const own = {id: "g", slug: "domestic-goat", zone: "farm_garden" as const, area: "farm" as const, enclosure: null, pen: lazy.penOf(f0.id)};
    assert.ok(cellAllows(goat, own, "ground", cell, g, g).ok, "the goat on its own farm");
    const other = {...own, pen: lazy.penOf(plan.farms[1].id)};
    assert.deepEqual(cellAllows(goat, other, "ground", cell, g, g), {ok: false, reason: "enclosure"}, "another farm's goat");
    const anyFarm = {...own, pen: null};
    assert.ok(cellAllows(goat, anyFarm, "ground", cell, g, g).ok, "a farm animal with no known container: any farm's land");
    const home = plan.parcels.find((p) => p.back)!.back!;
    const homeCell = lazy.cell(home.x, home.z)!;
    assert.equal(penKind(homeCell.pen), "house");
    assert.deepEqual(cellAllows(goat, anyFarm, "ground", homeCell, 0, 0), {ok: false, reason: "enclosure"}, "a goat never in a garden");
    assert.ok(cellAllows(fox, wild, "ground", homeCell, homeCell.height, homeCell.height).ok || homeCell.flags & CELL.BLOCKED, "a garden bounds no one");
    void inBox;
});

test("town AGREEMENT: the server's validator and the core mover both accept or both refuse each fixture", () => {
    const cases = agreementCases("town", lazy);
    console.log(`town agreement cases: ${cases.map((c) => `${c.name} → ${c.expect}`).join("; ")}`);
    assert.ok(cases.length >= 10, `${cases.length} cases`);
    assert.deepEqual(runAgreement(cases, lazy, serverJudge), [], "the validator");
    assert.deepEqual(runAgreement(cases, lazy, moverJudge), [], "the core mover");
});

test("town binding (PRACTICE-PEN, owner 2026-12-01): a kept animal binds to the pen it is drawn in, and only another pen refuses it", async () => {
    const {homePen, boundFacts, NEAR_PEN_M} = await import("@/ark-practice/home-pen");
    const a = abilitiesOf("domestic-horse");
    const plan = townPlan();
    const base = {id: "t-horse", slug: "domestic-horse", zone: "farm_garden" as const, enclosure: null, pen: null};
    const allowedHere = (facts: Parameters<typeof cellAllows>[1], x: number, z: number) => {
        const cell = lazy.cell(x, z)!;
        return cellAllows(a, facts, "ground", cell, cell.height, cell.height);
    };
    // A farm horse in its farm's paddock: before, no pen was known and every cell was "another pen".
    const f = plan.farms[0];
    const farmPen = source.penAt(f.paddock.x, f.paddock.z);
    assert.equal(penKind(farmPen), "farm");
    const unbound = {...base, area: "farm" as const};
    const home = homePen(lazy, unbound, f.paddock.x, f.paddock.z);
    assert.deepEqual(home, {pen: farmPen, how: "drawn"});
    const farmer = boundFacts(unbound, lazy, home, null);
    assert.equal(farmer.pen, farmPen);
    let own = 0;
    let ownRefused = 0;
    let other = 0;
    let otherAllowed = 0;
    for (let dx = -12; dx <= 12; dx++) {
        for (let dz = -12; dz <= 12; dz++) {
            const x = f.paddock.x + dx;
            const z = f.paddock.z + dz;
            const cell = lazy.cell(x, z);
            if (!cell || cell.flags & CELL.BLOCKED || cell.depth > 0.05) continue;
            const v = allowedHere(farmer, x, z);
            if (cell.pen === farmPen) {
                own++;
                if (!v.ok) ownRefused++;
            } else {
                other++;
                if (v.ok) otherAllowed++;
            }
        }
    }
    assert.ok(own > 50, `its paddock's cells (${own})`);
    assert.equal(ownRefused, 0, "none of its own pen's cells refused");
    assert.equal(otherAllowed, 0, `no cell outside its farm allowed (${other} looked at)`);
    // A zoo animal drawn in its enclosure binds to that plot, under its stored key; drawn just outside its fence (within
    // NEAR_PEN_M), to the nearest plot; far from any, to its stored enclosure.
    const layout = zooLayout(open, plan);
    const e = layout.enclosures.find((x) => x.type === "childrens_farm") ?? layout.enclosures.find((x) => x.type === "hoofstock_paddocks")!;
    const zooPen = lazy.penOf(e.id)!;
    const mid = {x: e.mask.reduce((s, p) => s + p.x, 0) / e.mask.length, z: e.mask.reduce((s, p) => s + p.z, 0) / e.mask.length};
    assert.equal(source.penAt(mid.x, mid.z), zooPen, `${e.id}'s middle is its plot`);
    const keeper = {...base, area: "zoo" as const, enclosure: e.id};
    const inside = homePen(lazy, keeper, mid.x, mid.z);
    assert.deepEqual(inside, {pen: zooPen, how: "drawn"});
    assert.deepEqual(boundFacts(keeper, lazy, inside, e.id), {...keeper, enclosure: e.id, pen: zooPen});
    assert.ok(allowedHere(boundFacts(keeper, lazy, inside, e.id), mid.x, mid.z).ok, "its own plot allowed");
    // (Just outside: the first cell past its fence along a ray from the middle.)
    const p0 = e.mask[0];
    const len = Math.hypot(p0.x - mid.x, p0.z - mid.z);
    let edge: {x: number; z: number} | null = null;
    for (let s = 0; s < len + 6; s += 0.25) {
        const x = mid.x + ((p0.x - mid.x) / len) * s;
        const z = mid.z + ((p0.z - mid.z) / len) * s;
        if (source.penAt(x, z) === 0) {
            edge = {x: x + ((p0.x - mid.x) / len) * 0.6, z: z + ((p0.z - mid.z) / len) * 0.6};
            break;
        }
    }
    assert.ok(edge && source.penAt(edge.x, edge.z) === 0, "a point just outside its fence");
    const near = homePen(lazy, keeper, edge.x, edge.z);
    assert.equal(near.how, "near", `drawn on its fence it binds within ${NEAR_PEN_M} m`);
    assert.equal(near.pen, zooPen);
    // (Far from every pen: its stored enclosure.)
    let far: {x: number; z: number} | null = null;
    for (let x = -source.half + 20; x < source.half - 20 && !far; x += 17) {
        for (let z = -source.half + 20; z < source.half - 20 && !far; z += 17) {
            const cell = lazy.cell(x, z);
            if (!cell || cell.depth > 0) continue;
            let any = false;
            for (let i = -5; i <= 5 && !any; i++) for (let j = -5; j <= 5 && !any; j++) any = (lazy.cell(x + i, z + j)?.pen ?? 0) !== 0;
            if (!any) far = {x, z};
        }
    }
    assert.ok(far, "a dry point far from every pen");
    assert.deepEqual(homePen(lazy, keeper, far.x, far.z), {pen: zooPen, how: "stored"});
    // A farm animal with no farm anywhere near and no stored pen is left free, never frozen.
    const lost = homePen(lazy, unbound, far.x, far.z);
    assert.deepEqual(lost, {pen: null, how: "none"});
    const free = boundFacts(unbound, lazy, lost, null);
    assert.equal(free.area, null);
    assert.ok(allowedHere(free, far.x, far.z).ok, "it may stand where it is");
    // A pet in a garden binds to nothing (pets roam the town).
    assert.deepEqual(homePen(lazy, {area: "house", enclosure: null}, f.paddock.x, f.paddock.z), {pen: null, how: "none"});
});

/**
 * Review finding 3: a zoo resident is bound to the pen of the enclosure the town draws it in (`zoo-pens.ts` zooPenOf),
 * the scene's own rule (`zoo-homes.ts` zooResidents, which `placement.ts` places by), not its stored enclosure's.
 */
test("town: a zoo resident's pen is the one the town draws it in, not its stored enclosure's", async () => {
    const {zooPenOf} = await import("@/ark-control/zoo-pens");
    const {zooResidents} = await import("@/ark-scene/islands/town/zoo-homes");
    const stored = [
        ["green-iguana", "reptile_house-2"],
        ["meerkat", "small_mammals-1"],
        ["scarlet-macaw", "aviaries-2"],
        ["adelie-penguin", "aviaries-2"],
        ["plains-zebra", "hoofstock_paddocks-1"],
        ["african-lion", "big_cats-1"],
        ["brown-bear", "bears_wolves-1"]
    ] as const;
    let moved = 0;
    for (const [slug, enclosure] of stored) {
        const animal = {model_slug: slug, enclosure, area: "zoo"};
        const drawn = zooResidents([animal], open)[0].enclosure ?? null;
        const want = drawn ? lazy.penOf(drawn) : null;
        assert.equal(zooPenOf(lazy, animal), want, `${slug} stored in ${enclosure}, drawn in ${drawn}`);
        if (drawn !== enclosure) moved++;
    }
    assert.ok(moved >= 1, "some are drawn away from their stored enclosure (the case the rule is for)");
});

/**
 * PC-FEEL (coordinator 70, 2026-12-04: "the server binds the animal to the pen the page DRAWS it in ... stored-aviary
 * macaws drawn into the unopened dome: draw them in their stored aviary while the dome is closed"). A home not in the
 * open set is not drawn: the resident stays in its stored enclosure, on the page and the server alike; open, it is
 * drawn there (the lions by their slug where the scientific name is not told, as engine-live's facts don't). The
 * aquarium hall is one building over two plots (a resident's tank either side) and the children's farm's overflow lives
 * in the countryside's fields: the pen it is bound to is the one of those it starts in.
 */
test("town: a home not open is not drawn (stored enclosure); the hall's and the children's farm's pens are where it starts", async () => {
    const {zooEnclosureFor, zooPenOf, zooPensOf, zooPenAt} = await import("@/ark-control/zoo-pens");
    const {zooResidents} = await import("@/ark-scene/islands/town/zoo-homes");
    const {DOME_ID} = await import("@/ark-scene/islands/town/dome");
    const macaw = {model_slug: "scarlet-macaw", enclosure: "aviaries-2", area: "zoo"};
    assert.ok(!open.includes(DOME_ID), "the launch set has no dome");
    assert.equal(zooResidents([macaw], open)[0].enclosure, "aviaries-2", "drawn in its stored aviary while the dome is closed");
    assert.equal(zooPenOf(lazy, macaw), lazy.penOf("aviaries-2"));
    const withDome = [...open, DOME_ID].sort();
    assert.equal(zooEnclosureFor({open: withDome}, macaw), DOME_ID, "the dome open, it flies there");
    const lion = {model_slug: "african-lion", enclosure: "big_cats-1", area: "zoo"};
    assert.equal(zooEnclosureFor({open: [...open, "safari_lions-1"].sort()}, lion), "safari_lions-1", "by its slug, no scientific name told");
    assert.equal(zooEnclosureFor({open: [...open, "safari_lions-1"].sort()}, {...lion, scientific_name: "Panthera leo"}), "safari_lions-1");
    assert.equal(zooPenOf(lazy, lion), lazy.penOf("big_cats-1"), "the safari closed, in its stored pen");
    // The aquarium hall: both open plots; bound to the one it starts in.
    const fish = {model_slug: "clownfish", enclosure: "aquarium-1", area: "zoo"};
    const hall = zooPensOf(lazy, fish);
    assert.deepEqual(hall, [lazy.penOf("aquarium-1"), lazy.penOf("aquarium-2")]);
    const onTwo = (() => {
        for (let z = -source.half + 0.5; z < source.half; z += 2) for (let x = -source.half + 0.5; x < source.half; x += 2) if (lazy.cell(x, z)?.pen === hall[1]) return {x, z};
        return null;
    })()!;
    assert.equal(zooPenAt(lazy, fish, onTwo.x, onTwo.z), hall[1], "its tank on the hall's other plot");
    assert.equal(zooPenAt(lazy, fish, 0, 0), hall[0], "elsewhere its own");
    // The children's farm: its enclosure and the countryside's fields.
    const goat = zooPensOf(lazy, {model_slug: "domestic-goat", enclosure: "childrens_farm-1", area: "zoo"});
    assert.equal(goat[0], lazy.penOf("childrens_farm-1"));
    assert.ok(goat.includes(lazy.penOf("rural-goats")!), "its overflow's field");
    assert.equal(zooPensOf(lazy, {model_slug: "meerkat", enclosure: "small_mammals-1", area: "zoo"}).length, 1, "anyone else: one pen");
});

/** Review finding 7: a climber may hold a roof's posts only on the roof, never inside the building under it. */
test("town: no climber inside a building (a roof's perches are climbed on the roof)", () => {
    const squirrel = abilitiesOf("red-squirrel");
    const facts = {id: "s", slug: "red-squirrel", zone: "woodland" as const, area: null, enclosure: null};
    let checked = 0;
    for (let z = -source.half + 0.5; z < source.half && checked < 200; z += 1) {
        for (let x = -source.half + 0.5; x < source.half && checked < 200; x += 1) {
            const c = lazy.cell(x, z)!;
            if (!(c.flags & CELL.BLOCKED && c.flags & CELL.ROOF && c.flags & CELL.CLIMB)) continue;
            const g = c.height;
            const floor = c.floor ?? g;
            if (floor - g < 2) continue;
            checked++;
            assert.equal(cellAllows(squirrel, facts, "climb", c, g + (floor - g) / 2, g).ok, false, `inside at ${x},${z}`);
            if (g + c.climbTop >= floor) assert.ok(cellAllows(squirrel, facts, "climb", c, floor, g).ok, `on the roof at ${x},${z}`);
        }
    }
    assert.ok(checked > 20, `climbable building cells checked: ${checked}`);
});

/** Review finding 9: the raid attestation counts a pose on or just over the farm's ground, never high over it or under it. */
test("town: the farm raid's attestation has a height band and a part", () => {
    const plan = townPlan();
    const f = plan.farms[0];
    const g = lazy.height(f.paddock.x, f.paddock.z);
    assert.ok(inPenOf(lazy, f.id, f.paddock.x, f.paddock.z, {y: g, height: 0.5}), "a fox on the paddock's ground");
    assert.ok(inPenOf(lazy, f.id, f.paddock.x, f.paddock.z, {y: g + 1.5, height: 0.5}), "a hawk just over it");
    assert.ok(!inPenOf(lazy, f.id, f.paddock.x, f.paddock.z, {y: g + 20, height: 0.5}), "a hawk circling high over it");
    assert.ok(!inPenOf(lazy, f.id, f.paddock.x, f.paddock.z, {y: g - 0.5, mode: "burrow"}), "a badger under it");
    assert.ok(inPenOf(lazy, f.id, f.paddock.x, f.paddock.z, {part: "paddock"}), "in its paddock");
    const parts = lazy.penInfo?.(lazy.penOf(f.id)!)?.parts ?? [];
    const run = parts.find((p) => p.part === "run");
    if (run && Math.hypot(run.x - f.paddock.x, run.z - f.paddock.z) > Math.max(run.w, run.d)) assert.ok(!inPenOf(lazy, f.id, f.paddock.x, f.paddock.z, {part: "run"}), "the paddock is not the hens' run");
});

test("town EDGES: the core mover leaning on each edge (shores, walls, solids, steep banks, the paddle limit, fences) at a page's uneven frames is stopped there, and the validator, sent its poses through the wire, corrects none (lane PC-EDGES)", () => {
    const cases = edgeCases("town", lazy);
    console.log(`town edge cases: ${cases.map((c) => c.name).join("; ")}`);
    assert.ok(cases.length >= 20, `${cases.length} edge cases`);
    for (const edge of ["wall", "solid", "shore", "paddle", "fish", "air", "fence"]) assert.ok(cases.some((c) => c.edge === edge), `an edge case for ${edge}`);
    assert.deepEqual(runEdges(cases, lazy), []);
});

/**
 * PC-FEEL (coordinator 70, 2026-12-04): the image bakes the town's atlas for the open set the page draws
 * (`ark-control/atlas-open-town.json`, `areas.ts` enclosuresIn of the snapshot's town animals), so its pens, tanks and
 * homes are the page's. Every name in it is an enclosure the zoo lays out, in name order, and the dome is among them.
 */
test("town: the image's open set names enclosures the zoo lays out", async () => {
    const {readFileSync} = await import("node:fs");
    const {zooLayout} = await import("@/ark-scene/islands/town/areas");
    const {DOME_ID} = await import("@/ark-scene/islands/town/dome");
    const names = JSON.parse(readFileSync("ark-control/atlas-open-town.json", "utf8")) as string[];
    assert.deepEqual(names, [...names].sort(), "in name order (the bake's key)");
    const laid = new Set(zooLayout(names).enclosures.map((e) => e.id));
    assert.deepEqual(names.filter((n) => !laid.has(n)), [], "each one laid out");
    assert.ok(names.includes(DOME_ID), "the dome open, as the page draws it");
});
