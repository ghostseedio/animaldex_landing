/**
 * Lane SURFACES (coordinator 70, 12-04, resume14 item 2.4; PC-FEEL resume8 item 4): a penguin pushed down a snowy or
 * icy slope lies on its belly and toboggans (`locomotion/toboggan.ts`, Wilson et al. 1991), faster than it walks, every
 * pose accepted by the server's check; up the slope, on grass, or anyone else: as before.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT, startMover, stepMover, type ControlInput, type MoveContext} from "@/ark-control/movement";
import {newMotion, validatePose} from "@/ark-control/validate";
import {GridTerrain} from "@/lib/ark-control-fixtures";
import {SNOW_LINE_V3} from "@/ark-scene/snow";
import {tobogganAt, pushesPerMetre, SNOW_FROM_M, slopeDeg, snowUnder, tobogganer, tobogganRatio, toboggans, TOBOGGAN_MAX_RATIO} from "@/ark-scene/locomotion/toboggan";

const T0 = 1_000_000;
const GRADE = Math.tan((8 * Math.PI) / 180);

/** The fixture with an 8° slope falling east (+x) across its ice (z over 20, polar) and across grass (z 12 to 18). */
class SlopeTerrain extends GridTerrain {
    ground(x: number, z: number): number {
        if (x > -25 && x < 25 && (z > 20 || (z > 12 && z < 18))) return 0.5 + (25 - x) * GRADE;
        return super.ground(x, z);
    }
}

function run(slug: string, z: number, dirX: number, seconds = 4) {
    const terrain = new SlopeTerrain();
    const a = abilitiesOf(slug);
    const c: MoveContext = {a, facts: {id: `t-${slug}`, slug, zone: "polar", area: null, enclosure: null, pen: null}, terrain, sig: null, smooth: true};
    const x0 = dirX > 0 ? -15 : 15;
    let s = startMover({x: x0, y: terrain.ground(x0, z), z, yaw: dirX > 0 ? Math.PI / 2 : -Math.PI / 2, mode: "ground"}, c);
    const m = newMotion(s, T0);
    const clips = new Map<string, number>();
    const rejected: string[] = [];
    let fastest = 0;
    for (let i = 1; i <= seconds * 60; i++) {
        const steer: ControlInput = {...NO_INPUT, dirX, amount: 1};
        s = stepMover(s, steer, 1 / 60, c);
        clips.set(s.clip, (clips.get(s.clip) ?? 0) + 1);
        fastest = Math.max(fastest, s.speed);
        if (i % 6 !== 0) continue;
        const now = T0 + Math.round((i / 60) * 1000);
        const v = validatePose(m, {seq: (m.last.seq + 1) & 0xffff, t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, roll: s.roll, mode: s.mode, clip: s.clip, speed: s.speed, flags: 0}, now, c);
        if (v.kind === "reject") rejected.push(`${(i / 60).toFixed(2)} ${v.reason} ${s.clip} ${s.speed.toFixed(2)}`);
    }
    return {s, clips, rejected, fastest, a};
}

test("the figures: Wilson et al. 1991, and the snow line as the scene draws it", () => {
    assert.equal(SNOW_FROM_M, SNOW_LINE_V3.north);
    assert.ok(Math.abs(tobogganRatio(0) - 0.75 / 0.53) < 1e-9);
    assert.ok(Math.abs(tobogganRatio(-10) - 1.03 / 0.61) < 1e-9);
    assert.ok(Math.abs(TOBOGGAN_MAX_RATIO - tobogganRatio(-30)) < 1e-9);
    assert.ok(Math.abs(pushesPerMetre(0) - 2.17) < 1e-9 && pushesPerMetre(-18) === 0);
    assert.ok(slopeDeg(1, 10) < -5.6 && slopeDeg(1, 10) > -5.8);
    assert.ok(toboggans(-3, false) && !toboggans(-2, false) && toboggans(-2, true) && !toboggans(-0.5, true));
    assert.ok(snowUnder("polar", 0) && snowUnder("mountains", 50) && !snowUnder("mountains", 30));
    for (const slug of ["emperor-penguin", "adelie-penguin", "king-penguin", "gentoo-penguin"]) assert.ok(tobogganer(slug) && abilitiesOf(slug).toboggan, slug);
    for (const slug of ["red-fox", "mallard", "harbour-seal"]) assert.ok(!abilitiesOf(slug).toboggan, slug);
});

test("a penguin pushed down a snowy slope toboggans, faster than it walks; every pose accepted", () => {
    for (const slug of ["emperor-penguin", "adelie-penguin"]) {
        const r = run(slug, 30, 1);
        assert.deepEqual(r.rejected, [], slug);
        assert.ok((r.clips.get("slither") ?? 0) > 120, `${slug} slides: ${JSON.stringify(Array.from(r.clips))}`);
        const want = r.a.walk * tobogganRatio(-8);
        assert.ok(r.fastest > r.a.walk * 1.3 && r.fastest <= Math.max(want, r.a.run) + 1e-6, `${slug} ${r.fastest} walk ${r.a.walk} want ${want}`);
    }
});

test("up the slope, down a grassy one, or another kind: it walks as before", () => {
    const up = run("emperor-penguin", 30, -1);
    assert.equal(up.clips.get("slither") ?? 0, 0, "uphill");
    assert.deepEqual(up.rejected, []);
    const grass = run("emperor-penguin", 15, 1);
    assert.equal(grass.clips.get("slither") ?? 0, 0, "on grass");
    const fox = run("red-fox", 30, 1);
    assert.equal(fox.clips.get("slither") ?? 0, 0, "a fox");
});

test("a wild one slides on its trip by the same rule: down the snowy slope, not up it, not on grass", () => {
    const t = new SlopeTerrain();
    const h = (x: number, z: number) => t.ground(x, z);
    const zone = (x: number, z: number) => t.cell(x, z)?.zone ?? "grassland";
    assert.ok(tobogganAt(0, 30, Math.PI / 2, false, h, zone), "down the ice");
    assert.ok(!tobogganAt(0, 30, -Math.PI / 2, false, h, zone), "up the ice");
    assert.ok(!tobogganAt(0, 30, 0, false, h, zone), "across it");
    assert.ok(!tobogganAt(0, 15, Math.PI / 2, false, h, zone), "down the grass");
});
