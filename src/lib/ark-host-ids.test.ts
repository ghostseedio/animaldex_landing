import "@/lib/ark-world-v2-first";
import assert from "node:assert/strict";
import test from "node:test";
import {setArkWorld} from "@/ark-scene/world";
import {hostIndex, hostName, hostNames, HOST_CHUNK_STRIDE, parseHost, worldCell} from "@/ark-scene/host-ids";

/**
 * WORLD-LAYOUT streaming (b): the scenery's hosts by chunk on v3 (`host-ids.ts`). v2 keeps `decor<i>` (its atlas and
 * fingerprint); v3 names each host by its chunk's place in the world and its rank there: unique, parsed back to its
 * item, and unchanged in every other chunk when one chunk's scenery changes.
 */

test("v2: hosts are named by index, as before", async () => {
    setArkWorld("v2");
    const {worldDecor, forestFill} = await import("@/ark-scene/decor");
    const decor = worldDecor();
    assert.deepEqual(hostNames("decor", decor).slice(0, 3), ["decor0", "decor1", "decor2"]);
    assert.equal(hostName("fill", forestFill(), 7), "fill7");
    assert.equal(hostIndex(decor, 5), 5);
});

test("v3: hosts by chunk are unique, parse back to their item, and keep their names when another chunk changes", async () => {
    setArkWorld("v3");
    const {worldDecor, forestFill} = await import("@/ark-scene/decor");
    const {jungleTrees} = await import("@/ark-scene/islands/wild/jungle");
    for (const [prefix, list] of [["decor", worldDecor()], ["fill", forestFill()], ["jungle", jungleTrees()]] as const) {
        assert.ok(list.length > 10, prefix);
        const names = hostNames(prefix, list);
        assert.equal(new Set(names).size, names.length, `${prefix}: unique`);
        names.forEach((name, i) => {
            const parsed = parseHost(name)!;
            assert.equal(parsed.prefix, prefix);
            assert.equal(hostIndex(list, parsed.number), i);
            assert.equal(Math.floor(parsed.number / HOST_CHUNK_STRIDE), worldCell(list[i].x, list[i].z));
            assert.equal(hostName(prefix, list, i), name);
        });
        // One chunk's items gone (as when that chunk's land changes): every other item keeps its name.
        const cell = worldCell(list[0].x, list[0].z);
        const kept = list.filter((item) => worldCell(item.x, item.z) !== cell);
        const before = new Map(list.map((item, i) => [item, names[i]]));
        const after = hostNames(prefix, kept);
        kept.forEach((item, i) => assert.equal(after[i], before.get(item), `${prefix}: renamed outside the changed chunk`));
    }
    setArkWorld("v2");
});
