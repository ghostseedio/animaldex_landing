#!/usr/bin/env node
/**
 * The asset trees' trunk feet as drawn (lane SURFACES, the owner 12-05 via coordinator 70: "a steered Sumatran tiger
 * walks INTO a big rainforest tree's flared buttress base"). A trunk's solid was a cone fitted to its bark up its
 * height (`tree-climb.ts` fitTrunk): an emergent's foot flares to 2.3 m from its axis where that cone is 0.6 m, a
 * kapok's to 4.5 m, so a body walked a metre and more into the drawn wood.
 *
 * This script slices each tree's lod0 wood (the triangles that do not flutter: COLOR_1 z and w unset, as
 * `ark-tree-attach.mjs` tells leaf from wood) at heights up its foot, and keeps, in `BINS` sectors round the asset's
 * origin (from +x toward +z: atan2(z, x)), the furthest the wood reaches in each: the foot's outline at that height,
 * buttress fins and all, the wood that runs on from the trunk (a limb's cut apart from it is not foot). Each row is no
 * wider than the one below it (the foot narrows up its height), so a body's span meets its lowest row. Only the trees whose foot reaches well past their fitted trunk are kept (`KEEP`).
 *
 * Writes `src/ark-scene/trunk-flares.json` (asset metres, before the placement's scale and turn), read by the trunk
 * solid on the page, in practice and on the server (`ark-control/trunk-flare.ts`). Its `source` hash covers the trees'
 * lod0 GLBs: `src/lib/ark-trunk-flare.test.ts` fails when they change and this needs running again.
 *
 *   node scripts/ark-trunk-flares.mjs           (re)write trunk-flares.json
 *   node scripts/ark-trunk-flares.mjs --check   exit 1 if it is out of date
 */

import {createHash} from "node:crypto";
import {readFileSync, writeFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const nm = path.join(root, "node_modules");
const {GLTFLoader} = await import(pathToFileURL(path.join(nm, "three/examples/jsm/loaders/GLTFLoader.js")).href);
const {MeshoptDecoder} = await import(pathToFileURL(path.join(nm, "three/examples/jsm/libs/meshopt_decoder.module.js")).href);

/** Bump when the method changes (it is part of the source hash). */
const GENERATOR = 1;
const OUT = path.join(root, "src/ark-scene/trunk-flares.json");
/** Sectors round the axis. */
const BINS = 48;
/** The slices' heights (asset m above its origin): the foot, up to where a body's span meets it. */
const HEIGHTS = [0, 0.15, 0.3, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3];
/** Wood in a sector is the foot's while it runs on from the trunk without a gap wider than this (m, asset). */
const GAP = 0.12;
/** A tree is kept where its foot reaches this much past its manifest trunk radius (m, asset). */
const KEEP = 0.25;
/** Wood further than this from the axis at a slice is a limb, not the foot (m, asset). */
const LIMB = 7;

const manifest = JSON.parse(readFileSync(path.join(root, "src/ark-scene/assets-manifest.json"), "utf8"));
const base = path.join(root, "public", manifest.base);
const ids = Object.keys(manifest.assets)
    .filter((id) => {
        const a = manifest.assets[id];
        return (a.group === "trees" || a.set === "trees") && a.trunk_radius > 0 && a.lods.some((l) => l.level === "lod0");
    })
    .sort();
const lodFile = (id) => path.join(base, manifest.assets[id].lods.find((l) => l.level === "lod0").file);

export function sourceHash() {
    const hash = createHash("sha256");
    hash.update(`generator ${GENERATOR} bins ${BINS} heights ${HEIGHTS.join(",")} keep ${KEEP}\n`);
    for (const id of ids) {
        hash.update(id);
        hash.update(readFileSync(lodFile(id)));
    }
    return hash.digest("hex").slice(0, 32);
}

if (process.argv.includes("--check")) {
    const current = JSON.parse(readFileSync(OUT, "utf8")).source;
    const want = sourceHash();
    console.log(current === want ? "trunk-flares.json is up to date" : `trunk-flares.json is stale (${current} != ${want}): run node scripts/ark-trunk-flares.mjs`);
    process.exit(current === want ? 0 : 1);
}

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

async function woodOf(id) {
    const buf = readFileSync(lodFile(id));
    const gltf = await new Promise((resolve, reject) => loader.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), "", resolve, reject));
    const tris = [];
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o) => {
        if (!o.isMesh) return;
        const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
        const P = g.getAttribute("position");
        const W = g.getAttribute("color_1");
        const index = g.index;
        const count = index ? index.count / 3 : P.count / 3;
        const at = (k) => (index ? index.getX(k) : k);
        for (let t = 0; t < count; t++) {
            const v = [at(3 * t), at(3 * t + 1), at(3 * t + 2)];
            if (W && v.some((i) => W.getZ(i) > 0.002 || W.getW(i) > 0.002)) continue;
            tris.push(v.map((i) => [P.getX(i), P.getY(i), P.getZ(i)]));
        }
    });
    return tris;
}

