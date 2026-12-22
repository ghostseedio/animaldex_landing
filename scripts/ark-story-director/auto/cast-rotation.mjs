/**
 * CAST-ROTATION (owner 2026-12-22, on the recurring cast for the daily film clips: "yes but it would also be nice to show off all
 * species"): who is in each day's clip. Pure functions, no I/O (auto-story.mjs reads and writes the files), pinned by
 * src/lib/ark-auto-story-cast.test.ts.
 *
 *   - a small recurring cast (repertory.json: stage names for real Ark individuals) is on by default, but a clip has AT MOST ONE
 *     of them, only when today's real chain naturally involves that individual (it has real story events this week and a
 *     real event with the guests), and about one clip in three has none (castMode);
 *   - every other role goes to a GUEST species: never featured first, then those featured longest ago, chosen from real chains
 *     (casts of real Ark individuals linked by real story events, within a size that shares a frame); guests never repeat within
 *     the last CAST_RULES.guestGap clips unless a small biome leaves no other choice;
 *   - featured-species.json keeps every species ever featured with its dates, and a coverage number (featured / live Ark species).
 * The variety rules (genre, biome, ending, lead group, lead species) stay in gate-rules.mjs and are read here, never loosened.
 * (Plain comments, not JSDoc: TypeScript reads JSDoc types in .mjs files the tests import.)
 */
import {ENDINGS, GENRES, varietyAvoid} from "./gate-rules.mjs";

export const CAST_RULES = {
    // (after this many clips in a row with a recurring member the next has none: one clip in three is guests only)
    memberRun: 2,
    // (the same member is not in the last N clips)
    memberGap: 4,
    // (a guest species is not in the last N clips' casts; with a recurring member, whose real neighbours are few and few of them
    // share its frame, a shorter wait)
    guestGap: 12,
    guestGapMember: 4,
    // (species offered to the writer per biome)
    offerMax: 26,
    // (with at least this many never-featured species in a biome, only those are offered)
    minFreshOffer: 6,
    // (fewest guest species a biome needs to be offered at all)
    minOffer: 4,
    // (adult mass of the biggest cast member over the smallest: about the 3.2x drawn length the stage can frame)
    maxMassRatio: 30,
    // (a member needs this many real story events in the pool to count as "in the real chain" today)
    minMemberEvents: 3,
    // (real chains listed per biome, and how many of them one species may be in)
    chainsPerZone: 8,
    chainOverlap: 2,
};

// (the biomes the stage films well first: the order of auto-story.mjs; the rainforest's canopy is dark)
export const FILMABLE_ZONES = ["woodland", "grassland", "river_lake", "wetland", "desert", "seashore", "mountains", "rainforest"];

const DAY_MS = 86400000;
const dayNum = (d) => Math.floor(Date.parse(`${d}T00:00:00Z`) / DAY_MS);
export const daysBetween = (a, b) => dayNum(b) - dayNum(a);
export const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

// ------------------------------------------------------------------ the animal group of a species (the lead group rule)
// species_taxonomy's class_name is a class for mammals, birds and amphibians, an ORDER for reptiles (Squamata, Testudines,
// Crocodylia) and empty for fish (their order ends in -iformes); anything not a chordate is an invertebrate here.
const FISH_CLASSES = new Set(["actinopterygii", "chondrichthyes", "sarcopterygii", "elasmobranchii", "holocephali", "cephalaspidomorphi", "myxini", "petromyzonti", "teleostei", "hyperoartia"]);
const REPTILE_CLASSES = new Set(["reptilia", "sauropsida", "squamata", "testudines", "crocodylia", "rhynchocephalia"]);
export function groupOfClass(className, phylum, orderName) {
    const c = String(className ?? "").toLowerCase().trim();
    const ph = String(phylum ?? "").toLowerCase().trim();
    if (c === "mammalia") return "mammal";
    if (c === "aves") return "bird";
    if (c === "amphibia") return "amphibian";
    if (REPTILE_CLASSES.has(c)) return "reptile";
    if (FISH_CLASSES.has(c)) return "fish";
    if (!c && ph === "chordata" && /formes$/i.test(String(orderName ?? "").trim())) return "fish";
    if (ph && ph !== "chordata") return "invertebrate";
    if (c && !ph) return "invertebrate";
    return null;
}

// ------------------------------------------------------------------ one in three clips has no recurring member
// The last `memberRun` clips both had a member: today has none. Otherwise today may have one (when the real chain fits).
export function castMode(history, rules = CAST_RULES) {
    const last = (history ?? []).slice(-rules.memberRun);
    return last.length === rules.memberRun && last.every((h) => (h.members ?? []).length > 0) ? "guests" : "member";
}

