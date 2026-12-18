/**
 * The environment layer's lazy-load boundary (lane ark-env-scene2; ~/AnimalDex-work/ark-env/DESIGN.md, amendment D1): the
 * drought, the wildfire, the blooms and the swarms (their looks, their lines, the shared fire front and its grid) are
 * reached from the Ark page, the scene and the live log only through a dynamic import (`env/scene.ts`, `env/lines.ts`),
 * which runs only once the record shows an environment moment and the app switch `ark_environment` reads on. The page's
 * static JavaScript carries none of it (`ark-page-weight.test.ts` measures its size), and the scene's first chunk carries
 * only the front door (`env/detect.ts`) and the hooks the chunk writes through.
 */

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {build, type Metafile} from "esbuild";
import {ENV_KINDS, hasEnvLevels, hasEnvRows} from "@/ark-scene/env/detect";
import {ARK_EVENT_KINDS, ARK_EVENT_KIND_SET, decodeArkEvents} from "@/lib/ark-life";
import {setEnvKinds} from "@/ark-scene/env/lines";

/** Everything only the environment layer uses: never reached by a static import from the page, the scene or the log. */
const ENV_ONLY = [
    "src/ark-scene/env/scene.ts",
    "src/ark-scene/env/lines.ts",
    "src/ark-scene/drought.ts",
    "src/ark-scene/drought-look.ts",
    "src/ark-scene/wildfire-scene.ts",
    "src/ark-scene/wildfire-look.ts",
    "src/ark-scene/positions/wildfire.ts",
    "src/ark-scene/positions/fire-grid-v3.json",
    "src/ark-scene/bloom.ts",
    "src/ark-scene/bloom-look.ts",
    "src/ark-scene/bloom-glsl.ts",
    "src/ark-scene/emergence-look.ts",
    "src/ark-scene/live/drought-lines.ts",
    "src/ark-scene/live/fire-lines.ts",
    "src/ark-scene/live/bloom-lines.ts"
];

async function metafile(entry: string): Promise<Metafile> {
    const result = await build({
        entryPoints: [entry],
        bundle: true,
        write: false,
        metafile: true,
        format: "esm",
        splitting: true,
        platform: "browser",
        outdir: "/tmp/ark-env-lazy",
        jsx: "automatic",
        external: ["react", "react-dom", "next", "next/*", "@formatjs/*"],
        loader: {".json": "json", ".svg": "empty", ".css": "empty", ".glsl": "text"},
        define: {"process.env.ARK_GPU": JSON.stringify("webgl"), "process.env.NODE_ENV": JSON.stringify("production")},
        logLevel: "silent"
    });
    return result.metafile;
}

/** The files `entry` reaches by static imports, each with the chain that pulls it in; and every dynamic import seen. */
function reach(meta: Metafile, entry: string): {statics: Map<string, string | null>; dynamic: Set<string>} {
    const inputs = meta.inputs;
    const start = Object.keys(inputs).find((path) => path === entry)!;
    assert.ok(start, `${entry} built`);
    const statics = new Map<string, string | null>([[start, null]]);
    const dynamic = new Set<string>();
    const queue = [start];
    while (queue.length) {
        const path = queue.shift()!;
        for (const imported of inputs[path]?.imports ?? []) {
            if (imported.external) continue;
            if (imported.kind === "dynamic-import") {
                dynamic.add(imported.path);
                continue;
            }
            if (imported.kind !== "import-statement" || statics.has(imported.path)) continue;
            statics.set(imported.path, path);
            queue.push(imported.path);
        }
    }
    return {statics, dynamic};
}

const chain = (statics: Map<string, string | null>, path: string) => {
    const out = [path];
    for (let at = statics.get(path); at; at = statics.get(at)) out.push(at);
    return out.reverse().join(" → ");
};

