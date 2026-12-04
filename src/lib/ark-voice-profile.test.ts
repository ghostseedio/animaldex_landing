import assert from "node:assert/strict";
import test from "node:test";
import {ARK_CARRY_TIER, boutLength, callVoicing, DOMESTIC_DOG_PROFILE_ID, voiceCarry, voiceProfile} from "@/lib/ark-voice-profile";

test("voice profile: a dog breed barks as a dog (its kind's voice, A1), by the voice it calls with", () => {
    assert.equal(voiceProfile({voiceSpeciesProfileId: DOMESTIC_DOG_PROFILE_ID, slug: "beagle", plan: "mammal"}).group, "dog");
    assert.equal(voiceProfile({voiceSpeciesProfileId: DOMESTIC_DOG_PROFILE_ID.toUpperCase(), slug: "pug"}).group, "dog");
    assert.equal(voiceProfile({slug: "domestic-dog"}).group, "dog");
    // Not dogs: the prairie dog, the raccoon dog, the dogfish, the bulldog bat.
    for (const slug of ["black-tailed-prairie-dog", "raccoon-dog", "portuguese-dogfish", "greater-bulldog-bat"]) assert.notEqual(voiceProfile({slug}).group, "dog", slug);
});

test("voice profile: each group by its slug or plan; the seldom callers keep the old rate", () => {
    const g = (slug: string, plan?: string) => voiceProfile({slug, plan}).group;
    assert.equal(g("common-blackbird", "bird"), "songbird");
    assert.equal(g("european-robin", "flying_bird"), "songbird");
    assert.equal(g("canada-goose", "bird"), "waterfowl");
    assert.equal(g("mallard", "bird"), "waterfowl");
    assert.equal(g("domestic-chicken", "bird"), "fowl");
    assert.equal(g("american-bullfrog", "frog"), "frog");
    assert.equal(g("common-midwife-toad"), "frog");
    assert.equal(g("house-cricket", "flying_insect"), "night_insect");
    assert.equal(g("cow", "mammal"), "cattle");
    assert.equal(g("domestic-sheep"), "sheep_goat");
    assert.equal(g("african-lion"), "big_cat");
    assert.equal(g("gray-wolf"), "howler_canid");
    assert.equal(g("siamang", "primate"), "singing_primate");
    assert.equal(g("rainbow-lorikeet", "bird"), "parrot");
    assert.equal(g("grey-heron", "bird"), "default");
    assert.equal(g("bald-eagle", "bird"), "default");
    assert.equal(g("meerkat", "mammal"), "default");
    assert.equal(voiceProfile({slug: "meerkat"}).rate, null);
});

test("voice profile: the hours each group calls most (dawn chorus, night frogs and crickets, dusk parrots, lions at night)", () => {
    const at = (slug: string, h: number, plan?: string) => voiceProfile({slug, plan}).diel(h);
    // Songbirds: the dawn chorus well above midday.
    assert.ok(at("common-blackbird", 6, "bird") > 2 * at("common-blackbird", 13, "bird"));
    // Frogs and crickets: night far above noon.
    assert.ok(at("american-bullfrog", 21) > 5 * at("american-bullfrog", 12));
    assert.ok(at("house-cricket", 22) > 10 * at("house-cricket", 12));
    // Parrots at the dusk roost; a rooster around dawn; lions at night.
    assert.ok(at("rainbow-lorikeet", 19) > 2 * at("rainbow-lorikeet", 13));
    assert.ok(at("rooster", 6) > 4 * at("rooster", 14));
    assert.ok(at("african-lion", 23) > 4 * at("african-lion", 13));
    // A cicada by day only.
    assert.ok(at("periodical-cicada", 13) > 10 * at("periodical-cicada", 23));
});

test("voice profile: a dog barks every minute or so in bouts; a lion carries far, a cricket near", () => {
    const dog = voiceProfile({slug: "domestic-dog"});
    assert.ok(dog.rate! * dog.diel(12) >= 0.8, "a dog's bouts a minute by day");
    // The dog's bank: two clips of 3.4 and 4.5 s of barking: one clip a bout. A bank of short barks: a few.
    assert.equal(boutLength(dog, 3.9, 0.5), 1);
    assert.ok(boutLength(dog, 0.4, 0.5) >= 3);
    assert.equal(boutLength(voiceProfile({slug: "meerkat"}), 0.3, 0.9), 1);
    const lion = voiceCarry(voiceProfile({slug: "african-lion"}), "high");
    const robin = voiceCarry(voiceProfile({slug: "european-robin", plan: "bird"}), "high");
    const cricket = voiceCarry(voiceProfile({slug: "house-cricket"}), "high");
    const old = voiceCarry(voiceProfile({slug: "meerkat"}), "high");
    assert.ok(Math.abs(old.ref - 4) < 1e-9, "90 dB: the old reference distance");
    assert.ok(lion.ref > 3 * robin.ref && lion.max > robin.max && robin.max > cricket.max);
    assert.ok(lion.max <= 160 && cricket.max >= 25);
    // A lower tier hears less far.
    assert.ok(voiceCarry(voiceProfile({slug: "african-lion"}), "low").max < lion.max * ARK_CARRY_TIER.medium);
});

test("voice profile: a dog barks more with others close by (a passer-by), at most three times as often; a meerkat does not", () => {
    const dog = voiceProfile({slug: "domestic-dog"});
    const clips = [[0, 3.4], [3.7, 4.5]] as const;
    const alone = callVoicing(dog, clips, "awake", 12, 0)!;
    const company = callVoicing(dog, clips, "awake", 12, 2)!;
    const crowd = callVoicing(dog, clips, "awake", 12, 20)!;
    assert.ok(company.perMinute > alone.perMinute * 2);
    assert.equal(crowd.perMinute, alone.perMinute * 3);
    assert.equal(alone.clipSeconds, 4.5, "the bank's middle clip");
    assert.equal(callVoicing(dog, clips, "asleep", 12, 5)!.perMinute, 0);
    assert.ok(callVoicing(dog, clips, "resting", 12, 0)!.perMinute < alone.perMinute / 2);
    assert.equal(callVoicing(voiceProfile({slug: "meerkat"}), clips, "awake", 12, 5), null);
    assert.equal(voiceProfile({slug: "common-blackbird", plan: "bird"}).startle, 0);
});