// ------------------------------------------------------------------ the pool, indexed: who is where, and who has a real event with whom
// An individual's events: the sum of its counts in the pool.
const eventsOf = (ind) => Object.values(ind.counts ?? {}).reduce((n, x) => n + x, 0);

export function indexPool(pool) {
    const where = new Map();
    for (const [zone, list] of Object.entries(pool?.zones ?? {})) {
        for (const sp of list) {
            for (const ind of sp.individuals) where.set(ind.id, {zone, slug: sp.slug, name: sp.name, speciesId: sp.speciesId ?? null, massKg: sp.massKg ?? null, group: sp.group ?? null, events: eventsOf(ind)});
        }
    }
    // (a real event between two individuals of different kinds in one biome, over the pool's events of the last days)
    const links = new Map();
    for (const e of Object.values(pool?.events ?? {})) {
        const a = e.animal ? where.get(e.animal) : null;
        const b = e.other ? where.get(e.other) : null;
        if (!a || !b || a.zone !== b.zone || a.slug === b.slug) continue;
        const [x, y] = e.animal < e.other ? [e.animal, e.other] : [e.other, e.animal];
        const key = `${x}|${y}`;
        const l = links.get(key) ?? {a: x, b: y, n: 0, kinds: {}};
        l.n += 1;
        l.kinds[e.kind] = (l.kinds[e.kind] ?? 0) + 1;
        links.set(key, l);
    }
    const adj = new Map();
    for (const l of links.values()) {
        if (!adj.has(l.a)) adj.set(l.a, new Set());
        if (!adj.has(l.b)) adj.set(l.b, new Set());
        adj.get(l.a).add(l.b);
        adj.get(l.b).add(l.a);
    }
    return {where, links, adj};
}

export const linkKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

// ------------------------------------------------------------------ species status: never featured, or featured when
export function speciesStatus(slug, featured, history, day, rules = CAST_RULES) {
    const rec = featured?.species?.[slug];
    const recent = (history ?? []).slice(-rules.guestGap);
    const inGap = recent.some((h) => (h.cast ?? []).includes(slug) || h.leadSpecies === slug);
    const last = rec?.last ?? null;
    return {new: !rec, last, daysAgo: last && day ? daysBetween(last, day) : null, times: rec?.times ?? 0, inGap};
}
const statusText = (st) => (st.new ? "NEW (never featured)" : `featured ${st.last}${st.times > 1 ? ` (${st.times} times)` : ""}`);

// ------------------------------------------------------------------ the guests offered in one biome
// Never-featured species first (the ones with the most real links, then the busiest); if fewer than minFreshOffer are left, the
// species featured longest ago follow. Recurring members' species and individuals are never guests: a member appears only as itself.
// With a recurring `member`, the species that really had events with it come first (never-featured, then longest ago), even when
// the biome still has plenty of never-featured species: a member's story is made of its own neighbours.
export function guestOffer(zone, pool, ctx, member) {
    const {rep, featured, history, day, rules, index} = ctx;
    const memberSlugs = new Set([...rep.values()].flatMap((r) => [r.slug, index.where.get(r.individual)?.slug]).filter(Boolean));
    const list = (pool.zones[zone] ?? [])
        .filter((sp) => !memberSlugs.has(sp.slug) && !sp.individuals.every((i) => rep.has(i.id)))
        .map((sp) => {
            const individuals = sp.individuals.filter((i) => !rep.has(i.id));
            const st = speciesStatus(sp.slug, featured, history, day, member ? {...rules, guestGap: rules.guestGapMember} : rules);
            const degree = individuals.reduce((n, i) => n + (index.adj.get(i.id)?.size ?? 0), 0);
            const events = individuals.reduce((n, i) => n + eventsOf(i), 0);
            return {slug: sp.slug, name: sp.name, speciesId: sp.speciesId ?? null, massKg: sp.massKg ?? null, group: sp.group ?? null, lesson: sp.lesson, individuals, status: st, degree, events};
        });
    const byBusy = (a, b) => b.degree - a.degree || b.events - a.events || a.slug.localeCompare(b.slug);
    const open = list.filter((s) => !s.status.inGap);
    const fresh = open.filter((s) => s.status.new).sort(byBusy);
    const stale = open.filter((s) => !s.status.new).sort((a, b) => String(a.status.last).localeCompare(String(b.status.last)) || byBusy(a, b));
    let out = fresh.length >= rules.minFreshOffer ? fresh : [...fresh, ...stale];
    // (a small biome keeps its choice: the species out of the gap come back, longest ago first)
    if (out.length < rules.minOffer) out = [...out, ...list.filter((s) => s.status.inGap).sort((a, b) => String(a.status.last).localeCompare(String(b.status.last)) || byBusy(a, b))];
    if (member) {
        const linked = open.filter((s) => s.individuals.some((i) => index.adj.get(i.id)?.has(member.individual)));
        const order = (a, b) => Number(b.status.new) - Number(a.status.new) || String(a.status.last).localeCompare(String(b.status.last)) || byBusy(a, b);
        out = [...linked.sort(order), ...out.filter((s) => !linked.includes(s))];
    }
    return out.slice(0, rules.offerMax);
}

