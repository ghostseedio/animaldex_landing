/**
 * CAST-ROTATION (owner 2026-12-22: "yes but it would also be nice to show off all species"): the daily film clip's recurring cast
 * and its guest species (`scripts/ark-story-director/auto/cast-rotation.mjs`): at most one recurring member, about one clip in
 * three with none, every other role a guest species chosen never-featured first from real chains, the featured-species record and
 * the coverage number.
 */
import assert from "node:assert/strict";
import {test} from "node:test";
import {
    addDays, captionProblems, castMode, castProblems, CAST_RULES, chainsFor, coverage, emptyFeatured, groupOfClass, guestOffer, indexPool, memberCandidates, planDay, recordClip, seriesLines, speciesStatus,
} from "../../scripts/ark-story-director/auto/cast-rotation.mjs";
import {VARIETY_GAPS} from "../../scripts/ark-story-director/auto/gate-rules.mjs";
import {WRITER_SYSTEM} from "../../scripts/ark-story-director/auto/prompts.mjs";

type Ind = {id: string; counts: Record<string, number>; examples: unknown[]};
const ind = (id: string, n = 5): Ind => ({id, counts: {hunt_abandoned: n}, examples: []});
const sp = (slug: string, massKg: number, group: string, individuals: Ind[]) => ({slug, name: slug.replace(/-/g, " "), speciesId: `sid-${slug}`, massKg, group, lesson: {name: "L", motto: "m", core: "c"}, individuals});
const ev = (id: number, a: string, b: string, kind = "hunt_abandoned") => [String(id), {kind, at: "2026-12-21T10:00:00Z", animal: a, other: b}] as const;

// A wetland with a crocodile member (60 kg), a heron, a swan, a python and a tiny frog; a woodland with a buzzard member and three birds.
const pool = {
    at: "2026-12-22T00:00:00Z",
    liveArk: {wild: 100, storyable: 50, withEvents: 20, allIslands: 150},
    zones: {
        wetland: [
            sp("american-alligator", 60, "reptile", [ind("moss")]),
            sp("grey-heron", 2, "bird", [ind("heron")]),
            sp("mute-swan", 9, "bird", [ind("swan")]),
            sp("burmese-python", 17, "reptile", [ind("python")]),
            sp("tree-frog", 0.02, "amphibian", [ind("frog")]),
            sp("glossy-ibis", 0.6, "bird", [ind("ibis")]),
            sp("coypu", 7, "mammal", [ind("coypu")]),
            sp("moorhen", 0.3, "bird", [ind("moorhen")]),
        ],
        woodland: [
            sp("common-buzzard", 0.8, "bird", [ind("duchess")]),
            sp("robin", 0.02, "bird", [ind("robin")]),
            sp("jay", 0.17, "bird", [ind("jay")]),
            sp("squirrel", 0.3, "mammal", [ind("squirrel")]),
            sp("pheasant", 1, "bird", [ind("pheasant")]),
            sp("chipmunk", 0.1, "mammal", [ind("chip")]),
        ],
    },
    events: Object.fromEntries([
        ev(1, "moss", "heron"), ev(2, "moss", "swan"), ev(3, "heron", "swan"), ev(4, "swan", "python"), ev(5, "frog", "heron"), ev(6, "python", "moss"),
        ev(7, "duchess", "jay"), ev(8, "duchess", "squirrel"), ev(9, "jay", "squirrel"), ev(10, "pheasant", "squirrel"), ev(11, "duchess", "pheasant"), ev(12, "duchess", "chip"),
        ev(13, "ibis", "heron"),
    ]),
};
const rep = new Map([
    ["moss", {individual: "moss", stageName: "Old Moss", slug: "american-alligator", zone: "wetland", persona: "an old alligator"}],
    ["duchess", {individual: "duchess", stageName: "Duchess", slug: "common-buzzard", zone: "woodland", persona: "a hawk with a soft spot"}],
]);
const index = indexPool(pool);
const ctxOf = (history: Record<string, unknown>[], featured = emptyFeatured(), day = "2026-12-23") => ({rep, featured, history, day, rules: CAST_RULES, index});
const clip = (day: string, zone: string, members: string[], cast: string[], extra: Record<string, unknown> = {}) => ({day, genre: "comedy", zone, ending: "triumph", leadGroup: "bird", leadSpecies: cast[0], members, cast, ...extra});

