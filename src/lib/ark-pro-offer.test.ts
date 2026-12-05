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
const growth = readFileSync("src/app/[locale]/(composited)/ark/ark-growth.tsx", "utf8");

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
    assert.match(offer, /countArkProOffer\("ark_pro_offer_seen", reason\)/);
    assert.match(offer, /countArkProOffer\("ark_pro_offer_tap", reason\)/);
    assert.match(view, /track=\{trackArk\} words=\{words\} clipAsk=\{clipAsk\} \/>/);
    // The counter: the Ark page's own (ark-growth), else the counted entry (capture band, notifications' upkeep sheet).
    assert.match(growth, /setArkProOfferCounter\(\(event, reason\) => track\(event, \{detail: reason\}\)\)/);
    assert.match(readFileSync("src/app/[locale]/(composited)/ark/ark-pro-offer-counted.tsx", "utf8"), /setArkProOfferCounter\(\(event, reason\) => trackArk\(event, \{detail: reason\}\)\)/);
    assert.match(readFileSync("src/components/animal-detail/ark-capture-band.tsx", "utf8"), /ark-pro-offer-counted"/);
    assert.match(readFileSync("src/app/[locale]/(authenticated)/app/notifications/notifications-client.tsx", "utf8"), /import "@\/app\/\[locale\]\/\(composited\)\/ark\/ark-pro-offer-counted";/);
    assert.match(offer, /if \(pro === true\) return null;/);
    assert.ok(!/fixed inset-0|role="dialog"/.test(offer), "never a wall");
});

test("wired: steering's daily limit, upkeep's sheet, a full pair, and anyone's openArkProOffer", () => {
    assert.match(readFileSync("src/ark-scene/index.ts", "utf8"), /\(note\.kind === "denied" \|\| note\.kind === "ended"\) && note\.reason === "daily_limit"\) openArkProOffer\("steer_limit"\);\s*options\.onControl\?\.\(note\);/);
    assert.match(growth, /onArkProOffer\(\(reason\) => setOffer\(reason\)\)/);
    assert.match(view, /<ArkGrowth scene=\{sceneOf\} subject=.* locale=\{locale\}/);
    assert.match(growth, /<ArkMomentClipButton scene=\{scene\} subject=\{subject\} glass=\{glass\} track=\{track\} words=\{words\?\.clip\} ask=\{clipAsk\} \/>\s*\{offer \? <ArkProOffer reason=\{offer\}/);
    assert.match(readFileSync("src/app/[locale]/(composited)/ark/ark-upkeep.tsx", "utf8"), /<ArkProOffer reason="upkeep_export"/);
    assert.match(readFileSync("src/app/[locale]/(composited)/ark/ark-upkeep.tsx", "utf8"), /setArkPro\(status\.pro\)/);
    assert.match(readFileSync("src/components/animal-detail/ark-capture-band.tsx", "utf8"), /<ArkProOffer reason="pair_full"/);
});

test("photo mode (LOOK) through the same gate and counts; Pro read when photo mode first listens", async () => {
    assert.match(growth, /track\("ark_photo_taken"\)/);
    assert.match(growth, /track\("ark_photo_shared", photo\.how === "link" \? \{\} : \{detail: photo\.how\}\)/);
    const {photoPro, trackPhoto} = await import("@/ark-scene/photo-pro");
    const gate = await import("@/ark-scene/pro-gate");
    const {wireArkPhotoMode} = await import("@/app/[locale]/(composited)/ark/ark-growth");
    gate.resetArkProGate();
    const realFetch = globalThis.fetch;
    let reads = 0;
    globalThis.fetch = (async () => {
        reads++;
        return new Response(JSON.stringify({is_pro: false}), {status: 200});
    }) as typeof fetch;
    try {
        const counted: unknown[] = [];
        wireArkPhotoMode(((event: string, props?: unknown) => counted.push([event, props])) as never);
        trackPhoto({event: "ark_photo_taken", filter: "film", frame: "9:16"});
        trackPhoto({event: "ark_photo_shared", how: "downloaded"});
        trackPhoto({event: "ark_photo_shared", how: "link"});
        assert.deepEqual(counted, [["ark_photo_taken", undefined], ["ark_photo_shared", {detail: "downloaded"}], ["ark_photo_shared", {}]]);
        const offered: string[] = [];
        gate.onArkProOffer((reason) => offered.push(reason));
        let changes = 0;
        photoPro.onChange(() => changes++);
        await gate.readArkPro();
        assert.equal(reads, 1, "read once, when photo mode listened");
        assert.equal(gate.isArkPro(), false);
        assert.equal(photoPro.isPro(), false);
        photoPro.offer("photo_filter");
        gate.setArkPro(true);
        assert.equal(photoPro.isPro(), true);
        photoPro.offer("photo_watermark");
        assert.deepEqual(offered, ["photo_filter"], "never offered to Pro");
        assert.equal(changes, 2);
    } finally {
        globalThis.fetch = realFetch;
        gate.resetArkProGate();
    }
});

test("the page's first JavaScript carries none of it: one dynamic import", () => {
    assert.ok(!/from "@\/ark-scene\/(pro-gate|photo-pro)"|ark-pro-offer"|ark-moment-clip-button"/.test(view.replace(/import\("[^"]+"\)/g, "")), "only dynamic imports from the page");
});