// ------------------------------------------------------------------ the recurring member of the day
// Members with real story events in the pool today, not in the last memberGap clips, and not in a biome the variety rules rest.
// Least recently on screen first (never first), then the busiest.
export function memberCandidates(pool, ctx, avoidZones = []) {
    const {rep, history, featured, rules, index} = ctx;
    const recent = new Set((history ?? []).slice(-rules.memberGap).flatMap((h) => h.members ?? []));
    const out = [];
    for (const r of rep.values()) {
        const at = index.where.get(r.individual);
        if (!at || at.events < rules.minMemberEvents) continue;
        if (recent.has(r.stageName) || avoidZones.includes(at.zone)) continue;
        const rec = featured?.members?.[r.stageName];
        out.push({stageName: r.stageName, individual: r.individual, slug: at.slug, name: at.name, zone: at.zone, group: at.group, massKg: at.massKg, persona: r.persona ?? null, events: at.events, times: rec?.times ?? 0, last: rec?.last ?? null});
    }
    return out.sort((a, b) => (a.last ?? "").localeCompare(b.last ?? "") || b.events - a.events || a.stageName.localeCompare(b.stageName));
}

// ------------------------------------------------------------------ real chains: casts of individuals linked by real events
const kindsText = (kinds) => Object.entries(kinds).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => `${k} x${n}`).join(", ");

// Chains of 3 (then 2) individuals of different kinds, linked by real events, that share a frame (mass ratio), freshest first.
// `member` (a memberCandidates row) forces that individual into every chain. Returns up to rules.chainsPerZone, each species in
// at most rules.chainOverlap of them.
export function chainsFor(offer, ctx, member) {
    const {rules, index, rep} = ctx;
    const node = new Map();
    for (const sp of offer) for (const i of sp.individuals) node.set(i.id, {id: i.id, slug: sp.slug, name: sp.name, group: sp.group, massKg: sp.massKg, status: sp.status, member: null});
    if (member) node.set(member.individual, {id: member.individual, slug: member.slug, name: member.name, group: member.group, massKg: member.massKg, status: null, member: member.stageName});
    const nb = (id) => [...(index.adj.get(id) ?? [])].filter((x) => node.has(x));
    const seen = new Map();
    const consider = (ids) => {
        const nodes = ids.map((id) => node.get(id));
        if (new Set(nodes.map((n) => n.slug)).size !== nodes.length) return;
        if (member && !ids.includes(member.individual)) return;
        if (!member && ids.some((id) => rep.has(id))) return;
        const masses = nodes.map((n) => n.massKg).filter((m) => m > 0);
        if (masses.length !== nodes.length || Math.max(...masses) / Math.min(...masses) > rules.maxMassRatio) return;
        const speciesKey = nodes.map((n) => n.slug).sort().join("+");
        const inner = [];
        for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++) {
            const l = index.links.get(linkKey(ids[a], ids[b]));
            if (l) inner.push(l);
        }
        let score = inner.reduce((n, l) => n + Math.min(l.n, 30) / 30, 0);
        for (const n of nodes) {
            if (n.member) continue;
            if (n.status.new) score += 3;
            else if (!n.status.inGap) score += 1 + Math.min(2, (n.status.daysAgo ?? 0) / 21);
        }
        const prev = seen.get(speciesKey);
        if (!prev || score > prev.score) seen.set(speciesKey, {ids, nodes, inner, score, size: nodes.length});
    };
    const ids = [...node.keys()];
    for (const b of ids) {
        const around = nb(b);
        for (let i = 0; i < around.length; i++) {
            consider([b, around[i]]);
            for (let j = i + 1; j < around.length; j++) consider([around[i], b, around[j]]);
        }
    }
    const all = [...seen.values()].sort((a, b) => b.size - a.size || b.score - a.score || a.nodes.map((n) => n.slug).join().localeCompare(b.nodes.map((n) => n.slug).join()));
    const used = new Map();
    const picked = [];
    for (const size of [3, 2]) {
        for (const c of all.filter((x) => x.size === size)) {
            if (picked.length >= rules.chainsPerZone) break;
            if (c.nodes.some((n) => (used.get(n.slug) ?? 0) >= rules.chainOverlap)) continue;
            for (const n of c.nodes) used.set(n.slug, (used.get(n.slug) ?? 0) + 1);
            picked.push(c);
        }
        // (pairs only when trios leave the list short)
        if (picked.length >= Math.ceil(rules.chainsPerZone / 2)) break;
    }
    return picked.sort((a, b) => b.size - a.size || b.score - a.score).map((c) => ({
        score: +c.score.toFixed(2),
        newCount: c.nodes.filter((n) => n.status?.new).length,
        cast: c.nodes.map((n) => ({slug: n.slug, name: n.name, individual: n.id, group: n.group, ...(n.member ? {stageName: n.member} : {status: statusText(n.status), isNew: Boolean(n.status.new)})})),
        links: c.inner.map((l) => ({between: [node.get(l.a).member ?? node.get(l.a).name, node.get(l.b).member ?? node.get(l.b).name], events: l.n, kinds: kindsText(l.kinds)})),
    }));
}

