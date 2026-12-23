import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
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

test("only an app that asks for the first meeting gets it", () => {
    const page = readFileSync("public/ark/embed.html", "utf8");
    assert.match(page, /meet: Boolean\(message\.meet\)/);
    const view = readFileSync("src/ark-scene/lite/lite-view.ts", "utf8");
    assert.match(view, /if \(meet && !meetsAsItself\(animal\.model_slug\)\) \{\s*told\("none"\);/);
});
