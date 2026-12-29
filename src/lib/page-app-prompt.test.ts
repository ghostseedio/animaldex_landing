import assert from "node:assert/strict";
import test from "node:test";
import {LIST_SLUGS} from "./list-campaigns";
import {appPromptFor} from "./page-app-prompt";

const own = ["strongest-animals"];

test("the pages real visitors land on get a strip on phones, and a band when they have no app block of their own", () => {
    assert.deepEqual(appPromptFor("/tier-list/fastest-animals", own), {section: "tier-list", strip: true, band: true});
    assert.deepEqual(appPromptFor("/id/rankings/fastest-animals", own), {section: "rankings", strip: true, band: true});
    assert.deepEqual(appPromptFor("/animals"), {section: "animals", strip: true, band: false});
    assert.deepEqual(appPromptFor("/animals/page/3"), {section: "animals", strip: true, band: false});
    assert.deepEqual(appPromptFor("/blog/some-post"), {section: "blog", strip: true, band: false});
    assert.deepEqual(appPromptFor("/animal-hybrids"), {section: "animal-hybrids", strip: true, band: true});
});

test("the Ark scene gets no strip; pages with their own app block, and every other page, get nothing", () => {
    assert.deepEqual(appPromptFor("/ark"), {section: "ark", strip: false, band: true});
    assert.equal(appPromptFor("/ark/how-it-works"), null);
    assert.equal(appPromptFor("/tier-list/strongest-animals", own), null);
    assert.equal(appPromptFor("/animals/lion"), null);
    assert.equal(appPromptFor("/blog"), null);
    assert.equal(appPromptFor("/blog/page/2"), null);
    assert.equal(appPromptFor("/id/blog/page/2"), null);
    assert.equal(appPromptFor("/"), null);
    assert.equal(appPromptFor("/account"), null);
    assert.equal(appPromptFor("/checkout"), null);
    assert.equal(appPromptFor(null), null);
});

test("no list, matchup, video or overview page carries a second offer: neither the strip nor the band", () => {
    for (const path of ["/tier-list", "/tier-list/page/2", "/es/tier-list", "/comparisons", "/comparisons/leopard-vs-jaguar", "/compare/lion-vs-tiger", "/videos", "/videos/ranking/strongest-animals"]) assert.equal(appPromptFor(path, LIST_SLUGS), null, path);
    for (const slug of LIST_SLUGS) assert.equal(appPromptFor(`/tier-list/${slug}`, LIST_SLUGS), null, slug);
});
