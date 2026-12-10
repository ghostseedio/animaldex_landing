import assert from "node:assert/strict";
import test from "node:test";
import {getLinkDestination, getLinkRecordedPath, parseGetLink} from "./get-link";

const params = (query = "") => new URLSearchParams(query);
const site = "https://animaldex.app";

test("the path names the source and medium; the query overrides; junk is cleaned", () => {
    assert.deepEqual(parseGetLink(undefined, params()), {source: "link", medium: "social", campaign: "get"});
    assert.deepEqual(parseGetLink(["tiktok"], params()), {source: "tiktok", medium: "social", campaign: "get"});
    assert.deepEqual(parseGetLink(["tiktok", "bio"], params()), {source: "tiktok", medium: "bio", campaign: "get"});
    assert.deepEqual(parseGetLink(["tiktok"], params("utm_source=instagram&utm_medium=story&utm_campaign=Hippo Week")), {source: "instagram", medium: "story", campaign: "hippo_week"});
    assert.equal(parseGetLink(["TikTok!!<b>"], params()).source, "tiktok_b");
    assert.equal(parseGetLink(["a".repeat(200)], params()).source.length, 40);
});

test("iPhone goes to the App Store, Android to Play, a desktop to the home page's app section", () => {
    const link = {source: "tiktok", medium: "bio", campaign: "get"};
    const ios = new URL(getLinkDestination({link, store: "app_store", siteUrl: site, providerToken: "123456"}));
    assert.equal(ios.hostname, "apps.apple.com");
    assert.equal(ios.searchParams.get("ct"), "tiktok_bio");
    assert.equal(ios.searchParams.get("pt"), "123456");
    const android = new URL(getLinkDestination({link, store: "google_play", siteUrl: site, providerToken: ""}));
    assert.equal(android.hostname, "play.google.com");
    const referrer = new URLSearchParams(android.searchParams.get("referrer") ?? "");
    assert.equal(referrer.get("utm_source"), "tiktok");
    assert.equal(referrer.get("utm_medium"), "bio");
    assert.equal(referrer.get("utm_campaign"), "get");
    assert.equal(referrer.get("utm_content"), "get_link");
    const desktop = new URL(getLinkDestination({link, store: null, siteUrl: site, providerToken: ""}));
    assert.equal(desktop.origin + desktop.pathname, "https://animaldex.app/");
    assert.equal(desktop.hash, "#download");
    assert.equal(desktop.searchParams.get("utm_source"), "tiktok");
    assert.equal(desktop.searchParams.get("utm_medium"), "bio");
    assert.equal(desktop.searchParams.get("utm_campaign"), "get");
});

test("the recorded path names source and medium, and the campaign only when it is not the default", () => {
    assert.equal(getLinkRecordedPath({source: "youtube", medium: "social", campaign: "get"}), "/get/youtube/social");
    assert.equal(getLinkRecordedPath({source: "youtube", medium: "social", campaign: "hippo_week"}), "/get/youtube/social?c=hippo_week");
});
