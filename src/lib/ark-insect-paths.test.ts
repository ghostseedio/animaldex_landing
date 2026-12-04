/**
 * Lane PC-FEEL item 4 (owner 12-04: "different flying handling for mosquitoes and normal flies; mosquitoes are
 * omnidirectional and random, they don't fly in straight lines"): each flying insect's path by its kind, steered (the
 * shared mover, and the server lets its turns through) and wild (the scene's seeded offsets about the engine's route).
 */
import assert from "node:assert/strict";
import test from "node:test";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT, startMover, stepMover, type ControlInput, type MoveContext} from "@/ark-control/movement";
import {newMotion, validatePose} from "@/ark-control/validate";
import {GridTerrain} from "@/lib/ark-control-fixtures";
import {airTurnRateOf, insectPathOf, insectPathOffset, SACCADE_RATE} from "@/ark-scene/locomotion/insect-paths";

const terrain = new GridTerrain();
const T0 = 1_000_000;

test("insect paths: each kind's style from its family; birds keep theirs", () => {
    assert.equal(insectPathOf("mosquito"), "erratic");
    assert.equal(insectPathOf("house-fly"), "saccade");
    assert.equal(insectPathOf("bluebottle-fly"), "saccade");
    assert.equal(insectPathOf("western-honey-bee"), "saccade");
    assert.equal(insectPathOf("common-hoverfly"), "hover");
    assert.equal(insectPathOf("yam-hawk-moth"), "hover");
    assert.equal(insectPathOf("monarch-butterfly"), "bob");
    assert.equal(insectPathOf("geometer-moth"), "zigzag");
    assert.equal(insectPathOf("common-darter"), "hawk");
    assert.equal(insectPathOf("house-sparrow"), null);
    assert.equal(abilitiesOf("house-sparrow").insectPath, null);
    assert.equal(abilitiesOf("house-fly").airTurnRate, SACCADE_RATE);
    assert.equal(airTurnRateOf(null, 4), 3.2);
});

type Track = Array<{x: number; z: number; yaw: number}>;
/** Steer with the same stick for both: east for 1.5 s, then north for 1.5 s, then let go for 1 s. */
function fly(slug: string, path?: "erratic"): {track: Track; rejected: string[]} {
    const base = abilitiesOf(slug);
    // (The mosquito is not a voyage kind, so its behaviour data has no flight: the house fly's body with its path.)
    const a = path ? {...base, insectPath: path, airTurnRate: airTurnRateOf(path, base.turnRate)} : base;
    const c: MoveContext = {a, facts: {id: "a", slug, zone: "grassland", area: null, enclosure: null}, terrain, sig: null, smooth: true};
    let s = startMover({x: 0, y: 3, z: 0, yaw: 0, mode: "air"}, c);
    s = {...s, switchUntil: -1};
    const m = newMotion({x: 0, y: 3, z: 0, yaw: 0, pitch: 0, roll: 0, mode: "air", clip: "flap", speed: 0}, T0);
    const track: Track = [];
    const rejected: string[] = [];
    const stick = (t: number): ControlInput => (t < 1.5 ? {...NO_INPUT, dirX: 1, amount: 1, flap: true} : t < 3 ? {...NO_INPUT, dirZ: 1, amount: 1, flap: true} : {...NO_INPUT, flap: true});
    for (let i = 1; i <= 240; i++) {
        s = stepMover(s, stick(i / 60), 1 / 60, c);
        track.push({x: s.x, z: s.z, yaw: s.yaw});
        if (i % 6 !== 0) continue;
        const now = T0 + Math.round((i / 60) * 1000);
        const v = validatePose(m, {seq: (m.last.seq + 1) & 0xffff, t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, roll: s.roll, mode: s.mode, clip: s.clip, speed: s.speed, flags: 0}, now, c);
        if (v.kind === "reject") rejected.push(`${(i / 60).toFixed(2)} ${v.reason}`);
    }
    return {track, rejected};
}

