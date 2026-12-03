import assert from "node:assert/strict";
import test from "node:test";
import {arthropodPace as steeredTable} from "@/ark-control/species";
import paces from "@/ark-control/arthropod-paces.json";
import {arthropodPace, behaviourProfile, bodyLengthsPerSecond, groundLengthsPerSecond, groundRunFactor, runFactor} from "@/ark-scene/behaviour-profile";

const table = paces as unknown as {groups: Record<string, [number, number, string]>; species: Record<string, string>};

/**
 * PC-FEEL (coordinator 70, 2026-12-04: "the wild pace: the same table in behaviour-schedule.ts"): in the wild an insect or
 * other arthropod walks and runs at no more than its measured body lengths a second (`arthropod-paces.json`), the same
 * figures the steered paces are held to; every other animal's wild pace is its clip's, as before.
 */
test("PC-FEEL: a wild arthropod walks and runs at its measured lengths a second at most; nothing else changes", () => {
    let held = 0;
    for (const [slug, group] of Object.entries(table.species)) {
        const [walk, run] = table.groups[group];
        const profile = behaviourProfile(slug);
        const ground = groundLengthsPerSecond(profile);
        assert.equal(ground, Math.min(bodyLengthsPerSecond(profile), walk), slug);
        assert.ok(ground * groundRunFactor(profile) <= run + 1e-9, `${slug} runs past ${run} lengths a second`);
        assert.ok(groundRunFactor(profile) >= 1 && groundRunFactor(profile) <= runFactor(profile) + 1e-9, slug);
        assert.deepEqual(steeredTable(slug), arthropodPace(slug), "one table for the steered and the wild paces");
        if (ground < bodyLengthsPerSecond(profile)) held++;
    }
    // (2026-12-04: 80 of the 515, the slow walkers whose clips went faster: caterpillars, millipedes, moths, dragonflies,
    // stick insects, mantises, sea spiders, horseshoe crabs.)
    assert.ok(held >= 60, `held: ${held}`);
    // A caterpillar crawls at about 0.06 of its length a second and never runs (van Griethuijsen & Trimmer 2009).
    const cat = Object.keys(table.species).find((slug) => table.species[slug] === "caterpillar")!;
    assert.equal(groundLengthsPerSecond(behaviourProfile(cat)), 0.06, cat);
    assert.equal(groundRunFactor(behaviourProfile(cat)), 1, cat);
    // Not an arthropod: as before (a fox, a snail, a sparrow).
    for (const slug of ["red-fox", "giant-african-land-snail", "house-sparrow"]) {
        const profile = behaviourProfile(slug);
        assert.equal(arthropodPace(slug), null, slug);
        assert.equal(groundLengthsPerSecond(profile), bodyLengthsPerSecond(profile), slug);
        assert.equal(groundRunFactor(profile), runFactor(profile), slug);
    }
});