test("one clip in three has no recurring member: the last two both having one means today has none", () => {
    assert.equal(castMode([]), "member");
    assert.equal(castMode([clip("a", "x", ["Old Moss"], ["a"])]), "member");
    assert.equal(castMode([clip("a", "x", ["Old Moss"], ["a"]), clip("b", "x", ["Duchess"], ["a"])]), "guests");
    assert.equal(castMode([clip("a", "x", ["Old Moss"], ["a"]), clip("b", "x", [], ["a"])]), "member");
    assert.equal(castMode([clip("a", "x", [], ["a"]), clip("b", "x", ["Duchess"], ["a"])]), "member");
    // (run the rule over 30 days: exactly the guests-only days come back every third clip)
    let history: Record<string, unknown>[] = [];
    let none = 0;
    for (let i = 0; i < 30; i++) {
        const m = castMode(history) === "member";
        if (!m) none += 1;
        history = [...history, clip(`d${i}`, "x", m ? ["Old Moss"] : [], ["a"])];
    }
    assert.equal(none, 10);
});

test("animal groups from the taxonomy: reptile orders and fish orders count", () => {
    assert.equal(groupOfClass("Mammalia", "Chordata"), "mammal");
    assert.equal(groupOfClass("Aves", "Chordata"), "bird");
    for (const c of ["Squamata", "Testudines", "Crocodylia"]) assert.equal(groupOfClass(c, "Chordata"), "reptile", c);
    assert.equal(groupOfClass("Amphibia", "Chordata"), "amphibian");
    assert.equal(groupOfClass(null, "Chordata", "Perciformes"), "fish");
    assert.equal(groupOfClass("Actinopterygii", "Chordata"), "fish");
    assert.equal(groupOfClass("Insecta", "Arthropoda"), "invertebrate");
    assert.equal(groupOfClass(null, "Chordata", null), null);
    assert.equal(groupOfClass(null, null, null), null);
});

test("guests: never-featured species first, then longest ago; a recent guest and a member's own kind stay out", () => {
    const featured = recordClip([], emptyFeatured(), {day: "2026-12-01", cast: [{slug: "mute-swan", name: "Mute Swan"}, {slug: "glossy-ibis", name: "Glossy Ibis"}], genre: "a", zone: "wetland", ending: "b", leadGroup: "bird", leadSpecies: "mute-swan"}).featured;
    const featured2 = recordClip([], featured, {day: "2026-12-10", cast: [{slug: "glossy-ibis", name: "Glossy Ibis"}], genre: "a", zone: "wetland", ending: "b", leadGroup: "bird", leadSpecies: "glossy-ibis"}).featured;
    // (fewer than six never-featured species in the biome: the species featured longest ago follow them)
    const offer = guestOffer("wetland", pool, ctxOf([], featured2));
    const slugs = offer.map((s: {slug: string}) => s.slug);
    assert.ok(!slugs.includes("american-alligator"), "a member's own kind is never a guest");
    const firstStale = offer.findIndex((s: {status: {new: boolean}}) => !s.status.new);
    assert.ok(firstStale > 0 && offer.slice(0, firstStale).every((s: {status: {new: boolean}}) => s.status.new), "NEW first");
    assert.deepEqual(offer.slice(firstStale).map((s: {slug: string}) => s.slug), ["mute-swan", "glossy-ibis"], "then the one featured longest ago");
    // (a guest in one of the last clips is out)
    const recent = [clip("2026-12-22", "wetland", [], ["mute-swan", "grey-heron"])];
    const inGap = guestOffer("wetland", pool, ctxOf(recent, featured2)).map((s: {slug: string}) => s.slug);
    assert.ok(!inGap.includes("mute-swan") && !inGap.includes("grey-heron"));
    // (a member's individual is never offered as a guest)
    for (const s of offer) for (const i of s.individuals) assert.ok(!rep.has(i.id));
    const st = speciesStatus("mute-swan", featured2, [], "2026-12-23");
    assert.equal(st.new, false);
    assert.equal(st.daysAgo, 22);
    assert.equal(speciesStatus("jay", featured2, [], "2026-12-23").new, true);
});

