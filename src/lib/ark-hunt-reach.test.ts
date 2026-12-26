import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT} from "@/ark-control/movement";
import {climbWayOf, preyReach, reachNow, REACH_WORDS, swipeReachOf} from "@/ark-control/hunt-reach";
import {PracticeRoom} from "@/ark-practice/room";
import {GridTerrain} from "@/lib/ark-control-fixtures";

/**
 * Coordinator 70, 12-05 (the owner: a steered tiger's Hunt "stuck" under a limpkin up a tree): Hunt picks only prey it can
 * get at, says why when the nearest is out of reach, and never sticks: out of reach mid-hunt it goes for the next.
 */

const hunter = (slug: string, flies = false) => ({slug, a: abilitiesOf(slug), flies});
const at = (up: number, extra: Partial<{water: number | null; aloft: boolean}> = {}) => ({base: up, ground: 0, water: null, aloft: false, ...extra});

test("a tiger reaches 4.6 m scrambling up a trunk (3.5 m with its leap and swipe): a limpkin 5 m up a tree is out of reach, one on a 3 m limb is not", () => {
    assert.equal(reachNow("sumatran-tiger", abilitiesOf("sumatran-tiger")), 4.6);
    assert.equal(swipeReachOf("sumatran-tiger", abilitiesOf("sumatran-tiger")), 3.5);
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

/**
 * Stage B (coordinator 70, 12-05): a prey over what it reaches standing is got at in its own way, the catch only from
 * there. A tiger leaps and swipes at one within 3.5 m (Sunquist 1981 / Karanth 2003: limbs at about 3 m with a rear-up
 * swipe); scrambles up the trunk at one within 4.6 m; else it is out of reach and the hunt says so.
 */
const BENGAL = {id: "00000000-0000-4000-8000-0000000000c2", slug: "bengal-tiger", zone: "rainforest" as const, area: null};
const PERCHED = {id: "perched-1", name: "Limpkin", length: 0.6, flight: 8};

function reachRun(prey: {x: number; z: number; up: number}, start: {x: number; z: number}, seconds = 12, rigClips = ["idle", "walk", "run", "pounce", "bite", "eat", "leap"], seen?: (f: ReturnType<PracticeRoom["step"]>, ground: number) => void, after = 0) {
    const terrain = new GridTerrain();
    const r = new PracticeRoom({animal: BENGAL, start: {...start, yaw: Math.atan2(prey.x - start.x, prey.z - start.z)}, terrain, now: 0});
    r.setClips((name) => rigClips.includes(name));
    const caught: {t: number; mode: string; clip: string; y: number}[] = [];
    const lines: string[] = [];
    const modes = new Set<string>();
    let maxY = -Infinity;
    const mover = () => (r as unknown as {mover: {mode: string; clip: string; y: number}}).mover;
    r.onCaught = () => caught.push({t, mode: mover().mode, clip: mover().clip, y: mover().y});
    r.setPrey(PERCHED, () => ({...prey}));
    let t = 0;
    assert.equal(r.press({kind: "hunt"}, t).kind, "hunt");
    let more = after;
    for (let i = 0; i < 60 * seconds && (!caught.length || more-- > 0); i++) {
        const f = r.step(NO_INPUT, 1 / 60, (t += 1000 / 60));
        seen?.(f, terrain.height(f.x, f.z));
        modes.add(mover().mode);
        maxY = Math.max(maxY, mover().y);
        if (r.huntLine && lines.at(-1) !== r.huntLine) lines.push(r.huntLine);
    }
    return {r, caught, lines, modes, maxY};
}

test("stage B: a limpkin 2.5 m up (over its standing reach, inside its 3.5 m swipe): the tiger leaps at it, and the catch is in the leap", () => {
    const {caught, lines} = reachRun({x: 12, z: 0, up: 2.5}, {x: 0, z: 0});
    assert.ok(lines.some((l) => l === "Leaping at the Limpkin"), lines.join(" | "));
    assert.equal(caught.length, 1, lines.join(" | "));
    assert.equal(caught[0].clip, "leap", `caught in its leap: ${JSON.stringify(caught[0])}`);
});

test("stage B: a limpkin 4.2 m up a tree (over its swipe, inside its scramble): the tiger takes hold of the trunk and goes up; the catch is from there", () => {
    // (GridTerrain's tree: its trunk the cell at x 5, z −20; climbable cells round it, climbTop 8 m.)
    const {caught, lines, modes, maxY} = reachRun({x: 6.5, z: -19.5, up: 4.2}, {x: -4, z: -19.5});
    assert.ok(lines.some((l) => l === "Scrambling up at the Limpkin"), lines.join(" | "));
    assert.ok(modes.has("climb"), Array.from(modes).join(","));
    assert.equal(caught.length, 1, lines.join(" | "));
    assert.equal(caught[0].mode, "climb");
    const a = abilitiesOf("bengal-tiger");
    assert.ok(caught[0].y - 0.5 + a.height * 1.1 >= 4.2, `up at it: ${caught[0].y}`);
    assert.ok(maxY - 0.5 <= a.climbTopM! + 0.05, `no higher than its scramble: ${maxY}`);
});

test("stage B drawn: its leap at a perched prey plays its posed leap_swipe, drawn on the ground (the clip's own rise); up the trunk, its clamber", () => {
    const posed = ["idle", "walk", "run", "pounce", "bite", "eat", "leap", "leap_swipe", "clamber"];
    const leap: {clip: string | null; up: number}[] = [];
    reachRun({x: 12, z: 0, up: 2.5}, {x: 0, z: 0}, 12, posed, (f, ground) => {
        if (f.clips?.[0] === "leap_swipe") leap.push({clip: f.clips[0], up: f.y - ground});
        else if (leap.length) assert.notEqual(f.clip, "leap", "the swipe holds till it is down");
    }, 90);
    assert.ok(leap.length > 5, `leap_swipe frames: ${leap.length}`);
    assert.ok(leap.every((l) => l.up < 0.01), `on the ground: ${JSON.stringify(leap.slice(0, 3))}`);
    const climb: string[] = [];
    reachRun({x: 6.5, z: -19.5, up: 4.2}, {x: -4, z: -19.5}, 12, posed, (f) => {
        // (Climbing at it; its catch moment's show after, as on the ground.)
        if (f.mode === "climb" && f.behaviour === null) climb.push(f.clips?.[0] ?? "none");
    });
    assert.ok(climb.length > 5 && climb.every((c) => c === "clamber"), climb.slice(0, 5).join(","));
    // A rig without them: the mover's own clips (the list falls through: the scene plays the first its rig has).
    const plain: (readonly string[] | null)[] = [];
    reachRun({x: 12, z: 0, up: 2.5}, {x: 0, z: 0}, 12, undefined, (f) => {
        if (f.clip === "leap") plain.push(f.clips);
    }, 90);
    assert.ok(plain.length > 0 && plain.every((c) => c?.[1] === "leap"), JSON.stringify(plain[0]));
});

test("stage B: a limpkin 6 m up: out of its reach; the hunt says so and ends (no next prey)", () => {
    const {caught, lines, r} = reachRun({x: 12, z: 0, up: 6}, {x: 0, z: 0});
    assert.equal(caught.length, 0);
    assert.ok(lines.some((l) => l === `${REACH_WORDS.up}: the Limpkin`), lines.join(" | "));
    assert.equal(r.hunting, null);
});

test("stage B: 4.2 m up with no trunk at hand: it tries for 6 s, then it is out of reach", () => {
    const {caught, lines} = reachRun({x: 12, z: 0, up: 4.2}, {x: 0, z: 0}, 20);
    assert.equal(caught.length, 0);
    assert.ok(lines.some((l) => l === `${REACH_WORDS.up}: the Limpkin`), lines.join(" | "));
});

test("stage B: a scrambler's climb stops at its climbTopM, in the mover and in the server's rules", () => {
    const a = abilitiesOf("bengal-tiger");
    assert.ok(a.canClimb && a.climbTopM! > 3.5 && a.climbTopM! < 3.8, `bengal climbTopM ${a.climbTopM}`);
    assert.ok(Math.abs(a.climb - (0.3 / 1.1) * a.D) < 1e-9, `the clamber clip's pace: ${a.climb}`);
    const lion = abilitiesOf("african-lion");
    assert.ok(lion.climbTopM! < a.climbTopM!, "a lion's scramble is lower");
    assert.equal(abilitiesOf("jaguar").climbTopM, undefined, "a full climber has no cap");
    const mover = readFileSync("src/ark-control/movement.ts", "utf8");
    assert.match(mover, /Math\.min\(Math\.max\(cell\.climbTop, 0\), a\.climbTopM \?\? Infinity\)/);
    const rules = readFileSync("src/ark-control/rules.ts", "utf8");
    assert.match(rules, /Math\.min\(Math\.max\(cell\.climbTop, 0\), a\.climbTopM \?\? Infinity\) \+ 0\.3/);
});

test("stage B: a scrambler never climbs by running into a trunk (a sprinting cheetah braking by a tree stays on the ground); asked, it does", () => {
    const mover = readFileSync("src/ark-control/movement.ts", "utf8");
    // (Nor does an order's walk of any kind, which keeps to its feet: `input.feet`.)
    assert.match(mover, /input\.climb \? holdAt\(ctx, s\.x, s\.z\) : !input\.feet && a\.climbTopM === undefined && input\.amount > AUTO_CLIMB_PUSH && holdAhead\(/);
});
