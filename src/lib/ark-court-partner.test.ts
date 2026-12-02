import assert from "node:assert/strict";
import test from "node:test";
import {arkCourtPartners} from "./ark-court-partner";

const a = (id: string, species: string, sex: string | null, island: "wild" | "town" = "wild") => ({id, species_profile_id: species, model_slug: species, island, area: null, sex});

test("a lone animal, or one with only its own sex about, has no one to court", () => {
    const got = arkCourtPartners([a("o1", "ostrich", "m"), a("p1", "peafowl", "m"), a("p2", "peafowl", "m"), a("d1", "duck", "m"), a("d2", "duck", "f"), a("d3", "duck", "f", "town")], true);
    assert.deepEqual(Array.from(got).sort(), ["d1", "d2"]);
});

test("unknown sexes pair with anyone of their kind on the island", () => {
    assert.deepEqual(Array.from(arkCourtPartners([a("x1", "snail", null), a("x2", "snail", null)], false)).sort(), ["x1", "x2"]);
});
