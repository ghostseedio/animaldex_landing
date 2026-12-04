#!/usr/bin/env node
/**
 * Player control's walkability atlases (lane PC-LIVE-TERRAIN; AnimalDex docs/ark/player-control-v2.md): each island's
 * 1 m cells from the scene's own samplers, in the island's own frame, as the server loads them
 * (`ARK_CONTROL_ATLAS_DIR`, default ark-control/atlas: atlas-<island>.bin) and as the page's practice mode may fetch
 * them (`src/ark-control/terrain.ts` fetchAtlas, a pure reader for a lazy chunk).
 *
 *   node scripts/ark-control-bake-atlas.mjs [--island wild|town|all] [--out ark-control/atlas]
 *        [--open id,id,... | --open-file <json array of enclosure ids>] [--force] [--points 2000]
 *
 * - One island a process: the scene's samplers are process-wide singletons (world.ts picks its world when it loads,
 *   the town's water and colliders are module state), so `all` (the default) runs one child process per island.
 * - The wild island is world v2's (no hamlet); the town is `townWorldSampler` with `setIslandWater`, at its own origin.
 * - The cache key is the island, the code's own version (the first 12 hex of the sha256 of this bake's esbuild bundle:
 *   any change to a sampler, the town's data, the rules or the atlas's format makes a new key) and, for the town, the
 *   zoo's open set (default: the launch set; the live server passes its own: the image bakes
 *   `--open-file ark-control/atlas-open-town.json`, the open set the page draws, `areas.ts` enclosuresIn of the
 *   snapshot's town animals). A matching atlas is kept unless --force.
 * - Next to each atlas, atlas-<island>.json: the key, sha256, bytes, cells, the bake's and a fresh process's load
 *   times, RSS, and a parity report of the baked cells against the samplers at --points random points.
 */

import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const arg = (name, fallback) => {
    const at = argv.indexOf(`--${name}`);
    return at >= 0 && argv[at + 1] !== undefined && !argv[at + 1].startsWith("--") ? argv[at + 1] : fallback;
};
const flag = (name) => argv.includes(`--${name}`);
const ISLAND_IDS = ["wild", "town"];
const island = arg("island", "all");
const out = path.resolve(arg("out", process.env.ARK_CONTROL_ATLAS_DIR ?? path.join(root, "ark-control", "atlas")));
const points = Number(arg("points", "2000"));
/** The world: v2 (today's, `atlas-<island>.*`) or WORLD-LAYOUT's v3, both islands (`atlas-<island>-v3.*`, beside them). */
const WILD = arg("world", "v2");
if (WILD !== "v2" && WILD !== "v3") throw new Error(`--world v2|v3, not ${WILD}`);
const stem = (id) => (WILD !== "v2" ? `atlas-${id}-${WILD}` : `atlas-${id}`);
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

/** The bake's code: everything the cells come from, bundled once, so its hash is the code's version. */
const BAKE_ENTRY = `
export {openIsland, ISLANDS} from "@/ark-control/islands";
export {Atlas, ATLAS_FORMAT} from "@/ark-control/terrain";
export {parityReport} from "@/lib/ark-control-parity";
`;
/** The reader alone (what the server and the page's lazy chunk load). */
const LOAD_ENTRY = `export {Atlas} from "@/ark-control/terrain";`;

async function bundle(contents, name, dir) {
    const {build} = await import("esbuild");
    const result = await build({
        stdin: {contents, resolveDir: root, sourcefile: `${name}.ts`, loader: "ts"},
        // (Paths in the bundle relative to the repo, not the shell's cwd: the code hash is the same from any directory.)
        absWorkingDir: root,
        bundle: true,
        platform: "node",
        format: "esm",
        target: "node22",
        write: false,
        metafile: true,
        tsconfig: path.join(root, "tsconfig.json"),
        logLevel: "warning",
        legalComments: "none",
        // (CommonJS packages inside an ES module bundle.)
        banner: {js: "import {createRequire as __arkRequire} from 'node:module'; const require = __arkRequire(import.meta.url);"}
    });
    const bytes = result.outputFiles[0].contents;
    const code = sha(bytes).slice(0, 12);
    const file = path.join(dir, `${name}-${code}.mjs`);
    writeFileSync(file, bytes);
    return {file, code, bytes: bytes.length, inputs: Object.keys(result.metafile.inputs).length};
}

function openSetArg() {
    const file = arg("open-file", "");
    if (file) return JSON.parse(readFileSync(path.resolve(file), "utf8")).map(String);
    const list = arg("open", "");
    return list ? list.split(",").map((s) => s.trim()).filter(Boolean) : undefined;
}