test("with at least six never-featured species in a biome, only those are offered", () => {
    const offer = guestOffer("woodland", pool, ctxOf([]));
    assert.equal(offer.length, 5);
    assert.ok(offer.every((s: {status: {new: boolean}}) => s.status.new));
    const featured = recordClip([], emptyFeatured(), {day: "2026-12-01", cast: [{slug: "robin", name: "Robin"}], genre: "a", zone: "woodland", ending: "b", leadGroup: "bird", leadSpecies: "robin"}).featured;
    const offer2 = guestOffer("woodland", pool, ctxOf([], featured));
    // (robin featured long ago, four others new: fewer than six new, so the stale one is listed after them)
    assert.equal(offer2.at(-1)?.slug, "robin");
});

test("members: real events this week, not in the last four clips, not in a rested biome; least recent first", () => {
    const all = memberCandidates(pool, ctxOf([]));
    assert.deepEqual(all.map((m: {stageName: string}) => m.stageName).sort(), ["Duchess", "Old Moss"]);
    assert.deepEqual(memberCandidates(pool, ctxOf([]), ["wetland"]).map((m: {stageName: string}) => m.stageName), ["Duchess"]);
    const recent = [clip("2026-12-22", "wetland", ["Old Moss"], ["american-alligator"])];
    assert.deepEqual(memberCandidates(pool, ctxOf(recent)).map((m: {stageName: string}) => m.stageName), ["Duchess"]);
    // (a member with fewer than minMemberEvents real events is not in today's chain)
    const thin = {...pool, zones: {...pool.zones, woodland: pool.zones.woodland.map((s) => (s.slug === "common-buzzard" ? sp(s.slug, s.massKg, s.group, [{id: "duchess", counts: {escaped: 1}, examples: []}]) : s))}};
    assert.deepEqual(memberCandidates(thin, {...ctxOf([]), index: indexPool(thin)}).map((m: {stageName: string}) => m.stageName), ["Old Moss"]);
});

test("real chains: events link every animal, a frame holds them, the member is in each, the freshest first", () => {
    const wet = guestOffer("wetland", pool, ctxOf([]));
    const guestChains = chainsFor(wet, ctxOf([]));
    assert.ok(guestChains.length > 0);
    for (const c of guestChains) {
        assert.ok(c.cast.length >= 2 && c.cast.length <= 3);
        const ids = c.cast.map((x: {individual: string}) => x.individual);
        assert.ok(ids.every((id: string) => !rep.has(id)), "no member in a guests-only chain");
        const masses = c.cast.map((x: {slug: string}) => wet.find((s: {slug: string}) => s.slug === x.slug).massKg);
        assert.ok(Math.max(...masses) / Math.min(...masses) <= CAST_RULES.maxMassRatio);
        // (every animal has a real event with another one in the chain)
        for (const id of ids) assert.ok(ids.some((o: string) => o !== id && index.links.has(id < o ? `${id}|${o}` : `${o}|${id}`)), id);
    }
    // (the frog is 0.02 kg beside a 9 kg swan: never in a chain with it; and the python has no event with the heron)
    assert.ok(!guestChains.some((c: {cast: {slug: string}[]}) => c.cast.some((x) => x.slug === "tree-frog") && c.cast.some((x) => x.slug === "mute-swan")));
    const member = memberCandidates(pool, ctxOf([])).find((m: {stageName: string}) => m.stageName === "Old Moss");
    const withMember = chainsFor(guestOffer("wetland", pool, ctxOf([]), member), ctxOf([]), member);
    assert.ok(withMember.length > 0);
    for (const c of withMember) assert.ok(c.cast.some((x: {stageName?: string}) => x.stageName === "Old Moss"));
    // (the 60 kg alligator cannot share a frame with the 0.02 kg frog)
    assert.ok(!withMember.some((c: {cast: {slug: string}[]}) => c.cast.some((x) => x.slug === "tree-frog")));
});

