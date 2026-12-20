#!/usr/bin/env node
/**
 * LONGFORM-1 map sets (development only): candidate film sets across the whole Ark map, by biome. For each zone it searches
 * round the zone's site for dry, flat ground in that biome (well away from the cottage, so no roof shows), notes open water
 * within 10 m (a shore set: -v then points at the water), and films a still from the camera's side (+v) of each, so sets
 * can be picked by eye.
 *
 *   node scripts/ark-story-director/longform/map-sets.mjs --zones seashore,woodland --out <dir> [--n 6]
 */
import {mkdirSync, writeFileSync} from "node:fs";
import path from "node:path";
import {openStage} from "../stage-page.mjs";

const arg = (name, fallback) => {
    const at = process.argv.indexOf(`--${name}`);
    return at > 0 && process.argv[at + 1] && !process.argv[at + 1].startsWith("--") ? process.argv[at + 1] : fallback;
};
const log = (...p) => console.log(new Date().toISOString().slice(11, 19), "[map]", ...p);
const out = path.resolve(arg("out", "map-sets"));
mkdirSync(out, {recursive: true});
const zones = arg("zones", "seashore,woodland,rainforest,mountains,wetland,river_lake,grassland").split(",");
const N = Number(arg("n", "6"));
const {page, close} = await openStage({ownGroups: true, zone: zones[0], hours: 9.5, date: 1781107200, cast: [{slug: "smooth-coated-otter", name: "otter"}]}, {quality: "medium", width: 1280, height: 720, log});
const T = (fn, ...a) => page.evaluate(fn, ...a);
const all = {};
try {
    for (const zone of zones) {
        const lm = await T((z) => window.__tales.landmarks(z === "coast" ? "seashore" : z), zone);
        const site = lm.site;
        if (!site) {
            log(zone, "no site");
            continue;
        }
        // (the whole map: the zone sites cluster by the centre and the cottage; the biomes' real expanses lie further out)
        const found = await T(([s, cot, zone]) => {
            const g = (x, z) => window.__tales.ground(x, z);
            const res = [];
            const dbg = {cells: 0, far: 0, zone: 0, land: 0};
            for (let x = -130; x <= 130; x += 4) for (let z = -130; z <= 130; z += 4) {
                dbg.cells++;
                if (Math.hypot(x - cot.x, z - cot.z) < 45) continue;
                dbg.far++;
                // (--zones coast: any biome on the sea's edge, away from the pond)
                if (zone === "coast" ? Math.hypot(x + 4, z + 4) < 45 || Math.hypot(x - 9, z - 5) < 35 : window.__tales.zoneOf(x, z) !== zone) continue;
                dbg.zone++;
                const h0 = g(x, z);
                if (h0 < 0.06) continue;
                dbg.land++;
                let lo = h0, hi = h0;
                for (let i = 0; i < 12; i++) {
                    const r = i < 6 ? 1.8 : 3.5;
                    const v = g(x + Math.sin(i * 1.047) * r, z + Math.cos(i * 1.047) * r);
                    lo = Math.min(lo, v);
                    hi = Math.max(hi, v);
                }
                if (hi - lo > 0.6) continue;
                let water = null;
                for (let i = 0; i < 24 && !water; i++) {
                    const a = (i / 24) * Math.PI * 2;
                    for (const r of [3, 5, 7, 10]) if (g(x + Math.sin(a) * r, z + Math.cos(a) * r) < 0.02) {
                        water = {a, r};
                        break;
                    }
                }
                res.push({x, z, h: +h0.toFixed(2), flat: +(hi - lo).toFixed(2), water: water ? {dir: +water.a.toFixed(3), at: water.r} : null});
            }
            console.log("[tales] dbg " + zone + " " + JSON.stringify(dbg));
            return res;
        }, [site, lm.cottage, zone]);
        // (deep inside the biome: the same zone 12 m round, so the picture is that biome)
        const before = found.length;
        const deep = [];
        for (const f of found) {
            if (zone === "coast") { deep.push(f); continue; }
            const ok = await T(([x, z, zone]) => [0, 1, 2, 3, 4, 5, 6, 7].every((i) => window.__tales.zoneOf(x + Math.sin(i * 0.785) * 5, z + Math.cos(i * 0.785) * 5) === zone || window.__tales.ground(x + Math.sin(i * 0.785) * 12, z + Math.cos(i * 0.785) * 12) < 0.03), [f.x, f.z, zone]);
            if (ok) deep.push(f);
        }
        found.length = 0;
        found.push(...deep);
        // (shore zones prefer water in reach; the others flatness; spread at least 18 m apart)
        const shore = ["seashore", "wetland", "river_lake", "coast"].includes(zone);
        if (zone === "coast") for (let i = found.length - 1; i >= 0; i--) if (!found[i].water) found.splice(i, 1);
        found.sort((a, b) => (shore ? (b.water ? 1 : 0) - (a.water ? 1 : 0) : 0) || a.flat - b.flat);
        const pick = [];
        for (const f of found) if (pick.every((p) => Math.hypot(p.x - f.x, p.z - f.z) > (zone === "coast" ? 24 : 14))) pick.push(f);
        const sets = pick.slice(0, N);
        log(`${zone}: ${before} flat dry spots, ${found.length} deep in the biome, ${sets.length} sets`);
        for (const [i, s] of sets.entries()) {
            // (-v toward the water where there is some, else toward the zone's site: the biome's interior behind the cast)
            // (-v toward the water where there is some, else away from the map's centre: the cottage behind the camera)
            // (-v toward the water where there is some, else straight away from the cottage, so it is behind the camera)
            s.rot = s.water ? +((s.water.dir + Math.PI) % (2 * Math.PI)).toFixed(3) : +((Math.atan2(lm.cottage.x - s.x, lm.cottage.z - s.z) + 2 * Math.PI) % (2 * Math.PI)).toFixed(3);
            const tw = {x: Math.sin(s.rot), z: Math.cos(s.rot)};
            await T(([c, r]) => window.__tales.place(c, r), [{x: s.x, z: s.z}, s.rot]);
            const g0 = await T(([x, z]) => window.__tales.ground(x, z), [s.x, s.z]);
            const view = {target: {x: s.x - tw.x * 2, y: g0 + 0.4, z: s.z - tw.z * 2}, distance: 8, polar: 1.36, azimuth: s.rot};
            for (let k = 0; k < 4; k++) await T(([v, t]) => window.__tales.frameAt(t, 1 / 30, v, {}, {}), [view, 10 + k / 30]);
            s.still = path.join(out, `${zone}-${i}.jpg`);
            writeFileSync(s.still, await page.screenshot({type: "jpeg", quality: 60}));
        }
        all[zone] = sets;
    }
    writeFileSync(path.join(out, "map-sets.json"), JSON.stringify(all, null, 1));
} finally {
    await close();
}
