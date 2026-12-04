import assert from "node:assert/strict";
import test from "node:test";
import {arkProOfferHref, isArkPro, onArkProChange, onArkProOffer, openArkProOffer, resetArkProGate, setArkPro} from "@/ark-scene/pro-gate";
import {arkMeasureRow, normalizeArkMeasureReport} from "@/lib/ark-measure";

/** GROWTH item 4: one Pro gate for the Ark (the HUD, upkeep, photo mode) and the counts of its offer (no user). */

test("the gate: unknown, then set; listeners hear each change once", () => {
    resetArkProGate();
    assert.equal(isArkPro(), null);
    const heard: Array<boolean | null> = [];
    const off = onArkProChange((pro) => heard.push(pro));
    setArkPro(false);
    setArkPro(false);
    setArkPro(true);
    off();
    setArkPro(null);
    assert.deepEqual(heard, [false, true]);
});

test("the offer opens for a free player, never for Pro, never for an unknown reason", () => {
    resetArkProGate();
    const asked: string[] = [];
    onArkProOffer((reason) => asked.push(reason));
    assert.equal(openArkProOffer("steer_limit"), true);
    assert.equal(openArkProOffer("nope" as never), false);
    setArkPro(true);
    assert.equal(openArkProOffer("pair_full"), false);
    assert.deepEqual(asked, ["steer_limit"]);
    resetArkProGate();
});

test("the offer goes to the existing Pro page, tagged with the moment only", () => {
    assert.equal(arkProOfferHref("upkeep_export"), "/app/credits?from=ark_upkeep_export#pro");
    assert.equal(arkProOfferHref("steer_limit", "de"), "/de/app/credits?from=ark_steer_limit#pro");
});

test("the counts: a reason is required for an offer, anything else in detail is dropped", () => {
    const seen = normalizeArkMeasureReport({event: "ark_pro_offer_seen", props: {detail: "pair_full"}});
    assert.ok(seen);
    assert.equal(arkMeasureRow(seen!).detail, "pair_full");
    assert.equal(normalizeArkMeasureReport({event: "ark_pro_offer_tap", props: {}}), null);
    assert.equal(normalizeArkMeasureReport({event: "ark_pro_offer_tap", props: {detail: "user@example.com"}}), null);
    const saved = normalizeArkMeasureReport({event: "ark_clip_saved", props: {detail: "downloaded", species_profile_id: "x"}});
    assert.deepEqual(saved?.props, {detail: "downloaded"});
    // The older events' rows keep their shape (no detail column before the migration).
    const open = normalizeArkMeasureReport({event: "ark_open", props: {source: "ark_page"}});
    assert.equal("detail" in arkMeasureRow(open!), false);
});

test("the offer's counts go through the counter the page hands in; none handed, nothing counted, never a throw", async () => {
    const gate = await import("@/ark-scene/pro-gate");
    gate.resetArkProGate();
    gate.countArkProOffer("ark_pro_offer_seen", "steer_limit");
    const counted: string[] = [];
    gate.setArkProOfferCounter((event, reason) => counted.push(`${event}:${reason}`));
    gate.countArkProOffer("ark_pro_offer_tap", "pair_full");
    gate.setArkProOfferCounter(() => {
        throw new Error("x");
    });
    gate.countArkProOffer("ark_pro_offer_seen", "upkeep_export");
    assert.deepEqual(counted, ["ark_pro_offer_tap:pair_full"]);
    gate.resetArkProGate();
});