test("the day's plan: member days and guests-only days, the member's biome first, biomes by longest ago, nothing in a rested biome", () => {
    const first = planDay({pool, rep, history: [], featured: emptyFeatured(), day: "2026-12-23", index});
    assert.equal(first.mode, "member");
    assert.ok(first.member);
    assert.equal(first.zones[0], first.member.zone);
    assert.ok(first.zones.length >= 1);
    const two = [clip("2026-12-21", "wetland", ["Old Moss"], ["american-alligator"]), clip("2026-12-22", "woodland", ["Duchess"], ["common-buzzard"])];
    const guests = planDay({pool, rep, history: two, featured: emptyFeatured(), day: "2026-12-23", index});
    assert.equal(guests.mode, "guests");
    assert.equal(guests.member, null);
    // (no member's own kind and no member individual anywhere in the offers)
    for (const z of Object.keys(guests.perZone)) for (const s of guests.perZone[z].offer) assert.ok(!["american-alligator", "common-buzzard"].includes(s.slug));
    // (a forced mode and a forced biome)
    assert.equal(planDay({pool, rep, history: [], featured: emptyFeatured(), day: "2026-12-23", mode: "guests", index}).member, null);
    assert.deepEqual(planDay({pool, rep, history: [], featured: emptyFeatured(), day: "2026-12-23", zone: "woodland", index}).zones, ["woodland"]);
    // (no member to cast: guests, with the reason)
    const lone = planDay({pool, rep: new Map(), history: [], featured: emptyFeatured(), day: "2026-12-23", index});
    assert.equal(lone.mode, "guests");
    assert.ok(lone.reason);
    // (the biomes of the last clips rest)
    const rested = planDay({pool, rep, history: [clip("2026-12-22", "wetland", [], ["grey-heron"])], featured: emptyFeatured(), day: "2026-12-23", mode: "guests", index});
    assert.equal(rested.zones[0], "woodland");
});

test("a plan whose chains no one may lead (every animal in the lead group just used) offers none of them", () => {
    // (all-bird woodland chains cannot lead after a bird lead; the mammal chain can)
    const history = [clip("2026-12-22", "wetland", [], ["grey-heron"], {leadGroup: "bird", leadSpecies: "grey-heron"})];
    const plan = planDay({pool, rep, history, featured: emptyFeatured(), day: "2026-12-23", mode: "guests", zone: "woodland", index});
    for (const c of plan.perZone.woodland.chains) assert.ok(c.cast.some((x: {group: string}) => x.group !== "bird"));
});

test("a pool without animal groups (an older run folder) still casts a member: an unknown group may lead", () => {
    const bare = {...pool, zones: Object.fromEntries(Object.entries(pool.zones).map(([z, l]) => [z, l.map((s) => ({...s, group: null}))]))};
    const plan = planDay({pool: bare, rep, history: [clip("2026-12-22", "wetland", [], ["grey-heron"], {leadGroup: "bird"})], featured: emptyFeatured(), day: "2026-12-23", index: indexPool(bare)});
    assert.equal(plan.mode, "member");
    assert.ok(plan.member);
});

