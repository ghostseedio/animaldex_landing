import assert from "node:assert/strict";
import {existsSync, readFileSync} from "node:fs";
import {test} from "node:test";
import {MEET_PLACES, meetPlace} from "@/ark-scene/lite/arrival-stage";
import {meetsAsItself} from "@/ark-scene/lite/meet-look";

test("the first meeting never shows a kind with many coats in its plain one", () => {
    for (const plain of ["domestic-cat", "domestic-dog", "cow", "koi", "human"]) assert.equal(meetsAsItself(plain), false, plain);
});

test("an animal in a look of its own, or of a kind with one look, is met", () => {
    for (const own of ["domestic-cat-grey-tabby", "golden-retriever", "european-robin", "red-fox"]) assert.equal(meetsAsItself(own), true, own);
});

test("no model, no meeting", () => {
    assert.equal(meetsAsItself(null), false);
    assert.equal(meetsAsItself(""), false);
});

test("every place it can stand in has its picture, and a zone without one asks for none", () => {
    for (const zone of MEET_PLACES) assert.ok(existsSync(`public${meetPlace(zone)}`), zone);
    assert.equal(meetPlace("open_ocean"), null);
});

test("only an app that asks for the first meeting gets it", () => {
    const page = readFileSync("public/ark/embed.html", "utf8");
    assert.match(page, /meet: Boolean\(message\.meet\)/);
    const view = readFileSync("src/ark-scene/lite/lite-view.ts", "utf8");
    assert.match(view, /if \(meet && !meetsAsItself\(animal\.model_slug\)\) \{\s*told\("none"\);/);
});
