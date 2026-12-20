#!/usr/bin/env node
/**
 * LONGFORM-1 probe (development only): a river film's sets. Opens the staged scenes' stage with the cast in a water zone
 * and reports each rig's clips and drawn length, and bank spots: dry, flat ground on the land side (+u) with open water a
 * few metres off on the other (-u), so the river is in the picture behind the cast. With --try, it also sets an actor down
 * in the water swimming and reports how the scene draws it (its height against the ground and the water).
 *
 *   node scripts/ark-story-director/longform/probe-river.mjs --zone river_lake --cast smooth-coated-otter,grey-heron --out probe.json [--try 0] [--shots dir]
 */
import {mkdirSync, writeFileSync} from "node:fs";
import path from "node:path";
import {openStage} from "../stage-page.mjs";

const arg = (name, fallback) => {
    const at = process.argv.indexOf(`--${name}`);
    return at > 0 && process.argv[at + 1] && !process.argv[at + 1].startsWith("--") ? process.argv[at + 1] : fallback;
};
const log = (...parts) => console.log(new Date().toISOString().slice(11, 19), "[river]", ...parts);
const zone = arg("zone", "river_lake");
const cast = arg("cast", "").split(",").filter(Boolean).map((s) => {
    const [slug, age] = s.split("@");
    return {slug, name: slug, ...(age ? {ageDays: Number(age)} : {})};
});
const out = path.resolve(arg("out", "probe-river.json"));
const shots = arg("shots", null);
if (shots) mkdirSync(shots, {recursive: true});
const stage = {ownGroups: true, zone, hours: 9.5, date: 1781107200, cast};
const {page, close} = await openStage(stage, {quality: "medium", width: 1920, height: 1080, log});
const T = (fn, ...a) => page.evaluate(fn, ...a);
try {
    const marks = await T((z) => window.__tales.landmarks(z), zone);
    // (--around x,z;x,z: search round these points (the real individuals' own places on the river), else the zone's site)
    const arounds = arg("around", null) ? arg("around").split(";").map((p) => p.split(",").map(Number)).map(([x, z]) => ({x, z})) : null;
    const site = marks.site ? {x: marks.site.x, z: marks.site.z} : null;
    log("site", JSON.stringify(site), "cottage", JSON.stringify(marks.cottage));
    // (a grid round the site: points on dry ground whose ring holds water on one side)
    const found = [];
    for (const centre of arounds ?? [site]) found.push(...await T(([s, cot]) => {
        const g = (x, z) => window.__tales.ground(x, z);
        const out = [];
        for (let dx = -70; dx <= 70; dx += 3) for (let dz = -70; dz <= 70; dz += 3) {
            const x = s.x + dx, z = s.z + dz;
            if (Math.hypot(x - cot.x, z - cot.z) < 80) continue;
            const h0 = g(x, z);
            if (h0 <= 0.25) continue;
            // (flat: the ground within 1.5 m)
            let lo = h0, hi = h0;
            for (let i = 0; i < 8; i++) {
                const v = g(x + Math.sin(i * 0.785) * 1.5, z + Math.cos(i * 0.785) * 1.5);
                lo = Math.min(lo, v);
                hi = Math.max(hi, v);
            }
            if (hi - lo > 0.35) continue;
            // (the direction to the nearest water within 8 m, and land behind: 10 m the other way)
            let best = null;
            for (let i = 0; i < 24; i++) {
                const a = (i / 24) * Math.PI * 2;
                for (const r of [3, 4.5, 6, 8]) {
                    if (g(x + Math.sin(a) * r, z + Math.cos(a) * r) < 0.05) {
                        if (!best || r < best.r) best = {a, r};
                        break;
                    }
                }
            }
            if (!best) continue;
            const back = g(x - Math.sin(best.a) * 10, z - Math.cos(best.a) * 10);
            if (back <= 0.25) continue;
            // (how wide the water is: metres of water straight out)
            let wide = 0;
            for (let r = best.r; r < best.r + 40; r += 1) {
                if (g(x + Math.sin(best.a) * r, z + Math.cos(best.a) * r) < 0.05) wide += 1;
                else break;
            }
            out.push({x: +x.toFixed(1), z: +z.toFixed(1), h: +h0.toFixed(2), flat: +(hi - lo).toFixed(2), waterAt: +best.r.toFixed(1), waterDir: +best.a.toFixed(3), wide, zone: window.__tales.zoneOf(x, z)});
        }
        return out;
    }, [centre, marks.cottage]));
    const inZone = found.filter((f) => ["river_lake", "wetland", "woodland", "grassland"].includes(f.zone));
    // (a low bank (an otter slips in and out) with wide water in front)
    inZone.sort((a, b) => (Math.min(b.wide, 20) - b.h * 4) - (Math.min(a.wide, 20) - a.h * 4) || a.flat - b.flat);
    log(`${found.length} bank spots, ${inZone.length} in ${zone}/wetland; best`, JSON.stringify(inZone.slice(0, 5)));
    const best = inZone[0];
    // (the set's turn: -u points at the water (story2's convention), so rot = the water's direction + pi)
    const rot = best ? +(((best.waterDir + Math.PI) % (2 * Math.PI)) - Math.PI / 2).toFixed(3) : 0;
    let placed = null;
    if (best) placed = await T(([c, r]) => window.__tales.place(c, r), [{x: best.x, z: best.z}, rot]);
    const clips = {};
    for (const c of cast) clips[c.slug] = await T((s) => window.__tales.clips(s), c.slug);
    const info = await T(() => window.__tales.info());
    const lengths = info.cast.map((c) => ({slug: c.slug, length: +(c.length ?? 0).toFixed(3)}));
    log("lengths", JSON.stringify(lengths));
    const result = {zone, clips, lengths, centre: best ? {x: best.x, z: best.z} : null, rot, candidates: inZone.slice(0, 12)};
    // (--try k: actor k set down 3 m out in the water, swimming along the bank, then hauled out; its drawn height sampled)
    const k = arg("try", null);
    if (best && k !== null) {
        const id = info.cast[Number(k)].id;
        const ax = {x: Math.cos(rot), z: -Math.sin(rot)};
        const tw = {x: Math.sin(rot), z: Math.cos(rot)};
        const at = (u, v) => ({x: best.x + ax.x * u + tw.x * v, z: best.z + ax.z * u + tw.z * v});
        const samples = [];
        const view = (p) => ({target: {x: p.x, y: 0.3, z: p.z}, distance: 5, polar: 1.3, azimuth: Math.atan2(tw.x, tw.z)});
        for (let f = 0; f < 150; f++) {
            const u = -best.waterAt - 1.5;
            const v = -3 + f * 0.04;
            const p = at(u, v);
            const doing = f < 100 ? "swim" : "wander";
            const moves = {[id]: {...p, yaw: Math.atan2(tw.x, tw.z), moving: true, aloft: false, doing, beat: f < 100 ? "swim" : "walk"}};
            await T(([t, d, vw, m]) => window.__tales.frameAt(t, d, vw, m, {}), [f / 30, 1 / 30, view(p), moves]);
            if (f % 10 === 0) {
                const s = (await T(() => window.__tales.sample()))[id];
                samples.push({f, doing, clip: s.clip, pinY: s.pin?.y, drawnY: s.at?.y, ground: await T(([x, z]) => window.__tales.ground(x, z), [p.x, p.z])});
                if (shots && f % 30 === 0) writeFileSync(path.join(shots, `try-${String(f).padStart(3, "0")}.jpg`), await page.screenshot({type: "jpeg", quality: 80}));
            }
        }
        result.swim = samples;
        log("swim", JSON.stringify(samples));
    }
    if (best && shots) {
        const g0 = await T(([x, z]) => window.__tales.ground(x, z), [best.x, best.z]);
        const tw = {x: Math.sin(rot), z: Math.cos(rot)};
        await T(([v]) => window.__tales.frameAt(10, 1 / 30, v, {}, {}), [{target: {x: best.x, y: g0 + 0.4, z: best.z}, distance: 9, polar: 1.3, azimuth: Math.atan2(tw.x, tw.z)}]);
        writeFileSync(path.join(shots, "set-wide.jpg"), await page.screenshot({type: "jpeg", quality: 85}));
    }
    writeFileSync(out, JSON.stringify(result, null, 1));
} finally {
    await close();
}
