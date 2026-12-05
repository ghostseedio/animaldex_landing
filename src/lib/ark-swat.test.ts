/**
 * SWAT stage 2 (app DECISIONS 641; coordinator 70): the wire (protocol, engine-live client), the Swat button and the HUD's
 * words in the Ark's 45 languages.
 */
import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {HttpEngine} from "../../ark-control/engine-client";
import {withSwatButton, type KindButton} from "@/ark-control/behaviours";
import {MAX_HOST_KINDS, parseClientText, parseServerText} from "@/ark-control/protocol";
import {HUD_WORDS} from "@/ark-scene/control/hud";

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

test("protocol: the swat act, its outcome (swatted or missed, the mosquito as preyId), the hand's warning and her flying off, strict", () => {
    assert.deepEqual(parseClientText(JSON.stringify({t: "act", act: "swat", seq: 3, mosquitoId: ID(1)})), {t: "act", act: "swat", seq: 3, mosquitoId: ID(1)});
    assert.equal(parseClientText(JSON.stringify({t: "act", act: "swat", seq: 3, mosquitoId: "x"})), null);
    for (const result of ["swatted", "missed"]) {
        const out = parseServerText(JSON.stringify({t: "act", act: "outcome", seq: 3, actId: ID(9), kind: "swat", result, hunterIdx: 1, preyId: ID(1), at: 12.5}));
        assert.deepEqual(out, {t: "act", act: "outcome", seq: 3, actId: ID(9), kind: "swat", result, hunterIdx: 1, preyId: ID(1), at: 12.5});
    }
    assert.equal(parseServerText(JSON.stringify({t: "act", act: "outcome", actId: ID(9), kind: "swat", result: "bit", hunterIdx: 1, at: 1})), null, "a swat is swatted or missed");
    assert.equal(parseServerText(JSON.stringify({t: "act", act: "outcome", actId: ID(9), kind: "hunt", result: "swatted", hunterIdx: 1, at: 1})), null, "'swatted' only on a swat");
    assert.deepEqual(parseServerText(JSON.stringify({t: "act", act: "threat", hunterIdx: 2, swat: true})), {t: "act", act: "threat", hunterIdx: 2, swat: true});
    assert.deepEqual(parseServerText(JSON.stringify({t: "act", act: "threat", hunterIdx: 2, swat: "yes"})), {t: "act", act: "threat", hunterIdx: 2});
    assert.deepEqual(parseServerText(JSON.stringify({t: "act", act: "flew", swatterIdx: 2, mosquitoIdx: 5})), {t: "act", act: "flew", swatterIdx: 2, mosquitoIdx: 5});
    assert.equal(parseServerText(JSON.stringify({t: "act", act: "flew", swatterIdx: -1, mosquitoIdx: 5})), null);
    const base = {t: "control-ok", sessionId: ID(3), resumeToken: "0".repeat(32), idx: 1, animalId: ID(4), slug: "human", start: {x: 0, y: 0, z: 0, yaw: 0, mode: "ground"}, sessionLeft: 60, dayLeft: 60, stamina: 1};
    const on = parseServerText(JSON.stringify({...base, swat: true, swatKinds: [ID(5), "nope", ...Array.from({length: 30}, (_, i) => ID(100 + i))]}));
    assert.ok(on && on.t === "control-ok" && on.swat === true && on.swatKinds?.length === MAX_HOST_KINDS && on.swatKinds[0] === ID(5), JSON.stringify(on));
    const off = parseServerText(JSON.stringify({...base, swat: "yes", swatKinds: [ID(5)]}));
    assert.ok(off && off.t === "control-ok" && off.swat === undefined && off.swatKinds === undefined);
});

test("engine-live client: the session check keeps swat and its mosquito kinds; /v1/swat's act is read strictly", async () => {
    const answers: Record<string, unknown> = {
        "/v1/session-check": {ok: true, until: 10, hunter: null, court: false, moves: [], move: "walk", slug: "human", zone: "farm_garden", area: null, enclosure: null, swat: true, swatKinds: [ID(5), 7]},
        "/v1/swat": {ok: true, act: {id: ID(9), kind: "swat", mosquitoId: ID(6), result: "missed", step: 47222, at: 491.9}}
    };
    const seen: Array<{path: string; body: Record<string, unknown>}> = [];
    const fetcher = (async (url: string, init: RequestInit) => {
        const p = new URL(url).pathname;
        seen.push({path: p, body: JSON.parse(String(init.body)) as Record<string, unknown>});
        return new Response(JSON.stringify(answers[p]), {status: 200});
    }) as unknown as typeof fetch;
    const engine = new HttpEngine({url: "http://10.0.0.7:8790", keyBase64: Buffer.alloc(32, 7).toString("base64"), fetch: fetcher});
    const env = {requestId: ID(100), userId: ID(101), animalId: ID(102), island: "town" as const};
    const check = await engine.sessionCheck({...env, minutes: 20});
    assert.ok(check.ok && check.swat === true && JSON.stringify(check.swatKinds) === JSON.stringify([ID(5)]), JSON.stringify(check));
    const swat = await engine.swat({...env, requestId: ID(103), sessionId: ID(104), seq: 1, notAfter: Date.now() + 5000, mosquitoId: ID(6), contact: {x: 1, z: 2, y: 1.2, at: 1}, evidence: "pose"});
    assert.deepEqual(swat, {ok: true, act: {id: ID(9), kind: "swat", mosquitoId: ID(6), result: "missed", step: 47222, at: 491.9}});
    assert.equal(seen[1].path, "/v1/swat");
    assert.deepEqual([seen[1].body.mosquitoId, seen[1].body.evidence], [ID(6), "pose"]);
    answers["/v1/swat"] = {ok: true, act: {id: ID(9), kind: "swat", mosquitoId: ID(6), result: "bit", step: 1, at: 1}};
    const bad = await engine.swat({...env, requestId: ID(105), sessionId: ID(104), seq: 2, notAfter: Date.now() + 5000, mosquitoId: ID(6), contact: {x: 1, z: 2, y: 1.2, at: 1}, evidence: "disc"});
    assert.equal(bad.ok, false, "a wrong result is not taken");
});

