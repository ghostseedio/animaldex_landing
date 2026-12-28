import assert from "node:assert/strict";
import test from "node:test";
import {decodeAppFeatureFlags, devAllFlagsOn, isAppFeatureOn, WEB_FEATURE_FLAGS, withDevOverride} from "@/lib/app-feature-flags";

test("a switch is on only when the server said true; a key never heard of is off", () => {
    const flags = decodeAppFeatureFlags({talk_front_door: true, trades: false, "Bad Key": true, card_packs: "true"});
    assert.deepEqual(flags, {talk_front_door: true, trades: false});
    assert.equal(isAppFeatureOn(flags, "talk_front_door"), true);
    assert.equal(isAppFeatureOn(flags, "trades"), false);
    assert.equal(isAppFeatureOn(flags, "card_packs"), false);
    assert.equal(isAppFeatureOn(decodeAppFeatureFlags({trades: false}), "talk_front_door"), false);
    assert.equal(isAppFeatureOn(decodeAppFeatureFlags(null), "talk_front_door"), false);
    assert.equal(isAppFeatureOn(decodeAppFeatureFlags([true]), "talk_front_door"), false);
    assert.equal(isAppFeatureOn(null, "talk_front_door"), false);
});

test("the development override turns the website's switches on, never in production", () => {
    assert.equal(devAllFlagsOn({NODE_ENV: "development", ANIMALDEX_DEV_ALL_FLAGS: "1"}), true);
    assert.equal(devAllFlagsOn({NODE_ENV: "production", ANIMALDEX_DEV_ALL_FLAGS: "1"}), false);
    assert.equal(devAllFlagsOn({NODE_ENV: "development"}), false);
    const allOn = withDevOverride({trades: false}, true);
    assert.equal(allOn.trades, true);
    assert.equal(allOn.talk_front_door, true);
    assert.equal(allOn.guide_sales, true);
    assert.deepEqual(withDevOverride({talk_front_door: false}, false), {talk_front_door: false});
});

test("the website reads every switch the apps read (iOS AppFeature)", () => {
    assert.deepEqual([...WEB_FEATURE_FLAGS].sort(), ["arena_stakes", "ark_animal_dialogues", "ark_cards", "ark_chat_death_lock", "ark_circle", "ark_dialogue_voices", "ark_gatherings", "ark_needs_ui", "ark_order_replays", "ark_return_stack", "ark_talk_digest", "ark_talk_others", "ark_talk_voices", "bond_chat_intents", "card_packs", "creator_earnings", "guide_sales", "instagram_import", "season", "sponsored_challenges", "talk_front_door", "talk_two_kinds", "trades"]);
});
