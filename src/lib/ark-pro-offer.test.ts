import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {ARK_PRO_OFFER_REASONS} from "@/ark-scene/pro-gate";
import {WEB_STORE_PRO_BENEFITS} from "@/lib/web-store-catalog";

/**
 * GROWTH item 4: the Pro offer at the moments that matter, one line and a button, never a wall, existing prices only,
 * and every line true of what Pro gives.
 */

const offer = readFileSync("src/app/[locale]/(composited)/ark/ark-pro-offer.tsx", "utf8");
const view = readFileSync("src/app/[locale]/(composited)/ark/ark-view.tsx", "utf8");

test("a line for every reason, no price, no steering time promised (Pro has none)", async () => {
    const {ARK_PRO_OFFER_ENGLISH} = await import("@/app/[locale]/(composited)/ark/ark-pro-offer");
    for (const reason of ARK_PRO_OFFER_REASONS) assert.ok(ARK_PRO_OFFER_ENGLISH[reason].length > 10, reason);
    const all = Object.values(ARK_PRO_OFFER_ENGLISH).join(" ");
    assert.ok(!/[$€£]|\d+\s*(credits|minutes|min)\b/i.test(all), "no price and no number of minutes");
    assert.ok(!/more (time|minutes)|steer longer|extra time/i.test(all), "Pro does not add steering time");
    assert.ok(WEB_STORE_PRO_BENEFITS.some((benefit) => /Unlimited captures/.test(benefit.title)), "the lines lean on unlimited captures, a real benefit");
});

test("the existing Pro page, counted seen and tapped, hidden for Pro", () => {
    assert.match(offer, /href=\{arkProOfferHref\(reason, locale\)\}/);
    assert.match(offer, /trackArk\("ark_pro_offer_seen", \{detail: reason\}\)/);
    assert.match(offer, /trackArk\("ark_pro_offer_tap", \{detail: reason\}\)/);
    assert.match(offer, /if \(pro === true\) return null;/);
    assert.ok(!/fixed inset-0|role="dialog"/.test(offer), "never a wall");
});

test("wired: steering's daily limit, upkeep's sheet, a full pair, and anyone's openArkProOffer", () => {
    assert.equal((view.match(/note\.reason === "daily_limit"\) setProOffer\("steer_limit"\)/g) ?? []).length, 2);
    assert.match(view, /onArkProOffer\(\(reason\) => setProOffer\(reason\)\)/);
    assert.match(readFileSync("src/app/[locale]/(composited)/ark/ark-upkeep.tsx", "utf8"), /<ArkProOffer reason="upkeep_export"/);
    assert.match(readFileSync("src/app/[locale]/(composited)/ark/ark-upkeep.tsx", "utf8"), /setArkPro\(status\.pro\)/);
    assert.match(readFileSync("src/components/animal-detail/ark-capture-band.tsx", "utf8"), /<ArkProOffer reason="pair_full"/);
});

test("photo mode (LOOK) through the same gate and counts", async () => {
    assert.match(view, /setPhotoProGate\(\{isPro: isArkPro, onChange: .*onArkProChange.*offer: \(reason\) => void openArkProOffer\(reason\)\}\)/);
    assert.match(view, /trackArk\("ark_photo_taken"\)/);
    assert.match(view, /trackArk\("ark_photo_shared", photo\.how === "link" \? \{\} : \{detail: photo\.how\}\)/);
    const {photoPro, setPhotoProGate} = await import("@/ark-scene/photo-pro");
    const gate = await import("@/ark-scene/pro-gate");
    gate.resetArkProGate();
    setPhotoProGate({isPro: gate.isArkPro, onChange: (listener) => gate.onArkProChange(() => listener()), offer: (reason) => void gate.openArkProOffer(reason)});
    const offered: string[] = [];
    gate.onArkProOffer((reason) => offered.push(reason));
    let changes = 0;
    photoPro.onChange(() => changes++);
    assert.equal(photoPro.isPro(), false);
    photoPro.offer("photo_filter");
    gate.setArkPro(true);
    assert.equal(photoPro.isPro(), true);
    photoPro.offer("photo_watermark");
    assert.deepEqual(offered, ["photo_filter"], "never offered to Pro");
    assert.equal(changes, 1);
    gate.resetArkProGate();
});
