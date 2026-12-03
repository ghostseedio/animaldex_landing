import assert from "node:assert/strict";
import test from "node:test";
import {jumpOf, landSpace} from "@/ark-control/jump";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT} from "@/ark-control/movement";
import {hudButtons} from "@/ark-scene/control/hud";
import {frameInput} from "@/ark-scene/control/input";
import {puppetAt} from "@/ark-scene/control/mover";

/**
 * PC-FEEL item 5 (coordinator 70, 2026-12-04: "the Hop act, plus beetle flight on Space"): a hopper by its data (its own
 * text or its family's cited prior: behaviours.json "hop") jumps on Space, an insect too; a beetle whose text says it
 * flies takes off on Space, as a bird does; a kind that does neither keeps Space as it was, and gets no Jump button.
 */
const space = {...NO_INPUT, takeoff: true, vertical: 1};

test("PC-FEEL item 5: Space on land: a flyer takes off, a jumper jumps, anything else as before", () => {
    // A beetle that flies by its own words (goliath beetle: "flying most in the warmest hours") and the jewel beetle by its
    // family's prior: Space takes it up.
    for (const slug of ["goliath-beetle", "jewel-beetle", "house-sparrow"]) {
        const a = abilitiesOf(slug);
        assert.ok(a.canFly, `${slug} flies`);
        const out = landSpace(a, "ground", space);
        assert.equal(out.takeoff, true, slug);
        assert.ok(!out.jump, slug);
    }
    // A hopper that does not fly: Space is its jump (a hare, a kangaroo, a flea, a grasshopper by its family's prior).
    for (const slug of ["european-rabbit", "red-kangaroo", "cat-flea", "desert-locust"]) {
        const a = abilitiesOf(slug);
        assert.ok(!a.canFly && jumpOf(a), `${slug} jumps and does not fly`);
        const out = landSpace(a, "ground", space);
        assert.equal(out.jump, true, slug);
        assert.equal(out.takeoff, false, slug);
        assert.equal(out.vertical, 0, slug);
        // In the water or up a tree, Space is up, as before.
        assert.equal(landSpace(a, "swim", space), space, slug);
    }
    // One that neither flies nor jumps (a snail): as it was.
    const snail = abilitiesOf("giant-african-land-snail");
    assert.equal(jumpOf(snail), null);
    assert.equal(landSpace(snail, "ground", space), space);
});

test("PC-FEEL item 5: an insect hopper's jump is a locust's, 20 of its lengths to 1 m; a flea's is measured", () => {
    const locust = abilitiesOf("desert-locust");
    const j = jumpOf(locust)!;
    assert.equal(j.kind, "invertebrate_hop");
    assert.ok(Math.abs(j.length - Math.min(20 * locust.D, 1)) < 1e-9 && j.height <= 0.25 + 1e-9, JSON.stringify(j));
    const flea = jumpOf(abilitiesOf("cat-flea"))!;
    assert.deepEqual([flea.height, flea.length], [0.18, 0.33]);
    // A beetle that does not hop has none (it flies instead).
    assert.equal(jumpOf(abilitiesOf("goliath-beetle")), null);
});

test("PC-FEEL item 5: the HUD's Jump is there only for a jumper on its feet that does not fly; its press is a jump", () => {
    const ids = (slug: string, mode: Parameters<typeof hudButtons>[1]) => {
        const a = abilitiesOf(slug);
        return hudButtons(a, mode, jumpOf(a) !== null).map((b) => b.id);
    };
    assert.ok(ids("european-rabbit", "ground").includes("jump"));
    assert.ok(!ids("european-rabbit", "swim").includes("jump"));
    assert.ok(!ids("goliath-beetle", "ground").includes("jump") && ids("goliath-beetle", "ground").includes("takeoff"));
    assert.ok(!ids("giant-african-land-snail", "ground").includes("jump"));
    const frame = {keys: new Set<string>(), edges: new Set<string>(), held: new Set<never>(), pressed: new Set(["jump" as const]), stick: null, pad: null, sprintLatch: false};
    assert.equal(frameInput(frame, 0).jump, true);
});

test("PC-FEEL item 7: a steered jump's pose says leaping (its rig's leap plays); any other clip does not", () => {
    const pose = {x: 0, y: 0.2, z: 0, yaw: 0, pitch: 0, mode: "ground" as const, moving: true, grounded: false};
    assert.equal(puppetAt({...pose, clip: "leap"}).leaping, true);
    assert.equal(puppetAt({...pose, clip: "walk"}).leaping, undefined);
    assert.equal(puppetAt(pose).leaping, undefined);
});
