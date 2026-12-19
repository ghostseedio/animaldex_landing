import assert from "node:assert/strict";
import test from "node:test";

// A bare @mention's choices and their measured distance (SHOWCASE 2026-12-19; ported from the apps' ark-orders/mention-choices.test.ts and the
// measure's part of reach.test.ts, on the web's real atlas copy), and the wire type the chat draws (`done.mention_choices`).
import {parseMentionRead, reachEnds, type MentionRead, type MentionTarget} from "@/lib/ask-animaldex/ark-orders/mentions";
import {isBareMention, mentionChoiceLines, mentionChoices, mentionRelation, roundMetres} from "@/lib/ask-animaldex/ark-orders/mention-choices";
import {mentionHints} from "@/lib/ask-animaldex/ark-orders/mention-hints";
import {levelReachFactor} from "@/lib/ask-animaldex/ark-orders/order-reach";
import {measureReach, reachConfig, type MentionReach} from "@/lib/ask-animaldex/ark-orders/reach";
import {ATLAS_V3_PIN, reachAtlas, reachAtlasWithin, resetReachAtlas} from "@/lib/ask-animaldex/ark-orders/reach-atlas";
import {bareMentionChoices} from "@/lib/ask-animaldex/ark-mention-bare";
import {
    decodeMentionChoices,
    mentionChoiceSendText,
    mentionChoicesMention,
    mentionChoicesReachLine,
    mentionChoicesWire
} from "@/lib/ark-mention-choices";

test("a bare mention is only tags (structural, any language)", () => {
    assert.ok(isBareMention("@GreatEgret", ["@GreatEgret"]));
    assert.ok(isBareMention("  @greategret ?! ", ["@GreatEgret"]));
    assert.ok(isBareMention("@Duck_4f2a @Rex", ["@Duck_4f2a", "@Rex"]));
    assert.ok(!isBareMention("chase @GreatEgret", ["@GreatEgret"]));
    assert.ok(!isBareMention("@GreatEgret 好吗", ["@GreatEgret"]));
    assert.ok(!isBareMention("hello", []));
});

test("metres are rounded the way people say them", () => {
    assert.equal(roundMetres(123), 120);
    assert.equal(roundMetres(3), 10);
    assert.equal(roundMetres(1460), 1500);
    assert.equal(roundMetres(-1), 0);
});

// A real predator/prey pair from the will data.
const pair = () => ({prey: "plains-zebra", predator: "african-lion"});

type Target = MentionTarget;
const target = (slug: string, state: Target["state"] = "here"): Target => ({
    token: "@Hunter", captureId: "11111111-1111-4111-8111-111111111111", state, own: false, name: "Hunter", kindName: "Hunter",
    speciesProfileId: null, slug, animalId: state === "here" ? "22222222-2222-4222-8222-222222222222" : null, sameZone: true
});
const read = (actorSlug: string, t: Target): MentionRead => ({
    actor: {animalId: "33333333-3333-4333-8333-333333333333", island: "wild", zone: null, slug: actorSlug, speciesProfileId: null, kindId: null, slot: null, rank: null},
    targets: [t]
});
const reach = (ok: boolean): MentionReach => ({ok, distance_m: 123, walk_m: 100, reach_m: 300, walk_s: 95, words: "a_walk_away", zone: null, place: null});

test("prey mentioning its predator: tell first, then hide/warn/watch; never an attack", () => {
    const {prey, predator} = pair();
    assert.equal(mentionRelation(prey, predator), "eats_me");
    const c = mentionChoices({read: read(prey, target(predator)), target: target(predator), befriend: true, reach: reach(true)});
    assert.deepEqual(c.choices[0], {kind: "tell"});
    const acts = c.choices.flatMap((x) => (x.kind === "order" ? [x.act] : []));
    assert.ok(acts.includes("flee"));
    assert.ok(!acts.includes("hunt") && !acts.includes("chase"));
    assert.deepEqual(c.reach, {distance_m: 120, walk_s: 95, ok: true});
    assert.ok(c.choices.some((x) => x.kind === "order" && x.text.includes("@Hunter")));
    const lines = mentionChoiceLines({target: target(predator), relation: "eats_me", choices: c}).join("\n");
    assert.ok(lines.includes('"about_metres":120') && lines.includes('"about_minutes_to_get_there":2'));
});

test("a predator too far: the acts that need reaching it are hidden; tell stays", () => {
    const {prey, predator} = pair();
    const c = mentionChoices({read: read(predator, target(prey)), target: target(prey), befriend: false, reach: reach(false)});
    assert.deepEqual(c.choices[0], {kind: "tell"});
    const acts = c.choices.flatMap((x) => (x.kind === "order" ? [x.act] : []));
    assert.ok(!acts.includes("chase") && !acts.includes("hunt") && !acts.includes("follow"));
    assert.equal(c.reach?.ok, false);
});

