import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";

/**
 * The page of a shared photo (`/p/<id>`) on a phone: the offer band (the app, the chat, the field guide) under the
 * feed's floating top bar, never behind it. Read from the source: nothing is measured here, that takes a browser.
 */
const read = (path: string) => readFileSync(path, "utf8");
const home = read("src/app/[locale]/(authenticated)/app/discover-home.tsx");
const band = read("src/app/[locale]/p/[postId]/post-share-cta.tsx");
const moment = read("src/components/survival/ark-moment.tsx");

test("the shared post's band keeps the floating bar's height free above itself", () => {
    // The bar floats over the screen: whatever comes first has to leave its room.
    assert.match(home, /data-discover-topbar="" className="[^"]*\babsolute\b[^"]*\btop-0\b/);
    const places = home.match(/\{shareBand\}/g) ?? [];
    assert.equal(places.length, 1, "the band is drawn in one place");
    assert.match(home, /data-discover-share-band="" className="[^"]*\bpt-\[var\(--app-hud-top,0px\)\][^"]*">\{shareBand\}<\/div>/);
});

test("the cards under the band do not keep the bar's room a second time", () => {
    assert.match(home, /\$\{shareBand \? "\[--app-hud-top:0px\] " : ""\}min-h-0 flex-1/);
});

test("the band's own words are not cut on a narrow phone", () => {
    const phone = band.slice(band.indexOf("export function PostShareBand"), band.indexOf("export function PostSharePanel"));
    assert.ok(phone.length > 0);
    assert.doesNotMatch(phone, /\btruncate\b/);
    assert.match(phone, /flex-wrap/);
});

test("the collectors list starts below the floating bar", () => {
    const lists = home.slice(home.indexOf(") : collectorItems.length ? ("));
    assert.equal((lists.match(/pt-\[calc\(var\(--app-hud-top,0px\)\+[\d.]+rem\)\]/g) ?? []).length, 2);
});

test("a moment opened from a sent link leads to the Ark when there is nothing to close", () => {
    assert.match(moment, /setArrived\(!back\)/);
    assert.match(moment, /\{arrived \? <a href=\{arkHref\}/);
});