// ------------------------------------------------------------------ the day's plan
// The suggested film shape: the allowed genre and ending used longest ago (the writer may pick another allowed one).
export function planShape(history, chain, avoid) {
    const oldest = (all, key, banned) => {
        const ok = all.filter((x) => !banned.includes(x));
        const lastUse = (x) => (history ?? []).map((h) => h[key]).lastIndexOf(x);
        return [...(ok.length ? ok : all)].sort((a, b) => lastUse(a) - lastUse(b) || all.indexOf(a) - all.indexOf(b))[0];
    };
    const lead = (chain?.cast ?? []).find((c) => c.group && !avoid.leadGroup.includes(c.group) && !avoid.leadSpecies.includes(c.slug)) ?? chain?.cast?.[0] ?? null;
    return {genre: oldest(GENRES, "genre", avoid.genre), ending: oldest(ENDINGS, "ending", avoid.ending), leadSpecies: lead?.slug ?? null, leadGroup: lead?.group ?? null};
}

// What goes in the writer's brief and what the checks hold it to, for one day.
//   mode        "member" (a recurring member may be cast, if it fits) | "guests" (none today)
//   member      today's member (memberCandidates row) or null
//   zones       the biomes offered, the member's first
//   perZone     {zone: {offer: [species], chains: [chain]}}; the member's biome also lists member chains
export function planDay(opts) {
    const {pool, rep, history, featured, day, rules = CAST_RULES, mode = "auto", zone, index} = opts;
    const idx = index ?? indexPool(pool);
    const ctx = {rep, featured, history, day, rules, index: idx};
    const avoid = varietyAvoid(history);
    let want = mode === "auto" ? castMode(history, rules) : mode;
    // (a chain is only worth offering if someone in it may lead under the lead group and lead species rules: the writer cannot
    // satisfy "not a bird again" with a cast of birds)
    const canLead = (c) => c.cast.some((x) => !(x.group && avoid.leadGroup.includes(x.group)) && !avoid.leadSpecies.includes(x.slug));
    const leadable = (chains) => (chains.some(canLead) ? chains.filter(canLead) : chains);
    const perZone = /** @type {Record<string, any>} */ ({});
    for (const z of Object.keys(pool.zones ?? {})) {
        const offer = guestOffer(z, pool, ctx);
        if (offer.length < rules.minOffer) continue;
        const chains = leadable(chainsFor(offer, ctx));
        if (chains.length) perZone[z] = {offer, chains};
    }
    const rest = (z) => avoid.zone.includes(z);
    /** @type {any} */
    let member = null;
    /** @type {any} */
    let reason = null;
    if (want === "member") {
        const cands = memberCandidates(pool, ctx, zone ? [] : avoid.zone);
        for (const c of cands) {
            if (zone && c.zone !== zone) continue;
            const offer = guestOffer(c.zone, pool, ctx, c);
            if (offer.length < 1) continue;
            const memberChains = chainsFor(offer, ctx, c).filter(canLead);
            if (!memberChains.length) continue;
            member = c;
            perZone[c.zone] = {offer, chains: perZone[c.zone]?.chains ?? [], memberChains};
            break;
        }
        if (!member) {
            want = "guests";
            reason = cands.length ? "no member has a real chain with today's guests in a biome the variety rules allow" : "no member has real story events in a biome the variety rules allow today";
        }
    }
    // (the biomes: the member's first; then the biome used longest ago (never used first), the stage's favourite order breaking
    // ties; the biomes of the last clips rest while another can be filmed. So every biome with real chains gets its turn and the
    // species of the whole Ark are shown, not only those of the best-lit biomes.)
    const lastUse = (z) => (history ?? []).map((h) => h.zone).lastIndexOf(z);
    const order = (zs) => [...zs].sort((a, b) => lastUse(a) - lastUse(b) || FILMABLE_ZONES.indexOf(a) - FILMABLE_ZONES.indexOf(b));
    const eligible = Object.keys(perZone).filter((z) => z !== member?.zone);
    const open = order(eligible.filter((z) => !rest(z)));
    const chosen = zone ? [zone] : [...(member ? [member.zone] : []), ...(open.length ? open : order(eligible))].slice(0, 2);
    const zones = chosen.filter((z) => perZone[z]);
    const primary = zones[0] ?? null;
    const chainList = primary ? (member && primary === member.zone ? perZone[primary].memberChains : perZone[primary].chains) : [];
    const primaryChain = chainList[0] ?? null;
    return {day, mode: want, reason, member, zones, perZone, avoid, primary, primaryChain, shape: planShape(history, primaryChain, avoid)};
}