test("not on the Ark: only tell, no distance", () => {
    const {prey, predator} = pair();
    const t = target(predator, "not_aboard");
    const c = mentionChoices({read: read(prey, t), target: t, befriend: true, reach: null});
    assert.deepEqual(c.choices, [{kind: "tell"}]);
    assert.equal(c.reach, undefined);
});

test("a pair of kinds that could never meet gets no hints, a reason instead", () => {
    assert.equal(mentionHints("african-lion", "no-such-kind", {befriend: true}).why, "unknown_kind");
    const h = mentionHints("plains-zebra", "african-lion", {befriend: true});
    assert.equal(h.why, null);
    assert.ok(h.acts.includes("flee"));
});

test("reachConfig: on only with orders, order_targets and order_reach all true; the layout read", () => {
    const rows = (o: Record<string, unknown>) => Object.entries(o).map(([key, value]) => ({key, value}));
    assert.deepEqual(reachConfig(rows({orders: true, order_targets: true, order_reach: true, world_layout: "v3"})), {on: true, layout: "v3", levelPerks: false});
    assert.equal(reachConfig(rows({orders: true, order_targets: true, order_reach: false, world_layout: "v3"})).on, false);
    assert.equal(reachConfig(null).on, false);
    assert.equal(levelReachFactor(1), 1);
    assert.equal(levelReachFactor(100), 1.5);
});

test("the mention read keeps where each home is, and the ends of the measure come from it", () => {
    const actor = "11111111-2222-4333-8444-555555555555";
    const duck = "0b6c3f1e-2d4a-4e7b-9a1c-5d6e7f8a9b0c";
    const card = "aaaaaaaa-0000-4000-8000-000000000001";
    const raw = {
        ok: true,
        actor: {animal_id: actor, island: "wild", zone: "woodland", slug: "red-fox", species_profile_id: actor, slot: 0, slot_rank: 0},
        targets: [{capture_id: card, state: "here", own: false, name: "Quackers", kind_name: "Mallard", slug: "mallard", animal_id: duck, zone: "river_lake", same_zone: false, slot: 3, slot_rank: 0}]
    };
    const decoded = parseMentionRead(raw, [{token: "@Quackers", captureId: card}])!;
    assert.deepEqual([decoded.actor.slot, decoded.targets[0].slot, decoded.targets[0].zone], [0, 3, "river_lake"]);
    const ends = reachEnds(decoded, decoded.targets[0])!;
    assert.equal(ends.to.zone, "river_lake");
    assert.equal(ends.from.slug, "red-fox");
    // Not `here`, not measured; a read that is not ok is no read.
    assert.equal(reachEnds(decoded, {...decoded.targets[0], state: "gone"}), null);
    assert.equal(parseMentionRead({ok: false}, [{token: "@Quackers", captureId: card}]), null);
});

test("reachAtlas: only the v3 world; the real copy loads, is the pinned one, and measures a fox's reach to a duck", async () => {
    resetReachAtlas();
    assert.equal(await reachAtlas("v2"), null);
    const atlas = await reachAtlas("v3");
    assert.ok(atlas, `the atlas copy for ${ATLAS_V3_PIN.file} loads from public/ark/engine`);
    const isl = atlas!.islands.wild;
    const zoneOf = (slug: string) => atlas!.zones[isl.species[slug][1]];
    const fox = {island: "wild", zone: zoneOf("red-fox"), slug: "red-fox", speciesProfileId: null, kindId: null, slot: 0, rank: 0};
    const duck = {island: "wild", zone: zoneOf("mallard"), slug: "mallard", speciesProfileId: null, kindId: null, slot: 0, rank: 0};
    const m = measureReach(atlas!, fox, duck)!;
    assert.ok(m.distance_m > 50 && m.reach_m > 0 && m.walk_m <= m.distance_m, JSON.stringify(m));
    assert.equal(m.ok, m.walk_m <= m.reach_m);
    assert.equal(measureReach(atlas!, fox, {...duck, slot: null}), null, "no slot: nothing measured");
    assert.equal(measureReach(atlas!, fox, {...duck, island: "town"}), null, "another island: nothing measured");
    // A card's level lengthens the walk it may make.
    const lv = measureReach(atlas!, fox, duck, 100)!;
    assert.ok(lv.reach_m > m.reach_m);
    // A slow read is never waited on past its bound.
    resetReachAtlas();
    assert.equal(await reachAtlasWithin("v2", 20), null);
    resetReachAtlas();
});