/** The largest distance of a run of points from the straight line through its ends (m). */
function bend(points: Track): number {
    const a = points[0];
    const b = points[points.length - 1];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return Math.max(...points.map((p) => Math.abs((p.x - a.x) * (b.z - a.z) - (p.z - a.z) * (b.x - a.x)) / l));
}

test("insect paths, steered: the same stick, a mosquito goes any way at once in jinks, a house fly straight with its turns in snaps", () => {
    const fly1 = fly("house-fly");
    const mosq = fly("house-fly", "erratic");
    assert.deepEqual(fly1.rejected, [], "the server lets the fly's saccades through");
    assert.deepEqual(mosq.rejected, [], "and the mosquito's jinks");
    // The house fly faces north and is asked east: it snaps round within a tenth of a second, then holds straight.
    const snapAt = fly1.track.findIndex((p) => Math.abs(p.yaw - Math.PI / 2) < 0.05);
    assert.ok(snapAt >= 0 && snapAt <= 6, `snapped round in ${snapAt} frames`);
    assert.ok(bend(fly1.track.slice(20, 85)) < 0.01, `straight east between turns (bend ${bend(fly1.track.slice(20, 85))} m)`);
    // The mosquito moves east from its first frame without turning first, and its way is never a straight line.
    assert.ok(mosq.track[5].x > Math.abs(mosq.track[5].z) * 0.3, `east at once (${mosq.track[5].x.toFixed(3)}, ${mosq.track[5].z.toFixed(3)})`);
    assert.ok(Math.abs(mosq.track[5].yaw) < 0.3, "without facing east first");
    assert.ok(bend(mosq.track.slice(20, 85)) > 5 * bend(fly1.track.slice(20, 85)) + 0.01, `jinks off the line (bend ${bend(mosq.track.slice(20, 85)).toFixed(3)} m)`);
    // Let go: the fly hangs where it is, the mosquito keeps jittering on the spot.
    const still = (t: Track) => Math.hypot(t[239].x - t[200].x, t[239].z - t[200].z);
    const travelled = (t: Track) => t.slice(201, 240).reduce((d, p, i) => d + Math.hypot(p.x - t[200 + i].x, p.z - t[200 + i].z), 0);
    assert.ok(travelled(mosq.track) > 0.05, `the mosquito keeps moving (${travelled(mosq.track).toFixed(3)} m)`);
    assert.ok(still(mosq.track) < travelled(mosq.track), "round about where it was");
});

test("insect paths, wild: seeded (the same for every viewer), bounded by its size, a fly's runs straight between snaps", () => {
    const L = 0.02;
    for (const style of ["erratic", "saccade", "hover", "bob", "zigzag", "hawk"] as const) {
        for (let t = 0; t < 20; t += 0.37) {
            const a = insectPathOffset(style, 123.4, 1.7e9 + t, L, 1);
            assert.deepEqual(a, insectPathOffset(style, 123.4, 1.7e9 + t, L, 1), `${style} seeded`);
            assert.ok(Math.hypot(a.side, a.up, a.along) < 6 * L && Math.abs(a.yaw) <= 1.2, `${style} within its size at ${t}`);
        }
    }
    // A fly's side offset is a straight line within a segment (its second difference ~0 away from the corners).
    let straight = 0;
    let corners = 0;
    for (let i = 0; i < 400; i++) {
        const t = 1.7e9 + i * 0.01;
        const side = (dt: number) => insectPathOffset("saccade", 9.1, t + dt, L, 1).side;
        const dd = Math.abs(side(0.01) - 2 * side(0) + side(-0.01));
        if (dd < 1e-6) straight++;
        else corners++;
    }
    assert.ok(straight > 300 && corners > 0, `straight runs ${straight}, corners ${corners}`);
    // Seeds differ: two mosquitoes don't move as one.
    assert.notDeepEqual(insectPathOffset("erratic", 1, 1.7e9, L, 0), insectPathOffset("erratic", 2, 1.7e9, L, 0));
});
