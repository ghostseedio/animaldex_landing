#!/usr/bin/env node
/**
 * CAST-ROTATION: seeds auto-story/featured-species.json from the clips already posted (social-queue/ark-story-posted), so the
 * "never featured" species start from what the channel really showed, and gives the first two variety-history entries their
 * casts. Run once (it refuses to overwrite an existing featured-species.json unless --force).
 *
 *   node scripts/ark-story-director/auto/seed-featured.mjs [--force] [--dry]
 * A posted clip's species: its caption.json "species", and every hashtag that is exactly a species' common name (#GreyHeron,
 * #redfox). Read-only against the live Ark (the public /api/ark/voyage); writes only the two files in auto-story/.
 */
import {existsSync, readdirSync, readFileSync, writeFileSync} from "node:fs";
import path from "node:path";
import {emptyFeatured, recordClip} from "./cast-rotation.mjs";

const WORK = process.env.AUTO_STORY_WORK ?? "/Users/lennybeadle/AnimalDex-work/auto-story";
const POSTED = "/Users/lennybeadle/AnimalDex-work/social-queue/ark-story-posted";
const flag = (n) => process.argv.includes(`--${n}`);
const readJSON = (f, fb = null) => (existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : fb);
const squash = (t) => String(t ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const featuredFile = path.join(WORK, "featured-species.json");
const historyFile = path.join(WORK, "variety-history.json");
if (existsSync(featuredFile) && !flag("force")) {
    console.log(`${featuredFile} exists: nothing seeded (use --force to rebuild it)`);
    process.exit(0);
}

const r = await fetch("https://animaldex.app/api/ark/voyage", {headers: {"User-Agent": "AnimalDex-auto-story"}});
if (!r.ok) throw new Error(`the Ark snapshot could not be read (${r.status})`);
const snap = (await r.json()).snapshot;
const bySquash = new Map();
for (const a of snap.animals) if (a.model_slug && !bySquash.has(squash(a.name))) bySquash.set(squash(a.name), {slug: a.model_slug, name: a.name, speciesId: a.species_profile_id});

const clips = [];
const unresolved = [];
for (const dir of readdirSync(POSTED).sort()) {
    const c = readJSON(path.join(POSTED, dir, "caption.json"));
    const p = readJSON(path.join(POSTED, dir, "posted.json"));
    if (!c) continue;
    const day = p?.day_wib ?? c.enqueuedAt?.slice(0, 10);
    const tags = JSON.stringify(c.captions ?? {}).match(/#[A-Za-z]+/g) ?? [];
    const found = new Map();
    for (const raw of [c.species, ...tags.map((t) => t.slice(1))]) {
        const sp = bySquash.get(squash(raw));
        if (sp) found.set(sp.slug, sp);
    }
    if (!found.size) {
        console.log(`  ${dir}: no species resolved (${c.species}: not a live Ark species, so it is not counted)`);
        unresolved.push(`${dir} (${c.species})`);
        continue;
    }
    clips.push({dir, day, film: c.film ?? null, slug: c.slug, species: [...found.values()]});
}
clips.sort((a, b) => String(a.day).localeCompare(String(b.day)) || a.dir.localeCompare(b.dir));

let featured = emptyFeatured();
let history = [];
for (const c of clips) {
    const out = recordClip(history, featured, {day: c.day, film: c.film, slug: c.slug, genre: null, zone: null, ending: null, leadGroup: null, leadSpecies: null, cast: c.species.map((s) => ({slug: s.slug, name: s.name, speciesId: s.speciesId}))});
    featured = out.featured;
    history = out.history;
    console.log(`  ${c.day} ${c.dir}: ${c.species.map((s) => s.slug).join(", ")}`);
}
featured.seededAt = new Date().toISOString();
featured.seededUnresolved = unresolved;
featured.seededFrom = "the posted ark-story clips (caption species and exact species-name hashtags)";
console.log(`${Object.keys(featured.species).length} species featured so far`);

// (the two clips already in variety-history.json get their casts)
const hist = readJSON(historyFile, []);
let patched = 0;
for (const h of hist) {
    const clip = clips.find((c) => c.slug === h.slug);
    if (clip && !h.cast) {
        h.cast = clip.species.map((s) => s.slug);
        h.members = h.members ?? [];
        patched += 1;
    }
}
console.log(`variety-history.json: ${patched} entries given their casts`);
if (flag("dry")) process.exit(0);
writeFileSync(featuredFile, JSON.stringify(featured, null, 1));
writeFileSync(historyFile, JSON.stringify(hist, null, 1));
console.log("written");
