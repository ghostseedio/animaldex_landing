/**
 * Lane SURFACES (coordinator 70, 12-04, resume14 item 2.2; PC-FEEL resume8 item 2): kangaroos and wallabies walk on five
 * legs slow and hop fast (`locomotion/macropod.ts`; Dawson & Taylor 1973: red kangaroos pentapedal at 1 to 6 km/h,
 * hopping from between 6 and 7 km/h). The kinds from the stored taxonomy (`macropod-gaits.json`); the mover's speeds
 * (page and server: `ark-control/species.ts`) and the scene's clip share the module.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {abilitiesOf} from "@/ark-control/species";
import {hopSwitchSpeed, macropodGait, macropodHops, macropodPaces, pentapedalStride, PENTAPEDAL_TO_HOP_MS} from "@/ark-scene/locomotion/macropod";
import {arkBody} from "@/ark-scene/stats";
import {intelProfile} from "@/ark-scene/intelligence-profile";

test("the kinds by genus and family: the large kangaroos and wallabies on five legs, the rest of the family hop", () => {
    assert.equal(macropodGait("red-kangaroo"), "pentapedal");
    assert.equal(macropodGait("red-necked-wallaby"), "pentapedal");
    assert.equal(macropodGait("agile-wallaby"), "pentapedal");
    for (const slug of ["quokka", "dusky-pademelon", "yellow-footed-rock-wallaby", "matschies-tree-kangaroo", "eastern-bettong"]) assert.equal(macropodGait(slug), "hop", slug);
    for (const slug of ["european-rabbit", "desert-kangaroo-rat", "red-fox"]) assert.equal(macropodGait(slug), null, slug);
});

test("the switch at 6.5 km/h for the red kangaroo's stored 1.2 m, at the same Froude number for other lengths", () => {
    assert.ok(Math.abs(hopSwitchSpeed(1.2) - PENTAPEDAL_TO_HOP_MS) < 1e-9);
    assert.ok(PENTAPEDAL_TO_HOP_MS > 6 / 3.6 && PENTAPEDAL_TO_HOP_MS < 7 / 3.6);
    // v ∝ √L: a body a quarter as long switches at half the speed.
    assert.ok(Math.abs(hopSwitchSpeed(0.3) - PENTAPEDAL_TO_HOP_MS / 2) < 1e-9);
    assert.ok(Math.abs(pentapedalStride(1.2) - 0.8) < 1e-9);
    // Five legs under it, the hop over it, held near the edge.
    assert.equal(macropodHops("pentapedal", 1.6, 1.2, false), false);
    assert.equal(macropodHops("pentapedal", 1.9, 1.2, false), true);
    assert.equal(macropodHops("pentapedal", 1.6, 1.2, true), true, "hopping, it keeps hopping down to 0.85 of the switch");
    assert.equal(macropodHops("pentapedal", 1.4, 1.2, true), false);
});

test("steered (page and server alike): its walk is on five legs, its run a hop, for every macropod", () => {
    for (const slug of ["red-kangaroo", "red-necked-wallaby", "agile-wallaby", "parma-wallaby", "quokka", "dusky-pademelon"]) {
        const a = abilitiesOf(slug);
        const D = arkBody({model_slug: slug}, intelProfile(slug).plan).display;
        const at = hopSwitchSpeed(D);
        assert.ok(a.run >= 1.25 * at - 1e-9 && a.sprint >= a.run, `${slug}: run ${a.run} sprint ${a.sprint} switch ${at}`);
        if (macropodGait(slug) === "pentapedal") assert.ok(a.walk <= 0.85 * at + 1e-9 && !macropodHops("pentapedal", a.walk, D, false), `${slug}: walk ${a.walk}`);
        assert.ok(macropodHops(macropodGait(slug)!, a.run, D, false), `${slug} hops at its run`);
    }
    // A run it already had is kept when it is a hop.
    assert.deepEqual(macropodPaces("hop", 1.5, 3.4, 0.9), {walk: 1.5, run: 3.4});
});

test("a rig's own five-legged walk (`pentapedal`, ANIMATIONS 12-04) plays from its rows: feet planted, no driver over it", async () => {
    const {feetCarryClip} = await import("@/ark-scene/grounding/base");
    const {CLIP_NO_PLANT} = await import("@/ark-scene/locomotion/layer");
    const {GAIT_CLIPS} = await import("@/ark-scene/locomotion/legged");
    const {LAND_DRIVER_CLIPS} = await import("@/ark-scene/locomotion/land-drivers");
    assert.equal(feetCarryClip("pentapedal"), true);
    assert.equal(CLIP_NO_PLANT.has("pentapedal"), false);
    assert.equal(GAIT_CLIPS.has("pentapedal"), false);
    assert.equal(LAND_DRIVER_CLIPS.has("pentapedal"), false);
});
