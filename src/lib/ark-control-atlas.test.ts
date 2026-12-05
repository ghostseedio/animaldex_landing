import "@/lib/ark-control-world-v2";
import assert from "node:assert/strict";
import test, {before} from "node:test";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {Atlas, ATLAS_FORMAT, BYTES_PER_CELL, CELL, LazyTerrain, samplerSource, WATER_KIND, type CellSource, type TerrainCell} from "@/ark-control/terrain";
import {openIsland} from "@/ark-control/islands";
import {seededRandom} from "@/lib/ark-control-parity";

/**
 * The atlas contract (design §4.4; lane PC-LIVE-TERRAIN): the server's baked cells and the page's lazily worked-out
 * cells are the same bytes, the stored form reads back cell for cell and is the same from one bake to the next, and the
 * reader is pure (the page's practice mode loads it in a lazy chunk). Here on a 96 m square of world v2's wild island
 * (`scripts/ark-control-bake-atlas.mjs` bakes whole islands, one a process).
 */

let island: CellSource;
let region: CellSource;
const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const FIELDS: Array<keyof TerrainCell> = ["height", "flags", "zone", "depth", "water", "slope", "pen", "climbTop", "surface", "floor", "canopy", "penTop", "penRoofed", "penCeiling"];

before(async () => {
    island = await openIsland("wild", {code: "test"});
    // (The island's middle 96 m, on the island's own cell lattice: a whole number of metres in from its edge.)
    region = {...island, half: 48, version: `${island.version}|region48`};
});

test("atlas: two bakes give the same bytes; they read back cell for cell; the lazy view is the same cells", () => {
    const a = Atlas.bake(region);
    const b = Atlas.bake(region);
    const bytes = a.toBytes();
    assert.equal(sha(bytes), sha(b.toBytes()), "deterministic");
    const head = Atlas.headerOf(bytes);
    assert.equal(head.v, ATLAS_FORMAT);
    assert.equal(head.n, 96);
    assert.equal(bytes.length - (bytes.indexOf(10) + 1), 96 * 96 * BYTES_PER_CELL);
    // (Format 3: the deck plane joins the 19 bytes of format 2.)
    assert.equal(BYTES_PER_CELL, 21);
    const back = Atlas.fromBytes(bytes);
    assert.equal(back.version, region.version);
    const lazy = new LazyTerrain(region, 64);
    let land = 0;
    for (let j = 0; j < a.n; j++) {
        for (let i = 0; i < a.n; i++) {
            const x = a.middle(i);
            const z = a.middle(j);
            const want = a.cell(x, z)!;
            const got = back.cell(x, z)!;
            const fromLazy = lazy.cell(x, z)!;
            for (const key of FIELDS) {
                assert.ok(Object.is(got[key], want[key]), `stored ${key} at ${x},${z}: ${String(got[key])} vs ${String(want[key])}`);
                assert.ok(Object.is(fromLazy[key], want[key]), `lazy ${key} at ${x},${z}: ${String(fromLazy[key])} vs ${String(want[key])}`);
            }
            if (want.flags & CELL.WALK) land++;
        }
    }
    assert.ok(land > 1000, `walkable cells in the middle: ${land}`);
    const random = seededRandom(5);
    for (let k = 0; k < 500; k++) {
        const x = (random() * 2 - 1) * 47;
        const z = (random() * 2 - 1) * 47;
        assert.equal(lazy.height(x, z), a.height(x, z), "the same bilinear ground");
        assert.equal(back.height(x, z), a.height(x, z));
    }
    assert.ok(lazy.size() <= 64, `the lazy view keeps at most its cap: ${lazy.size()}`);
});

test("atlas: a stored atlas of another format or length is refused, not misread", () => {
    const bytes = Atlas.bake({...region, half: 4}).toBytes();
    const nl = bytes.indexOf(10);
    const head = JSON.parse(new TextDecoder().decode(bytes.subarray(0, nl)));
    const top = new TextEncoder().encode(JSON.stringify({...head, v: 1}) + "\n");
    const v1 = new Uint8Array(top.length + bytes.length - nl - 1);
    v1.set(top, 0);
    v1.set(bytes.subarray(nl + 1), top.length);
    assert.throws(() => Atlas.fromBytes(v1), /format 1.*bake it again/);
    assert.throws(() => Atlas.fromBytes(bytes.subarray(0, bytes.length - 3)), /bytes of cells/);
    assert.throws(() => Atlas.fromBytes(new Uint8Array([1, 2, 3])), /no header/);
});

test("atlas: the older sampler-only forms still work (no pens; fresh water by its own surface)", () => {
    const legacy = new LazyTerrain("wild", 48, island.sampler, null);
    const own = new LazyTerrain(region);
    let water = 0;
    let same = 0;
    for (let z = -47.5; z < 48; z += 1) {
        for (let x = -47.5; x < 48; x += 1) {
            const a = legacy.cell(x, z)!;
            const b = own.cell(x, z)!;
            assert.equal(a.height, b.height);
            assert.equal(a.depth, b.depth);
            assert.equal(a.pen, 0);
            if (b.depth > 0) {
                water++;
                if (a.water === b.water) same++;
            }
        }
    }
    if (water) assert.ok(same / water > 0.9, `${same}/${water}`);
    const baked = Atlas.bake("wild", 4, island.sampler, {plots: []});
    assert.equal(baked.n, 8);
    // The sampler-only rule: fresh where the island's own water stands over the sea's level, salt at it.
    const stub = (level: number) => ({...island.sampler, waterSurface: () => level}) as typeof island.sampler;
    assert.equal(samplerSource("wild", 4, stub(0)).waterKind(0, 0), WATER_KIND.SALT);
    assert.equal(samplerSource("wild", 4, stub(2)).waterKind(0, 0), WATER_KIND.FRESH);
});

test("atlas: the reader is pure (no Node, no DOM, nothing of the scene but types and the zone list)", () => {
    // (terrain.ts may read solids.ts, the shapes' own pure module, which may read nothing but types and a buttressed
    // tree's foot, `trunk-flare.ts`, itself pure: its outlines' data.)
    for (const [file, allowed] of [["terrain.ts", ["@/ark-scene/types", "@/ark-control/solids", "@/ark-control/roofs", "@/ark-control/trees", "@/ark-control/pools", "@/ark-control/rock-surfaces", "@/ark-control/walk-tops", "@/ark-control/limb-lines", "@/ark-control/sea-level"]], ["sea-level.ts", ["@/lib/ark-clock"]], ["limb-lines.ts", ["@/ark-control/limb-rise"]], ["limb-rise.ts", []], ["solids.ts", ["@/ark-control/trunk-flare"]], ["trunk-flare.ts", ["@/ark-scene/trunk-flares.json"]], ["roofs.ts", []], ["trees.ts", []], ["pools.ts", []], ["rock-surfaces.ts", []], ["walk-tops.ts", []]] as const) {
        const text = readFileSync(join(process.cwd(), "src/ark-control", file), "utf8");
        const imports = Array.from(text.matchAll(/^import\s+(type\s+)?[^;]*from\s+"([^"]+)";/gm)).map((m) => ({type: Boolean(m[1]), from: m[2]}));
        for (const i of imports) assert.ok(i.type || (allowed as readonly string[]).includes(i.from), `${file} imports ${i.from}`);
        assert.ok(!/\b(require|process\.|Buffer|document\.|window\.)/.test(text.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")), `${file}: no Node or DOM globals`);
    }
});
