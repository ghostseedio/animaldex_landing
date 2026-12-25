import assert from "node:assert/strict";
import test from "node:test";

// The one "what's next" an animal may offer under its reply (3.4 C34-TALK),
// ported from the apps' supabase/functions/_shared/animal-next.test.ts: the
// options are data from the person's state, the NEXT line is taken out and
// checked against them, an offer they let pass is never made again, and the
// reads never fail a turn.
import {
    buildNextOptions,
    extractNextLine,
    NEXT_RULES,
    NEXT_TYPES,
    nextOptionsLines,
    offerOnCard,
    offersLetPass,
    seeTaste,
    shortMemoryMuted,
    showcaseCapped,
    type NextOptionsInput,
    type NextType
} from "@/lib/ask-animaldex/next";
import {arkStoryTodayLines, loadArkStoryToday, loadNextLetPass, ownerWarmup, recordNextShown} from "@/lib/ask-animaldex/next-data";
import {buildAskStreamingSystemPrompt} from "@/lib/ask-animaldex/prompt";

const owner: NextOptionsInput = {
    audience: "owner",
    holdsSpecies: true,
    greeting: false,
    call: false,
    aboutTrial: false,
    safety: false,
    openToAction: false,
    sensitive: false,
    teen: false,
    offersSteps: true,
    warmup: {available: true, passed: false},
    readyTrials: 3,
    letPass: []
};

const types = (input: NextOptionsInput) => buildNextOptions(input).map((option) => option.type);

test("the options are data from the person's state, not a route", () => {
    // A curious owner: a question and its Warmup; no Trial without openness.
    assert.deepEqual(types(owner), ["ask", "training"]);
    // Working on something real and open to it: its Trials too.
    assert.deepEqual(types({...owner, openToAction: true}), ["ask", "training", "trial"]);
    // Warmup passed: just a question.
    assert.deepEqual(types({...owner, warmup: {available: true, passed: true}}), ["ask"]);
    // A species they hold no card of: catch one.
    assert.deepEqual(types({...owner, audience: "public", holdsSpecies: false}), ["ask", "catch"]);
    // Someone else's animal: just a question.
    assert.deepEqual(types({...owner, audience: "visitor", openToAction: true}), ["ask"]);
    // Steps off in settings: no Training or Trials.
    assert.deepEqual(types({...owner, offersSteps: false, openToAction: true}), ["ask"]);
});

test("nothing on a call, a Trial on screen, or when someone is hurting them", () => {
    assert.deepEqual(types({...owner, call: true}), []);
    assert.deepEqual(types({...owner, aboutTrial: true}), []);
    assert.deepEqual(types({...owner, safety: true}), []);
    assert.deepEqual(nextOptionsLines([]), ["next_options — none this time: write no NEXT line."]);
});

test("teens: stories and facts, no Trial on a sensitive topic", () => {
    assert.equal(types({...owner, teen: true, openToAction: true, sensitive: true}).includes("trial"), false);
    assert.equal(types({...owner, teen: true, openToAction: true, sensitive: false}).includes("trial"), true);
    // An adult with a sensitive matter may still choose to try something.
    assert.equal(types({...owner, openToAction: true, sensitive: true}).includes("trial"), true);
});

test("an offer they let pass is never made again; a question always may be", () => {
    const passed = offersLetPass([
        {type: "training", event: "shown"},
        {type: "ark", event: "tapped"},
        {type: "ark", event: "shown"},
        {type: "ask", event: "shown"},
        {type: "nonsense", event: "shown"}
    ]);
    // Old "ark" events (from before the chip was removed) count for nothing.
    assert.deepEqual(passed, ["training"]);
    assert.deepEqual(types({...owner, letPass: passed}), ["ask"]);
});

