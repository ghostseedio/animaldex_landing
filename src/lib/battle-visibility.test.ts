import assert from "node:assert/strict";
import test from "node:test";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import CardTierChip from "@/components/animal-detail/card-tier-chip";
import {getBattlePower, getBattleTier} from "@/lib/battle-tier";
import {SHOWS_BATTLE_POWER, SHOWS_BATTLE_TIER} from "@/lib/battle-visibility";

(globalThis as {React?: typeof React}).React = React;

// Battles are on, so a card's battle tier (E to S) shows. Battle power, the number behind the letter, stays off.
test("the battle tier shows and battle power does not", () => {
    assert.equal(SHOWS_BATTLE_TIER, true);
    assert.equal(SHOWS_BATTLE_POWER, false);
});

test("a card's tier chip says the letter in the data, or Unrated, and never a power number", () => {
    const render = (tier: string | null, stats: object) => renderToStaticMarkup(createElement(CardTierChip, {tier, stats, word: "Tier", unratedLabel: "Unrated"}));
    const known = {dominance: 62, speed: 62, size: 62, intelligence: 62, rarity: 62};
    assert.match(render("B", known), /title="Tier B"/);
    assert.doesNotMatch(render("B", known), /62|Power/);
    assert.match(render("E", {dominance: 50, speed: 50, size: 50, intelligence: 50, rarity: 0}), />Unrated</);
    assert.equal(render(null, known), "");
});

test("the data is kept: tier and power still compute", () => {
    const stats = {dominance: 95, speed: 90, size: 85, intelligence: 85, rarity: 80};
    assert.ok(getBattlePower(stats) > 0);
    assert.equal(getBattleTier(stats), "S");
    assert.equal(getBattleTier({dominance: 5, speed: 5, size: 5, intelligence: 5, rarity: 5}), "E");
});

test("a battle tier filter on the species directory (?tier=S) is a filter again", async () => {
    const {isSpeciesDirectoryTierFilter} = await import("@/data/species-directory-options");
    for (const tier of ["all", "S", "A", "B", "C", "D", "E"]) assert.equal(isSpeciesDirectoryTierFilter(tier), true, tier);
});
