import assert from "node:assert/strict";
import test from "node:test";
import {hangFromBranch, hangSeed, hangsWhereItLands, HangTurn, HANG_GRIP_M} from "@/ark-scene/locomotion/bat-hang";
import {HANG_EASE} from "@/ark-scene/grounding/hang";
import {abilitiesOf} from "@/ark-control/species";
import {PracticeRoom, type PracticeFrame} from "@/ark-practice/room";
import {NO_INPUT} from "@/ark-control/movement";
import {GridTerrain} from "@/lib/ark-control-fixtures";
import type {CanopyPoint} from "@/ark-practice/canopy-walk";

test("bats hang (13): who hangs is the kind's flight data (Chiroptera's), not a list", () => {
    for (const slug of ["egyptian-fruit-bat", "common-vampire-bat", "large-flying-fox", "kuhls-pipistrelle-bat"]) assert.equal(hangsWhereItLands(slug, abilitiesOf(slug).canFly), true, slug);
    for (const slug of ["house-sparrow", "barn-owl", "red-fox", "three-toed-sloth"]) assert.equal(hangsWhereItLands(slug, abilitiesOf(slug).canFly), false, slug);
});

test("bats hang (13): from its feet under the branch, head down, its body a length below; the turn eased both ways", () => {
    const L = 0.15;
    const at = {x: 2, z: -1, yaw: 0.4, base: 3, pitch: 0, moving: false};
    const hung = hangFromBranch(at, 1, L, 10, hangSeed("bat-1"));
    assert.ok(Math.abs(hung.pitch! - Math.PI / 2) < 0.07, `head down: ${hung.pitch}`);
    // Its middle half a length under its feet, its feet just under the branch's top.
    const feet = 3 - HANG_GRIP_M;
    assert.ok(hung.base! < feet - L * 0.45 && hung.base! > feet - L * 0.55, `under its feet: ${hung.base}`);
    assert.ok(Math.hypot(hung.x - 2, hung.z + 1) < L * 0.1, "straight under the branch");
    assert.equal(hangFromBranch(at, 0, L, 10, 0.3), at, "not turned: as drawn");
    const turn = new HangTurn();
    assert.equal(turn.step(true, 100), 0);
    assert.ok(turn.step(true, 100 + HANG_EASE / 2) > 0.3 && turn.step(true, 100 + HANG_EASE / 2) < 0.7);
    assert.equal(turn.step(true, 100 + HANG_EASE), 1);
    turn.step(false, 200);
    assert.ok(turn.step(false, 200 + HANG_EASE / 2) < 0.7, "letting go eases back");
    assert.equal(turn.step(false, 200 + HANG_EASE + 0.01), 0);
});

const BRANCH: CanopyPoint = {id: "b1", host: "t1", x: 0, y: 3, z: 0, nx: 0, ny: 1, nz: 0, r: 0.6, blade: false, tag: "branch"};
const BAT = {id: "00000000-0000-4000-8000-0000000000ba", slug: "egyptian-fruit-bat", zone: "grassland" as const, area: null};

test("bats hang (13), practice: coming down onto a branch it holds it still (the hang is drawn from that); pushed, it lets go and flies, never walks the top", () => {
    const r = new PracticeRoom({animal: BAT, start: {x: 0.05, z: 0, yaw: 0, y: 3.4}, terrain: new GridTerrain(), now: 0, canopy: (x, z, rad) => (Math.hypot(x, z) <= rad + 0.6 ? [BRANCH] : [])});
    let t = 0;
    let f: PracticeFrame = r.step(NO_INPUT, 1 / 60, 0);
    for (let i = 0; i < 600 && !(f.mode === "climb" && f.surface); i++) f = r.step({...NO_INPUT, land: true, vertical: -1}, 1 / 60, (t += 1000 / 60));
    assert.equal(f.mode, "climb", "it took the branch");
    for (let i = 0; i < 30; i++) f = r.step(NO_INPUT, 1 / 60, (t += 1000 / 60));
    assert.equal(f.moving, false, "held still there: hanging");
    const y = f.y;
    f = r.step({...NO_INPUT, dirX: 1, amount: 1}, 1 / 60, (t += 1000 / 60));
    for (let i = 0; i < 20 && f.mode === "climb"; i++) f = r.step({...NO_INPUT, dirX: 1, amount: 1}, 1 / 60, (t += 1000 / 60));
    assert.equal(f.mode, "air", "pushed: it lets go into flight");
    assert.ok(Math.abs(f.y - y) < 1, "from where it hung");
});