test("the Ark chip is never offered, whoever asks (owner 12-18)", () => {
    const everyone: NextOptionsInput[] = [
        owner,
        {...owner, openToAction: true},
        {...owner, audience: "public", holdsSpecies: false},
        {...owner, audience: "visitor"},
        {...owner, greeting: true}
    ];
    for (const input of everyone) {
        assert.equal((types(input) as string[]).includes("ark"), false);
        assert.equal(JSON.stringify(buildNextOptions(input)).includes("Ark"), false);
    }
    // A model that writes an ark NEXT line anyway: the line is taken out, no chip.
    const stray = extractNextLine("Hi!\nNEXT: ark | See my place on the Ark", buildNextOptions(owner));
    assert.equal(stray.next, null);
    assert.equal(stray.raw.includes("NEXT"), false);
    // And the prompt no longer talks about the Ark chip.
    const prompt = buildAskStreamingSystemPrompt({scope: "species", animalName: "African Lion", mode: "auto", next: true});
    assert.equal(prompt.includes("See my place on the Ark"), false);
    assert.equal(NEXT_RULES.join("\n").includes("Ark life"), false);
});

test("the NEXT line is taken out and checked against this turn's options", () => {
    const options = buildNextOptions(owner);
    const reply = "A T. rex weighed as much as an elephant.\n§§FOLLOW_UPS§§\nHow fast could it run?\nNEXT: training | Try my Warmup?";
    const {raw, next} = extractNextLine(reply, options);
    assert.deepEqual(next, {type: "training", label: "Try my Warmup?"});
    assert.equal(raw.includes("NEXT:"), false);
    assert.ok(raw.endsWith("How fast could it run?"));
    // A type that was not offered is dropped (and the line still taken out).
    const off = extractNextLine("Hi!\n§§FOLLOW_UPS§§\n- NEXT: trial | Do my Trial", options);
    assert.equal(off.next, null);
    assert.equal(off.raw.includes("NEXT"), false);
    // Labels: quotes and markdown cleaned, long ones cut, points never spoken.
    assert.equal(extractNextLine('NEXT: ask | **"How big were their eggs?"**', options).next?.label, "How big were their eggs?");
    assert.equal(extractNextLine("NEXT: ark | Earn 15 XP on the Ark", options).next, null);
    assert.equal(extractNextLine("NEXT: ark", options).next, null);
    const long = extractNextLine(`NEXT: ask | ${"why do the biggest dinosaurs have such tiny little arms ".repeat(3)}`, options).next;
    assert.ok(long !== null && long.label.length <= 61 && long.label.endsWith("…"));
    // No NEXT line: the reply is untouched.
    assert.deepEqual(extractNextLine("Just this.", options), {raw: "Just this.", next: null});
});

test("the rule and the hidden line reach only a build that draws the chip", () => {
    const without = buildAskStreamingSystemPrompt({scope: "species", animalName: "African Lion", mode: "auto"});
    assert.equal(without.includes("NEXT:"), false);
    assert.equal(without.includes("What comes next"), false);
    const withNext = buildAskStreamingSystemPrompt({scope: "species", animalName: "African Lion", mode: "auto", next: true});
    assert.ok(withNext.includes("NEXT: <a type from next_options>"));
    assert.ok(withNext.includes(NEXT_RULES[0]));
    assert.ok(withNext.includes("points, XP or levels"));
    assert.ok(withNext.includes("write that line whenever you offer one"));
    // The hidden line is in the output shape, the rule after the follow-ups' own rules.
    assert.ok(withNext.indexOf("NEXT: <a type from next_options>") < withNext.indexOf(NEXT_RULES[0]));
    // Never on a call.
    assert.equal(buildAskStreamingSystemPrompt({scope: "species", animalName: "African Lion", mode: "auto", next: true, call: true}).includes("NEXT:"), false);
    // The site-wide assistant has no animal to offer anything.
    assert.equal(buildAskStreamingSystemPrompt({scope: "general", next: true}).includes("NEXT:"), false);
});

type Result = {data: unknown; error: unknown};
function fakeAdmin(result: Result, seen: Array<[string, unknown[]]> = []) {
    const chain: Record<string, unknown> = {};
    for (const name of ["select", "eq", "gte", "order", "limit"]) {
        chain[name] = (...args: unknown[]) => (seen.push([name, args]), chain);
    }
    chain.maybeSingle = () => Promise.resolve(result);
    chain.insert = (...args: unknown[]) => (seen.push(["insert", args]), Promise.resolve(result));
    chain.then = (resolve: (value: unknown) => unknown) => resolve(result);
    return {from: (table: string) => (seen.push(["from", [table]]), chain)};
}

