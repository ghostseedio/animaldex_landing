/**
 * Lane ARBOREAL: the canopy range trip (`positions/canopy-range.ts`, the rule the engine and every viewer share, behind
 * voyage_config.canopy_range): the same answer on two machines and in any order (pure), never a jump, no crossing
 * through a trunk, every crossing within its kind's gap, asleep on its roost; the kinds' ways from their own text
 * (canopy-moves.json `range`, canopy-ways.json); the byte-pinned copies; and off by default.
 */

import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import test from "node:test";
import {canopyRange, canopyRangeAt, rangeGap, rangeSeed, segDistance, STYLES, walkLength, type CanopyMode, type CanopyRange, type CanopyWorld} from "@/ark-scene/positions/canopy-range";

const DIR = "src/ark-scene/positions";
const graph = JSON.parse(readFileSync(`${DIR}/canopy-graph.json`, "utf8")) as {worlds: {v2: CanopyWorld & {ids: string[]}}};
const ways = JSON.parse(readFileSync(`${DIR}/canopy-ways.json`, "utf8")) as {modes: Record<string, CanopyMode & {radius: number; source: string}>; species: Record<string, [string, number, number]>};
const world = graph.worlds.v2;

/** Homes on the wild island's v2 world where the real Ark's tree-dwellers live (a siamang's, a langur's, a glider's, a ring-tail's, a capuchin's). */
const HOMES: Array<[string, number, number, number]> = [
    ["siamang", -160.4, 56.9, 0.89],
    ["tufted-gray-langur", -101.9, 112.6, 0.6],
    ["sugar-glider", 17.4, -4.4, 0.17],
    ["ring-tailed-lemur", -60.1, 39.6, 0.43],
    ["tufted-capuchin", -157.7, 19.9, 0.42],
    ["javan-surili", -170.9, -28.3, 0.5]
];
/** Awake from 06:00 to 18:00 on the epoch's own hours (a diurnal day; the sugar glider the other way round). */
const day = (t: number) => {
    const h = (((t / 3600) % 24) + 24) % 24;
    return h >= 6 && h < 18;
};
const night = (t: number) => !day(t);
const T0 = Date.UTC(2026, 11, 1, 5) / 1000;

function build(slug: string, x: number, z: number, length: number, w: CanopyWorld = world): CanopyRange {
    const row = ways.species[slug];
    assert.ok(row, slug);
    const mode = ways.modes[row[0]];
    const range = canopyRange(w, mode, row[0], row[1], length, {x, z}, mode.radius);
    assert.ok(range, `${slug}: a range round its home`);
    return range;
}

test("ARBOREAL: canopy-range.ts and its data are the engine's copies, byte for byte (PIN.json canopyRange)", () => {
    const pin = JSON.parse(readFileSync(`${DIR}/PIN.json`, "utf8")) as {canopyRange: {sha256: Record<string, string>}};
    for (const file of ["canopy-range.ts", "canopy-graph.json", "canopy-graph-v3.json", "canopy-ways.json"]) {
        const sha = createHash("sha256").update(readFileSync(`${DIR}/${file}`)).digest("hex");
        assert.equal(sha, pin.canopyRange.sha256[file], file);
    }
});