test("the checks on a written cast: one member at most, today's only, guests from the list, one real chain, a new guest", () => {
    const history: Record<string, unknown>[] = [];
    const plan = planDay({pool, rep, history, featured: emptyFeatured(), day: "2026-12-23", mode: "member", zone: "wetland", index});
    assert.equal(plan.member.stageName, "Old Moss");
    const ctx = ctxOf(history);
    const chain = plan.perZone.wetland.memberChains[0];
    const cast = chain.cast.map((c: {slug: string; individual: string}, i: number) => ({key: `c${i}`, slug: c.slug, individual: c.individual, role: i ? "ally" : "lead"}));
    assert.deepEqual(castProblems(cast, "wetland", plan, ctx), []);
    // (two members; a member on a guests-only day; a member's own kind as a guest; an animal with no real event with the rest)
    assert.ok(castProblems([...cast, {key: "c9", slug: "common-buzzard", individual: "duchess", role: "extra"}], "wetland", plan, ctx).some((e: string) => e.includes("at most one")));
    const guestsDay = planDay({pool, rep, history, featured: emptyFeatured(), day: "2026-12-23", mode: "guests", zone: "wetland", index});
    assert.ok(castProblems(cast, "wetland", guestsDay, ctx).some((e: string) => e.includes("today is guests only")));
    const loner = [{key: "c0", slug: "mute-swan", individual: "swan", role: "lead"}, {key: "c1", slug: "tree-frog", individual: "frog", role: "ally"}];
    assert.ok(castProblems(loner, "wetland", guestsDay, ctx).some((e: string) => e.includes("no real event")));
    assert.ok(castProblems([{key: "c0", slug: "mute-swan", individual: "swan", role: "lead"}], "desert", guestsDay, ctx).some((e: string) => e.includes("not one of today's offered biomes")));
    // (a guest outside the list is refused; with never-featured species in the real chains, one guest must be new)
    const featuredAll = Object.keys(guestsDay.perZone.wetland.offer).length ? recordClip([], emptyFeatured(), {day: "2026-12-01", genre: "a", zone: "wetland", ending: "b", leadGroup: "bird", leadSpecies: "mute-swan", cast: guestsDay.perZone.wetland.offer.map((s: {slug: string; name: string}) => ({slug: s.slug, name: s.name}))}).featured : emptyFeatured();
    const stale = planDay({pool, rep, history: [], featured: featuredAll, day: "2026-12-23", mode: "guests", zone: "wetland", index});
    assert.ok(stale.perZone.wetland.offer.every((s: {status: {new: boolean}}) => !s.status.new));
    assert.deepEqual(castProblems([{key: "c0", slug: "mute-swan", individual: "swan", role: "lead"}, {key: "c1", slug: "grey-heron", individual: "heron", role: "ally"}], "wetland", stale, {...ctx, featured: featuredAll}), []);
    assert.ok(castProblems([{key: "c0", slug: "mute-swan", individual: "swan", role: "lead"}, {key: "c1", slug: "chipmunk", individual: "chip", role: "ally"}], "wetland", stale, ctx).length > 0);
});

