/**
 * An animal ordered to spin steps round (the owner, 2026-12-23: "the animals should rotate on the spot and use their legs,
 * not glide-turn"). Measured from the rows the renderers draw, at the rate its order turns it (`ark-turn-slip.ts`): a foot
 * on the ground stays where it was set down, every standing foot steps, small animals quicker than big ones, and the body
 * stays over its spot. Before: a cat's, a dog's and a meerkat's feet all slid the whole way round (glide 1, no steps).
 */
import assert from "node:assert/strict";
import test from "node:test";
import {spinRate} from "@/ark-control/order-plans";
import {abilitiesOf, stepsRound} from "@/ark-control/species";
import {spinSlip} from "@/lib/ark-turn-slip";

const SPREAD = [
    "domestic-cat", "domestic-dog", "domestic-horse", "domestic-rabbit", "plains-zebra", "african-bush-elephant", "domestic-chicken", "ostrich",
    "mallard", "meerkat", "common-wall-lizard", "komodo-dragon", "aldabra-giant-tortoise", "black-ant", "carolina-wolf-spider"
];

/** Made upright, its leg bones no legs: it treads from foot to foot. */
const UPRIGHT = new Set(["meerkat"]);

const spun = new Map(SPREAD.map((slug) => {
    const a = abilitiesOf(slug);
    assert.ok(stepsRound(a), `${slug} steps round`);
    return [slug, spinSlip(slug, spinRate(a.turnRate, a.D))];
}));

for (const [slug, r] of spun) {
    test(`${slug}: turning on the spot, its feet step and do not slide; its body stays put`, () => {
        const told = JSON.stringify(r);
        // Shares of its leg's length: the 95th of a hundred steps, and the worst one.
        assert.ok(r.slip95 < 0.05, `feet hold the ground: ${told}`);
        assert.ok(r.slipMost < 0.1, `and none is dragged: ${told}`);
        // (An upright rig has no legs to bend: its lifted foot comes round with its body, to the moment it is down: `tread.ts`.)
        assert.ok(r.glide < (UPRIGHT.has(slug) ? 0.25 : 0.08), `the way round is stepped, not slid: ${told}`);
        // Several small steps a turn, each foot.
        assert.ok(r.steps >= 4, `every foot steps: ${told}`);
        // (Its hips go round the middle of its feet, not the hips' own: up to an eighth of its length off it.)
        assert.ok(r.drift < 0.26, `its body stays over its spot: ${told}`);
    });
}

test("a big animal steps round slowly, a small one quickly", () => {
    const hz = (slug: string) => spun.get(slug)!.cadence;
    assert.ok(hz("african-bush-elephant") < hz("plains-zebra") && hz("plains-zebra") < hz("domestic-cat"), "elephant, zebra, cat");
});
