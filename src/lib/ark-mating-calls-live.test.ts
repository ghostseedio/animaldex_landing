/**
 * MATING ACTS, the sound in the scene: each act's calls start once, at their moment, from the right animal, as
 * courtship calls limited to the part they belong to (an act's sounds stay inside the act); quiet kinds are silent,
 * missed moments are skipped, and a bout with a limit never runs past it.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {LATE_S, MatingCallClock, type MatingCallAct, type MatingCallKind} from "@/ark-scene/mating-calls-live";
import {contextBout, type ArkListener} from "@/lib/ark-audio-plan";
import {matingCalls, matingSoundRule} from "@/lib/ark-mating-sounds";

const KINDS: Record<string, MatingCallKind> = {
    tom: {slug: "domestic-cat", body: "m", courtship: false},
    queen: {slug: "domestic-cat", body: "m", courtship: false},
    m1: {slug: "long-tailed-macaque", body: "m", courtship: false},
    f1: {slug: "long-tailed-macaque", body: "m", courtship: false},
    s1: {slug: "ball-python", body: "r", courtship: false},
    s2: {slug: "ball-python", body: "r", courtship: false},
    st: {slug: "red-deer", body: "m", courtship: false},
    hi: {slug: "red-deer", body: "m", courtship: false}
};
const kindOf = (id: string) => KINDS[id] ?? null;
const PLAN = {approach: [0, 30], act: [30, 42], after: [42, 50]} as const;
const act = (key: string, a: string, b: string, t0 = 1000): MatingCallAct => ({key, a, b, t0, male: a, plan: PLAN});

function run(acts: MatingCallAct[], from: number, to: number, step = 1 / 30) {
    const clock = new MatingCallClock();
    const heard: Array<{t: number; id: string; within?: number; type: string}> = [];
    for (let t = from; t <= to; t += step) for (const c of clock.due(acts, t, kindOf)) heard.push({t, id: c.id, within: c.within, type: c.type});
    return {clock, heard};
}

test("each act's calls start once, at their moments, from the right animal, inside their part", () => {
    const {heard} = run([act("cats", "tom", "queen"), act("macaques", "m1", "f1"), act("deer", "st", "hi"), act("snakes", "s1", "s2")], 999, 1052);
    const by = (id: string) => heard.filter((h) => h.id === id);
    // The queen's cry as he withdraws (after; female): once, in the after part.
    assert.equal(by("queen").length, 1);
    assert.ok(by("queen")[0].t >= 1042 && by("queen")[0].t < 1043);
    assert.equal(by("tom").length, 0);
    // The macaque female's copulation calls in the act (act; female), and each ends before the act does.
    assert.ok(by("f1").length >= 1 && by("f1").length <= 2);
    for (const h of by("f1")) {
        assert.ok(h.t >= 1030 && h.t <= 1042);
        assert.ok(h.within! > 0 && h.t + h.within! <= 1042 + 1e-9);
    }
    // The stag's roars as he courts (approach; male), never in the act.
    assert.ok(by("st").length >= 2);
    for (const h of by("st")) assert.ok(h.t < 1030);
    // Snakes are quiet.
    assert.equal(by("s1").length + by("s2").length, 0);
    for (const h of heard) assert.equal(h.type, "courtship");
    // As many as the rule's own schedule gives the act (a 12 s act: two).
    assert.equal(by("f1").length, matingCalls(PLAN, matingSoundRule("long-tailed-macaque", "m", true), 0).length);
});

test("never twice, never late: a jump past a moment skips it; joining part-way skips what is past", () => {
    const clock = new MatingCallClock();
    const a = act("macaques", "m1", "f1");
    const all = run([a], 999, 1052).heard.filter((h) => h.id === "f1");
    const first = all[0].t;
    // Joined after the first call's moment (more than LATE_S late): not played.
    const joined = clock.due([a], first + LATE_S + 0.2, kindOf);
    assert.equal(joined.length, 0);
    // Asked again at the same moment: nothing new.
    assert.equal(clock.due([a], first + LATE_S + 0.2, kindOf).length, 0);
    // The act gone: forgotten.
    clock.due([], first + 1, kindOf);
    assert.equal(clock.size, 0);
});

test("a bout with a limit ends inside it: the shortest call, or none when none fits", () => {
    const BANK = {calls: [[0, 1.2], [3, 0.4], [6, 2.4], [9, 0.8]] as Array<[number, number]>, grains: [] as Array<[number, number]>, ioi: 0.5};
    const LISTENER: ArkListener = {x: 0, y: 2, z: 0, rightX: 1, rightZ: 0};
    const CALLER = {id: "c1", x: 3, y: 1, z: 4};
    for (let s = 0; s < 40; s++) {
        const at = 10_000 + s * 1000;
        const free = contextBout(CALLER, {type: "courtship", urgency: 0.3}, BANK, LISTENER, at, "high");
        const held = contextBout(CALLER, {type: "courtship", urgency: 0.3, within: 1}, BANK, LISTENER, at, "high");
        assert.ok(free.length >= 1);
        assert.ok(held.length >= 1 && held.length <= free.length);
        for (const c of held) assert.ok(c.at - at + (BANK.calls[c.call][1] / c.rate) * 1000 <= 1000 + 1e-6);
        assert.equal(contextBout(CALLER, {type: "courtship", urgency: 0.3, within: 0.3}, BANK, LISTENER, at, "high").length, 0);
    }
});