// ------------------------------------------------------------------ the checks on a written cast
// `cast` = the script's cast ([{key, slug, individual, role}]), `zone` = the script's biome. Returns the problems (empty = fine).
export function castProblems(cast, zone, plan, ctx) {
    const errs = [];
    const here = plan?.perZone?.[zone];
    const {rep, index} = ctx;
    if (!here) return [`biome ${zone} is not one of today's offered biomes (${(plan?.zones ?? []).join(", ")})`];
    const members = cast.filter((c) => rep.has(c.individual));
    if (members.length > 1) errs.push(`at most one recurring cast member (${members.map((m) => rep.get(m.individual).stageName).join(", ")}): keep one, or none`);
    for (const m of members) {
        const who = rep.get(m.individual).stageName;
        if (plan.mode === "guests" || !plan.member) errs.push(`${who} is not in today's clip: today is guests only (no recurring cast member): cast guest species from the list`);
        else if (m.individual !== plan.member.individual) errs.push(`${who} is not today's recurring cast member (${plan.member.stageName}, only in ${plan.member.zone}): keep ${plan.member.stageName} or none`);
        else if (zone !== plan.member.zone) errs.push(`${who} is only in the ${plan.member.zone} biome`);
    }
    const offered = new Map(here.offer.map((s) => [s.slug, s]));
    const guests = cast.filter((c) => !rep.has(c.individual));
    for (const g of guests) if (!offered.has(g.slug)) errs.push(`${g.key}: ${g.slug} is not one of today's guest species for ${zone} (the list is freshest first; a recurring member's own kind is never a guest)`);
    // (the shows-off-every-species rule: if the real chains listed carry never-featured species, at least one guest is one of them)
    const listed = members.length ? here.memberChains ?? [] : here.chains ?? [];
    if (guests.length && listed.some((c) => c.cast.some((x) => x.isNew)) && !guests.some((g) => offered.get(g.slug)?.status.new)) errs.push("cast at least one guest species marked NEW (never featured): the real chains list them");
    // (one real chain: every cast member linked, through real events of the last days, to the rest)
    if (cast.length > 1) {
        const ids = cast.map((c) => c.individual);
        const reached = new Set([ids[0]]);
        for (let grew = true; grew;) {
            grew = false;
            for (const id of ids) if (!reached.has(id) && [...reached].some((r) => index.links.has(linkKey(r, id)))) {
                reached.add(id);
                grew = true;
            }
        }
        const lost = cast.filter((c) => !reached.has(c.individual));
        if (lost.length) errs.push(`${lost.map((c) => c.slug).join(", ")} ${lost.length > 1 ? "have" : "has"} no real event with the rest of the cast: cast one real chain (see REAL CHAINS: animals that really met this week)`);
    }
    return errs;
}

