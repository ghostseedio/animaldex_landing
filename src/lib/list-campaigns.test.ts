import assert from "node:assert/strict";
import test from "node:test";
import {ARK_RANKING_SLUGS} from "@/data/ark-ranking-pages";
import {rankingPages} from "@/data/rankings";
import {storeLinkClickedParameters} from "@/components/store/store-link";
import {LIST_CAMPAIGNS, LIST_SLUGS, listSlugForPage} from "@/lib/list-campaigns";
import {buildStoreUrl, storeLinkPage} from "@/lib/store-links";

test("every list has its own App Store campaign: no doubles, at most 30 characters", () => {
    for (const slug of [...rankingPages.map((page) => page.slug), ...ARK_RANKING_SLUGS]) assert.ok(slug in LIST_CAMPAIGNS, `${slug} has a campaign token`);
    const tokens = Object.values(LIST_CAMPAIGNS);
    assert.equal(new Set(tokens).size, tokens.length, "no two lists share a token");
    for (const token of tokens) assert.match(token, /^list_[a-z0-9_]{1,25}$/);
    assert.equal(LIST_SLUGS.length, rankingPages.length + ARK_RANKING_SLUGS.length, "no token for a list that does not exist");
});

test("an iPhone tap from a list carries the list's campaign; other pages keep the surface", () => {
    const ct = (page: string, surface = "tierlist", source?: string) => new URL(buildStoreUrl({store: "app_store", surface, page, button: "b", source, providerToken: "123"})).searchParams.get("ct");
    assert.equal(ct("/tier-list/strongest-animals"), "list_strongest");
    assert.equal(ct("/tier-list/ark-survival/lang/fr", "page_tier-list"), "list_ark_survival");
    assert.equal(ct(storeLinkPage("/id/rankings/fastest-animals")), "list_fastest");
    assert.equal(ct("/animals/lion", "species_hero"), "species_hero");
    assert.equal(ct("/tier-list", "page_tier-list"), "page_tier-list");
    assert.equal(ct("/tier-list/fastest-animals", "bio", "tiktok"), "tiktok_bio");
    // Without the provider token Apple ignores ct, so the link stays bare.
    assert.doesNotMatch(buildStoreUrl({store: "app_store", surface: "tierlist", page: "/tier-list/strongest-animals", button: "b", providerToken: ""}), /[?&](pt|ct)=/);
});

test("an Android tap from a list lands in the install referrer with the whole page", () => {
    for (const slug of LIST_SLUGS) {
        const url = new URL(buildStoreUrl({store: "google_play", surface: "tierlist", page: `/tier-list/${slug}`, button: `tierlist_${slug}`}));
        const referrer = new URLSearchParams(url.searchParams.get("referrer")!);
        assert.equal(referrer.get("utm_campaign"), `/tier-list/${slug}`);
        assert.equal(referrer.get("utm_source"), "animaldex_web");
    }
});

test("the tap event names the list, and only on a list", () => {
    const event = (pagePath: string) => storeLinkClickedParameters({store: "app_store", placement: "tierlist", effective: "tierlist", pagePath});
    assert.equal(event("/tier-list/strongest-animals").list, "strongest-animals");
    assert.equal("list" in event("/animals/lion"), false);
    assert.equal(listSlugForPage("/tier-list/not-a-list"), null);
});
