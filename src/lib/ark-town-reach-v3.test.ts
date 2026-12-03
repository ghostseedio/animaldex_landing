/**
 * The v3 town's reach file (WORLD-LAYOUT stage 5; world v3 is live, so the server reads this one): `positions/town-reach-v3.json`
 * is what the v3 town generates, it is pinned, and its edge copy (`public/ark/engine/town-reach-v3.<sha12>.json.gz`, voyage-world
 * engine-deps' WORLD_V3_FILES) is there. `ark-town-reach.test.ts` checks only the town this process loads (v2 under `npm test`),
 * and the town's layout is fixed as its modules load, so the v3 check runs the generator in a process of its own.
 * (Lane ARK-FOOD 2026-12-04: the v3 file had gone stale unseen since 1304cfe39.)
 */
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {existsSync, readFileSync} from "node:fs";
import {join} from "node:path";
import test from "node:test";
import {gunzipSync} from "node:zlib";

const ROOT = process.cwd();
const DIR = join(ROOT, "src/ark-scene/positions");

test("v3: town-reach-v3.json is what the v3 town generates (ARK_TOWN_LAYOUT=v3 scripts/ark-town-reach.mts --check)", () => {
    const run = spawnSync(process.execPath, ["--import", "tsx", "scripts/ark-town-reach.mts", "--check"], {
        cwd: ROOT,
        env: {...process.env, ARK_TOWN_LAYOUT: "v3", ARK_WORLD: "v3"},
        encoding: "utf8",
        timeout: 600_000,
    });
    assert.equal(run.status, 0, `the v3 file is stale: run ARK_TOWN_LAYOUT=v3 npx tsx scripts/ark-town-reach.mts, re-pin PIN.json townReachV3, write its gzip to public/ark/engine and copy it to AnimalDex\n${run.stdout}\n${run.stderr}`);
    assert.match(run.stdout, /town-reach-v3\.json: matches the town/);
});

test("v3: the pin is the file's, and the edge's gzip copy for that pin is the file", () => {
    const pin = JSON.parse(readFileSync(join(DIR, "PIN.json"), "utf8")) as {townReachV3: {sha256: Record<string, string>}};
    const text = readFileSync(join(DIR, "town-reach-v3.json"));
    const sha = createHash("sha256").update(text).digest("hex");
    assert.equal(sha, pin.townReachV3.sha256["town-reach-v3.json"]);
    const gz = join(ROOT, `public/ark/engine/town-reach-v3.${sha.slice(0, 12)}.json.gz`);
    assert.ok(existsSync(gz), `missing ${gz}`);
    assert.ok(gunzipSync(readFileSync(gz)).equals(text), "the gzip copy is not the file");
});
