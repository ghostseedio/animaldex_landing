// Web twin of AnimalDex supabase/functions/_shared/ark-orders/order-offers.test.ts (lane CHAT-TUNE, 2026-12-19; node:test): the real orders the one
// next chip may name, from the animal's own act list in its real state.
import assert from "node:assert/strict";
import test from "node:test";
import {canDo} from "@/ark-scene/will/vocab";
import {speciesSlugs} from "@/ark-scene/will/species";
import type {AnimalState, PlaceId} from "@/ark-scene/will/types";
import {vocabularyOf} from "@/lib/ask-animaldex/ark-orders/acts";
import {ORDER_OFFERS_MOST, orderOffers} from "@/lib/ask-animaldex/ark-orders/order-offers";

const STATE: AnimalState = {
    energy: 1, hunger: 0.8, stage: "adult", steered: false, dormant: false, zone: "wetland", hunters_here: true,
    predators_near: ["american-alligator"], group_n: 0, hazards: []
};
const NEVER = ["go_to", "go_to_biome", "wander_off", "follow", "warn_group", "fight", "hunt", "court", "challenge", "seek_mate", "not_now_mate", "welcome", "approach"];

function offers(slug: string, over: Partial<AnimalState> = {}) {
    const vocabulary = vocabularyOf(slug, {befriend: true});
    assert.ok(vocabulary, `no vocabulary for ${slug}`);
    return {vocabulary: vocabulary!, list: orderOffers({vocabulary: vocabulary!, state: {...STATE, zone: vocabulary!.species.zone, ...over}})};
}

test("a great egret with a hunter near is offered an act of its own, holding still, hiding and a place of cover", () => {
    const acts = offers("great-egret").list.map((o) => o.act);
    assert.ok(acts.includes("preen_stretch"), acts.join(","));
    assert.ok(acts.includes("stay") && acts.includes("hide") && acts.includes("go_to:cover"), acts.join(","));
    assert.ok(acts.indexOf("preen_stretch") < acts.indexOf("stay"));
    // (Its rig has no movement for wading and spearing: asked for, it is still an order; offered, nobody would see it.)
    assert.ok(!acts.includes("wade_spear") && vocabularyOf("great-egret", {befriend: true})!.ids.includes("wade_spear"), acts.join(","));
});

test("never a warning, a fight, a hunt, courting, a wander, travel or anything aimed at another animal; each is something it can do now", () => {
    let checked = 0;
    for (const slug of speciesSlugs()) {
        const vocabulary = vocabularyOf(slug, {befriend: true});
        if (!vocabulary) continue;
        checked++;
        const list = orderOffers({vocabulary, state: {...STATE, zone: vocabulary.species.zone}});
        assert.ok(list.length <= ORDER_OFFERS_MOST, `${slug}: ${list.length}`);
        assert.equal(new Set(list.map((o) => o.act)).size, list.length, `${slug}: an act twice`);
        for (const offer of list) {
            assert.ok(offer.words.length > 0, `${slug}: ${offer.act} has no words`);
            assert.ok(!NEVER.includes(offer.act), `${slug}: offers ${offer.act}`);
            const place = offer.act.startsWith("go_to:") ? offer.act.slice("go_to:".length) as PlaceId : undefined;
            assert.equal(canDo(place ? "go_to" : offer.act, vocabulary.profile, {...STATE, zone: vocabulary.species.zone}, place), null, `${slug}: ${offer.act}`);
            assert.ok(place ? vocabulary.places.includes(place) : vocabulary.ids.includes(offer.act), `${slug}: ${offer.act} not in its act list`);
        }
    }
    assert.ok(checked > 100, `only ${checked} kinds checked`);
});

test("its real state decides: dormant for the season, only rest, sleep or hide; the water is never offered to a body that lives in it, nor where none is near enough", () => {
    const dormant = offers("great-egret", {dormant: true}).list.map((o) => o.act);
    assert.ok(dormant.every((act) => ["rest", "sleep", "hide"].includes(act)), dormant.join(","));
    assert.equal(offers("goldfish").list.map((o) => o.act).includes("go_to:water"), false);
    const fox = (zone: AnimalState["zone"]) => offers("red-fox", {zone}).list.map((o) => o.act).includes("go_to:water");
    assert.ok(fox("seashore") && fox("wetland") && !fox("woodland"));
});

test("where it is kept: what makes no sense there is not offered, living free all of it is", () => {
    const acts = (slug: string, home?: string) => orderOffers({
        vocabulary: vocabularyOf(slug, {befriend: true})!, state: {...STATE, hunters_here: false, predators_near: []}, home
    }).map((o) => o.act);
    for (const slug of ["domestic-cat", "domestic-dog"]) {
        const free = acts(slug), house = acts(slug, "house");
        for (const act of ["dig_burrow", "go_to:water", "explore"]) assert.ok(free.includes(act), `${slug} living free: ${act}`);
        for (const act of ["dig_burrow", "go_to:water", "swim", "explore", "run"]) assert.ok(!house.includes(act), `${slug} in a house: ${act}`);
        assert.ok(house.includes("stretch_yawn") && house.includes("rest"), house.join(","));
        assert.ok(!acts(slug, "farm").includes("dig_burrow") && acts(slug, "farm").includes("explore"));
    }
    assert.ok(acts("golden-hamster", "house").includes("dig_burrow"), "a hamster at home does dig");
});
