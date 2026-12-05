/**
 * PERF phone pass (12-04): the scene's biggest data beside the embed's bundle, not in it (`scripts/build-ark-bundle.mjs`
 * lazyData). The embed's twins answer as the modules they stand in for; the build swaps them in for the scene's bundle
 * only and copies each file beside it; the server, the tests and the /ark page keep the plain import.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as rockSource from "@/ark-scene/collide/rock-meshes-data";
import * as rockEmbed from "@/ark-scene/collide/rock-meshes-data.embed";
import * as canopySource from "@/ark-scene/positions/canopy-graph-data";
import * as canopyEmbed from "@/ark-scene/positions/canopy-graph-data.embed";
import * as mouthsSource from "@/ark-scene/mouths-data";
import * as mouthsEmbed from "@/ark-scene/mouths-data.embed";
import meshes from "@/ark-scene/collide/rock-meshes.json";

test("each embed twin exports what the module it stands in for exports", () => {
    assert.deepEqual(Object.keys(rockEmbed).sort(), Object.keys(rockSource).sort());
    assert.deepEqual(Object.keys(canopyEmbed).sort(), Object.keys(canopySource).sort());
    assert.deepEqual(Object.keys(mouthsEmbed).sort(), Object.keys(mouthsSource).sort());
});

test("the build swaps the twins in for the scene's bundle only and copies the files beside it", () => {
    const script = readFileSync("scripts/build-ark-bundle.mjs", "utf8");
    for (const piece of ['module: "collide/rock-meshes-data"', 'module: "positions/canopy-graph-data"', 'out: "rock-meshes.json"', 'out: "canopy-graph.json"', 'out: "canopy-graph-v3.json"', 'module: "mouths-data"', 'out: "mouths.json"', '{entry: "embed-entry.ts", out: "ark-scene.js", sourcemap: dev, lazyData: true}', "copyFileSync(path.join(root, \"src/ark-scene\", d.json)"]) assert.ok(script.includes(piece), piece);
    // (Only the scene's bundles, WebGL's and WebGPU's (`?gpu=webgpu`, 2026-12-05): a worker bundle never had them.)
    assert.ok(script.includes('{entry: "embed-entry-webgpu.ts", out: "ark-scene-webgpu.js", lazyData: true, gpu: "webgpu"}'));
    assert.equal((script.match(/lazyData: true/g) ?? []).length, 2);
    const ignored = readFileSync(".gitignore", "utf8");
    for (const file of ["/public/ark/rock-meshes.json", "/public/ark/canopy-graph.json", "/public/ark/canopy-graph-v3.json", "/public/ark/mouths.json"]) assert.ok(ignored.includes(file), file);
});

test("outside the embed the rocks' meshes are there at once", async () => {
    await rockSource.rockMeshesReady();
    assert.equal(rockSource.rockMeshes(), meshes);
    assert.ok(Object.keys(rockSource.rockMeshes()).length > 10);
});

test("in the embed the rocks' meshes are read from beside the bundle, once; a missing file leaves none, never a throw", async () => {
    const real = globalThis.fetch;
    const asked: string[] = [];
    try {
        globalThis.fetch = (async (url: string) => {
            asked.push(String(url));
            return new Response(JSON.stringify({a: {file: "a.glb", sha: "x", positions: "", index: ""}}), {status: 200});
        }) as typeof fetch;
        assert.deepEqual(rockEmbed.rockMeshes(), {});
        await Promise.all([rockEmbed.rockMeshesReady(), rockEmbed.rockMeshesReady()]);
        assert.equal(asked.length, 1);
        assert.match(asked[0], /^\/ark\/rock-meshes\.json\?v=/);
        assert.deepEqual(Object.keys(rockEmbed.rockMeshes()), ["a"]);
        globalThis.fetch = (async (url: string) => {
            asked.push(String(url));
            return new Response("gone", {status: 404});
        }) as typeof fetch;
        await assert.rejects(canopyEmbed.loadCanopyGraph("v3"));
        assert.match(asked[asked.length - 1], /^\/ark\/canopy-graph-v3\.json\?v=/);
    } finally {
        globalThis.fetch = real;
    }
});