/**
 * The furthest wood in each sector at height y that runs on from the trunk (a limb's cut apart from it is not the
 * foot's): the triangles cut by the plane, their cut lines sampled every 2 cm.
 */
function slice(tris, y) {
    const bySector = Array.from({length: BINS}, () => []);
    const put = (x, z) => {
        const d = Math.hypot(x, z);
        if (d > LIMB) return;
        bySector[Math.floor(((Math.atan2(z, x) + Math.PI) / (2 * Math.PI)) * BINS) % BINS].push(d);
    };
    for (const t of tris) {
        const cut = [];
        for (let k = 0; k < 3; k++) {
            const a = t[k];
            const b = t[(k + 1) % 3];
            if ((a[1] - y) * (b[1] - y) > 0 || a[1] === b[1]) continue;
            const f = (y - a[1]) / (b[1] - a[1]);
            cut.push([a[0] + (b[0] - a[0]) * f, a[2] + (b[2] - a[2]) * f]);
        }
        if (cut.length < 2) continue;
        const [p, q] = cut;
        const n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.02));
        for (let i = 0; i <= n; i++) put(p[0] + ((q[0] - p[0]) * i) / n, p[1] + ((q[1] - p[1]) * i) / n);
    }
    const r = bySector.map((list) => {
        list.sort((a, b) => a - b);
        if (!list.length) return 0;
        let reach = list[0];
        for (const d of list) {
            if (d - reach > GAP) break;
            reach = d;
        }
        return reach;
    });
    // A sector the cut missed (a thin fin between two samples): the more of its neighbours'.
    for (let s = 0; s < BINS; s++) if (!r[s]) r[s] = Math.max(r[(s + BINS - 1) % BINS], r[(s + 1) % BINS]) || 0;
    return r;
}

const r2 = (v) => Math.round(v * 100) / 100;
const out = {
    about: "The asset trees' trunk feet as drawn (lod0 wood sliced): scripts/ark-trunk-flares.mjs. Per tree: h, the slices' heights above its origin; r, a row per height of the furthest wood in each of `bins` sectors round its origin, the first from -π (atan2(z, x), from +x toward +z), each no wider than the one below it (the foot narrows up; a limb is not foot). Asset metres, before the placement's scale and turn. Only trees whose foot reaches well past their trunk.",
    generator: GENERATOR,
    source: sourceHash(),
    bins: BINS,
    assets: {}
};

for (const id of ids) {
    const tris = await woodOf(id);
    const rows = HEIGHTS.map((h) => slice(tris, h));
    // The foot narrows up its height: each row no wider than the one below it (a limb leaving the trunk is not foot).
    for (let i = 1; i < rows.length; i++) rows[i] = rows[i].map((v, s) => Math.min(v, rows[i - 1][s]));
    const trunk = manifest.assets[id].trunk_radius;
    const widest = Math.max(...rows[0]);
    console.log(`${id.padEnd(12)} trunk ${trunk.toFixed(2)} foot ${widest.toFixed(2)} | ${rows.map((row) => Math.max(...row).toFixed(2)).join(" ")}`);
    // (A foot, not one low bough on the ground: wider than the trunk in its first two slices.)
    if (widest < trunk + KEEP || Math.max(...rows[1]) < trunk + KEEP) continue;
    // The rows up to where the foot is no wider than the trunk above it (the top row kept).
    const top = rows.findIndex((row) => Math.max(...row) < trunk + 0.05);
    const n = top < 0 ? rows.length : Math.max(top + 1, 2);
    // (Rounded up to the centimetre: never short of the wood.)
    out.assets[id] = {h: HEIGHTS.slice(0, n), r: rows.slice(0, n).map((row) => row.map((v) => Math.ceil(v * 100) / 100))};
}

writeFileSync(OUT, JSON.stringify(out) + "\n");
console.log(`wrote ${path.relative(root, OUT)}: ${Object.keys(out.assets).join(", ")}`);
void r2;
