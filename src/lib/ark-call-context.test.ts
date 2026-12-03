import assert from "node:assert/strict";
import test from "node:test";
import {callRepertoire, hasCallRow} from "@/ark-scene/call-repertoire";
import {intelProfile} from "@/ark-scene/intelligence-profile";
import {CALL_GAP_S, contextCall, decodeRepertoire, encodeRepertoire, repertoireFromText, type ArkCallMemory, type ArkCallSituation} from "@/lib/ark-call-context";

const profile = {plan: "quadruped", social: "solitary", alarm: false, sentinel: false, threat: false};

test("call repertoire: each type from what the species' own phrase says it is for", () => {
    const one = (phrase: string, extra: Partial<typeof profile> = {}) => repertoireFromText([{field: "facts", phrase}], {...profile, ...extra}).rep;
    assert.ok(one("Meerkats use different alarm calls for different kinds of threats").alarm);
    assert.ok(!one("Meerkats use different alarm calls for different kinds of threats").warning, "'threats' in an alarm phrase is no growl");
    assert.ok(one("Piercing whistle given in alarm").alarm);
    assert.ok(one("Startled at close range, a roe deer barks sharply").alarm);
    const lion = one("A lion's roar signals presence and territorial claims");
    assert.ok(lion.territorial && lion.long, "a roar: territorial, a long call");
    const wolf = one("Howls serve to keep pack members in touch and to warn neighbouring packs away", {social: "pack"});
    assert.ok(wolf.territorial && wolf.contact && wolf.long);
    assert.ok(one("Red deer stags roar during the autumn rut to compete for mates").courtship);
    assert.ok(one("Threatened, it hisses loudly and strikes").warning);
    // A bird's song named with no purpose: territory and mates (Catchpole & Slater 2008).
    const song = one("Loud, ringing two-note song", {plan: "flying_bird"});
    assert.ok(song.territorial && song.courtship && !song.alarm);
    // Not voices: a name, a fish.
    assert.equal(encodeRepertoire(one("The trumpetfish hangs head down among sea whips")), "");
    assert.equal(encodeRepertoire(one("It digs a burrow at night")), "", "no vocal phrase, no flags: no calls");
    assert.equal(encodeRepertoire(one("Adults take nectar from primrose, bugle, lungwort and other early flowers")), "", "bugle the plant");
    assert.ok(!one("Only the female gives the familiar loud quack; the drake's call is a quieter note").courtship, "a female named is no courtship");
    assert.ok(one("A bull bugles loudly in the autumn rut").courtship && one("Bulls bugling in the rut").long);
    assert.ok(one("Males call to attract females after rain").courtship);
    // A cricket's or a frog's song with no purpose given: its advertisement call, to mates (Alexander 1962; Gerhardt & Huber 2002).
    assert.ok(one("Sings by day and into the evening in warm weather", {plan: "insect"}).courtship);
    assert.ok(!one("Sings by day and into the evening in warm weather", {plan: "insect"}).territorial);
    // Flags: the stored intelligence's alarm and sentinel, a threat display, a group with a voice.
    assert.ok(one("It digs a burrow at night", {sentinel: true}).alarm);
    assert.ok(one("It digs a burrow at night", {threat: true}).warning);
    assert.ok(!one("It digs a burrow at night", {social: "herd"}).contact, "a group with no voice named: no contact calls");
    assert.ok(one("They call often while feeding", {social: "flock"}).contact);
});

test("call repertoire: rows round-trip and the generated table covers the kinds the brief names", () => {
    for (const row of ["a", "wtcL", "atmcL", "tm", ""]) assert.equal(encodeRepertoire(decodeRepertoire(row)), row);
    assert.ok(callRepertoire("meerkat").alarm, "meerkat alarms");
    assert.ok(callRepertoire("vervet-monkey").alarm, "vervet alarms");
    assert.ok(callRepertoire("roe-deer").alarm, "deer barks");
    assert.ok(callRepertoire("alpine-marmot").alarm, "marmot whistles");
    assert.ok(callRepertoire("african-lion").territorial && callRepertoire("african-lion").long, "lion roars");
    assert.ok(callRepertoire("eurasian-wolf").territorial && callRepertoire("eurasian-wolf").contact, "wolf howls");
    assert.ok(callRepertoire("lar-gibbon").territorial, "gibbon duets");
    assert.ok(callRepertoire("european-robin").territorial, "robin song");
    assert.ok(callRepertoire("red-deer").courtship, "red deer roar in the rut");
    assert.ok(callRepertoire("domestic-dog").warning, "a dog's bark");
    // A kind with no row: only its stored flags.
    assert.ok(!hasCallRow("not-a-species"));
    assert.ok(callRepertoire("not-a-species", {...intelProfile("meerkat")}).alarm);
});

