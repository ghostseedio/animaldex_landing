import assert from "node:assert/strict";
import test, {before} from "node:test";
import {LazyTerrain, type CellSource} from "@/ark-control/terrain";
import {openIsland} from "@/ark-control/islands";
import {agreementCases, edgeCases, runAgreement, runEdges, type AgreementJudge} from "@/lib/ark-control-agreement";
import {ControlMover, ControlWorld} from "@/ark-scene/control/mover";
import {launchEnclosures} from "@/ark-scene/islands/town/areas";
import {setIslandWater} from "@/ark-scene/water-level";
import {townWaterLevel, townWaterSurface} from "@/ark-scene/islands/town/drawn-ground";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {NO_INPUT} from "@/ark-control/movement";
import {setSeaLevelSource} from "@/ark-control/sea-level";

// (The sea at its mean, as the edge fixtures were made for. A sea cell's surface is the tide's at the wall clock
// (`sea-level.ts`, ±0.35 m at springs), so with the real clock the shore and paddle edges moved with the time of day and
// "EDGES" failed on CI some hours and passed others (lane C34-WEBPOLISH, 12-09). Pinned like ark-control-fixtures,
// -island and -terrain-town; the tide's own cases set it themselves (ark-sea-tide, ark-tide-shore).)
setSeaLevelSource(() => 0);

/**
 * The page's town against the server's (lane PC-SCENE-MODULES): the scene's sampler across the strait (world frame,
 * `townWorldSampler(open, origin)`, its water set as `islands/scene.ts` sets it), read through `localSampler` into the
 * island's own frame, gives the same cells as `openIsland("town")`; and the scene's mover (`ControlMover`) accepts and
 * refuses each agreement fixture as the server's validator does.
 */

const ORIGIN = {x: 640.3, z: -96.4};
const open = launchEnclosures().sort();
let server: LazyTerrain;
let page: ControlWorld;

before(async () => {
    const source: CellSource = await openIsland("town", {code: "test", open});
    server = new LazyTerrain(source, 1 << 20);
    const inside = (x: number, z: number) => Math.abs(x - ORIGIN.x) < 316.8 && Math.abs(z - ORIGIN.z) < 316.8;
    setIslandWater({level: (x, z) => (inside(x, z) ? townWaterLevel(x - ORIGIN.x, z - ORIGIN.z) : null), surface: (x, z) => (inside(x, z) ? townWaterSurface(x - ORIGIN.x, z - ORIGIN.z) : null)});
    const sampler = townWorldSampler(open, ORIGIN, townColliderSet(open, ORIGIN));
    page = await ControlWorld.open({town: {sampler, origin: ORIGIN, open}}, {code: "test"});
});

test("scene town: the page's cells across the strait are the server's, point for point", () => {
    const t = page.terrain("town")!;
    let seed = 7;
    const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31) * 2 - 1;
    const wrong: string[] = [];
    for (let i = 0; i < 3000; i++) {
        const x = rand() * 300;
        const z = rand() * 300;
        const a = server.cell(x, z);
        const b = t.cell(x, z);
        const same = a === b || (a && b && a.flags === b.flags && Math.abs(a.height - b.height) < 1e-6 && Math.abs(a.depth - b.depth) < 1e-6 && a.pen === b.pen && a.zone === b.zone);
        if (!same) wrong.push(`(${x.toFixed(1)}, ${z.toFixed(1)}): ${JSON.stringify(a)} vs ${JSON.stringify(b)}`);
    }
    assert.deepEqual(wrong.slice(0, 5), [], `${wrong.length} of 3000 differ`);
    assert.equal(page.islandAt(ORIGIN.x + 10, ORIGIN.z - 10), "town");
});

/** The scene's mover on a case: placed at `from` (world frame), its input held toward `to` until there or stopped. */
const sceneJudge: AgreementJudge = (c) => {
    const dx = c.to.x - c.from.x;
    const dz = c.to.z - c.from.z;
    const d = Math.hypot(dx, dz);
    let m: ControlMover;
    try {
        m = new ControlMover(page, {id: c.facts.id, slug: c.slug, zone: c.facts.zone, area: c.facts.area, enclosure: c.facts.enclosure}, {x: c.from.x + ORIGIN.x, z: c.from.z + ORIGIN.z, yaw: Math.atan2(dx, dz), y: c.from.y, mode: c.mode});
    } catch (e) {
        return {verdict: "refuse", why: String(e)};
    }
    const input = {...NO_INPUT, dirX: dx / d, dirZ: dz / d, amount: 1, run: c.clip === "run" || c.clip === "sprint", sprint: c.clip === "sprint", flap: c.mode === "air"};
    const along = () => ((m.state().x - c.from.x) * dx + (m.state().z - c.from.z) * dz) / d;
    for (let i = 0; i < 60 * 120; i++) {
        m.step(input, 1 / 60);
        if (m.state().blocked) return {verdict: "refuse", why: `${m.state().blocked} at ${along().toFixed(1)} m`};
        if (along() >= d) return {verdict: "accept", why: `${i + 1} steps`};
    }
    return {verdict: "refuse", why: `stopped short at ${along().toFixed(1)} of ${d.toFixed(1)} m`};
};

test("scene town AGREEMENT: the scene's mover accepts or refuses each fixture as the server does", () => {
    const cases = agreementCases("town", server);
    assert.ok(cases.length >= 10, `${cases.length} cases`);
    assert.deepEqual(runAgreement(cases, server, sceneJudge), []);
});

test("scene town EDGES: the mover on the page's own cells, leaning on each edge, sends the server (its cells) nothing it corrects (lane PC-EDGES)", () => {
    const cases = edgeCases("town", server);
    assert.ok(cases.length >= 20, `${cases.length} edge cases`);
    assert.deepEqual(runEdges(cases, page.terrain("town")!, undefined, server), []);
});
