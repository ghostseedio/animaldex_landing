/**
 * SURFACES 12-04 (coordinator 70; pc-feel resume8 item 0, owner: "increase the ostrich's speed; it should be relative to
 * the stats we keep for each animal"): a steered animal's run and sprint come from its kind's stored figures, on the page
 * and the server alike (`species.ts` abilitiesOf, read by `rules.ts` capFor).
 */
import assert from "node:assert/strict";
import test from "node:test";
import topSpeeds from "@/ark-control/top-speeds.json";
import {abilitiesOf, cruiseShare, runCover, RUN_CLIP_MOST} from "@/ark-control/species";
import {capFor} from "@/ark-control/rules";
import {behaviourProfile, PACE_CAP, runFactor, bodyLengthsPerSecond} from "@/ark-scene/behaviour-profile";
import {arkBody, arkStats} from "@/ark-scene/stats";
import {intelProfile} from "@/ark-scene/intelligence-profile";
import {sprintPace} from "@/ark-scene/locomotion/flee";

const kmh = (v: number) => v * 3.6;

test("the ostrich: walk as its clip, run about 50 km/h (inside its run clip's 56 km/h), sprint its stated 70 km/h; the server's caps the same", () => {
    assert.ok(kmh(runCover("ostrich", arkBody({model_slug: "ostrich"}, intelProfile("ostrich").plan).display, 2)!) > 50, "its run clip carries the run with its feet on the ground");
    const a = abilitiesOf("ostrich");
    assert.equal(kmh(a.sprint), 70, "the catalogue's 'around 70 kilometres per hour'");
    assert.ok(Math.abs(kmh(a.run) - 70 * cruiseShare(88)) < 1e-9 && Math.abs(kmh(a.run) - 50) < 0.5, `run ${kmh(a.run).toFixed(1)} km/h`);
    assert.equal(capFor(a, "ground", "sprint", null), a.sprint);
    assert.equal(capFor(a, "ground", "run", null), a.run);
    assert.equal(capFor(a, "ground", "walk", null), a.walk);
});

test("every stated top speed is a steered sprint; the rest keep L1's for their size and stat", () => {
    const stated = (topSpeeds as unknown as {species: Record<string, [number, string]>}).species;
    for (const [slug, [figure]] of Object.entries(stated)) {
        const a = abilitiesOf(slug);
        if (a.run > 0) assert.ok(Math.abs(kmh(a.sprint) - Math.max(figure, kmh(a.run))) < 1e-9, `${slug} sprint ${kmh(a.sprint)}`);
    }
    for (const slug of ["cheetah", "plains-zebra", "gray-wolf"]) {
        const plan = intelProfile(slug).plan;
        assert.equal(abilitiesOf(slug).sprint, sprintPace({plan, slug, length: arkBody({model_slug: slug}, plan).display, speedStat: arkStats({model_slug: slug}).speed}));
    }
});

test("the run by the stat: a faster kind keeps up more of its top; never under its run clip, past what its feet cover, or over its sprint", () => {
    assert.ok(cruiseShare(100) > cruiseShare(50) && cruiseShare(50) > cruiseShare(0));
    assert.equal(cruiseShare(null), cruiseShare(50));
    for (const slug of ["ostrich", "emu", "cheetah", "african-lion", "plains-zebra", "gray-wolf", "african-bush-elephant", "domestic-goat", "red-fox", "komodo-dragon", "pronghorn", "domestic-horse", "european-rabbit"]) {
        const a = abilitiesOf(slug);
        const p = behaviourProfile(slug);
        const D = arkBody({model_slug: slug}, intelProfile(slug).plan).display;
        const clipRun = bodyLengthsPerSecond(p) * D * PACE_CAP * runFactor(p);
        assert.ok(a.run <= a.sprint + 1e-9, `${slug}: run ${kmh(a.run)} over its sprint ${kmh(a.sprint)}`);
        const plan = intelProfile(slug).plan;
        const cover = runCover(slug, D, arkBody({model_slug: slug}, plan).metres) ?? (clipRun / PACE_CAP) * RUN_CLIP_MOST;
        assert.ok(a.run <= Math.max(cover, clipRun) + 1e-9, `${slug}: run ${kmh(a.run)} past what its rig's feet cover ${kmh(cover)}`);
        assert.ok(a.run >= Math.min(clipRun, a.sprint) - 1e-9, `${slug}: under its own run clip`);
    }
    // (The elephant: its run clip had it running 43 km/h, over L1's 29 for its size; now held to its top.)
    const e = abilitiesOf("african-bush-elephant");
    assert.ok(kmh(e.run) <= kmh(e.sprint) && kmh(e.run) < 31);
});

test("a rig's cover: the faster of its run and gallop, by distance at most 3.5 times the clip and the cadence cap; none without a rig clip", () => {
    // (The zebra's run clip: 3.02 body lengths a second, 0.317 s a cycle; its gallop (STRUGGLE): 8.468, 0.3322 s; 6 cycles a
    // second at its size: the gallop's 8.468 x 1.993 lengths a second, the faster.)
    assert.ok(Math.abs(runCover("plains-zebra", 2, 1.5)! - 8.468 * Math.min(3.5, 0.3322 * 6) * 2) < 1e-9);
    assert.equal(runCover("no-such-kind", 2, 1.5), null);
});