test("ARBOREAL: the shared file keeps the positions rules (import-free, ES5-safe at runtime)", () => {
    const code = readFileSync(`${DIR}/canopy-range.ts`, "utf8").replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
    assert.doesNotMatch(code, /^\s*import\s/m);
    for (const banned of [/\bnew Map\b/, /\bnew Set\b/, /Math\.(imul|hypot|log2|sin|cos|tan|atan2|exp|pow)\b/, /\.find\(/, /\.includes\(/, /Object\.(assign|entries)/, /\*\*/, /\?\./, /\?\?/, /\bDate\b/, /Math\.random/]) assert.doesNotMatch(code, banned, String(banned));
});

test("ARBOREAL: two clocks agree: two machines (two copies of the data) and any order of asking give the same place", () => {
    for (const [slug, x, z, length] of HOMES) {
        const a = build(slug, x, z, length);
        const b = build(slug, x, z, length, JSON.parse(JSON.stringify(world)) as CanopyWorld);
        const awake = slug === "sugar-glider" ? night : day;
        const seed = rangeSeed(`${slug}-id`);
        const times: number[] = [];
        for (let t = T0; t < T0 + 4 * 3600; t += 7.3) times.push(t);
        const forward = times.map((t) => canopyRangeAt(a, seed, t, awake));
        const backward = [...times].reverse().map((t) => canopyRangeAt(b, seed, t, awake)).reverse();
        for (let i = 0; i < times.length; i++) {
            assert.equal(forward[i].x, backward[i].x, `${slug} x at ${times[i]}`);
            assert.equal(forward[i].y, backward[i].y);
            assert.equal(forward[i].z, backward[i].z);
            assert.equal(forward[i].phase, backward[i].phase);
        }
    }
});

test("ARBOREAL: it travels tree to tree, never jumps, and sleeps on its roost", () => {
    for (const [slug, x, z, length] of HOMES) {
        const range = build(slug, x, z, length);
        const awake = slug === "sugar-glider" ? night : day;
        const seed = rangeSeed(`${slug}-id`);
        // (The fastest it ever goes: its swing's flight, a leap, a glide, a climb, a walk; and a bound's arc.)
        const fastest = Math.max(range.way.speed, range.way.climb, range.way.walk) * 2.2 + 3;
        let last = canopyRangeAt(range, seed, T0, awake);
        let crossings = 0;
        let hop = "";
        const trees = new Set<number>();
        for (let t = T0 + 0.1; t < T0 + 24 * 3600; t += 0.1) {
            const at = canopyRangeAt(range, seed, t, awake);
            const d = Math.hypot(at.x - last.x, at.z - last.z);
            // (Its swing hangs it a reach under its hand at the hold: dropping onto the swing is the one vertical step.)
            const dy = Math.abs(at.y - last.y) - (at.phase === "hop" || last.phase === "hop" ? range.reach + 0.5 : 0);
            assert.ok(d <= fastest * 0.1 + 1e-6 && dy <= fastest * 0.1 + 1e-6, `${slug} t ${t.toFixed(1)}: ${last.phase} -> ${at.phase} jumped ${d.toFixed(2)} m, ${dy.toFixed(2)} m up`);
            if (!awake(t)) assert.equal(at.phase, "sleep", `${slug} asleep at ${t}`);
            if (at.phase === "sleep") assert.equal(at.at, range.roost);
            if (at.hop >= 0) {
                const h = at.block.hops[at.hop];
                const key = `${at.block.k}#${at.hop}`;
                if (key !== hop && range.tree[h.a] !== range.tree[h.b]) crossings++;
                hop = key;
            }
            trees.add(range.tree[at.at]);
            last = at;
        }
        // (Seen moving between trees many times an awake hour; through several of its trees.)
        assert.ok(crossings >= 12 * 6, `${slug}: ${crossings} crossings in a day`);
        assert.ok(trees.size >= 3, `${slug}: ${trees.size} trees`);
    }
});

test("ARBOREAL: no crossing through a trunk, every crossing within its kind's gap (a glide within its ratio), on the ground only where a walk is", () => {
    for (const [slug, x, z, length] of HOMES) {
        const range = build(slug, x, z, length);
        const mode = range.way;
        const gap = rangeGap(mode, length);
        for (let i = 0; i < range.links.length; i++) {
            for (const [j, , code, walk] of range.links[i]) {
                const style = STYLES[code];
                if (range.tree[i] === range.tree[j]) continue;
                const d = Math.hypot(range.x[j] - range.x[i], range.z[j] - range.z[i]);
                if (style === "ground") {
                    assert.ok(walk >= 0 && walkLength(world, walk) > 0, `${slug}: a ground crossing has its walk`);
                    continue;
                }
                if (style === "glide") {
                    assert.ok(d <= mode.glideMax && (range.y[i] - range.y[j]) * mode.glideRatio >= d - 1e-9, `${slug}: a glide within its ratio`);
                    assert.ok((range.flags[j] & 4) !== 0, `${slug}: a glide lands on a trunk`);
                } else assert.ok(d <= gap + 1e-9, `${slug}: ${style} of ${d.toFixed(2)} m over its gap ${gap}`);
                const low = Math.min(range.y[i], range.y[j]);
                for (let k = 0; k < world.trees.length; k++) {
                    if (k === range.tree[i] || k === range.tree[j]) continue;
                    const t = world.trees[k];
                    if (t[3] < low - 1) continue;
                    assert.ok(segDistance(range.x[i], range.z[i], range.x[j], range.z[j], t[0], t[1]) >= t[2] + 0.35 - 1e-9, `${slug}: ${style} ${i}->${j} through tree ${k}'s trunk`);
                }
            }
        }
    }
});

test("ARBOREAL: a gap per mode, from the field data: the gibbons' and the leapers' long, the runners' short, the slow climbers' only where crowns touch", () => {
    const m = ways.modes;
    assert.equal(rangeGap(m.brachiate, 0.89), Math.min(Math.max(0.89 * 7.5, 4.5), 8));
    assert.ok(rangeGap(m.cling, 1) === 10, "a sifaka's leap of up to about 10 m");
    assert.ok(rangeGap(m.run, 0.3) <= 2.6 && rangeGap(m.run, 1) <= 5);
    assert.ok(rangeGap(m.slow, 0.6) <= 1);
    assert.ok(m.glide.glideRatio >= 1.8 && m.glide.glideRatio <= 3 && m.glide.glideMax === 50, "glide ratio 2-3:1, 50 m (the sugar glider's own text)");
    for (const mode of Object.values(m)) assert.ok(mode.source.length > 40);
});

test("ARBOREAL: each tree-living kind's way and its share up in the trees come from its own text (or a named family/genus prior)", () => {
    const moves = JSON.parse(readFileSync("src/ark-scene/canopy-moves.json", "utf8")) as {range: Record<string, [string, number, number, string, string]>; species: Record<string, unknown>};
    const modes = new Set(["brachiate", "clamber", "leap", "cling", "run", "glide", "slow"]);
    for (const [slug, row] of Object.entries(moves.range)) {
        assert.ok(modes.has(row[0]), slug);
        assert.ok(row[1] > 0 && row[1] <= 1, slug);
        assert.ok(row[3].length > 8 && row[4].length > 8, slug);
        assert.deepEqual(ways.species[slug], [row[0], row[1], row[2]], `${slug} in canopy-ways.json`);
    }
    assert.equal(moves.range["siamang"][0], "brachiate");
    assert.equal(moves.range["sugar-glider"][0], "glide");
    assert.equal(moves.range["verreauxs-sifaka"][0], "cling");
    assert.equal(moves.range["bornean-orangutan"][0], "clamber");
    // Ring-tailed lemurs are semi-terrestrial ("spends more time on the ground than any other lemur"); surilis rarely come down.
    assert.ok(moves.range["ring-tailed-lemur"][1] < 0.5);
    assert.ok(moves.range["javan-surili"][1] >= 0.95);
    assert.match(moves.range["javan-surili"][4], /rarely descending/);
    // (Today's round-trip table is untouched: the switch off keeps today's look.)
    assert.equal(Object.keys(moves.species).length, 13);
});

test("ARBOREAL: off by default: no snapshot switch, no range (today's look), and the data is never loaded", async () => {
    const {canopyRangeOn} = await import("@/ark-scene/canopy-range-scene");
    assert.equal(canopyRangeOn(undefined), false);
    assert.equal(canopyRangeOn({canopy_range: 0}), false);
    assert.equal(canopyRangeOn({}), false);
    // (Another version of the rule than this client's: off, never a different rule from the engine's.)
    assert.equal(canopyRangeOn({canopy_range: 99}), false);
});

test("ARBOREAL: the snapshot carries the switch through (true, or a whole version) and drops anything else", async () => {
    const {decodeArkSnapshot} = await import("@/ark-scene/snapshot");
    const base = {voyage: {slug: "first"}, animals: []};
    assert.equal(decodeArkSnapshot({...base, canopy_range: 1})?.canopy_range, 1);
    assert.equal(decodeArkSnapshot({...base, canopy_range: true})?.canopy_range, true);
    assert.equal(decodeArkSnapshot({...base, voyage: {slug: "first", canopy_range: 1}})?.canopy_range, 1);
    for (const off of [0, false, null, "1", 1.5, -1]) assert.equal("canopy_range" in (decodeArkSnapshot({...base, canopy_range: off}) ?? {}), false, String(off));
    assert.equal("canopy_range" in (decodeArkSnapshot(base) ?? {}), false);
});
