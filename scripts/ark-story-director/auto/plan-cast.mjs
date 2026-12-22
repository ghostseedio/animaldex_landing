#!/usr/bin/env node
/**
 * CAST-ROTATION: a dry plan of who the next days' film clips would feature, from the live pool (no renders, no model calls, no
 * paid calls, nothing written but the plan file). It runs the same planner the daily job runs (cast-rotation.mjs planDay) day
 * after day, taking each day's best real chain as if it had posted, so the featured species and the variety history move on.
 *
 *   node scripts/ark-story-director/auto/plan-cast.mjs --pool <pool.json> [--from YYYY-MM-DD] [--days 14] [--out <plan.md>]
 *        [--repertory <file>]
 * The pool is a run folder's pool.json (auto-story.mjs --dry --until pool makes a fresh one from the live Ark). The writer picks
 * the film at 05:00 from the day's chain and shape, so the plan names no film; its real chains are the casts it would be offered.
 */
import {existsSync, readFileSync, writeFileSync} from "node:fs";
import path from "node:path";
import {addDays, castMode, coverage, emptyFeatured, indexPool, planDay, recordClip, CAST_RULES} from "./cast-rotation.mjs";

const WORK = process.env.AUTO_STORY_WORK ?? "/Users/lennybeadle/AnimalDex-work/auto-story";
const argv = (name, fallback = null) => {
    const at = process.argv.indexOf(`--${name}`);
    return at > 0 && process.argv[at + 1] && !process.argv[at + 1].startsWith("--") ? process.argv[at + 1] : fallback;
};
const readJSON = (f, fb = null) => (existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : fb);

const poolFile = argv("pool");
if (!poolFile) throw new Error("--pool <pool.json> is required");
const pool = readJSON(path.resolve(poolFile));
const repFile = argv("repertory", path.join(WORK, "repertory.json"));
const rep = new Map((readJSON(repFile, []) ?? []).filter((r) => r?.individual && r?.stageName && !r.retired).map((r) => [r.individual, r]));
let history = readJSON(path.join(WORK, "variety-history.json"), []);
let featured = readJSON(path.join(WORK, "featured-species.json"), null) ?? emptyFeatured();
const tomorrow = new Date(Date.now() + 86400000).toLocaleDateString("sv-SE", {timeZone: "Asia/Jakarta"});
const from = argv("from", tomorrow);
const days = Number(argv("days", 14));
const index = indexPool(pool);
const live = pool.liveArk ?? null;
const startCoverage = coverage(featured, live);

const rows = [];
for (let i = 0; i < days; i++) {
    const day = addDays(from, i);
    const plan = planDay({pool, rep, history, featured, day, index});
    const chain = plan.primaryChain;
    if (!chain) {
        rows.push({day, none: true, mode: plan.mode, reason: plan.reason});
        continue;
    }
    const clipCast = chain.cast.map((c) => ({slug: c.slug, name: c.name, speciesId: index.where.get(c.individual)?.speciesId ?? null, ...(c.stageName ? {stageName: c.stageName} : {})}));
    const guests = chain.cast.filter((c) => !c.stageName).map((c) => ({name: c.name, slug: c.slug, new: Boolean(c.isNew), status: c.status}));
    const lead = chain.cast.find((c) => c.slug === plan.shape.leadSpecies) ?? chain.cast[0];
    const gaps = [];
    if (plan.avoid.leadGroup.includes(lead.group)) gaps.push("lead group repeats");
    if (plan.avoid.leadSpecies.includes(lead.slug)) gaps.push("lead species repeats");
    const out = recordClip(history, featured, {day, film: null, slug: `plan-${day}`, genre: plan.shape.genre, zone: plan.primary, ending: plan.shape.ending, leadGroup: lead.group, leadSpecies: lead.slug, cast: clipCast});
    history = out.history;
    featured = out.featured;
    const alt = (plan.member && plan.primary === plan.member.zone ? plan.perZone[plan.primary].memberChains : plan.perZone[plan.primary].chains).slice(1, 3).map((c) => c.cast.map((x) => x.stageName ?? x.name).join(" + "));
    rows.push({day, mode: plan.mode, reason: plan.reason, member: plan.member, biome: plan.primary, otherBiome: plan.zones[1] ?? null, genre: plan.shape.genre, ending: plan.shape.ending, lead, guests, newCount: out.newSpecies.length - (plan.member ? 0 : 0), links: chain.links, alt, gaps, coverage: coverage(featured, live)});
}

