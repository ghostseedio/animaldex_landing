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
    nextOptionsLines,
    offersLetPass,
    type NextOptionsInput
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
    arkAlive: true,
    letPass: []
};

const types = (input: NextOptionsInput) => buildNextOptions(input).map((option) => option.type);

test("the options are data from the person's state, not a route", () => {
    // A curious owner: a question, its Ark life, its Warmup; no Trial without openness.
    assert.deepEqual(types(owner), ["ask", "ark", "training"]);
    // Working on something real and open to it: its Trials too.
    assert.deepEqual(types({...owner, openToAction: true}), ["ask", "ark", "training", "trial"]);
    // Warmup passed, the animal gone from the Ark: neither.
    assert.deepEqual(types({...owner, warmup: {available: true, passed: true}, arkAlive: false}), ["ask"]);
    // A species they hold no card of: catch one.
    assert.deepEqual(types({...owner, audience: "public", holdsSpecies: false}), ["ask", "catch"]);
    // Someone else's animal: just a question.
    assert.deepEqual(types({...owner, audience: "visitor", openToAction: true}), ["ask"]);
    // Steps off in settings: no Training or Trials.
    assert.deepEqual(types({...owner, offersSteps: false, openToAction: true}), ["ask", "ark"]);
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
    assert.deepEqual(passed, ["training"]);
    assert.deepEqual(types({...owner, letPass: passed}), ["ask", "ark"]);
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
        const input = {userId: "u", speciesProfileId: "s", captureId: null, type: "ark" as const, surface: "web" as const};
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