// ------------------------------------------------------------------ the record: featured species and coverage
export const emptyFeatured = () => ({about: "CAST-ROTATION: every species featured in a posted clip with its dates, the recurring members' appearances, and the coverage of the live Ark. Written by auto-story.mjs when a clip is queued to post (never by a dry run).", species: {}, members: {}, clips: [], coverage: null});

// A clip queued to post: {day, film, slug, genre, zone, ending, leadGroup, leadSpecies, cast: [{slug, name, speciesId, stageName?}]}.
// Returns {history, featured, newSpecies} as new objects (the arguments are not changed).
export function recordClip(history, featured, clip) {
    const f = structuredClone(featured ?? emptyFeatured());
    f.species ??= {};
    f.members ??= {};
    f.clips ??= [];
    const newSpecies = [];
    for (const c of clip.cast) {
        let rec = f.species[c.slug];
        if (!rec) {
            rec = {name: c.name, speciesId: c.speciesId ?? null, first: clip.day, last: clip.day, times: 0, days: [], asMember: 0};
            newSpecies.push(c.slug);
        }
        if (!rec.days.includes(clip.day)) {
            rec.times += 1;
            rec.days.push(clip.day);
        }
        rec.last = clip.day > rec.last ? clip.day : rec.last;
        if (c.stageName) rec.asMember += 1;
        f.species[c.slug] = rec;
        if (c.stageName) {
            const m = f.members[c.stageName] ?? {slug: c.slug, first: clip.day, last: clip.day, times: 0, days: []};
            if (!m.days.includes(clip.day)) {
                m.times += 1;
                m.days.push(clip.day);
            }
            m.last = clip.day > m.last ? clip.day : m.last;
            f.members[c.stageName] = m;
        }
    }
    const members = clip.cast.filter((c) => c.stageName).map((c) => c.stageName);
    f.clips.push({day: clip.day, film: clip.film ?? null, slug: clip.slug ?? null, members, cast: clip.cast.map((c) => c.slug), guests: clip.cast.filter((c) => !c.stageName).map((c) => c.slug), newSpecies});
    const entry = {day: clip.day, film: clip.film ?? null, slug: clip.slug ?? null, genre: clip.genre, zone: clip.zone, ending: clip.ending, leadGroup: clip.leadGroup, leadSpecies: clip.leadSpecies, members, cast: clip.cast.map((c) => c.slug)};
    return {history: [...(history ?? []), entry], featured: f, newSpecies};
}

// featured / live Ark species. `live` = {wild, storyable, withEvents}: the wild species of the live Ark, those that could ever be
// staged (a land biome, a body a camera can hold, a stored lesson) and those with real story events this week.
export function coverage(featured, live, at) {
    const n = Object.keys(featured?.species ?? {}).length;
    const pct = (d) => (d ? +((100 * n) / d).toFixed(1) : null);
    return {featured: n, liveArk: live?.wild ?? null, pct: pct(live?.wild), storyable: live?.storyable ?? null, pctStoryable: pct(live?.storyable), withEvents: live?.withEvents ?? null, at};
}

// ------------------------------------------------------------------ the caption's series lines
// A member: its first clip "Meet <stage name>, the Ark's <species>."; later ones "<stage name> is back." Guests are named by species.
export function seriesLines(members, guests) {
    const out = [];
    for (const m of members) out.push(m.times > 0 ? `${m.stageName} is back.` : `Meet ${m.stageName}, the ${m.name} of the AnimalDex Ark.`);
    const names = guests.map((g) => g.name);
    if (names.length) out.push(`Guest species: ${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0]}.`);
    return out;
}

// The checks on a finished caption: a member is named by its stage name, guests by species, and no other member is introduced
// ("Meet <name>" or "<name> is back" is the series form; a stage name is also a common word, so only that form is looked for).
export function captionProblems(captionText, members, guests, allStageNames) {
    const errs = [];
    const text = String(captionText ?? "");
    for (const m of members) if (!text.includes(m.stageName)) errs.push(`the caption does not name ${m.stageName}`);
    const mine = new Set(members.map((m) => m.stageName));
    const esc = (x) => String(x).replace(/[^A-Za-z0-9]/g, "\\$&");
    for (const s of allStageNames ?? []) if (!mine.has(s) && new RegExp(`(Meet ${esc(s)}\\b|\\b${esc(s)} is back)`).test(text)) errs.push(`the caption introduces ${s}, who is not in this clip`);
    for (const g of guests) if (!text.includes(g.name)) errs.push(`the caption does not name the guest species ${g.name}`);
    return errs;
}
