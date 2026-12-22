#!/usr/bin/env node
/**
 * LONGFORM-1 sets (development only): candidate riverbank sets for a water film. Searches round given points for dry,
 * flat bank ground with open water 2-8 m off on one side, and films a still of each from the land side looking out over
 * the water (the set's convention here: +v away from the water, toward the camera; -v out over the water; u along the
 * shore), so the sets can be chosen by eye.
 *
 *   node scripts/ark-story-director/longform/sets.mjs --around "-4,-4;8,-1" --out <dir> [--n 12]
 */
import {mkdirSync, writeFileSync} from "node:fs";
import path from "node:path";
import {openStage} from "../stage-page.mjs";

const arg = (name, fallback) => {
    const at = process.argv.indexOf(`--${name}`);
    return at > 0 && process.argv[at + 1] && !process.argv[at + 1].startsWith("--") ? process.argv[at + 1] : fallback;
};
const log = (...p) => console.log(new Date().toISOString().slice(11, 19), "[sets]", ...p);
const out = path.resolve(arg("out", "sets"));
mkdirSync(out, {recursive: true});
const arounds = arg("around", "-4,-4").split(";").map((p) => p.split(",").map(Number)).map(([x, z]) => ({x, z}));
const N = Number(arg("n", "12"));
const {page, close} = await openStage({ownGroups: true, zone: arg("zone", "river_lake"), hours: 8.5, date: 1781107200, cast: [{slug: "smooth-coated-otter", name: "otter"}]}, {quality: "medium", width: 1920, height: 1080, log});
const T = (fn, ...a) => page.evaluate(fn, ...a);
try {
    const cot = (await T(() => window.__tales.landmarks("river_lake"))).cottage;
    const found = [];
    for (const c of arounds) found.push(...await T(([s, cot]) => {
        const g = (x, z) => window.__tales.ground(x, z);
        const res = [];
        for (let dx = -45; dx <= 45; dx += 2) for (let dz = -45; dz <= 45; dz += 2) {
            const x = s.x + dx, z = s.z + dz;
            if (Math.hypot(x - cot.x, z - cot.z) < 45) continue;
            const h0 = g(x, z);
            if (h0 < 0.15 || h0 > 2.2) continue;
            let lo = h0, hi = h0;
            for (let i = 0; i < 8; i++) {
                const v = g(x + Math.sin(i * 0.785) * 1.8, z + Math.cos(i * 0.785) * 1.8);
                lo = Math.min(lo, v);
                hi = Math.max(hi, v);
            }
            if (hi - lo > 0.4) continue;
            let best = null;
            for (let i = 0; i < 32; i++) {
                const a = (i / 32) * Math.PI * 2;
                for (const r of [2, 3, 4, 5, 6, 8]) if (g(x + Math.sin(a) * r, z + Math.cos(a) * r) < 0.03) {
                    if (!best || r < best.r) best = {a, r};
                    break;
                }
            }
            if (!best) continue;
            let wide = 0;
            for (let r = best.r; r < best.r + 40; r += 1) if (g(x + Math.sin(best.a) * r, z + Math.cos(best.a) * r) < 0.03) wide += 1; else break;
            const back = [6, 10, 14].map((r) => g(x - Math.sin(best.a) * r, z - Math.cos(best.a) * r));
            if (Math.min(...back) < 0.1) continue;
            // (along the shore: land both ways 4 m, so the cast can walk it)
            const along = [-4, 4].map((r) => g(x + Math.cos(best.a) * r, z - Math.sin(best.a) * r));
            if (Math.min(...along) < 0.1) continue;
            res.push({x, z, h: +h0.toFixed(2), flat: +(hi - lo).toFixed(2), waterAt: best.r, waterDir: +best.a.toFixed(3), wide, backRise: +(Math.max(...back) - h0).toFixed(2), zone: window.__tales.zoneOf(x, z)});
        }
        return res;
    }, [c, cot]));
    // (wide water, a low bank, little rise behind; spread out)
    found.sort((a, b) => (Math.min(b.wide, 25) - b.h * 3 - b.flat * 4) - (Math.min(a.wide, 25) - a.h * 3 - a.flat * 4));
    const pick = [];
    for (const f of found) if (pick.every((p) => Math.hypot(p.x - f.x, p.z - f.z) > 7)) pick.push(f);
    const sets = pick.slice(0, N);
    log(`${found.length} spots; ${sets.length} sets`);
    for (const [i, s] of sets.entries()) {
        s.rot = +(s.waterDir + Math.PI).toFixed(3);
        const tw = {x: Math.sin(s.rot), z: Math.cos(s.rot)};
        await T(([c, r]) => window.__tales.place(c, r), [{x: s.x, z: s.z}, s.rot]);
        const g0 = await T(([x, z]) => window.__tales.ground(x, z), [s.x, s.z]);
        // (from the land, a little to one side, looking out over the water past the set)
        const view = {target: {x: s.x - tw.x * 2, y: g0 + 0.35, z: s.z - tw.z * 2}, distance: 7, polar: 1.36, azimuth: s.rot + 0.35};
        for (let k = 0; k < 4; k++) await T(([v, t]) => window.__tales.frameAt(t, 1 / 30, v, {}, {}), [view, 10 + k / 30]);
        s.still = path.join(out, `set-${String(i).padStart(2, "0")}.jpg`);
        writeFileSync(s.still, await page.screenshot({type: "jpeg", quality: 70}));
        log(i, JSON.stringify(s));
    }
    writeFileSync(path.join(out, "sets.json"), JSON.stringify(sets, null, 1));
} finally {
    await close();
}
