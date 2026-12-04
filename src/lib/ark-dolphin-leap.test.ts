/**
 * Lane PC-FEEL signature movement 14 (owner 12-03: "dolphins leap clear at speed at the surface"): an oceanic dolphin
 * hurrying at the surface porpoises, only at or over the crossover speed (Au & Weihs 1980), at 45 deg, a leap a third of
 * the way (Weihs 2002); steered (every pose passes the server's check) and wild (the same leap on its fast water legs).
 */
import assert from "node:assert/strict";
import test from "node:test";
import {PracticeRoom, type PracticeFrame} from "@/ark-practice/room";
import {NO_INPUT, type ControlInput} from "@/ark-control/movement";
import {abilitiesOf} from "@/ark-control/species";
import {GridTerrain} from "@/lib/ark-control-fixtures";
import {dolphinLeapOf, porpoiseLeap} from "@/ark-scene/locomotion/wing-swim";
import {boutAt, porpoiseBouts, porpoiseHops} from "@/ark-scene/wild-hurdles";
import {hopAt} from "@/ark-scene/wild-hurdles";

test("dolphin leap: oceanic dolphins by family that can reach the crossover; others none; penguins as before", () => {
    const spinner = abilitiesOf("spinner-dolphin");
    assert.ok(spinner.porpoise, "a spinner dolphin porpoises");
    assert.ok(Math.abs((spinner.porpoise!.angle * 180) / Math.PI - 45) < 1e-9, "45 deg (Au & Weihs 1980)");
    assert.equal(spinner.porpoise!.from, 5, "from the crossover, 5 m/s");
    assert.ok(Math.abs(spinner.porpoise!.share - 1 / 3) < 1e-9, "a third of the way (Weihs 2002)");
    assert.ok(abilitiesOf("orca").porpoise, "an orca too");
    assert.equal(abilitiesOf("harbor-porpoise").porpoise, null, "a harbour porpoise is no oceanic dolphin");
    assert.equal(abilitiesOf("humpback-whale").porpoise, null);
    assert.equal(dolphinLeapOf("spinner-dolphin", 4.5), null, "a top swim under the crossover never leaps");
    const adelie = abilitiesOf("adelie-penguin").porpoise!;
    assert.ok(Math.abs((adelie.angle * 180) / Math.PI - 32) < 1e-9 && adelie.share === 0.038 && adelie.from === 0, "the penguin's leap unchanged");
    assert.deepEqual(porpoiseLeap(2.8), porpoiseLeap(2.8, adelie));
});

const SPINNER = {id: "00000000-0000-4000-8000-0000000000d1", slug: "spinner-dolphin", zone: "open_ocean" as const, area: null};

test("dolphin leap, steered: hurrying at the surface it leaps clear, a third of the way, every pose passed; cruising it doesn't", () => {
    const a = abilitiesOf("spinner-dolphin");
    const r = new PracticeRoom({animal: SPINNER, start: {x: 44, z: -45, yaw: 0}, terrain: new GridTerrain(), now: 0});
    let clock = 0;
    const frames: PracticeFrame[] = [];
    const go = (input: ControlInput, seconds: number) => {
        for (let i = 0; i < Math.round(seconds * 60); i++) frames.push(r.step(input, 1 / 60, (clock += 1000 / 60)));
        return frames[frames.length - 1];
    };
    // Up to the surface, cruising: no leap below the crossover.
    go({...NO_INPUT, dirZ: 1, amount: 0.6, vertical: 1}, 3);
    const cruise = frames.length;
    go({...NO_INPUT, dirZ: 1, amount: 0.6}, 4);
    assert.ok(frames.slice(cruise).every((f) => f.clip !== "leap"), `no leap at a cruise (${frames[frames.length - 1].speed.toFixed(2)} m/s)`);
    // Sprinting (Ctrl, or W tapped twice: its burst, over the crossover): it porpoises; running at its cruise it does not.
    const from = frames.length;
    go({...NO_INPUT, dirZ: 1, amount: 1, run: true}, 2);
    assert.ok(frames.slice(from).every((f) => f.clip !== "leap"), "running at its cruise (3 m/s): no leap");
    const sprint = frames.length;
    go({...NO_INPUT, dirZ: 1, amount: 1, run: true, sprint: true}, 10);
    const run = frames.slice(sprint);
    const starts = run.filter((f, i) => f.clip === "leap" && run[i - 1]?.clip !== "leap");
    // (Its burst lasts 3 s of swimming, `SPRINT_BURST_S`, none of it spent in the air: two leaps or more a burst.)
    assert.ok(starts.length >= 2, `porpoises: ${starts.length} leaps`);
    assert.ok(starts.every((f) => f.speed >= 5 - 1e-6), "only at the crossover or over");
    const top = Math.max(...run.filter((f) => f.clip === "leap").map((f) => f.y));
    const leap = porpoiseLeap(a.swim, a.porpoise!);
    assert.ok(top > leap.height * 0.6, `clear of the surface: ${top.toFixed(2)} m (its arc ${leap.height.toFixed(2)} m)`);
    // Over its porpoising (from reaching the crossover to its last landing), the way in the air about a third (Weihs 2002).
    const first = run.findIndex((f) => f.speed >= 5);
    let last = run.length - 1;
    while (last > 0 && run[last].clip !== "leap") last--;
    const span = run.slice(first, last + 1);
    let air = 0;
    for (let i = 1; i < span.length; i++) if (span[i].clip === "leap") air += Math.abs(span[i].z - span[i - 1].z);
    const share = air / Math.abs(span[span.length - 1].z - span[0].z);
    assert.ok(share > 0.25 && share < 0.5, `about a third of the way in the air: ${(share * 100).toFixed(0)}%`);
    assert.equal(frames[frames.length - 1].corrections, 0, "every pose passes the server's check");
});