test("done.mention_choices as the chat keeps it: its choices, its distance line, what a tap sends", () => {
    const wire = {
        token: "@GreatEgret",
        capture_id: "11111111-1111-4111-8111-111111111111",
        name: "Great Egret",
        reach: {distance_m: 120, walk_s: 95, ok: true},
        choices: [
            {kind: "tell"},
            {kind: "order", act: "befriend", order_act: "befriend", text: "make friends with @GreatEgret"},
            {kind: "teleport", act: "x"},
            {kind: "order", act: "follow", order_act: "follow", text: ""}
        ]
    };
    const choices = decodeMentionChoices(wire)!;
    assert.deepEqual(choices.choices.map((c) => c.kind), ["tell", "order"], "an unknown kind and an order with no words are skipped");
    assert.deepEqual(choices.reach, {distanceM: 120, walkS: 95, ok: true});
    const words = {tooFar: "≈{m} m · too far to reach now", walk: "≈{m} m · ~{minutes} min", near: "≈{m} m"};
    assert.equal(mentionChoicesReachLine(choices, words), "≈120 m · ~2 min");
    assert.equal(mentionChoicesReachLine({reach: {distanceM: 300, walkS: 200, ok: false}}, words), "≈300 m · too far to reach now");
    assert.equal(mentionChoicesReachLine({reach: {distanceM: 40, walkS: null, ok: true}}, words), "≈40 m");
    assert.equal(mentionChoicesReachLine({reach: null}, words), null);
    assert.equal(mentionChoiceSendText({kind: "tell"}, choices, "Tell me about {token}"), "Tell me about @GreatEgret");
    assert.equal(mentionChoiceSendText(choices.choices[1], choices, "Tell me about {token}"), "make friends with @GreatEgret");
    assert.deepEqual(mentionChoicesWire(choices), {token: "@GreatEgret", capture_id: "11111111-1111-4111-8111-111111111111", ark_animal_id: null, species_profile_id: null, owner: "other"});
    assert.equal(mentionChoicesMention(choices).owner, "other");
    // Not drawable: no choices, a bad card id, no token.
    assert.equal(decodeMentionChoices({...wire, choices: []}), null);
    assert.equal(decodeMentionChoices({...wire, capture_id: "nope"}), null);
    assert.equal(decodeMentionChoices({...wire, token: "GreatEgret"}), null);
    assert.equal(decodeMentionChoices(null), null);
    // The server's own object round-trips through the decoder.
    const serverSide = mentionChoices({read: read("plains-zebra", target("african-lion")), target: target("african-lion"), befriend: true, reach: reach(true)});
    const back = decodeMentionChoices(JSON.parse(JSON.stringify(serverSide)))!;
    assert.equal(back.choices[0].kind, "tell");
    assert.equal(back.reach?.distanceM, 120);
    assert.equal(back.token, "@Hunter");
});

test("the web's bare-mention wiring: only a bare tag on the animal's own read, with the person's words and, when measured, the distance", async () => {
    const {prey, predator} = pair();
    const mentionRead = read(prey, target(predator));
    const rpcCalls: Array<[string, Record<string, unknown>]> = [];
    const admin = {
        rpc: (fn: string, args: Record<string, unknown>) => {
            rpcCalls.push([fn, args]);
            // The person's words for one act (server_texts); every other act stays English.
            return Promise.resolve({data: {texts: {"mention.hint.flee": "kabur dari {1}"}}, error: null});
        }
    };
    const base = {
        read: mentionRead,
        question: "@Hunter",
        drawsShowcase: true,
        eligible: true,
        actorAnimalId: mentionRead.actor.animalId,
        orderMade: false,
        befriend: true,
        userId: "user-1",
        admin,
        atlas: null,
        level: null
    };
    const bare = (await bareMentionChoices(base))!;
    assert.equal(bare.choices.reach, undefined, "no atlas: no distance, and nothing is hidden for reach");
    assert.deepEqual(bare.choices.choices[0], {kind: "tell"});
    const flee = bare.choices.choices.find((c) => c.kind === "order" && c.act === "flee");
    assert.ok(flee && flee.kind === "order" && flee.text === "kabur dari @Hunter", "the person's own words, with the tag");
    assert.equal(rpcCalls[0][0], "server_texts");
    assert.ok(bare.lines.join("\n").startsWith("ark_mention_only"));
    // Not a bare mention, not eligible, an order made, another animal's read, or a build without showcase: nothing.
    assert.equal(await bareMentionChoices({...base, question: "chase @Hunter"}), null);
    assert.equal(await bareMentionChoices({...base, eligible: false}), null);
    assert.equal(await bareMentionChoices({...base, orderMade: true}), null);
    assert.equal(await bareMentionChoices({...base, drawsShowcase: false}), null);
    assert.equal(await bareMentionChoices({...base, actorAnimalId: "someone-else"}), null);
    assert.equal(await bareMentionChoices({...base, read: null}), null);
    // A tag that is not on the Ark: only "Tell me about it", and no read of the words.
    rpcCalls.length = 0;
    const gone = (await bareMentionChoices({...base, read: read(prey, target(predator, "gone"))}))!;
    assert.deepEqual(gone.choices.choices, [{kind: "tell"}]);
    assert.equal(rpcCalls.length, 0);
});
