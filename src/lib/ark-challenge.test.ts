/**
 * CHALLENGE (ARK-FOOD, owner 12-04; app DECISIONS 614): the wire (protocol, engine-live client), the contest display,
 * the Challenge button, and the rival's contest in the scene (`contestPlan`).
 */
import assert from "node:assert/strict";
import test from "node:test";
import {HttpEngine} from "../../ark-control/engine-client";
import {CONTEST_PLAIN, contestDisplayOf, withChallengeButton, type KindButton} from "@/ark-control/behaviours";
import {parseClientText, parseServerText} from "@/ark-control/protocol";
import {contestPlan} from "@/ark-scene/live-courts";
import {recipeClip} from "@/ark-scene/rig-player";
import {HUD_WORDS, outcomeLine} from "@/ark-scene/control/hud";

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

test("protocol: the challenge act and its outcome, strict", () => {
    const ok = parseClientText(JSON.stringify({t: "act", act: "challenge", seq: 3, rivalId: ID(1), femaleId: ID(2)}));
    assert.deepEqual(ok, {t: "act", act: "challenge", seq: 3, rivalId: ID(1), femaleId: ID(2)});
    assert.equal(parseClientText(JSON.stringify({t: "act", act: "challenge", seq: 3, rivalId: ID(1), femaleId: ID(1)})), null, "the rival is not the female");
    assert.equal(parseClientText(JSON.stringify({t: "act", act: "challenge", seq: 3, rivalId: "x", femaleId: ID(2)})), null);
    const out = parseServerText(JSON.stringify({t: "act", act: "outcome", seq: 3, actId: ID(9), kind: "challenge", result: "won", hunterIdx: 1, preyId: ID(1), femaleId: ID(2), at: 491.9}));
    assert.deepEqual(out, {t: "act", act: "outcome", seq: 3, actId: ID(9), kind: "challenge", result: "won", hunterIdx: 1, preyId: ID(1), femaleId: ID(2), at: 491.9});
    assert.equal(parseServerText(JSON.stringify({t: "act", act: "outcome", actId: ID(9), kind: "challenge", result: "caught", hunterIdx: 1, at: 1})), null, "a challenge is won or lost");
    assert.equal(parseServerText(JSON.stringify({t: "act", act: "outcome", actId: ID(9), kind: "bond", result: "bond", hunterIdx: 1, femaleId: ID(2), at: 1})), null, "femaleId only on a challenge");
});

test("engine-live client: the session check keeps young (PLAY) and contest; /v1/challenge's act is read strictly", async () => {
    const answers: Record<string, unknown> = {
        "/v1/session-check": {ok: true, until: 10, hunter: null, court: true, moves: [], move: "walk", slug: "red-deer", zone: "grassland", area: null, enclosure: null, young: true, contest: "rut", senses: {wind: true, trails: false, calls: true}},
        "/v1/challenge": {ok: true, act: {id: ID(9), kind: "challenge", result: "lost", rivalId: ID(1), femaleId: ID(2), step: 47221, at: 491.9}}
    };
    const seen: string[] = [];
    const fetcher = (async (url: string) => {
        const path = new URL(url).pathname;
        seen.push(path);
        return new Response(JSON.stringify(answers[path]), {status: 200});
    }) as unknown as typeof fetch;
    const engine = new HttpEngine({url: "http://10.0.0.7:8790", keyBase64: Buffer.alloc(32, 7).toString("base64"), fetch: fetcher});
    const env = {requestId: ID(100), userId: ID(101), animalId: ID(102), island: "wild" as const};
    const check = await engine.sessionCheck({...env, minutes: 20});
    assert.ok(check.ok && check.young === true && check.contest === "rut", JSON.stringify(check));
    assert.ok(check.ok && JSON.stringify(check.senses) === JSON.stringify({wind: true, trails: false, calls: true}), "senses pass through (app 1158c4f78)");
    const ch = await engine.challenge({...env, requestId: ID(103), sessionId: ID(104), seq: 1, notAfter: Date.now() + 5000, rivalId: ID(1), femaleId: ID(2)});
    assert.deepEqual(ch, {ok: true, act: {id: ID(9), kind: "challenge", result: "lost", rivalId: ID(1), femaleId: ID(2), step: 47221, at: 491.9}});
    assert.deepEqual(seen, ["/v1/session-check", "/v1/challenge"]);
});

test("the contest display: a stag's roars and antler clash (both rivals' holds, at most 16 s); a kind with none: display and fight", () => {
    const deer = contestDisplayOf("red-deer");
    assert.equal(deer.id, "antler_clash");
    assert.ok(deer.clips.includes("fight") && deer.seconds <= 16 && deer.seconds > 0, JSON.stringify(deer));
    const plain = contestDisplayOf("european-rabbit");
    assert.equal(plain.id, CONTEST_PLAIN);
    assert.deepEqual(plain.steps.map((s) => s.seconds), [3, 6]);
});

