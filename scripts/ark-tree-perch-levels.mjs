#!/usr/bin/env node
/**
 * Lane SEAT (2026-11-30): which of each asset tree's levels hold each of its attach points (`tree-attach.json`).
 *
 * A perch is on the tree's full-detail level, lod0, where `scripts/ark-tree-attach.mjs` put it; the lighter levels are
 * cut from it and keep some of its limbs and leaves, not all (lod1 about 77% of branch and limb points, lod2 about 43%).
 * The scene keeps a tree held animals are on at a level that holds their points (`asset-trees.ts`, `tree-detail.ts`),
 * and only then: a tree is drawn at another level than its distance gives it only when the level it would be drawn at
 * has nothing under the animal.
 *
 * A level holds a point when a surface of that level is within 3 cm under it (a ray down from 5 cm over it), as lod0's
 * own limb or leaf is. Points the ray cannot test (bark on the trunk, a hollow's mouth, the underside of a limb a bat
 * hangs from) are counted as held by every level: the trunk is on every level.
 *
 * Writes `src/ark-scene/tree-perch-levels.json`: for each asset, one character per attach point in tree-attach.json's
 * order, the levels holding it as bits (1 lod0, 2 lod1, 4 lod2): "7" all three, "3" lod0 and lod1, "1" lod0 only.
 * Its `source` is tree-attach.json's, so `src/lib/ark-tree-detail.test.ts` fails when the points change and this needs
 * running again.
 *
 *   node scripts/ark-tree-perch-levels.mjs
 */

import {readFileSync, writeFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import * as THREE from "three";
import {GLTFLoader} from "three/examples/jsm/loaders/GLTFLoader.js";
import {MeshoptDecoder} from "three/examples/jsm/libs/meshopt_decoder.module.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
await MeshoptDecoder.ready;
const manifest = JSON.parse(readFileSync(path.join(root, "src/ark-scene/assets-manifest.json"), "utf8"));
const attach = JSON.parse(readFileSync(path.join(root, "src/ark-scene/tree-attach.json"), "utf8"));
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const load = (file) =>
    new Promise((resolve, reject) => {
        const buf = readFileSync(path.join(root, "public/ark/assets/v1", file));
        loader.parse(
            buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
            "",
            (g) => {
                const meshes = [];
                g.scene.updateMatrixWorld(true);
                g.scene.traverse((o) => {
                    if (o.isMesh) {
                        o.material.side = THREE.DoubleSide;
                        meshes.push(o);
                    }
                });
                resolve(meshes);
            },
            reject
        );
    });

const TESTED = new Set(["branch", "limb", "leaf"]);
const ray = new THREE.Raycaster();
const down = new THREE.Vector3(0, -1, 0);
const from = new THREE.Vector3();
const holds = (meshes, row) => {
    from.set(row[1], row[2] + 0.05, row[3]);
    ray.set(from, down);
    ray.far = 0.08;
    return ray.intersectObjects(meshes, false).length > 0;
};

const assets = {};
const totals = {lod1: [0, 0], lod2: [0, 0]};
for (const [id, info] of Object.entries(manifest.assets)) {
    if (info.set !== "trees") continue;
    const rows = attach.assets[id];
    if (!rows?.length) continue;
    const levels = {};
    for (const lod of info.lods) if (lod.level === "lod1" || lod.level === "lod2") levels[lod.level] = await load(lod.file);
    let out = "";
    for (const row of rows) {
        if (!TESTED.has(row[0])) {
            out += "7";
            continue;
        }
        let mask = 1;
        if (levels.lod1 && holds(levels.lod1, row)) mask |= 2;
        if (levels.lod2 && holds(levels.lod2, row)) mask |= 4;
        if (row[0] !== "leaf") {
            totals.lod1[0] += mask & 2 ? 1 : 0;
            totals.lod2[0] += mask & 4 ? 1 : 0;
            totals.lod1[1]++;
            totals.lod2[1]++;
        }
        out += String(mask);
    }
    assets[id] = out;
}
const file = path.join(root, "src/ark-scene/tree-perch-levels.json");
writeFileSync(file, JSON.stringify({about: "Which levels hold each attach point of tree-attach.json, as bits (1 lod0, 2 lod1, 4 lod2): scripts/ark-tree-perch-levels.mjs.", source: attach.source, assets}, null, 1) + "\n");
const share = (t) => `${t[0]}/${t[1]} = ${((t[0] / t[1]) * 100).toFixed(1)}%`;
console.log(`wrote ${path.relative(root, file)}: ${Object.keys(assets).length} trees; branch and limb points held by lod1 ${share(totals.lod1)}, lod2 ${share(totals.lod2)}`);