test("the reads never fail a turn: a missing table or a failed read is nothing", async () => {
    assert.deepEqual(await loadNextLetPass(fakeAdmin({data: null, error: {message: "relation does not exist"}}), "u", "s"), []);
    assert.deepEqual(await loadNextLetPass(fakeAdmin({data: [{type: "catch", event: "shown"}], error: null}), "u", "s"), ["catch"]);
    const throwing = {from: () => { throw new Error("down"); }};
    assert.deepEqual(await loadNextLetPass(throwing, "u", "s"), []);
    const seen: Array<[string, unknown[]]> = [];
    const story = await loadArkStoryToday(fakeAdmin({data: {body: "I  slipped past\na leopard.", created_at: "t"}, error: null}, seen), {
        userId: "u",
        captureId: "c"
    });
    assert.deepEqual(story, {body: "I slipped past a leopard.", at: "t"});
    assert.ok(seen.some(([name, args]) => name === "eq" && args[0] === "kind" && args[1] === "ark_story"));
    assert.equal(await loadArkStoryToday(fakeAdmin({data: null, error: null}), {userId: "u", captureId: "c"}), null);
    assert.equal(await loadArkStoryToday(throwing, {userId: "u", captureId: "c"}), null);
    assert.deepEqual(ownerWarmup({warmup: {available: true, passed: false}}), {available: true, passed: false});
    assert.equal(ownerWarmup(null), null);
});

test("what was shown is kept; a missing table or a failed write never says a word or throws", async () => {
    const seen: Array<[string, unknown[]]> = [];
    await recordNextShown(fakeAdmin({data: null, error: null}, seen), {userId: "u", speciesProfileId: "s", captureId: null, type: "ask", surface: "web"});
    const insert = seen.find(([name]) => name === "insert");
    assert.deepEqual(insert?.[1][0], {user_id: "u", species_profile_id: "s", capture_id: null, type: "ask", event: "shown", surface: "web"});
    const warnings: unknown[][] = [];
    const warn = console.warn;
    console.warn = (...args: unknown[]) => void warnings.push(args);
    try {
        const input = {userId: "u", speciesProfileId: "s", captureId: null, type: "ask" as const, surface: "web" as const};
        // The migration is not applied: no table, nothing to say.
        await recordNextShown(fakeAdmin({data: null, error: {code: "42P01", message: 'relation "animal_chat_next_events" does not exist'}}), input);
        await recordNextShown(fakeAdmin({data: null, error: {code: "PGRST205", message: "Could not find the table in the schema cache"}}), input);
        assert.deepEqual(warnings, []);
        // Any other failure only warns, and never throws.
        await recordNextShown(fakeAdmin({data: null, error: {message: "boom"}}), input);
        await recordNextShown({from: () => { throw new Error("down"); }}, input);
        assert.equal(warnings.length, 2);
    } finally {
        console.warn = warn;
    }
});

test("a hello may pick up today's Ark story, never retell or add to it", () => {
    const lines = arkStoryTodayLines({body: "I slipped past a leopard.", at: "t"}, {greeting: true});
    assert.ok(lines[0].startsWith('ark_story_today — what happened to you on the Ark lately, already sent to them as your own message: "I slipped past a leopard."'));
    assert.ok(lines[1].includes("Never retell it"));
    assert.ok(arkStoryTodayLines({body: "x", at: "t"}, {greeting: false})[1].startsWith("Only if they bring it up"));
});