const base = (extra: Partial<ArkCallSituation> = {}): ArkCallSituation => ({now: 1000, length: 1, hearing: 40, adult: true, sex: "male", ...extra});

test("context calls: a display is voiced, a rival hears the place is held, a mate in season is called to", () => {
    const rep = decodeRepertoire("wtmc");
    assert.equal(contextCall("a", rep, base(), {}), null, "nothing around: no call");
    assert.equal(contextCall("a", rep, base({displaying: true, threat: {distance: 2, flightDistance: 6, aerial: false}}), {})?.type, "warning");
    assert.equal(contextCall("a", rep, base({rival: 12}), {})?.type, "territorial");
    assert.equal(contextCall("a", rep, base({rival: 12, threat: {distance: 20, flightDistance: 6, aerial: false}}), {}), null, "not with a predator about");
    assert.equal(contextCall("a", rep, base({rival: 80}), {}), null, "a rival out of earshot");
    assert.equal(contextCall("a", rep, base({mate: 8}), {})?.type, "courtship");
    assert.equal(contextCall("a", rep, base({mate: 8, sex: "female"}), {}), null, "the calling sex is the male where drawn");
    assert.equal(contextCall("a", rep, base({mate: 8, adult: false}), {}), null, "young ones do not court");
    assert.equal(contextCall("a", decodeRepertoire("c"), base({rival: 12, mate: 8}), {}), null, "a kind with only contact calls says nothing to a rival");
});

test("context calls: contact calls when out of touch, a lost young one calls and its mother answers", () => {
    const rep = decodeRepertoire("c");
    assert.equal(contextCall("a", rep, base({kinGap: 3}), {}), null, "with its group: quiet (the scheduled calls carry the chatter)");
    assert.equal(contextCall("a", rep, base({kinGap: 20}), {})?.type, "contact");
    assert.equal(contextCall("a", rep, base({kinGap: 200}), {}), null, "far beyond earshot: no one to answer");
    assert.equal(contextCall("y", rep, base({youngGap: 9, young: true, length: 0.5}), {})?.type, "contact");
    assert.equal(contextCall("m", rep, base({youngGap: 9}), {})?.type, "contact", "the mother answers");
});

test("context calls: throttled to the real call rates", () => {
    // A minute of a rival in earshot, asked 10 times a second.
    const count = (row: string, s: Partial<ArkCallSituation>) => {
        const rep = decodeRepertoire(row);
        const memory: ArkCallMemory = {};
        let n = 0;
        for (let t = 0; t < 60; t += 0.1) {
            const call = contextCall("x1", rep, base({now: 5000 + t, ...s}), memory);
            if (call) {
                memory[call.type] = 5000 + t;
                n++;
            }
        }
        return n;
    };
    const songs = count("t", {rival: 10});
    assert.ok(songs >= 5 && songs <= 9, `a songbird at a rival: 6–10 songs a minute (got ${songs})`);
    assert.equal(count("tL", {rival: 10}), 1, "a roar or a howl: once a minute at most");
    const growls = count("w", {displaying: true});
    assert.ok(growls >= 10 && growls <= 17, `a growl every few seconds while it displays (got ${growls})`);
    const contact = count("c", {kinGap: 20});
    assert.ok(contact >= 2 && contact <= 5, `a separated one every 12–25 s (got ${contact})`);
    const lost = count("c", {youngGap: 9, young: true, length: 0.4});
    assert.ok(lost >= 7 && lost <= 12, `a lost young one every 5–8 s (got ${lost})`);
    assert.ok(CALL_GAP_S.territorial.long >= 60);
});
