#!/usr/bin/env node
/**
 * LONGFORM-1 scout (development only): film sets at named places on the stage's world (v3 by default). For each place
 * {name, x, z, water: true|false} it searches +-16 m for flat ground (and, for a water set, a river, lake or sea surface
 * 3-9 m off), turns the set so -v faces the water (else the given rot, or away from the island's middle), and writes a
 * still from the camera's side and a map of the set in mark coordinates (u -10..10, v 4..-12: ~ water, else height above
 * the set's ground: . <0.5 m : <1.5 = <3 # higher, - lower).
 *
 *   node scripts/ark-story-director/longform/scout.mjs --places places.json --out <dir>
 */
import {mkdirSync, readFileSync, writeFileSync} from "node:fs";
import path from "node:path";
import {openStage} from "../stage-page.mjs";

const arg = (name, fallback) => {
    const at = process.argv.indexOf(`--${name}`);
    return at > 0 && process.argv[at + 1] && !process.argv[at + 1].startsWith("--") ? process.argv[at + 1] : fallback;
};
const out = path.resolve(arg("out", "scout"));
mkdirSync(out, {recursive: true});
const places = JSON.parse(readFileSync(path.resolve(arg("places", "places.json")), "utf8"));
const {page, close} = await openStage({ownGroups: true, zone: "river_lake", hours: 10, date: 1781107200, cast: [{slug: "smooth-coated-otter", name: "otter"}]}, {quality: "medium", width: 1280, height: 720, log: () => {}});
const T = (fn, ...a) => page.evaluate(fn, ...a);
const result = {};
try {
    for (const p of places) {
        // (a fixed set: its centre and turn as given, only mapped and filmed)
        const best = p.fixed ? {x: p.x, z: p.z, h: +(await T(([x, z]) => window.__tales.ground(x, z), [p.x, p.z])).toFixed(2), flat: 0, water: null, fixedRot: p.rot} : await T(([p]) => {
            const g = (x, z) => window.__tales.ground(x, z);
            const w = (x, z) => window.__tales.water(x, z);
            let best = null;
            for (let dx = -16; dx <= 16; dx += 2) for (let dz = -16; dz <= 16; dz += 2) {
                const x = p.x + dx, z = p.z + dz;
                if (w(x, z) !== null) continue;
                const h0 = g(x, z);
                let lo = h0, hi = h0;
                for (let i = 0; i < 8; i++) {
                    const v = g(x + Math.sin(i * 0.785) * 1.8, z + Math.cos(i * 0.785) * 1.8);
                    lo = Math.min(lo, v);
                    hi = Math.max(hi, v);
                }
                const flat = hi - lo;
                let water = null;
                if (p.water) {
                    for (let i = 0; i < 24 && !water; i++) {
                        const a = (i / 24) * Math.PI * 2;
                        for (const r of [3, 4.5, 6, 7.5, 9]) if (w(x + Math.sin(a) * r, z + Math.cos(a) * r) !== null) {
                            water = {a, r};
                            break;
                        }
                    }
                    if (!water) continue;
                }
                const score = flat + (water ? Math.abs(water.r - 5) * 0.08 : 0) + Math.hypot(dx, dz) * 0.01;
                if (!best || score < best.score) best = {x, z, h: +h0.toFixed(2), flat: +flat.toFixed(2), water, score};
            }
            return best;
        }, [p]);
        if (!best) {
            console.log(p.name, "no spot");
            continue;
        }
        const rot = best.fixedRot !== undefined ? best.fixedRot : best.water ? +((best.water.a + Math.PI) % (2 * Math.PI)).toFixed(3) : p.rot ?? +((Math.atan2(best.x, best.z) + 2 * Math.PI) % (2 * Math.PI)).toFixed(3);
        const set = {centre: {x: best.x, z: best.z}, rot, h: best.h, flat: best.flat, waterAt: best.water?.r ?? null};
        const map = await T(([c, rot]) => {
            const ax = {x: Math.cos(rot), z: -Math.sin(rot)}, tw = {x: Math.sin(rot), z: Math.cos(rot)};
            const h0 = window.__tales.ground(c.x, c.z);
            const rows = [];
            for (let v = 4; v >= -12; v--) {
                let r = `${String(v).padStart(3)} `;
                for (let u = -10; u <= 10; u++) {
                    const x = c.x + ax.x * u + tw.x * v, z = c.z + ax.z * u + tw.z * v;
                    if (window.__tales.water(x, z) !== null) { r += "~"; continue; }
                    const d = window.__tales.ground(x, z) - h0;
                    r += d < -0.5 ? "-" : d < 0.5 ? "." : d < 1.5 ? ":" : d < 3 ? "=" : "#";
                }
                rows.push(r);
            }
            return rows;
        }, [set.centre, rot]);
        set.map = map;
        await T(([c, r]) => window.__tales.place(c, r), [set.centre, rot]);
        const tw = {x: Math.sin(rot), z: Math.cos(rot)};
        for (let k = 0; k < 4; k++) await T(([v, t]) => window.__tales.frameAt(t, 1 / 30, v, {}, {}), [{target: {x: set.centre.x - tw.x * 2, y: best.h + 0.4, z: set.centre.z - tw.z * 2}, distance: 8, polar: 1.38, azimuth: rot}, 10 + k / 30]);
        writeFileSync(path.join(out, `${p.name}.jpg`), await page.screenshot({type: "jpeg", quality: 60}));
        result[p.name] = set;
        console.log(`== ${p.name} centre ${best.x},${best.z} h ${best.h} flat ${best.flat} water ${best.water?.r ?? "-"} rot ${rot}\n${map.join("\n")}`);
    }
    writeFileSync(path.join(out, "sets.json"), JSON.stringify(result, null, 1));
} finally {
    await close();
}