test("dolphin leap, wild: a fast water leg carries the same leaps (seeded by nothing: its length and speed), a cruise none", () => {
    const p = abilitiesOf("spinner-dolphin").porpoise!;
    const hops = porpoiseHops(p, 60, 60 / 5.17, 0.5)!;
    assert.ok(hops.length >= 5, `${hops.length} leaps over 60 m`);
    const leap = porpoiseLeap(5.17, p);
    for (const h of hops) assert.ok(Math.abs(h.b - h.a - leap.length) < 1e-9 && h.h >= leap.height);
    assert.ok(Math.abs(hops.length * leap.length / 60 - 1 / 3) < 0.1, "a third of the way");
    assert.deepEqual(porpoiseHops(p, 60, 60 / 5.17, 0.5), hops, "the same for every viewer");
    assert.equal(porpoiseHops(p, 60, 60 / 3, 0.5), null, "at a cruise (3 m/s): none");
    // Placed on its arc in the arc's own time.
    const mid = hopAt(hops, 60, 60 / 5.17, ((hops[0].a + hops[0].b) / 2) / 60);
    assert.ok(mid.lift >= 0);
});

test("dolphin leap, wild bouts: a travelling leg keeps its length, time and mean speed, in bursts over the crossover with a leap each between slower glides; seeded", () => {
    const p = abilitiesOf("spinner-dolphin").porpoise!;
    const seeded = (seed: number) => () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
    };
    const total = 120;
    const seconds = total / 2.3;
    const b = porpoiseBouts(p, total, seconds, 1.9, seeded(7))!;
    assert.ok(b, "a travelling leg at 2.3 m/s gets bouts");
    assert.deepEqual(porpoiseBouts(p, total, seconds, 1.9, seeded(7)), b, "the same for every viewer");
    assert.equal(b.segs[0].a, 0);
    assert.equal(b.segs[b.segs.length - 1].b, total, "its length");
    const time = b.segs.reduce((t, s) => t + (s.b - s.a) / s.speed, 0);
    assert.ok(Math.abs(time - seconds) < 1e-6, `its time: ${time.toFixed(3)} against ${seconds.toFixed(3)}`);
    const bursts = b.segs.filter((s) => s.burst);
    assert.ok(bursts.length >= 1 && bursts.length === b.hops.length, `${bursts.length} bursts, a leap each`);
    assert.ok(bursts.every((s) => s.speed >= 5), "bursts at the crossover or over (Au & Weihs 1980)");
    assert.ok(b.segs.filter((s) => !s.burst).every((s) => s.speed < 2.3), "glides slower than its mean");
    // Along it: never back, ends at its end, in the air only in its leaps, and up at the surface in its bursts.
    let last = -1;
    let rose = false;
    for (let i = 0; i <= 2000; i++) {
        const at = boutAt(b, seconds, i / 2000);
        assert.ok(at.d >= last - 1e-9);
        last = at.d;
        if (at.lift > 0) assert.ok(b.hops.some((h) => at.d >= h.a && at.d <= h.b));
        if (at.rise > 0.99) rose = true;
    }
    assert.ok(Math.abs(boutAt(b, seconds, 1).d - total) < 1e-9);
    assert.ok(rose, "rides the surface in a burst");
    // Not travelling (a drift at 0.5 m/s), or a penguin: none.
    assert.equal(porpoiseBouts(p, 30, 60, 1.9, seeded(7)), null);
    assert.equal(porpoiseBouts(abilitiesOf("adelie-penguin").porpoise!, total, seconds, 0.7, seeded(7)), null);
});