test("SNAP-ROBUST: the see offer, and muted after 3 untapped in a day", () => {
    const base = {audience: "owner" as const, holdsSpecies: true, greeting: false, call: false, aboutTrial: false, safety: false, openToAction: false, sensitive: false, teen: false, offersSteps: true, warmup: null, readyTrials: 0, letPass: [] as NextType[]};
    assert.ok(buildNextOptions({...base, canShow: true}).some((o) => o.type === "see"));
    assert.ok(!buildNextOptions({...base, canShow: false}).some((o) => o.type === "see"));
    assert.ok(!buildNextOptions({...base, canShow: true, greeting: true}).some((o) => o.type === "see"));
    assert.ok(!buildNextOptions({...base, canShow: true, call: true}).some((o) => o.type === "see"));
    assert.ok(!buildNextOptions({...base, canShow: true, audience: "visitor"}).some((o) => o.type === "see"));
    const now = new Date("2026-12-19T12:00:00Z");
    const shown = (h: number) => ({type: "see", event: "shown", created_at: new Date(now.getTime() - h * 3_600_000).toISOString()});
    assert.deepEqual(seeTaste([shown(1), shown(2), shown(3)], now), {muted: true, likes: false});
    assert.equal(seeTaste([shown(1), shown(2), {type: "see", event: "tapped"}, shown(3)], now).muted, false);
    assert.equal(seeTaste([shown(1), shown(2), shown(30)], now).muted, false);
    assert.deepEqual(offersLetPass([shown(1), shown(2), shown(3)], now), ["see"]);
    assert.deepEqual(offersLetPass([shown(1)], now), []);
    assert.equal(seeTaste([{type: "see", event: "tapped"}, {type: "see", event: "tapped"}], now).likes, true);
});

const show = {lesson: true, domains: ["Music", "Business"], charts: [{of: "lesson", about: "your lesson's own chart"}], capped: false};

test("SHOWCASE: its lesson, a domain from its record and a real chart are offered only when they exist", () => {
    assert.deepEqual(types({...owner, showcase: show}), ["ask", "training", "lesson", "domain", "chart"]);
    assert.deepEqual(types({...owner, showcase: {...show, lesson: false, domains: [], charts: []}}), ["ask", "training"]);
    // A visitor or a public chat may see its lesson and charts too (public facts), never the owner's Warmup.
    assert.deepEqual(types({...owner, audience: "visitor", showcase: show}), ["ask", "lesson", "domain", "chart"]);
    // The domain offer names the real stored areas.
    assert.ok(buildNextOptions({...owner, showcase: show}).find((o) => o.type === "domain")!.about.includes('"Music"'));
});

test("SHOWCASE: none in a hard moment, none once today's few are made, none on a hello", () => {
    assert.deepEqual(types({...owner, sensitive: true, showcase: show}), ["ask", "training"]);
    assert.deepEqual(types({...owner, showcase: {...show, capped: true}}), ["ask"]);
    assert.equal(types({...owner, greeting: true, showcase: show}).includes("lesson"), false);
    assert.deepEqual(types({...owner, safety: true, showcase: show}), []);
});

test("SHOWCASE: a let-pass lesson, domain or chart is not made again in the conversation; a lesson once explained neither", () => {
    const now = new Date("2026-12-19T12:00:00Z");
    const at = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
    assert.equal(shortMemoryMuted([{type: "domain", event: "shown", created_at: at(1)}], "domain", now), true);
    assert.equal(shortMemoryMuted([{type: "domain", event: "shown", created_at: at(30)}], "domain", now), false);
    assert.equal(shortMemoryMuted([{type: "domain", event: "tapped", created_at: at(1)}], "domain", now), false);
    assert.equal(shortMemoryMuted([{type: "lesson", event: "tapped", created_at: at(1)}], "lesson", now), true);
    // Let pass yesterday: offered again today (not muted for 14 days like a Warmup).
    assert.deepEqual(offersLetPass([{type: "chart", event: "shown", created_at: at(40)}], now), []);
    assert.deepEqual(offersLetPass([{type: "chart", event: "shown", created_at: at(2)}], now), ["chart"]);
    // Three feature offers in the last day: capped.
    const three = [1, 2, 3].map((h) => ({type: "lesson", event: "shown", created_at: at(h)}));
    assert.equal(showcaseCapped(three, now), true);
    assert.equal(showcaseCapped([...three.slice(0, 2), {type: "ask", event: "shown", created_at: at(1)}], now), false);
});

// CHAT-TUNE (owner 2026-12-19, after his Great Egret chat): the one offer may be a real order from the animal's own act list.
const orders = [
    {act: "wade_spear", words: "wade and spear fish"},
    {act: "stay", words: "stay put"},
    {act: "go_to:cover", words: "go into cover"}
];