test("the Challenge button: after the others, at the cap in place of the last behaviour; off, unchanged", () => {
    const b = (id: string): KindButton => ({kind: "behaviour", behaviour: {id, label: id, about: id, source: "signature", clips: [], steps: [], seconds: 1}});
    const six: KindButton[] = [b("a"), b("b"), b("c"), b("d"), {kind: "hunt"}, {kind: "court"}];
    assert.deepEqual(withChallengeButton(six, false), six);
    const on = withChallengeButton(six, true);
    assert.deepEqual(on.map((x) => (x.kind === "behaviour" ? x.behaviour.id : x.kind)), ["a", "b", "c", "hunt", "court", "challenge"]);
    assert.deepEqual(withChallengeButton(on, true), on, "once");
});

test("the rival's contest: it comes in, roars and clashes; beaten, it flees far; the winner stays and calls", () => {
    const a = {x: 0, z: 0, base: 0, yaw: 0, length: 2};
    const b = {x: 12, z: 0, base: 0, yaw: Math.PI, length: 2};
    const lost = contestPlan({template: "antler_clash", a, b, walkB: 1.5, runB: 6, seed: "k", rivalWon: false});
    const last = lost.phases[lost.phases.length - 1];
    assert.equal(last.b.state, "run");
    assert.ok(Math.hypot(last.b.to.x, last.b.to.z) >= 8, "it flees well away from him");
    assert.ok(lost.phases.some((p) => p.b.state === "fight"), "they clash");
    const won = contestPlan({template: "antler_clash", a, b, walkB: 1.5, runB: 6, seed: "k", rivalWon: true});
    assert.ok(!won.phases.some((p) => p.b.state === "run" && Math.hypot(p.b.to.x, p.b.to.z) >= 8), "the winner does not flee");
    assert.equal(won.phases[won.phases.length - 1].b.state, "call", "the winner's call");
    assert.deepEqual(contestPlan({template: "antler_clash", a, b, walkB: 1.5, runB: 6, seed: "k", rivalWon: false}), lost, "the same for every viewer");
    // The steered one is never moved by the plan.
    assert.ok(lost.phases.every((p) => p.a.from.x === 0 && p.a.to.x === 0));
});

test("head to head (ANIMATIONS 12-04): antlers and horns meet one body length apart, the first clash before the pushing", () => {
    const a = {x: 0, z: 0, base: 0, yaw: 0, length: 2};
    const b = {x: 12, z: 0, base: 0, yaw: Math.PI, length: 2};
    for (const template of ["antler_clash", "horn_clash"]) {
        const plan = contestPlan({template, a, b, walkB: 1.5, runB: 6, seed: "k", rivalWon: false});
        const closest = Math.min(...plan.phases.map((p) => Math.hypot(p.b.to.x, p.b.to.z)));
        assert.ok(Math.abs(closest - 2) < 1e-9, `${template}: centres one length apart (${closest})`);
    }
    const antlers = contestPlan({template: "antler_clash", a, b, walkB: 1.5, runB: 6, seed: "k", rivalWon: false}).phases.map((p) => p.b.state);
    assert.ok(antlers.indexOf("butt") >= 0 && antlers.indexOf("butt") < antlers.indexOf("fight"), "the clash, then the pushing");
    const chest = contestPlan({template: "box_spar", a, b, walkB: 1.5, runB: 6, seed: "k", rivalWon: false});
    assert.ok(Math.min(...chest.phases.map((p) => Math.hypot(p.b.to.x, p.b.to.z))) < 1.5, "a chest-to-chest contest stays close");
    // a rig without a butt shows its clash, else its pushing fight
    assert.deepEqual(recipeClip("butt", (n) => n === "clash" || n === "fight")?.name, "clash");
    assert.deepEqual(recipeClip("butt", (n) => n === "fight"), {name: "fight", play: "loop"});
    assert.deepEqual(recipeClip("butt", (n) => n === "butt" || n === "clash")?.name, "butt");
});

test("the lines: the actor's and the rival's player's", () => {
    assert.equal(outcomeLine({kind: "challenge", result: "won", mine: true}), "You won: she's watching");
    assert.equal(outcomeLine({kind: "challenge", result: "lost", mine: true}), "He was stronger: back off");
    assert.equal(outcomeLine({kind: "challenge", result: "won", mine: false}), HUD_WORDS.challenged.won);
});
