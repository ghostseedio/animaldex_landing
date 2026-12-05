import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT} from "@/ark-control/movement";
import {climbWayOf, preyReach, reachNow, REACH_WORDS} from "@/ark-control/hunt-reach";
import {PracticeRoom} from "@/ark-practice/room";
import {GridTerrain} from "@/lib/ark-control-fixtures";

/**
 * Coordinator 70, 12-05 (the owner: a steered tiger's Hunt "stuck" under a limpkin up a tree): Hunt picks only prey it can
 * get at, says why when the nearest is out of reach, and never sticks: out of reach mid-hunt it goes for the next.
 */

const hunter = (slug: string, flies = false) => ({slug, a: abilitiesOf(slug), flies});
const at = (up: number, extra: Partial<{water: number | null; aloft: boolean}> = {}) => ({base: up, ground: 0, water: null, aloft: false, ...extra});

test("a tiger reaches 3.5 m with its leap and swipe: a limpkin 5 m up a tree is out of reach, one on a 3 m limb is not", () => {
    assert.equal(reachNow("sumatran-tiger", abilitiesOf("sumatran-tiger")), 3.5);
    assert.equal(climbWayOf("sumatran-tiger", abilitiesOf("sumatran-tiger")), "scramble");
    assert.equal(preyReach(hunter("sumatran-tiger"), at(5)), "up");
    assert.equal(REACH_WORDS.up, "Up a tree, out of reach");
    assert.equal(preyReach(hunter("sumatran-tiger"), at(3)), null);
    assert.equal(climbWayOf("african-lion", abilitiesOf("african-lion")), "scramble", "lions scramble, whatever its climb move");
    assert.equal(climbWayOf("cheetah", abilitiesOf("cheetah")), "scramble");
    assert.equal(climbWayOf("tiger-snake", {canClimb: false}), "none", "not a cat");
});

test("a jaguar or a clouded leopard climbs well: any height in a tree", () => {
    for (const slug of ["jaguar", "clouded-leopard"]) {
        assert.equal(climbWayOf(slug, abilitiesOf(slug)), "full", slug);
        assert.equal(preyReach(hunter(slug), at(12)), null, slug);
    }
});

test("the water and the air: a tiger takes a duck on the surface, not one under it; nothing in the air but for a flyer", () => {
    assert.equal(preyReach(hunter("sumatran-tiger"), at(-0.2, {water: 0})), null);
    assert.equal(preyReach(hunter("sumatran-tiger"), at(-1.5, {water: 0})), "under");
    assert.equal(preyReach(hunter("sumatran-tiger"), at(2, {aloft: true})), "aloft");
    assert.equal(preyReach(hunter("peregrine-falcon", true), at(30, {aloft: true})), null);
});

const TIGER = {id: "00000000-0000-4000-8000-0000000000c2", slug: "sumatran-tiger", zone: "rainforest" as const, area: null};
const LIMPKIN = {id: "limpkin-1", name: "Limpkin", length: 0.6, flight: 8};
const DEER = {id: "deer-1", name: "Red Deer", length: 2, flight: 30};

test("practice: its prey up a tree mid-hunt: on to the next prey in reach, saying why; none: it stops and says why", () => {
    const r = new PracticeRoom({animal: TIGER, start: {x: 0, z: 0, yaw: 0}, terrain: new GridTerrain(), now: 0});
    let up = false;
    r.setPrey(LIMPKIN, () => ({x: 30, z: 0}), null, (id) => (id === LIMPKIN.id && up ? REACH_WORDS.up : null));
    assert.equal(r.press({kind: "hunt"}, 0).kind, "hunt");
    let t = 0;
    r.step(NO_INPUT, 1 / 60, (t += 16));
    assert.equal(r.hunting, LIMPKIN.id);
    // (It flies up into a tree; a deer is in reach.)
    up = true;
    r.setPrey(DEER, (id) => (id === DEER.id ? {x: 40, z: 0} : {x: 30, z: 0}), null, (id) => (id === LIMPKIN.id ? REACH_WORDS.up : null));
    r.step(NO_INPUT, 1 / 60, (t += 16));
    assert.equal(r.hunting, DEER.id);
    assert.match(r.huntLine ?? "", /^Up a tree, out of reach: the Limpkin · Hunting the Red Deer/);
    // (Alone: the hunt ends, why said; Hunt greyed with the reason the page gives.)
    const q = new PracticeRoom({animal: TIGER, start: {x: 0, z: 0, yaw: 0}, terrain: new GridTerrain(), now: 0});
    q.setPrey(LIMPKIN, () => ({x: 30, z: 0}), null, () => REACH_WORDS.up);
    q.press({kind: "hunt"}, 0);
    q.step(NO_INPUT, 1 / 60, 16);
    assert.equal(q.hunting, null);
    assert.equal(q.huntLine, "Up a tree, out of reach: the Limpkin");
    q.setPrey(null, () => null, "Up a tree, out of reach: the Limpkin");
    assert.equal(q.refusal({kind: "hunt"}), "Up a tree, out of reach: the Limpkin");
});

test("the scene: Hunt's prey drawn (a model, or a token at its schedule's place), sensed, eaten, in reach; the steered one's own place from its puppet", () => {
    const scene = readFileSync("src/ark-scene/index.ts", "utf8");
    const pick = scene.slice(scene.indexOf("        practicePrey: (id: string, within?: number) => {"), scene.indexOf("        practicePreyAt: (id: string) => {"));
    for (const rule of ["const here = me ? ownMiddle(me) : null;", "preyMiddle(e, here)", "canEat(", "senseNow(me, e, \"prey\")", "preyReach(hunter,", "preyWhy.set(id,"]) assert.ok(pick.includes(rule), rule);
    assert.match(scene, /const there = preyMiddle\(e\);/, "senses read a token's place");
    const live = readFileSync("src/ark-scene/control/index.ts", "utf8");
    assert.match(live, /const beyond = this\.targets\.preyReach\?\.\(h\.target\.id\)/);
    assert.match(live, /this\.targets\.preyWhy\?\.\(\) \?\? HUD_WORDS\.greyed\.noPrey/);
});
