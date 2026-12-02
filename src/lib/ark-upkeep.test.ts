import assert from "node:assert/strict";
import test from "node:test";
import {arkUpkeepNoticeAnimals, arkUpkeepNoticeKind, decodeArkUpkeepNotices, decodeArkUpkeepStatus} from "@/lib/ark-upkeep";

const A = "00000000-0000-4000-8000-0000000000a1";
const B = "00000000-0000-4000-8000-0000000000b2";
const C = "00000000-0000-4000-8000-0000000000c3";
const N = "00000000-0000-4000-8000-00000000ee01";

const status = decodeArkUpkeepStatus({
    on: true, credits: 8, period_days: 30, free_days: 7, pro: false, balance: 3,
    animals: [
        {animal_id: A, area: "house", state: "free", species: "Golden Retriever", free_until: "2026-12-04T10:00:00Z", renew: false},
        {animal_id: B, area: "farm", state: "exported", species: "Llama", exported_at: "2026-12-01T10:00:00Z"},
        {animal_id: C, area: "zoo", state: "free", free_until: "2026-12-20T10:00:00Z"}
    ]
})!;

test("upkeep notice kinds from the source key", () => {
    assert.equal(arkUpkeepNoticeKind("ark-upkeep-warn:2026-12-02"), "warn");
    assert.equal(arkUpkeepNoticeKind("ark-upkeep-left:2026-12-02"), "left");
    assert.equal(arkUpkeepNoticeKind("ark-upkeep-catchup:1"), "left");
    assert.equal(arkUpkeepNoticeKind("ark-heart-death:x:1"), null);
    assert.equal(arkUpkeepNoticeKind(null), null);
});

test("the status carries each animal's name", () => {
    assert.equal(status.animals[0].species, "Golden Retriever");
    assert.equal(status.animals[2].species, null);
});

test("a notice's animals: its own list when the server has one", () => {
    const notices = decodeArkUpkeepNotices([{notification_id: N, kind: "left", animal_ids: [B, "nope"]}, {kind: "warn"}]);
    assert.deepEqual(notices, {[N]: [B]});
    assert.deepEqual(arkUpkeepNoticeAnimals(status, "left", notices[N], "2026-12-02T09:00:00Z").map((a) => a.animalId), [B]);
});

test("without a list: a warning's animals ending within 3 days of it; a left notice's animals off the Ark", () => {
    assert.deepEqual(arkUpkeepNoticeAnimals(status, "warn", null, "2026-12-02T09:00:00Z").map((a) => a.animalId), [A]);
    assert.deepEqual(arkUpkeepNoticeAnimals(status, "left", undefined, "2026-12-02T09:00:00Z").map((a) => a.animalId), [B]);
});
