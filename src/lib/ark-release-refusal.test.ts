import test from "node:test";
import assert from "node:assert/strict";
import {ARK_LIFE_WORDS_EN} from "@/lib/ark-capture-lives";
import {arkReleaseRefusalLine, arkReleaseWhen} from "@/lib/ark-release-refusal";

const NOW = Date.parse("2026-12-10T08:00:00Z");
const line = (reasons: string[], extra: {alone?: boolean | null; nextAt?: string | null} = {}) =>
    arkReleaseRefusalLine({reasons, alone: extra.alone ?? null, nextAt: extra.nextAt ?? null, animal: "Red Fox", locale: "en", now: NOW}, ARK_LIFE_WORDS_EN);

test("not_now: alone says it is the only one; otherwise the general line", () => {
    assert.equal(line(["not_now"], {alone: true}), "It's the only Red Fox in the Ark, so it can't be released yet. Once another arrives, you can.");
    assert.equal(line(["not_now"], {alone: false}), "It can't be released right now. Try again in a few days.");
    assert.equal(line(["not_now"]), "It can't be released right now. Try again in a few days.");
});

test("first match in the contract's order wins", () => {
    assert.equal(line(["cooldown_day", "recovering"]), ARK_LIFE_WORDS_EN.releaseRecovering);
    assert.equal(line(["under_13", "card_in_trade"]), ARK_LIFE_WORDS_EN.releaseInTrade);
    assert.equal(line(["lives_with_people"]), "It lives with people, so it stays in town.");
    assert.equal(line(["pair_full"]), "You already have two Red Fox in the wild, the most one player can have.");
    assert.equal(line(["kind_full"]), "The wild has as many Red Fox as it can feed. Once there's room, you can release it.");
    assert.equal(line(["predators_full"]), ARK_LIFE_WORDS_EN.releasePredatorsFull);
});

test("dated reasons fill the date or time from next_at, and fall back without one", () => {
    assert.equal(line(["care_wait"], {nextAt: "2026-12-14T12:00:00Z"}), "It's still settling in after coming back. You can release it from Dec 14.");
    assert.equal(line(["cooldown_kind"], {nextAt: "2026-12-16T12:00:00Z"}), "One release of each kind a week. Next one Dec 16.");
    assert.equal(line(["cooldown_day"], {nextAt: "2026-12-10T13:00:00Z"}), "One release a day. You can release again in 5 hours.");
    assert.equal(line(["cooldown_day"]), ARK_LIFE_WORDS_EN.releaseLater);
    assert.equal(line(["care_wait"], {nextAt: "2026-12-01T00:00:00Z"}), ARK_LIFE_WORDS_EN.releaseLater);
});

test("unknown or unlisted reasons give no line", () => {
    assert.equal(line([]), null);
    assert.equal(line(["unavailable"]), null);
    assert.equal(line(["something_new"]), null);
});

test("arkReleaseWhen rounds up to minutes, hours or days", () => {
    assert.equal(arkReleaseWhen("2026-12-10T08:20:00Z", "en", NOW), "in 20 minutes");
    assert.equal(arkReleaseWhen("2026-12-12T08:00:00Z", "en", NOW), "in 2 days");
});
