import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {ARK_RANKING_SLUGS} from "@/data/ark-ranking-pages";
import {rankingPages} from "@/data/rankings";
import {storeLinkClickedParameters} from "@/components/store/store-link";
import {LIST_CAMPAIGNS, LIST_SLUGS, listSlugForPage, pageCampaign} from "@/lib/list-campaigns";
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
    assert.equal(ct("/tier-list", "page_tier-list"), "list_hub");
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

const published = (JSON.parse(readFileSync("src/data/closed-seo-namespace-slugs.json", "utf8")) as {comparisons: string[]}).comparisons;

test("every matchup, overview and video page has its own campaign, and none is a list's", () => {
    const pages = [
        "/tier-list", "/es/tier-list", "/fr/tier-list", "/pt/tier-list", "/comparisons", "/videos",
        ...LIST_SLUGS.map((slug) => `/tier-list/${slug}`),
        ...published.map((slug) => `/comparisons/${slug}`),
        // A page video exists per list and per matchup.
        ...LIST_SLUGS.map((slug) => `/videos/ranking/${slug}`),
        ...published.map((slug) => `/videos/comparison/${slug}`)
    ];
    const names = pages.map((page) => pageCampaign(page));
    const twice = names.filter((name, index) => names.indexOf(name) !== index);
    assert.deepEqual(twice, [], "no two pages share a campaign");
    for (const name of names) assert.match(name ?? "", /^[a-z][a-z0-9_-]{1,29}$/);
});

test("a campaign name is read from the address and never changes", () => {
    assert.equal(pageCampaign("/comparisons/leopard-vs-jaguar"), "vs_leopard_jaguar");
    assert.equal(pageCampaign("/id/compare/leopard-vs-jaguar"), "vs_leopard_jaguar");
    assert.equal(pageCampaign("/id/tier-list/page/2"), "list_hub");
    assert.equal(pageCampaign("/videos/ark-moment/0f8fad5b-d9cb-469f-a165-70867728950e"), "video_moment_0f8fad5bd9cb");
    assert.equal(pageCampaign("/videos/card-video/0f8fad5b-d9cb-469f-a165-70867728950e"), "video_card");
    for (const page of ["/", "/animals/lion", "/blog/leopard-vs-jaguar", "/ark", null]) assert.equal(pageCampaign(page), null);
    const ct = new URL(buildStoreUrl({store: "app_store", surface: "page_comparisons", page: "/comparisons/leopard-vs-jaguar", button: "matchup", providerToken: "123"})).searchParams.get("ct");
    assert.equal(ct, "vs_leopard_jaguar");
});

test("each of these pages renders one app offer in its own file", () => {
    const root = "src/app/[locale]/(composited)";
    for (const file of [
        `${root}/rankings/page.tsx`, `${root}/rankings/_components/translated-tier-list-hub.tsx`, `${root}/rankings/[slug]/page.tsx`,
        `${root}/rankings/_components/ark-survival-view.tsx`, `${root}/rankings/_components/ark-breeders-view.tsx`,
        `${root}/comparisons/page.tsx`, `${root}/comparisons/_components/comparison-article.tsx`,
        `${root}/videos/page.tsx`, `${root}/videos/[type]/[slug]/page.tsx`, "src/components/video-page/public-video-page.tsx"
    ]) {
        const source = readFileSync(file, "utf8");
        assert.equal(source.match(/<(ListOffer|PageOffer|InstallButtons|StoreLinks|PlatformStoreBadges)\b/g)?.length, 1, file);
        assert.doesNotMatch(source, /#download/, file);
    }
});
