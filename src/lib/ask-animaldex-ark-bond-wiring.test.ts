/**
 * Animal Bond on the web chat's Ark wiring (`ark-chat.ts`): the Bond switches and the diary go through the same reads
 * as the edge's generate-applied-insight. Switches off (or unreadable), the lines are exactly what they were.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {arkChatPromptLines, startArkChatReads, type ArkChatAdmin, type ArkChatRead} from "./ask-animaldex/ark-chat";
import {resetArkKinFlagCache} from "./ask-animaldex/ark-kin-activity";
import {resetArkSelfFlagCache} from "./ask-animaldex/ark-chat-self";
import {resetBondFlagCache} from "./ask-animaldex/ark-bond";
import {identitySelfFactsRaw} from "./ask-animaldex/__fixtures__/ark-bond-identity";

const NOW = new Date("2026-12-13T12:00:00Z");
const USER = "11111111-1111-4111-8111-111111111111";
const CAPTURE = "cccccccc-0000-4000-8000-000000000001";

function fakeAdmin(answers: Record<string, unknown>) {
    const calls: string[] = [];
    const admin: ArkChatAdmin = {
        rpc: (fn) => {
            calls.push(fn);
            if (fn in answers) return Promise.resolve({data: answers[fn], error: null});
            return Promise.resolve({data: null, error: {message: `Could not find the function public.${fn}`}});
        }
    };
    return {admin, calls};
}

const DIARY = [{at: "2026-12-13T09:00:00Z", role: "other", kind: "courting", outcome: "declined", reason: "owner_wish", other_kind: "Gray Wolf", other_sex: "male", source: "recorded"}];

async function linesFor(answers: Record<string, unknown>, read: ArkChatRead) {
    resetArkKinFlagCache();
    resetArkSelfFlagCache();
    resetBondFlagCache();
    const {admin, calls} = fakeAdmin({voyage_chat_mention_enabled: true, voyage_chat_self_facts_v1: identitySelfFactsRaw(), ...answers});
    const t = {userId: USER, speciesProfileId: "k", captureId: CAPTURE, greeting: false, call: false};
    const reads = startArkChatReads(admin, t, Promise.resolve(read));
    const result = await arkChatPromptLines(admin, reads, {...t, speaks: false, focusSensitive: false, read, now: NOW});
    resetBondFlagCache();
    return {lines: result.lines, calls};
}

test("bond off or unreadable: main's ark_my_history and no diary read", async () => {
    for (const flags of [{}, {app_feature_flags_v1: {bond_diary: false}}]) {
        const {lines, calls} = await linesFor({...flags, voyage_animal_diary_v1: DIARY}, {ark: true, safety: false});
        assert.ok(lines.some((line) => line.startsWith("ark_my_history — ")));
        assert.equal(calls.includes("voyage_animal_diary_v1"), false);
        assert.equal(calls.includes("voyage_chat_self_facts_v2"), false);
    }
});

test("bond_diary on: an asked turn reads the diary and tells it in place of ark_my_history", async () => {
    const {lines, calls} = await linesFor({app_feature_flags_v1: {bond_diary: true}, voyage_animal_diary_v1: DIARY}, {ark: true, safety: false});
    assert.ok(calls.includes("voyage_animal_diary_v1"));
    const text = lines.join("\n");
    assert.ok(text.includes("ark_my_diary — "));
    assert.ok(text.includes("i_said_not_now_like_you_asked"));
    assert.equal(text.includes("ark_my_history — "), false);
});

test("bond_diary on: the diary is told only when they asked about the Ark; a failed read keeps the history", async () => {
    // (FABLE-AWARENESS: the diary is still READ on every turn, by `ark_my_recent`, for what happened to it lately; the whole diary
    // line is given only on an asked turn.)
    const notAsked = await linesFor({app_feature_flags_v1: {bond_diary: true}, voyage_animal_diary_v1: DIARY}, {safety: false});
    assert.equal(notAsked.lines.some((line) => line.startsWith("ark_my_diary — ")), false);
    assert.equal(notAsked.calls.filter((fn) => fn === "voyage_animal_diary_v1").length, 1, "the recent read's, once");
    assert.ok(notAsked.lines.some((line) => line.startsWith("ark_my_recent — ") && line.includes("was_courted")), "what happened lately is in every turn");
    const failed = await linesFor({app_feature_flags_v1: {bond_diary: true}}, {ark: true, safety: false});
    assert.ok(failed.lines.some((line) => line.startsWith("ark_my_history — ")));
});

test("bond_needs_v2 on: reads v2 and voices the social need", async () => {
    const {lines, calls} = await linesFor({
        app_feature_flags_v1: {bond_needs_v2: true},
        voyage_chat_self_facts_v2: {...identitySelfFactsRaw(), needs2: {social: "alone_of_kind", energy: "fresh"}}
    }, {safety: false});
    assert.ok(calls.includes("voyage_chat_self_facts_v2"));
    assert.ok(lines.join("\n").includes('"social":"alone_of_kind"'));
});

// Step 3: the intents offered on the web turn (the same gates as the edge's).
async function intentsFor(flags: Record<string, unknown>, engineRows: unknown[] | null, read: ArkChatRead, selfRaw: Record<string, unknown> = identitySelfFactsRaw(), opts: {visuals?: unknown} = {}) {
    const visuals = "visuals" in opts ? opts.visuals : ["rich", "intent"];
    const {resetBondEngineCache} = await import("./ask-animaldex/ark-bond-intent");
    resetArkKinFlagCache();
    resetArkSelfFlagCache();
    resetBondFlagCache();
    resetBondEngineCache();
    const base = fakeAdmin({voyage_chat_mention_enabled: true, voyage_chat_self_facts_v1: selfRaw, app_feature_flags_v1: flags});
    const admin = engineRows
        ? {...base.admin, from: () => ({select: () => ({in: () => Promise.resolve({data: engineRows, error: null})})})}
        : base.admin;
    const t = {userId: USER, speciesProfileId: "k", captureId: CAPTURE, greeting: false, call: false};
    const reads = startArkChatReads(admin, t, Promise.resolve(read));
    const result = await arkChatPromptLines(admin, reads, {...t, speaks: false, focusSensitive: false, read, now: NOW, visuals});
    resetBondFlagCache();
    resetBondEngineCache();
    return result;
}

test("intents: off (or no engine switch) offers none and adds no line", async () => {
    for (const [flags, engine] of [[{}, [{key: "bond_self_intents", value: true}]], [{bond_chat_intents: true}, null], [{bond_chat_intents: true}, []]] as const) {
        const result = await intentsFor(flags, engine as unknown[] | null, {safety: false});
        assert.deepEqual(result.intents, []);
        assert.equal(result.lines.some((line) => line.startsWith("ark_wishes — ")), false);
    }
});

test("intents: on with the engine switch, the eligible ones go in the user turn; never on a safety turn", async () => {
    const engine = [{key: "bond_intents", value: true}, {key: "bond_self_intents", value: true}];
    const on = await intentsFor({bond_chat_intents: true}, engine, {safety: false});
    assert.deepEqual(on.intents, ["rest", "hide", "go_to_water"]);
    assert.ok(on.lines.some((line) => line.startsWith("ark_wishes — ")));
    // Without voyage_config bond_intents the put RPC refuses every intent, so none is offered.
    const noMaster = await intentsFor({bond_chat_intents: true}, [{key: "bond_self_intents", value: true}], {safety: false});
    assert.deepEqual(noMaster.intents, []);
    const safety = await intentsFor({bond_chat_intents: true}, engine, {safety: true});
    assert.deepEqual(safety.intents, []);
});

// 12-15: whatever they ask the animal to DO on the Ark, it is told to be honest (ark_no_acting), also to a client that draws no chip.
test("acting: the honesty line goes with bond_chat_intents, in the user turn, whether or not a wish is offered", async () => {
    const engine = [{key: "bond_intents", value: true}, {key: "bond_self_intents", value: true}];
    const flags = {bond_chat_intents: true};
    // A build that draws the chip: the wishes AND the honesty line, which points at the wishes.
    const drawn = await intentsFor(flags, engine, {safety: false});
    const wishes = drawn.lines.filter((line) => line.startsWith("ark_wishes — "));
    const acting = drawn.lines.filter((line) => line.startsWith("ark_no_acting — "));
    assert.equal(wishes.length, 1);
    assert.equal(acting.length, 1);
    assert.ok(acting[0].includes("ark_wishes"), "it offers the nearest listed wish");
    assert.ok(drawn.lines.indexOf(acting[0]) > drawn.lines.indexOf(wishes[0]), "after the wishes it refers to");
    // A build that does not (older apps, a client that says no "intent"): nothing is offered, and nothing is promised either.
    for (const visuals of [["rich"], [], undefined]) {
        const plain = await intentsFor(flags, engine, {safety: false}, identitySelfFactsRaw(), {visuals});
        assert.deepEqual(plain.intents, []);
        assert.equal(plain.lines.some((line) => line.startsWith("ark_wishes — ")), false);
        const [line] = plain.lines.filter((entry) => entry.startsWith("ark_no_acting — "));
        assert.ok(line, JSON.stringify(visuals));
        assert.ok(line.includes("offer nothing of that kind and promise nothing"));
    }
    // A build that draws it but nothing is eligible (the engine says no): same honest line, no wish.
    const nothing = await intentsFor(flags, [{key: "bond_intents", value: true}], {safety: false});
    assert.deepEqual(nothing.intents, []);
    assert.equal(nothing.lines.filter((line) => line.startsWith("ark_no_acting — ")).length, 1);
});

test("acting: none with every Bond switch off, on a hello or on a safety turn (the prompt is then what it was)", async () => {
    const engine = [{key: "bond_intents", value: true}, {key: "bond_self_intents", value: true}];
    for (const flags of [{}, {bond_diary: true}, {bond_chat_intents: false}]) {
        const off = await intentsFor(flags, engine, {safety: false});
        assert.equal(off.lines.some((line) => line.startsWith("ark_no_acting — ")), false, JSON.stringify(flags));
    }
    const safety = await intentsFor({bond_chat_intents: true}, engine, {safety: true});
    assert.equal(safety.lines.some((line) => line.startsWith("ark_no_acting — ")), false);
});

async function toneFor(flags: Record<string, boolean>, tone: unknown, read: ArkChatRead) {
    resetArkKinFlagCache();
    resetArkSelfFlagCache();
    resetBondFlagCache();
    const base = fakeAdmin({voyage_chat_mention_enabled: true, voyage_chat_self_facts_v1: identitySelfFactsRaw(), app_feature_flags_v1: flags});
    const tables: string[] = [];
    const row = {maybeSingle: () => Promise.resolve({data: tone === undefined ? null : {tone}, error: null})};
    const admin = {
        ...base.admin,
        from: (table: string) => {
            tables.push(table);
            return {select: () => ({eq: () => ({eq: () => row}), in: () => Promise.resolve({data: [], error: null})})};
        }
    };
    const t = {userId: USER, speciesProfileId: "k", captureId: CAPTURE, greeting: false, call: false};
    const reads = startArkChatReads(admin, t, Promise.resolve(read));
    const result = await arkChatPromptLines(admin, reads, {...t, speaks: false, focusSensitive: false, read, now: NOW});
    resetBondFlagCache();
    return {...result, tables};
}

test("profile: off reads no tone and adds no line; on adds one tone line, never on a safety turn", async () => {
    const off = await toneFor({}, {playful: 0.2}, {safety: false});
    assert.equal(off.tables.includes("animal_bond_profiles"), false);
    assert.equal(off.lines.some((line) => line.startsWith("bond_tone — ")), false);
    assert.equal(off.bondProfile, false);
    const on = await toneFor({bond_profile: true}, {playful: 0.2}, {safety: false});
    assert.ok(on.tables.includes("animal_bond_profiles"));
    assert.equal(on.lines.filter((line) => line.startsWith("bond_tone — ")).length, 1);
    assert.equal(on.bondProfile, true);
    const safety = await toneFor({bond_profile: true}, {playful: 0.2}, {safety: true});
    assert.equal(safety.lines.some((line) => line.startsWith("bond_tone — ")), false);
    const none = await toneFor({bond_profile: true}, undefined, {safety: false});
    assert.equal(none.lines.some((line) => line.startsWith("bond_tone — ")), false);
});

test("intents: only a build that says \"intent\" in supported_visuals is offered a wish (an older app has no button)", async () => {
    const engine = [{key: "bond_intents", value: true}, {key: "bond_self_intents", value: true}];
    const draws = await intentsFor({bond_chat_intents: true}, engine, {safety: false}, identitySelfFactsRaw(), {visuals: ["rich", "intent"]});
    assert.deepEqual(draws.intents, ["rest", "hide", "go_to_water"]);
    assert.ok(draws.lines.some((line) => line.startsWith("ark_wishes — ")));
    for (const visuals of [undefined, null, [], ["rich", "next", "snap"], ["Intent"], "intent", {intent: true}]) {
        const old = await intentsFor({bond_chat_intents: true}, engine, {safety: false}, identitySelfFactsRaw(), {visuals});
        assert.deepEqual(old.intents, [], JSON.stringify(visuals));
        // No wish line at all, so the animal never mentions a button.
        assert.equal(old.lines.some((line) => line.startsWith("ark_wishes — ") || /button/i.test(line)), false, JSON.stringify(visuals));
    }
});