/** The child: bake one island. */
async function bakeOne(id, bakeFile, loadFile, code) {
    // The world first (docs/ark/wild-island.md §10): world.ts reads it when it loads, before any island module.
    globalThis.__ARK_WORLD__ = id === "wild" ? WILD : "v2";
    process.env.ARK_WORLD = id === "wild" ? WILD : "v2";
    // (v3: the town on its new layout too, `islands/town/layout.ts`, read as its module loads.)
    if (WILD === "v3") {
        globalThis.__ARK_TOWN_LAYOUT__ = "v3";
        process.env.ARK_TOWN_LAYOUT = "v3";
    }
    const m = await import(pathToFileURL(bakeFile).href);
    const requested = openSetArg();
    const t0 = performance.now();
    const source = await m.openIsland(id, {code, ...(requested ? {open: requested} : {})});
    const samplerMs = performance.now() - t0;
    const open = id === "town" ? [...(source.open ?? [])] : [];
    const key = `${id}|${code}|${id === "town" ? `open:${open.join(",")}` : WILD}`;
    const bin = path.join(out, `${stem(id)}.bin`);
    const json = path.join(out, `${stem(id)}.json`);
    if (!flag("force") && existsSync(json) && existsSync(bin)) {
        const was = JSON.parse(readFileSync(json, "utf8"));
        if (was.key === key && was.sha256 === sha(readFileSync(bin))) {
            console.log(`${id}: up to date (${key})`);
            return;
        }
    }
    const t1 = performance.now();
    const atlas = m.Atlas.bake(source);
    const bakeMs = performance.now() - t1;
    const bytes = atlas.toBytes();
    mkdirSync(out, {recursive: true});
    writeFileSync(`${bin}.part`, bytes);
    renameSync(`${bin}.part`, bin);
    const parity = m.parityReport(source, atlas, points, 20261130);
    const bakeRss = process.memoryUsage().rss;
    const bakePeakRss = process.resourceUsage().maxRSS * 1024;
    // A fresh process loads it as the server does: the reader alone, the file's bytes, the cells.
    const load = spawnSync(process.execPath, ["--input-type=module", "-e", `
        const t0 = performance.now();
        const {Atlas} = await import(${JSON.stringify(pathToFileURL(loadFile).href)});
        const t1 = performance.now();
        const bytes = new Uint8Array((await import("node:fs")).readFileSync(${JSON.stringify(bin)}));
        const atlas = Atlas.fromBytes(bytes);
        const t2 = performance.now();
        let walk = 0;
        for (let k = 0; k < 1000; k++) walk += atlas.cell(atlas.middle(k % atlas.n), atlas.middle((k * 7919) % atlas.n)).flags & 1;
        console.log(JSON.stringify({importMs: t1 - t0, loadMs: t2 - t1, rss: process.memoryUsage().rss, heapUsed: process.memoryUsage().heapUsed, walk}));
    `], {encoding: "utf8"});
    if (load.status !== 0) throw new Error(`the load check failed: ${load.stderr}`);
    const loaded = JSON.parse(load.stdout.trim().split("\n").pop());
    const header = m.Atlas.headerOf(bytes);
    const report = {
        key,
        island: id,
        world: id === "wild" ? WILD : "town",
        version: source.version,
        code,
        format: header.v,
        half: header.half,
        n: header.n,
        cells: header.n * header.n,
        pens: header.pens.length,
        open,
        sha256: sha(bytes),
        bytes: bytes.length,
        mb: +(bytes.length / 1048576).toFixed(2),
        samplerMs: Math.round(samplerMs),
        bakeMs: Math.round(bakeMs),
        bakeRssMb: +(bakeRss / 1048576).toFixed(1),
        bakePeakRssMb: +(bakePeakRss / 1048576).toFixed(1),
        load: {importMs: +loaded.importMs.toFixed(1), loadMs: +loaded.loadMs.toFixed(1), rssMb: +(loaded.rss / 1048576).toFixed(1), heapUsedMb: +(loaded.heapUsed / 1048576).toFixed(1)},
        parity,
        baked: new Date().toISOString()
    };
    writeFileSync(json, `${JSON.stringify(report, null, 2)}\n`);
    console.log(`${id}: ${report.mb} MB, ${report.cells} cells, ${report.pens} pens, sampler ${report.samplerMs} ms, bake ${report.bakeMs} ms, load ${report.load.loadMs} ms (rss ${report.load.rssMb} MB), sha256 ${report.sha256.slice(0, 16)}, parity exact ${parity.exactMismatches} stored ${parity.storedMismatches}`);
}

if (flag("child")) {
    await bakeOne(island, arg("bake", ""), arg("load", ""), arg("code", ""));
} else {
    const ids = island === "all" ? ISLAND_IDS : [island];
    if (!ids.every((id) => ISLAND_IDS.includes(id))) throw new Error(`--island wild|town|all, not ${island}`);
    const dir = mkdtempSync(path.join(tmpdir(), "ark-control-bake-"));
    try {
        const bake = await bundle(BAKE_ENTRY, "ark-control-bake", dir);
        const load = await bundle(LOAD_ENTRY, "ark-control-atlas-reader", dir);
        console.log(`code ${bake.code} (${bake.inputs} modules, ${(bake.bytes / 1048576).toFixed(2)} MB bundle; reader ${(load.bytes / 1024).toFixed(1)} KB)`);
        const rest = argv.filter((a, i) => !["--island", "--out"].includes(a) && !["--island", "--out"].includes(argv[i - 1]));
        for (const id of ids) {
            const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "--child", "--island", id, "--out", out, "--bake", bake.file, "--load", load.file, "--code", bake.code, ...rest], {stdio: "inherit"});
            if (child.status !== 0) process.exit(child.status ?? 1);
        }
    } finally {
        rmSync(dir, {recursive: true, force: true});
    }
}