test("CHAT-TUNE: a real order is offered from its own act list, for the owner's own animal, with the acts it may name", () => {
    const option = buildNextOptions({...owner, showcase: {...show, orders}}).find((o) => o.type === "order")!;
    assert.ok(option);
    assert.deepEqual(option.acts, ["wade_spear", "stay", "go_to:cover"]);
    assert.ok(option.about.includes('"act":"wade_spear"') && option.about.includes("go into cover"));
    assert.equal(types({...owner, audience: "visitor", showcase: {...show, orders}}).includes("order"), false);
    assert.equal(types({...owner, showcase: {...show, orders: []}}).includes("order"), false);
    assert.equal(types({...owner, showcase: show}).includes("order"), false);
    assert.equal(types({...owner, sensitive: true, showcase: {...show, orders}}).includes("order"), false);
    assert.equal(types({...owner, greeting: true, showcase: {...show, orders}}).includes("order"), false);
    assert.equal(types({...owner, showcase: {...show, capped: true, orders}}).includes("order"), false);
    assert.equal(types({...owner, letPass: ["order"], showcase: {...show, orders}}).includes("order"), false);
    assert.equal(nextOptionsLines([option])[0].includes('"acts"'), false);
});

test("CHAT-TUNE: the order chip names an act from the list; an act it was never given, or none, is no chip", () => {
    const options = buildNextOptions({...owner, showcase: {...show, orders}});
    const taken = extractNextLine("Not yet. I am hiding.\nNEXT: order | go_to:cover | Hide in the reeds", options);
    assert.deepEqual(taken.next, {type: "order", label: "Hide in the reeds", act: "go_to:cover"});
    assert.equal(taken.raw, "Not yet. I am hiding.");
    assert.deepEqual(extractNextLine("Hi.\nNEXT: order | wade_spear | Go fishing", options).next, {type: "order", label: "Go fishing", act: "wade_spear"});
    for (const line of ["NEXT: order | hunt | Go hunting", "NEXT: order | Go fishing", "NEXT: order | stay |", "NEXT: order"]) {
        const result = extractNextLine(`Hi.\n${line}`, options);
        assert.equal(result.next, null, line);
        assert.equal(result.raw, "Hi.", line);
    }
    assert.equal(extractNextLine("Hi.\nNEXT: order | stay | Wait", buildNextOptions({...owner, showcase: show})).next, null);
});

test("CHAT-TUNE: an order let pass is muted in the conversation like the other feature offers; a tapped one is not", () => {
    const now = new Date("2026-12-19T12:00:00Z");
    const at = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
    assert.deepEqual(offersLetPass([{type: "order", event: "shown", created_at: at(2)}], now), ["order"]);
    assert.deepEqual(offersLetPass([{type: "order", event: "shown", created_at: at(40)}], now), []);
    assert.deepEqual(offersLetPass([{type: "order", event: "tapped", created_at: at(1)}, {type: "order", event: "shown", created_at: at(2)}], now), []);
    const three = [1, 2, 3].map((h) => ({type: "order", event: "shown", created_at: at(h)}));
    assert.equal(showcaseCapped(three, now), true);
});

test("CHAT-TUNE: the rule and the hidden line teach the order chip", () => {
    assert.ok(NEXT_RULES.join("\n").includes("a real order in next_options fits"));
    assert.ok(buildAskStreamingSystemPrompt({scope: "species", animalName: "African Lion", mode: "auto", next: true}).includes("NEXT: order | <the act id you picked>"));
});

test("what the reply's own card does is not offered again under it, and nothing else is held back", () => {
    const card = (kind: string) => `Ready?\n\n\`\`\`animaldex-card\n{"kind":"${kind}","title":"T","body":"B","cta":"Open"}\n\`\`\``;
    const held = (answer: string, ownTrial = false) => NEXT_TYPES.filter((type) => offerOnCard(type, {answer, ownTrial}));
    assert.deepEqual(held(card("training")), ["training"]);
    assert.deepEqual(held(card("trial")), ["trial"]);
    assert.deepEqual(held("Wash them tonight.", true), ["trial"], "a Trial of their own, set in this reply");
    assert.deepEqual(held(card("debate")), []);
    assert.deepEqual(held("Want to try my Warmup?"), []);
});
