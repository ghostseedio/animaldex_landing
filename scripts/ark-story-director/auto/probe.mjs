#!/usr/bin/env node
/**
 * AUTO-STORY probe (development and the Mac job only): opens the staged scenes' stage (stage-page.mjs) with a cast in its
 * zone and reports what the director needs before it blocks a scene: each actor's rig clips (what it can really do on the
 * set), its drawn length, and a flat, dry spot of the habitat for the set (candidates inside the biome round its site and
 * the first actor's home, away from the cottage and the micro corners' lamps and flowers; the flattest kept). Nothing is
 * filmed.
 *
 *   node scripts/ark-story-director/auto/probe.mjs --zone woodland --cast eastern-chipmunk,european-robin --out probe.json
 * Run through heavy.sh (it opens Chrome with the GPU).
 */
import {writeFileSync} from "node:fs";
import path from "node:path";
import {openStage} from "../stage-page.mjs";

const arg = (name, fallback) => {
    const at = process.argv.indexOf(`--${name}`);
    return at > 0 && process.argv[at + 1] && !process.argv[at + 1].startsWith("--") ? process.argv[at + 1] : fallback;
};
const log = (...parts) => console.log(new Date().toISOString().slice(11, 19), "[probe]", ...parts);
const zone = arg("zone", "woodland");
const slugs = arg("cast", "").split(",").filter(Boolean);
const out = path.resolve(arg("out", "probe.json"));
if (!slugs.length) throw new Error("--cast <slug,slug,...> needed");

const stage = {ownGroups: true, zone, hours: 9.5, date: 1781107200, cast: slugs.map((slug) => ({slug, name: slug}))};
const {page, close} = await openStage(stage, {quality: "medium", log});
try {
    const T = (fn, ...a) => page.evaluate(fn, ...a);
    // (the set: dry, flat ground inside the biome, round its own site and round the first actor's home, away from the
    // cottage and from every zone's micro corner (its lamp post and flower patch): nothing man-made in the picture)
    const marks = await T((z) => window.__tales.landmarks(z), zone);
    const site = marks.site ? {x: marks.site.x, z: marks.site.z} : null;
    const cands = [...(site ? await T((a) => window.__tales.candidates(60, a), site) : []), ...(await T(() => window.__tales.candidates(40)))];
    const clearOf = (c) => Math.hypot(c.x - marks.cottage.x, c.z - marks.cottage.z) >= 60 && marks.corners.every((k) => Math.hypot(c.x - k.x, c.z - k.z) >= 16);
    // (better still: the cottage out of sight (120 m) and land out to 40 m, so no roof or sea line shows behind the cast)
    const farOf = (c) => Math.hypot(c.x - marks.cottage.x, c.z - marks.cottage.z) >= 120 && c.ring40;
    const scored = [];
    for (const c of cands) {
        if (!clearOf(c) || (await T(([x, z]) => window.__tales.zoneOf(x, z), [c.x, c.z])) !== zone) continue;
        const hs = await T(([x, z]) => {
            const g = (a, b) => window.__tales.ground(a, b);
            const out = [];
            for (let i = 0; i < 12; i++) {
                const r = i < 6 ? 1.5 : 3.5;
                out.push(g(x + Math.sin(i * 1.047) * r, z + Math.cos(i * 1.047) * r));
            }
            out.push(g(x, z));
            return out;
        }, [c.x, c.z]);
        const range = Math.max(...hs) - Math.min(...hs);
        if (Math.min(...hs) <= 0.35) continue;
        // (no sea, lake or river in the picture: land all round out to 22 m)
        const ring = await T(([x, z]) => {
            const out = [];
            const far = [];
            for (let i = 0; i < 16; i++) for (const r of [10, 22]) out.push(window.__tales.ground(x + Math.sin(i * 0.3927) * r, z + Math.cos(i * 0.3927) * r));
            for (let i = 0; i < 16; i++) far.push(window.__tales.ground(x + Math.sin(i * 0.3927) * 40, z + Math.cos(i * 0.3927) * 40));
            return [Math.min(...out), Math.min(...far)];
        }, [c.x, c.z]);
        if (ring[0] <= 0.35) continue;
        scored.push({...c, range: +range.toFixed(3), ring40: ring[1] > 0.35});
    }
    scored.sort((a, b) => (farOf(b) ? 1 : 0) - (farOf(a) ? 1 : 0) || a.range - b.range);
    // (the cast set down on the chosen spot, so each rig is loaded: its clips and drawn length)
    // (the set's turn: the camera on the +v side looks toward -v, so -v points into the biome, at its site: the
    // background is the biome's own interior)
    const best = scored[0] ?? null;
    const rot = best && site && Math.hypot(best.x - site.x, best.z - site.z) > 3 ? +Math.atan2(best.x - site.x, best.z - site.z).toFixed(3) : 2.29;
    if (best) await T(([c, r]) => window.__tales.place(c, r), [{x: best.x, z: best.z}, rot]);
    const clips = {};
    for (const s of slugs) clips[s] = await T((x) => window.__tales.clips(x), s);
    const info = await T(() => window.__tales.info());
    const lengths = Object.fromEntries(info.cast.map((c) => [c.slug, +(c.length ?? 0).toFixed(3)]));
    const result = {zone, clips, lengths, centre: best ? {x: best.x, z: best.z} : null, rot, flatness: scored[0]?.range ?? null, candidates: scored.slice(0, 6)};
    writeFileSync(out, JSON.stringify(result, null, 1));
    log(JSON.stringify({lengths, centre: result.centre, rot, flatness: result.flatness, clips: Object.fromEntries(Object.entries(clips).map(([k, v]) => [k, v.length]))}));
} finally {
    await close();
}
