import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import path from "node:path";
import {clearOver, freshestTrail, halfLife, leadingSense, longCallOf, callReach, scentFactor, scentProfile, searchFactor, searchForay, searchKindOf, searchRange, senseOf, setSenseTable, trailPoint, trailPoints, trailsInReach, heardLongCall, longCallType, LONG_CALLS, LONG_CALL_TURN_S, type SenseTable} from "@/ark-scene/senses";

setSenseTable(JSON.parse(readFileSync(path.join(process.cwd(), "public/ark/engine/search-ability.json"), "utf8")) as SenseTable);
/** What the engine's own files computed (app repo origin/main 2026-12-04, `ark-ecology/search.ts`, `scent.ts`, `trails.ts`, run as they are). */
const engine = JSON.parse(readFileSync(path.join(process.cwd(), "src/lib/__fixtures__/ark-senses-engine.json"), "utf8")) as {kinds: Array<Record<string, unknown> & {id: string}>; trails: unknown; fresh: unknown; hl: number[]};

test("the page's search ranges, forays and wind-scent factors are the engine's, exactly", () => {
    for (const row of engine.kinds) {
        const k = searchKindOf(row.id);
        for (const p of ["prey", "mate", "carrion"] as const)
            for (const m of ["ground", "fly", "swim"] as const) for (const len of [0, 0.4, 2.5]) assert.equal(searchRange(k, p, m, len), row[`${p}:${m}:${len}`], `${row.id} ${p} ${m} ${len}`);
        assert.deepEqual([3, 12, 40].map((hr) => searchForay(k, hr)), row.foray);
        assert.equal(searchFactor(k, "mate", "ground"), row.factor);
        for (const p of ["prey", "mate", "carrion"] as const) {
            const s = scentProfile(k, p, "ground", 1.2);
            assert.deepEqual(s, row[`scent:${p}`] ?? null, `${row.id} scent ${p}`);
            if (s) assert.deepEqual([[10, 0], [-10, 3], [0, 8], [7, 7]].map(([dx, dz]) => scentFactor(s, {strength: 0.7, dir: 0.4}, dx, dz, p === "mate")), row[`scentF:${p}`]);
        }
    }
});

test("trails: the engine's points and freshest hit, to the bit", () => {
    assert.deepEqual([["a-1", 0], ["b-2", 7], ["5b0f2a9e-0f6e-4c1a", 123456]].map(([id, j]) => trailPoint(id as string, 10, -5, 30, j as number)), engine.trails);
    assert.deepEqual(freshestTrail("5b0f2a9e-0f6e-4c1a", 10, -5, 30, 123457, halfLife("light_rain"), 20, 0, 18), engine.fresh);
    assert.deepEqual([halfLife(null), halfLife("storm")], engine.hl);
    // (Newest first, fading, none under 0.2.)
    const pts = trailPoints("x", 0, 0, 20, 1000, halfLife(null));
    assert.ok(pts.length > 0 && pts.length <= 8);
    for (let i = 1; i < pts.length; i++) assert.ok(pts[i].fresh < pts[i - 1].fresh && pts[i].age > pts[i - 1].age);
    assert.ok(pts.every((p) => p.fresh >= 0.2));
});

test("long calls: elephants hear their own over the island, wolves to 10 km, a lion 8; others none", () => {
    assert.equal(callReach(longCallOf("9923af79-7ca3-411d-b232-5668b7c3c5ba"), 1400), 1400);
    assert.equal(callReach(longCallOf("59f1a1a9-cf08-4418-9baf-b20ddd00ceb3"), 30_000), 10_000);
    assert.equal(longCallOf("7e7080ec-9c17-4a75-9d85-5a4f6a38e430")?.sound, "roar");
    assert.equal(callReach(longCallOf("no-such-kind"), 1400), 0);
});

const wolf = () => searchKindOf("59f1a1a9-cf08-4418-9baf-b20ddd00ceb3");
test("senseOf: within range its leading sense; sight needs a clear line; past it, the nose downwind only", () => {
    const k = wolf()!;
    const me = {kind: k, len: 1.4, medium: "ground" as const, x: 0, z: 0, eye: 0.8};
    const range = searchRange(k, "prey", "ground", 1.4);
    const lead = leadingSense(k, "prey", "ground");
    assert.equal(senseOf(me, {x: range * 0.5, z: 0, top: 0.5}, {purpose: "prey", wind: null}), lead);
    // Out of range in still air: nothing.
    assert.equal(senseOf(me, {x: range * 1.5, z: 0, top: 0.5}, {purpose: "prey", wind: null}), null);
    const nose = scentProfile(k, "prey", "ground", 1.4);
    if (nose) {
        // The wind blows toward +x: a prey at -x is upwind of... the odour travels from it toward +x, to a nose at +x of it.
        const wind = {strength: 1, dir: 0};
        assert.equal(senseOf(me, {x: -range * 1.5, z: 0, top: 0.5}, {purpose: "prey", wind}), "smell", "downwind of it: smelt");
        assert.equal(senseOf(me, {x: range * 1.5, z: 0, top: 0.5}, {purpose: "prey", wind}), null, "upwind of it: not");
    }
    // A hill between them hides a sight-led kind's prey (an eagle's), and its next sense takes over or nothing does.
    const hill = clearOver((x) => (x > 1.5 && x < 2.5 ? 5 : 0), 0.5);
    const eye = {kind: {...k, smell: 0, hearing: 0, echo: 0, vibration: 0, sight: 3}, len: 1, medium: "ground" as const, x: 0, z: 0, eye: 0.5};
    assert.equal(senseOf(eye, {x: 4, z: 0, top: 0.5}, {purpose: "prey", wind: null}), "sight");
    assert.equal(senseOf(eye, {x: 4, z: 0, top: 0.5}, {purpose: "prey", wind: null, clear: hill}), null);
    const both = {...eye, kind: {...eye.kind, hearing: 1}};
    assert.equal(senseOf(both, {x: 4, z: 0, top: 0.5}, {purpose: "prey", wind: null, clear: hill}), "hearing");
});