test("the Swat button: last, at the cap in place of the last behaviour; off, unchanged", () => {
    const b = (id: string): KindButton => ({kind: "behaviour", behaviour: {id, label: id, about: id, source: "signature", clips: [], steps: [], seconds: 1}});
    const six: KindButton[] = [b("a"), b("b"), b("c"), b("d"), b("e"), b("f")];
    assert.deepEqual(withSwatButton(six, false), six);
    const on = withSwatButton(six, true);
    assert.deepEqual(on.map((x) => (x.kind === "behaviour" ? x.behaviour.id : x.kind)), ["a", "b", "c", "d", "e", "swat"]);
    assert.deepEqual(withSwatButton(on, true), on, "once");
});

test("the words: English in the HUD; every one of the 45 bundles has them all, the prompt keeps {name} and the Swat word", () => {
    assert.equal(HUD_WORDS.actions.swat, "Swat");
    assert.equal(HUD_WORDS.prompts.mosquito("Yellow fever mosquito"), "Yellow fever mosquito in reach: press Swat");
    assert.equal(HUD_WORDS.greyed.noMosquito, "No mosquito within reach");
    const root = path.join(__dirname, "../data/locales");
    const bundles = [path.join(root, "en.json"), path.join(root, "id.json"), ...readdirSync(path.join(root, "ark")).map((f) => path.join(root, "ark", f))];
    assert.equal(bundles.length, 45);
    const en = (JSON.parse(readFileSync(bundles[0], "utf8")) as {ark: {steer: {swat: Record<string, string>}}}).ark.steer;
    assert.deepEqual(en.swat, HUD_WORDS.swat);
    for (const file of bundles) {
        const st = (JSON.parse(readFileSync(file, "utf8")) as {ark: {steer: {actions: Record<string, string>; greyed: Record<string, string>; prompts: Record<string, string>; swat: Record<string, string>}}}).ark.steer;
        assert.deepEqual(Object.keys(st.swat).sort(), Object.keys(HUD_WORDS.swat).sort(), file);
        for (const v of Object.values(st.swat)) assert.ok(v.trim().length > 1, file);
        assert.ok(st.actions.swat && st.greyed.noMosquito, file);
        assert.ok(st.prompts.mosquito.includes("{name}") && st.prompts.mosquito.includes(st.actions.swat), file);
        assert.notEqual(st.actions.swat, st.actions.bite, file);
    }
});

test("the swatted death's hand-off: hidden while her bite's act holds her where she fell, then on her back, still, there", async () => {
    const {deathBodyPose, LiveDeaths, SWAT_REST_WAIT} = await import("@/ark-scene/live-deaths");
    const spot = {x: 1, z: 2, base: 0.4, yaw: 0.3, from: null, lieFrom: 131.1, back: true};
    const during = deathBodyPose(spot, "death:k", 100, 120, "swatted")!;
    assert.equal(during.hidden, true, "her act draws her: no second body");
    const after = deathBodyPose(spot, "death:k", 100, 140, "swatted")!;
    assert.deepEqual([after.hidden, after.x, after.z, after.base, after.roll, after.state, after.dead, after.lying], [false, 1, 2, 0.4, Math.PI, "lie", true, undefined]);
    // (No rest known yet: asked again for a few seconds, and no body meanwhile; known then: its spot.)
    let rest: typeof spot | null = null;
    const made: string[] = [];
    const deaths = new LiveDeaths<string>({spotOf: () => rest ?? {x: 9, z: 9, base: 0, yaw: 0}, ghost: (d) => (made.push(d.key), d.key), drop: () => undefined, setAct: () => undefined});
    deaths.add([{key: "death:k", animal: {id: "m", name: "Yellow Fever Mosquito"} as never, t0: 100, cause: "swatted"}]);
    deaths.step(101);
    assert.deepEqual(made, [], "no body before her fall's rest is known");
    rest = spot;
    deaths.step(102);
    // (Known, but her act still has her: the body, which holds the living one, only once it lets her go. Made at the
    // blow it hid her for her whole fall and lie: the swat-death still check, 12-06.)
    deaths.step(131);
    assert.deepEqual(made, [], "no body while her act draws her");
    assert.equal(deaths.spot("death:k")?.lieFrom, 131.1);
    deaths.step(131.2);
    assert.deepEqual(made, ["death:k"]);
    assert.ok(SWAT_REST_WAIT > 0);
});