test("the scene and the live log reach the environment layer only through its two lazy chunks", async () => {
    for (const [entry, lazy] of [["src/ark-scene/index.ts", "src/ark-scene/env/scene.ts"], ["src/ark-scene/live/controller.ts", "src/ark-scene/env/lines.ts"]] as const) {
        const meta = await metafile(entry);
        const {statics, dynamic} = reach(meta, entry);
        assert.ok(statics.size > (entry.endsWith("index.ts") ? 400 : 60), `${entry}: the whole of it built (${statics.size} files)`);
        for (const path of ENV_ONLY) assert.ok(!statics.has(path), `${entry} pulls in ${path} statically: ${chain(statics, path)}`);
        assert.ok(dynamic.has(lazy), `${entry} imports ${lazy} lazily`);
        // (The log's front door: two cheap looks, `env/detect.ts`; the scene has none, it is handed the moments.)
        if (entry.endsWith("controller.ts")) assert.ok(statics.has("src/ark-scene/env/detect.ts"), "the log's front door is up front");
        // The chunk itself is its own: split off, holding the looks (or the lines).
        const chunk = Object.values(meta.outputs).find((out) => out.entryPoint === lazy);
        assert.ok(chunk, `${lazy} is its own chunk`);
    }
});

test("the Ark page's static JavaScript reaches none of the environment layer", async () => {
    const entry = "src/app/[locale]/(composited)/ark/ark-view.tsx";
    const {statics} = reach(await metafile(entry), entry);
    for (const path of [...ENV_ONLY, "src/ark-scene/env/detect.ts"]) assert.ok(!statics.has(path), `the page pulls in ${path}: ${chain(statics, path)}`);
    // The shared decoder names none of the environment's kinds (they are added at run time by `env/lines.ts`).
    const life = readFileSync("src/lib/ark-life.ts", "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    for (const kind of ENV_KINDS) assert.ok(!life.includes(`"${kind}"`), `ark-life.ts names ${kind}`);
});

test("switch off: the shared decoder is exactly as before; on: it takes the environment's kinds; off again: as before", () => {
    const rows = [{id: 1, kind: "mast_began", at: "2026-12-18T08:00:00.000Z", species: "Eastern Chipmunk", species_profile_id: "sp-1"}, {id: 2, kind: "emergence", at: "2026-12-18T09:00:00.000Z", species: "Termite", species_profile_id: "sp-2"}, {id: 3, kind: "meal", at: "2026-12-18T10:00:00.000Z"}];
    const before = decodeArkEvents(rows, null);
    assert.deepEqual(before.map((e) => e.kind), ["meal"]);
    assert.deepEqual(Array.from(ARK_EVENT_KIND_SET).sort(), [...ARK_EVENT_KINDS].sort());
    setEnvKinds(true);
    try {
        assert.deepEqual(decodeArkEvents(rows, null).map((e) => e.kind).sort(), ["emergence", "mast_began", "meal"]);
    } finally {
        setEnvKinds(false);
    }
    assert.deepEqual(decodeArkEvents(rows, null), before);
    assert.deepEqual(Array.from(ARK_EVENT_KIND_SET).sort(), [...ARK_EVENT_KINDS].sort());
});

test("the front door: which reads and rows open the environment layer", () => {
    assert.equal(hasEnvLevels(null), false);
    assert.equal(hasEnvLevels({day: 1, zones: {"wild|grassland": {level: 0.9}, "town|farm_garden": {level: 1, drought: 0.4}}}), false, "a plain read, and the town's");
    for (const key of ["drought", "droughtUntil", "droughtEnded", "fire", "mast", "mastType", "emergence"]) {
        assert.equal(hasEnvLevels({zones: {"wild|woodland": {level: 0.9, [key]: key === "fire" ? {id: "x"} : 1}}}), true, key);
    }
    assert.equal(hasEnvLevels({zones: {"wild|woodland": {level: 0.9, mast: null}}}), false);
    assert.equal(hasEnvRows([{kind: "meal"}, {kind: "birth"}]), false);
    for (const kind of ENV_KINDS) assert.equal(hasEnvRows({events: [{kind: "meal"}, {kind}]}), true, kind);
    assert.equal(hasEnvRows("nonsense"), false);
});

test("the scene's chasers' length matches the fire's (index.ts keeps its own copy so the chunk stays lazy)", async () => {
    const {FIRE_AGENT_LENGTH} = await import("@/ark-scene/wildfire-scene");
    const index = readFileSync("src/ark-scene/index.ts", "utf8");
    assert.ok(index.includes(`const FIRE_AGENT_LENGTH = ${FIRE_AGENT_LENGTH};`));
});
