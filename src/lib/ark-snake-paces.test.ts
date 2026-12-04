/**
 * Lane SURFACES (coordinator 70 for the owner, 2026-12-05: "the ball python slithers too fast; fix it and other snakes
 * maybe; it should be in line with the stats"). Every snake's steered walk, hurry and sprint and its wild trip pace
 * are held to its measured crawl, hurried crawl and burst (`ark-control/snake-paces.json`, cited per group); a snake
 * hurries (it hurried at its walk); its slither wave goes by the distance it covers, so it slows with it.
 */
import assert from "node:assert/strict";
import test from "node:test";

import paces from "@/ark-control/snake-paces.json";
import {abilitiesOf} from "@/ark-control/species";
import {behaviourProfile, groundLengthsPerSecond, groundRunFactor, snakePace} from "@/ark-scene/behaviour-profile";
import {intelProfile} from "@/ark-scene/intelligence-profile";
import {leglessCycles, newLeglessMemory} from "@/ark-scene/locomotion/legless";
import {locoStyle} from "@/ark-scene/locomotion/styles";
import {arkBody} from "@/ark-scene/stats";

const TABLE = paces as unknown as {groups: Record<string, [number, number, number, string]>; species: Record<string, [number, number, number, string]>};
const kmh = (v: number) => v * 3.6;
const lengthOf = (slug: string) => arkBody({model_slug: slug}, intelProfile(slug).plan).display;

test("every snake group is cited, and every snake that slithers has a row", () => {
    for (const [group, row] of Object.entries(TABLE.groups)) {
        assert.ok(row[0] > 0 && row[0] <= row[1] && row[1] <= row[2], `${group}: walk <= hurry <= burst`);
        assert.ok(row[3].length > 40, `${group}: its source`);
    }
    for (const slug of ["ball-python", "black-mamba", "king-cobra", "corn-snake", "reticulated-python", "western-diamondback-rattlesnake", "sidewinder", "desert-horned-viper", "red-sided-garter-snake", "yellow-lipped-sea-krait", "boomslang"]) {
        assert.ok(TABLE.species[slug], `${slug} in the table`);
    }
    for (const slug of Object.keys(TABLE.species)) {
        const mode = locoStyle(slug, intelProfile(slug).plan).legless;
        assert.ok(mode === "lateral" || mode === "rectilinear" || mode === "sidewind", `${slug} slithers (${mode})`);
    }
});

test("steered: every snake walks, hurries and bursts at most at its measured paces; it hurries faster than it walks", () => {
    for (const [slug, row] of Object.entries(TABLE.species)) {
        const group = TABLE.groups[row[3]];
        const a = abilitiesOf(slug);
        assert.ok(a.walk <= group[0] * 1.01, `${slug} walk ${kmh(a.walk).toFixed(2)} km/h <= ${kmh(group[0]).toFixed(2)}`);
        assert.ok(Math.abs(a.run - group[1]) < 0.01 || a.run === a.walk, `${slug} run ${kmh(a.run).toFixed(2)} km/h = ${kmh(group[1]).toFixed(2)}`);
        assert.ok(a.sprint <= group[2] + 1e-2 && a.sprint >= a.run - 1e-6, `${slug} sprint`);
        assert.ok(a.run > a.walk, `${slug} hurries faster than it walks`);
        assert.equal(a.hurries, false, `${slug} no longer hurries at its walk`);
    }
    // The owner's snake: a ball python about 1-1.6 km/h.
    const bp = abilitiesOf("ball-python");
    assert.ok(kmh(bp.walk) >= 0.8 && kmh(bp.walk) <= 1.1, `ball python walk ${kmh(bp.walk).toFixed(2)} km/h`);
    assert.ok(kmh(bp.run) <= 1.65 && kmh(bp.sprint) <= 1.65, `ball python hurry ${kmh(bp.run).toFixed(2)} km/h`);
    // The fastest: a black mamba hurries at about 11 km/h and bursts at up to 16.
    const bm = abilitiesOf("black-mamba");
    assert.ok(kmh(bm.run) >= 10 && kmh(bm.sprint) <= 16.5, `black mamba ${kmh(bm.run).toFixed(1)} / ${kmh(bm.sprint).toFixed(1)} km/h`);
});

test("wild: every snake's trip pace is at most its measured crawl, and it hurries at its hurried crawl", () => {
    for (const [slug, row] of Object.entries(TABLE.species)) {
        const group = TABLE.groups[row[3]];
        const profile = behaviourProfile(slug);
        const L = lengthOf(slug);
        const walk = groundLengthsPerSecond(profile) * L;
        assert.ok(walk <= group[0] * 1.01, `${slug} wild walk ${kmh(walk).toFixed(2)} km/h`);
        const run = walk * groundRunFactor(profile);
        assert.ok(Math.abs(run - Math.max(group[1], walk)) < 0.01, `${slug} wild hurry ${kmh(run).toFixed(2)} km/h`);
        assert.ok(snakePace(slug), slug);
    }
    assert.equal(snakePace("red-fox"), null);
});

test("its slither wave slows with it: by the distance covered, a ball python's under 0.6 cycles a second at its walk (it was 1.4-1.9)", () => {
    const hz = (mode: "lateral" | "rectilinear", speed: number, L: number) => {
        const m = newLeglessMemory(0);
        for (let i = 0; i < 120; i++) leglessCycles(m, mode, speed / 60, 1 / 60, L);
        const from = m.cycles;
        for (let i = 0; i < 60; i++) leglessCycles(m, mode, speed / 60, 1 / 60, L);
        return m.cycles - from;
    };
    const bp = abilitiesOf("ball-python");
    assert.ok(hz("rectilinear", bp.walk, lengthOf("ball-python")) < 0.6);
    // Faster goes with more cycles: the wave is never fast at a crawl.
    assert.ok(hz("lateral", 0.3, 1.2) < hz("lateral", 0.75, 1.2));
});
