import assert from "node:assert/strict";
import test from "node:test";
import {AWASH_SINK, floatLine, liesAwash, stillFloatBand, swimDepth, waterSpec, fitInWater} from "@/ark-scene/sea-depth";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";

const CROCS = ["saltwater-crocodile", "american-alligator", "spectacled-caiman", "mugger-crocodile", "siamese-crocodile", "philippine-crocodile", "american-crocodile"];

test("crocodiles (12): who lies awash is the kind's water data (a crocodilian), never a list; a duck or an otter floats as before", () => {
    for (const slug of CROCS) assert.equal(liesAwash(behaviourProfile(slug).water), true, slug);
    for (const slug of ["mallard", "eurasian-otter", "capybara", "grass-snake"]) assert.equal(liesAwash(behaviourProfile(slug).water), false, slug);
});

test("crocodiles (12): floating still, only the top of its head is out (eyes and nostrils); swimming, its head and back", () => {
    const band = swimDepth("saltwater-crocodile", "wetland")!;
    assert.ok(band, "a crocodile has a float band");
    assert.equal(band.sink, floatLine("croc"));
    const still = stillFloatBand(band)!;
    assert.equal(still.sink, AWASH_SINK);
    assert.ok(AWASH_SINK > floatLine("croc"), "lower than when it swims");
    // On 2 m of water, a body drawn 0.6 m tall: 3 cm of it out, against 9 cm swimming.
    const tall = 0.6;
    const out = (b: typeof band) => fitInWater(waterSpec(b, -2, 0, 0, 0, 0), tall).base + tall;
    assert.ok(Math.abs(out(still) - tall * (1 - AWASH_SINK)) < 0.02, `awash: ${out(still)}`);
    assert.ok(out(band) > out(still) + 0.04, "swimming rides higher");
    const duck = swimDepth("mallard", "wetland");
    assert.equal(stillFloatBand(duck), duck, "any other floater: as it is");
});
