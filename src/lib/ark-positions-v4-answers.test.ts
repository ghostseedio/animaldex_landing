import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import test from "node:test";
import {v4AnswersDigest} from "@/lib/ark-positions-v4-answers";

/**
 * WORLD-LAYOUT stage 5 (coordinator, 2026-12-02): the v5 module (habitat bands, POSITIONS_VERSION 5) reads atlas v4
 * and answers as v4's did, byte for byte: homeCentre, homeOf and forayAt for every species of atlas.json, every zone it
 * lives in, 11 slots, 2 ranks and 5 foray steps. The digest was made with POSITIONS_VERSION 4's positions.ts
 * (world-town 6a14cfd6); a v3 world's voyage reads atlas-v3.json, today's reads atlas.json and moves nowhere.
 */
// Per platform (see ark-world-v2-identical.test.ts: Node's Math functions differ in the last bit between platforms): the
// darwin-arm64 digest is v4's own; linux-x64's (GitHub CI) was recorded 2026-12-03 from the code that still gives the
// darwin-arm64 one.
const V4_DIGESTS: Record<string, string> = {
    "darwin-arm64": "1003f96887893313009dd1fc1fb38841a0cffcf4543fc426f7c4df9922dd93e5",
    "linux-x64": "05704094fb07b49e5788feb945451d08627de27aa8b8146d2f01afd7e8797b50",
};
const PLATFORM = `${process.platform}-${process.arch}`;
const V4_ANSWERS = {digest: V4_DIGESTS[PLATFORM], cases: 57772};

test("atlas v4 through this positions.ts: every species' homes and forays as POSITIONS_VERSION 4 answered them", {skip: V4_ANSWERS.digest ? false : `no v4 digest for ${PLATFORM}`}, () => {
    const atlas = JSON.parse(readFileSync(join(process.cwd(), "src/ark-scene/positions/atlas.json"), "utf8"));
    assert.deepEqual(v4AnswersDigest(atlas), V4_ANSWERS);
});
