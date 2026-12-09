import assert from "node:assert/strict";
import test from "node:test";
import {coarseNearbyPoint, decodeNearbySpecies} from "@/lib/discover-nearby";
import {storyTeaser} from "@/components/ark-yours/ark-yours-card";

test("P5: the point is coarse and checked", () => {
    assert.deepEqual(coarseNearbyPoint("51.50123", "-0.09876"), {lat: 51.5, lng: -0.1});
    assert.equal(coarseNearbyPoint("0", "0"), null);
    assert.equal(coarseNearbyPoint("95", "0"), null);
    assert.equal(coarseNearbyPoint(null, "1"), null);
});

test("P5: species only, at most three", () => {
    const rows = [1, 2, 3, 4].map((n) => ({species_profile_id: `id${n}`, species_name: `Fox ${n}`, species_slug: "", seen_this_week: n === 1, capturers: 9}));
    const out = decodeNearbySpecies(rows);
    assert.equal(out.length, 3);
    assert.deepEqual(out[0], {speciesProfileId: "id1", speciesName: "Fox 1", speciesSlug: null, seenThisWeek: true});
    assert.equal("capturers" in out[0], false);
});

test("P4: the story teaser is one short sentence", () => {
    assert.equal(storyTeaser("I outran a lion today. Then I slept."), "I outran a lion today.");
    assert.ok(storyTeaser("x".repeat(200)).length <= 110);
});