test("the featured-species record: every species with its dates, the members' appearances, the coverage", () => {
    let history: Record<string, unknown>[] = [];
    let featured = emptyFeatured();
    const a = recordClip(history, featured, {day: "2026-12-23", film: "Jaws", slug: "j", genre: "thriller", zone: "wetland", ending: "twist", leadGroup: "reptile", leadSpecies: "american-alligator", cast: [{slug: "american-alligator", name: "American Alligator", stageName: "Old Moss"}, {slug: "mute-swan", name: "Mute Swan"}]});
    history = a.history;
    featured = a.featured;
    assert.deepEqual(a.newSpecies, ["american-alligator", "mute-swan"]);
    assert.deepEqual(history.at(-1)?.members, ["Old Moss"]);
    assert.deepEqual(history.at(-1)?.cast, ["american-alligator", "mute-swan"]);
    const b = recordClip(history, featured, {day: "2026-12-26", film: "Up", slug: "u", genre: "comedy", zone: "wetland", ending: "comic", leadGroup: "bird", leadSpecies: "mute-swan", cast: [{slug: "american-alligator", name: "American Alligator", stageName: "Old Moss"}, {slug: "grey-heron", name: "Grey Heron"}]});
    assert.deepEqual(b.newSpecies, ["grey-heron"]);
    const f = b.featured;
    assert.deepEqual(f.species["american-alligator"].days, ["2026-12-23", "2026-12-26"]);
    assert.equal(f.species["american-alligator"].times, 2);
    assert.equal(f.species["american-alligator"].asMember, 2);
    assert.equal(f.species["mute-swan"].first, "2026-12-23");
    assert.equal(f.members["Old Moss"].times, 2);
    assert.equal(f.members["Old Moss"].last, "2026-12-26");
    // (the arguments are not changed)
    assert.equal(Object.keys(featured.species).length, 2);
    const cov = coverage(f, {wild: 300, storyable: 150, withEvents: 60}, "now");
    assert.deepEqual({featured: cov.featured, liveArk: cov.liveArk, pct: cov.pct, storyable: cov.storyable, pctStoryable: cov.pctStoryable}, {featured: 3, liveArk: 300, pct: 1, storyable: 150, pctStoryable: 2});
    assert.equal(coverage(f, null).pct, null);
    assert.equal(addDays("2026-12-30", 3), "2027-01-02");
});

test("the caption: a member by stage name ('Meet', then 'is back'), guests by species; no one else introduced", () => {
    assert.deepEqual(seriesLines([{stageName: "Old Moss", name: "American Alligator", times: 0}], [{name: "Mute Swan"}, {name: "Grey Heron"}]), ["Meet Old Moss, the American Alligator of the AnimalDex Ark.", "Guest species: Mute Swan and Grey Heron."]);
    assert.deepEqual(seriesLines([{stageName: "Old Moss", name: "American Alligator", times: 3}], [{name: "Mute Swan"}]), ["Old Moss is back.", "Guest species: Mute Swan."]);
    assert.deepEqual(seriesLines([], [{name: "A"}, {name: "B"}, {name: "C"}]), ["Guest species: A, B and C."]);
    const members = [{stageName: "Old Moss"}];
    const guests = [{name: "Mute Swan"}];
    const names = ["Old Moss", "Duchess", "Judge"];
    assert.deepEqual(captionProblems("Old Moss is back. Guest species: Mute Swan.", members, guests, names), []);
    assert.ok(captionProblems("Guest species: Mute Swan.", members, guests, names).some((e: string) => e.includes("does not name Old Moss")));
    assert.ok(captionProblems("Old Moss is back. Duchess is back. Mute Swan.", members, guests, names).some((e: string) => e.includes("Duchess")));
    // (a stage name that is also a plain word does not trip a clip without that member)
    assert.deepEqual(captionProblems("The judge looked at the swan. Guest species: Mute Swan.", [], guests, names), []);
    assert.ok(captionProblems("Old Moss is back.", members, guests, names).some((e: string) => e.includes("Mute Swan")));
});

test("the writer's brief carries the rotation, and the variety gaps are untouched", () => {
    assert.ok(WRITER_SYSTEM.includes("CAST ROTATION"));
    assert.ok(WRITER_SYSTEM.includes("At most ONE recurring member"));
    assert.ok(WRITER_SYSTEM.includes("NEW"));
    assert.ok(WRITER_SYSTEM.includes("REAL CHAINS"));
    assert.deepEqual(VARIETY_GAPS, {genre: 3, zone: 2, ending: 2, leadGroup: 1, leadSpecies: 7});
    assert.equal(CAST_RULES.memberRun, 2);
    assert.ok(CAST_RULES.guestGapMember < CAST_RULES.guestGap);
});
