/**
 * BITE (mosquito brief item 5; app DECISIONS 639): the wire (protocol, engine-live client), the Bite button and the HUD's
 * words. The room's part is in ark-control-acts.test.ts.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {HttpEngine} from "../../ark-control/engine-client";
import {withBiteButton, type KindButton} from "@/ark-control/behaviours";
import {MAX_HOST_KINDS, parseClientText, parseServerText} from "@/ark-control/protocol";
import {HUD_WORDS} from "@/ark-scene/control/hud";

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

test("protocol: the bite act, its outcome ('bit', the host as preyId) and control-ok's bite and hosts, strict", () => {
    assert.deepEqual(parseClientText(JSON.stringify({t: "act", act: "bite", seq: 2, hostId: ID(1)})), {t: "act", act: "bite", seq: 2, hostId: ID(1)});
    assert.equal(parseClientText(JSON.stringify({t: "act", act: "bite", seq: 2, hostId: "x"})), null);
    const out = parseServerText(JSON.stringify({t: "act", act: "outcome", seq: 2, actId: ID(9), kind: "bite", result: "bit", hunterIdx: 1, preyId: ID(1), at: 491.9}));
    assert.deepEqual(out, {t: "act", act: "outcome", seq: 2, actId: ID(9), kind: "bite", result: "bit", hunterIdx: 1, preyId: ID(1), at: 491.9});
    assert.equal(parseServerText(JSON.stringify({t: "act", act: "outcome", actId: ID(9), kind: "bite", result: "caught", hunterIdx: 1, at: 1})), null, "a bite is 'bit'");
    assert.equal(parseServerText(JSON.stringify({t: "act", act: "outcome", actId: ID(9), kind: "hunt", result: "bit", hunterIdx: 1, at: 1})), null, "'bit' only on a bite");
    const base = {t: "control-ok", sessionId: ID(3), resumeToken: "0".repeat(32), idx: 1, animalId: ID(4), slug: "yellow-fever-mosquito", start: {x: 0, y: 0, z: 0, yaw: 0, mode: "air"}, sessionLeft: 60, dayLeft: 60, stamina: 1};
    const female = parseServerText(JSON.stringify({...base, bite: "female", hosts: [ID(5), "nope", ...Array.from({length: 30}, (_, i) => ID(100 + i))]}));
    assert.ok(female && female.t === "control-ok" && female.bite === "female" && female.hosts?.length === MAX_HOST_KINDS && female.hosts[0] === ID(5), JSON.stringify(female));
    const male = parseServerText(JSON.stringify({...base, bite: "male", hosts: [ID(5)]}));
    assert.ok(male && male.t === "control-ok" && male.bite === "male" && male.hosts === undefined, "a male carries no hosts");
    const none = parseServerText(JSON.stringify({...base, bite: "yes"}));
    assert.ok(none && none.t === "control-ok" && none.bite === undefined);
});

test("engine-live client: the session check keeps bite and a female's hosts; /v1/bite's act is read strictly", async () => {
    const answers: Record<string, unknown> = {
        "/v1/session-check": {ok: true, until: 10, hunter: null, court: false, moves: [], move: "fly", slug: "yellow-fever-mosquito", zone: "farm_garden", area: null, enclosure: null, bite: "female", hosts: [ID(5), 7]},
        "/v1/bite": {ok: true, act: {id: ID(9), kind: "bite", hostId: ID(5), step: 47222, at: 491.9}}
    };
    const seen: Array<{path: string; body: Record<string, unknown>}> = [];
    const fetcher = (async (url: string, init: RequestInit) => {
        const path = new URL(url).pathname;
        seen.push({path, body: JSON.parse(String(init.body)) as Record<string, unknown>});
        return new Response(JSON.stringify(answers[path]), {status: 200});
    }) as unknown as typeof fetch;
    const engine = new HttpEngine({url: "http://10.0.0.7:8790", keyBase64: Buffer.alloc(32, 7).toString("base64"), fetch: fetcher});
    const env = {requestId: ID(100), userId: ID(101), animalId: ID(102), island: "town" as const};
    const check = await engine.sessionCheck({...env, minutes: 20});
    assert.ok(check.ok && check.bite === "female" && JSON.stringify(check.hosts) === JSON.stringify([ID(5)]), JSON.stringify(check));
    const bit = await engine.bite({...env, requestId: ID(103), sessionId: ID(104), seq: 1, notAfter: Date.now() + 5000, hostId: ID(5), contact: {x: 1, z: 2, y: 0.5, at: 1}, evidence: "home"});
    assert.deepEqual(bit, {ok: true, act: {id: ID(9), kind: "bite", hostId: ID(5), step: 47222, at: 491.9}});
    assert.equal(seen[1].path, "/v1/bite");
    assert.deepEqual([seen[1].body.hostId, seen[1].body.evidence], [ID(5), "home"]);
    answers["/v1/bite"] = {ok: true, act: {id: ID(9), kind: "hunt", hostId: ID(5), step: 1, at: 1}};
    const bad = await engine.bite({...env, requestId: ID(105), sessionId: ID(104), seq: 2, notAfter: Date.now() + 5000, hostId: ID(5), contact: {x: 1, z: 2, y: 0.5, at: 1}, evidence: "disc"});
    assert.equal(bad.ok, false, "a wrong act shape is not taken");
});

test("the Bite button: last, at the cap in place of the last behaviour; off (a male, or not a biter), unchanged", () => {
    const b = (id: string): KindButton => ({kind: "behaviour", behaviour: {id, label: id, about: id, source: "signature", clips: [], steps: [], seconds: 1}});
    const six: KindButton[] = [b("a"), b("b"), b("c"), b("d"), b("e"), b("f")];
    assert.deepEqual(withBiteButton(six, false), six);
    const on = withBiteButton(six, true);
    assert.deepEqual(on.map((x) => (x.kind === "behaviour" ? x.behaviour.id : x.kind)), ["a", "b", "c", "d", "e", "bite"]);
    assert.deepEqual(withBiteButton(on, true), on, "once");
});

test("the words: Bite, its prompt, the host's line and the male's", () => {
    assert.equal(HUD_WORDS.actions.bite, "Bite");
    assert.equal(HUD_WORDS.prompts.host("Human"), "Human in reach: press Bite");
    assert.equal(HUD_WORDS.bite.bitten, "Bitten by a mosquito");
    assert.equal(HUD_WORDS.bite.onlyFemales, "Only females bite");
});