test("senseOf: a mate heard by its long call far off; a tracker's prey by its trail", () => {
    const k = wolf()!;
    const me = {kind: k, len: 1.4, medium: "ground" as const, x: 0, z: 0, eye: 0.8};
    assert.equal(senseOf(me, {x: 3000, z: 0, top: 0.6, call: 10_000}, {purpose: "mate", wind: null}), "hearing");
    assert.equal(senseOf(me, {x: 3000, z: 0, top: 0.6, call: 0}, {purpose: "mate", wind: null}), null);
    assert.equal(senseOf(me, {x: 200, z: 0, top: 0.6, trail: {x: 5, z: 0, fresh: 0.8, age: 6}}, {purpose: "prey", wind: null}), "trail");
});

test("the wire: control-ok carries the engine's sense switches from the session check; absent stays absent (all off)", async () => {
    const {parseServerText} = await import("@/ark-control/protocol");
    const {sensesField} = await import("@/ark-control/room");
    assert.deepEqual(sensesField({wind: true, trails: "yes" as unknown as boolean}), {senses: {wind: true, trails: false, calls: false}});
    assert.deepEqual(sensesField(undefined), {});
    const base = {t: "control-ok", sessionId: "5b0f2a9e-0f6e-4c1a-9a43-3a2d4f1b7c11", resumeToken: "a".repeat(32), idx: 1, animalId: "6b0f2a9e-0f6e-4c1a-9a43-3a2d4f1b7c12", slug: "gray-wolf", start: {x: 0, y: 0, z: 0, yaw: 0, mode: "ground"}, sessionLeft: 100, dayLeft: 100, stamina: 1};
    const ok = parseServerText(JSON.stringify({...base, senses: {wind: true, trails: true, calls: false}})) as {senses?: unknown} | null;
    assert.deepEqual(ok?.senses, {wind: true, trails: true, calls: false});
    const none = parseServerText(JSON.stringify(base)) as {senses?: unknown} | null;
    assert.ok(none && !("senses" in none));
});

test("a steered tracker's trails: whole, newest first, only once one point is within its nose's reach; the freshest few", () => {
    const k = 960;
    const H = halfLife(null);
    const src = {id: "prey-a", x: 0, z: 0, R: 60};
    const pts = trailPoints(src.id, src.x, src.z, src.R, k, H);
    assert.ok(pts.length >= 2);
    // Standing on its second point: the whole trail comes, in order, each with its id.
    const at = pts[1];
    const marks = trailsInReach([src], k, H, at.x, at.z, 5);
    assert.deepEqual(marks.map((m) => [m.x, m.z, m.order, m.id]), pts.map((p, i) => [p.x, p.z, i, "prey-a"]));
    // Far from every point: nothing (the engine's freshestTrail finds none either).
    const far = {x: 5000, z: 5000};
    assert.deepEqual(trailsInReach([src], k, H, far.x, far.z, 30), []);
    assert.equal(freshestTrail(src.id, src.x, src.z, src.R, k, H, far.x, far.z, 30), null);
    // Several in reach: at most `most`, the trail whose found point is freshest first.
    const many = Array.from({length: 6}, (_, i) => ({id: `p${i}`, x: 0, z: 0, R: 5}));
    const got = trailsInReach(many, k, H, 0, 0, 20, 3);
    const ids = Array.from(new Set(got.map((m) => m.id)));
    assert.equal(ids.length, 3);
    const first = (id: string) => got.find((m) => m.id === id)!.fresh;
    assert.ok(first(ids[0]) >= first(ids[1]) && first(ids[1]) >= first(ids[2]));
});

test("long calls in the scene: its own kind hear it within its reach, late by sound's speed, a few seconds; never its own", () => {
    const call = {caller: "e1", slug: "african-bush-elephant", x: 0, z: 0, at: 1000, reach: 2000, type: "contact" as const};
    const me = {id: "e2", slug: "african-bush-elephant", x: 686, z: 0};
    assert.equal(heardLongCall(me, [call], 1001), null, "not yet: 686 m is two seconds for sound");
    assert.equal(heardLongCall(me, [call], 1002.5), call);
    assert.equal(heardLongCall(me, [call], 1002 + LONG_CALL_TURN_S + 0.5), null, "turned a few seconds, then back to its day");
    assert.equal(heardLongCall({...me, x: 2500}, [call], 1010), null, "beyond its reach");
    assert.equal(heardLongCall({...me, slug: "plains-zebra"}, [call], 1002.5), null, "its own kind only");
    assert.equal(heardLongCall({...me, id: "e1"}, [call], 1002.5), null, "never its own call");
    const later = {...call, caller: "e3", at: 1001};
    assert.equal(heardLongCall(me, [call, later], 1003.5), later, "the latest heard");
    assert.equal(longCallType(LONG_CALLS["59f1a1a9-cf08-4418-9baf-b20ddd00ceb3"]), "territorial", "a wolf howls head up");
    assert.equal(longCallType(LONG_CALLS["9923af79-7ca3-411d-b232-5668b7c3c5ba"]), "contact", "an elephant's contact rumble");
});