const placed = rows.filter((r) => !r.none);
const memberDays = placed.filter((r) => r.member);
const guestOnly = placed.filter((r) => !r.member);
const guestSlots = placed.reduce((n, r) => n + r.guests.length, 0);
const newGuests = placed.reduce((n, r) => n + r.guests.filter((g) => g.new).length, 0);
const last = rows[rows.length - 1]?.coverage ?? startCoverage;
const biomes = [...new Set(placed.map((r) => r.biome))];
const memberTimes = Object.entries(placed.filter((r) => r.member).reduce((m, r) => ({...m, [r.member.stageName]: (m[r.member.stageName] ?? 0) + 1}), {}));
const cell = (t) => String(t).replace(/\|/g, "/");
const lines = [];
lines.push(`# Recurring cast and guest rotation: dry plan, ${from} to ${addDays(from, days - 1)}`);
lines.push("");
lines.push(`_Made ${new Date().toLocaleString("sv-SE", {timeZone: "Asia/Jakarta"})} (Asia/Jakarta) by scripts/ark-story-director/auto/plan-cast.mjs from the live Ark: ${pool.at}. No renders, no model calls, no paid calls, nothing posted._`);
lines.push("");
lines.push("## Summary");
lines.push("");
lines.push(`- **Coverage now:** ${startCoverage.featured} of ${startCoverage.liveArk ?? "?"} live Ark species featured (${startCoverage.pct ?? "?"}%); ${startCoverage.storyable ?? "?"} of them could be staged at all (a land biome, a body a camera can hold, a stored lesson) and ${startCoverage.withEvents ?? "?"} had a real story event this week (so ${startCoverage.pctStoryable ?? "?"}% of the stageable ones).`);
lines.push(`- **Coverage after ${days} days (planned):** ${last.featured} of ${last.liveArk ?? "?"} (${last.pct ?? "?"}%), +${last.featured - startCoverage.featured} species: ${newGuests} of the ${guestSlots} guest slots are species never featured before.`);
lines.push(`- **Cast:** ${memberDays.length} days with one recurring member (${memberTimes.map(([n, t]) => `${n} x${t}`).join(", ") || "none"}), ${guestOnly.length} days guests only (about 1 in 3). Never more than one member in a clip.`);
lines.push(`- **Biomes:** ${biomes.length} of the 8 land biomes (${biomes.join(", ")}); no biome twice within 2 clips. Genre, ending, lead group and lead species follow the existing variety rules${placed.some((r) => r.gaps.length) ? ` (flagged: ${placed.filter((r) => r.gaps.length).map((r) => `${r.day} ${r.gaps.join(", ")}`).join("; ")})` : " (no flags)"}.`);
lines.push("");
lines.push("## The plan");
lines.push("");
lines.push("The film itself is chosen by the writer at 05:00 from the day's real chain and suggested shape (genre and ending are the allowed ones used longest ago; the writer may pick another allowed value). The cast column is the day's best real chain: animals that really had events together this week.");
lines.push("");
lines.push("| Date | Cast | Recurring member | Biome | Film shape (suggested) | Guest species (NEW = never featured) | New |");
lines.push("|---|---|---|---|---|---|---|");
for (const r of rows) {
    if (r.none) {
        lines.push(`| ${r.day} | ${r.mode} | | | | no biome has a real chain of filmable guests (${cell(r.reason ?? "")}) | 0 |`);
        continue;
    }
    lines.push(`| ${r.day} | ${r.member ? "member" : r.reason ? "guests only (no member fits)" : "guests only"} | ${r.member ? `**${r.member.stageName}** (${r.member.name})` : "none"} | ${r.biome} | ${r.genre} / ${r.ending} / lead ${r.lead.group ?? "?"} (${r.lead.name}) | ${r.guests.map((g) => `${g.name}${g.new ? " (NEW)" : ` (last ${String(g.status).replace(/^featured /, "")})`}`).join(", ")} | ${r.guests.filter((g) => g.new).length} |`);
}
lines.push("");
lines.push("## Why each cast (the real events that link it)");
lines.push("");
for (const r of placed) {
    lines.push(`- **${r.day}** (${r.biome}${r.member ? `, ${r.member.stageName}` : ""}): ${r.links.map((l) => `${l.between.join(" and ")}: ${l.events} events (${l.kinds})`).join("; ") || "linked by real events"}.${r.alt.length ? ` Also on offer: ${r.alt.join("; ")}.` : ""}`);
}
lines.push("");
lines.push("## How the rotation works");
lines.push("");
lines.push(`- Recurring cast: ${[...rep.values()].map((m) => m.stageName).join(", ")} (auto-story/repertory.json, on by default; \`--repertory none\` turns it off). At most one per clip, and only when the member has real story events this week and a real chain with the guests. The last ${CAST_RULES.memberRun} clips both having a member means the next has none; the same member waits ${CAST_RULES.memberGap} clips.`);
lines.push(`- Guests: never-featured species first (the ones with the most real links this week), then the species featured longest ago; a guest species does not return within ${CAST_RULES.guestGap} clips; a member's own kind is never a guest.`);
lines.push("- Real chains: casts of 3 (or 2) real individuals, each linked by a real story event to the rest, within a size that shares a frame (the biggest at most 30 times the smallest by adult mass).");
lines.push(`- Species history: auto-story/featured-species.json (every species ever featured with its dates, each member's appearances, the coverage), updated when a clip is queued to post; seeded from the ${Object.keys(readJSON(path.join(WORK, "featured-species.json"), {species: {}}).species).length} species already posted.`);
lines.push("- Caption: a member by stage name (\"Meet Old Moss, the American Alligator of the AnimalDex Ark.\", then \"Old Moss is back.\"), guests by species (\"Guest species: Hoopoe and Pangolin.\").");
lines.push("- The plan is indicative: the pool's real events move every day, and the writer may pick a different chain from the offered lists (it must keep to them).");
const text = lines.join("\n") + "\n";
const out = argv("out");
if (out) writeFileSync(path.resolve(out), text);
else process.stdout.write(text);
if (out) console.log(`plan written to ${out}: ${placed.length}/${days} days planned, ${memberDays.length} with a member, coverage ${startCoverage.featured} -> ${last.featured} of ${last.liveArk ?? "?"}`);
void castMode;
