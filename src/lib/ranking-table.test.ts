/**
 * The tier lists' table and cards, drawn as the pages draw them. (Until Dec 2026 every animal stood in the page twice,
 * as a table row and as a phone card, each with its styling, and 250 animals made 1.2 MB of HTML.)
 */
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import test from "node:test";
import React, {createElement, type ReactElement, type ReactNode} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {AppRouterContext} from "next/dist/shared/lib/app-router-context.shared-runtime";
import {filterRankingRows, packRankingRows, unpackRankingRows, type RankingTableItem} from "@/app/[locale]/(composited)/rankings/_components/ranking-table-rows";
import {tierListPagination} from "@/data/hub-pagination";
import {getAbsoluteUrl, getLocalePath, getSiteUrl} from "@/lib/site";

const serverOnly = require.resolve("server-only");
require.cache[serverOnly] = {id: serverOnly, filename: serverOnly, loaded: true, exports: {}} as unknown as NodeModule;
(globalThis as {React?: typeof React}).React = React;

type Page = {default(at: {params: Record<string, string | undefined>}): Promise<ReactElement>};
const {default: RankingTable} = require("@/app/[locale]/(composited)/rankings/_components/ranking-table") as typeof import("@/app/[locale]/(composited)/rankings/_components/ranking-table");
const {default: RankingEntryCards} = require("@/app/[locale]/(composited)/rankings/_components/ranking-entry-cards") as typeof import("@/app/[locale]/(composited)/rankings/_components/ranking-entry-cards");
const {RankingLessonCardList} = require("@/app/[locale]/(composited)/rankings/_components/ranking-cards") as typeof import("@/app/[locale]/(composited)/rankings/_components/ranking-cards");
const {default: TierListFilters} = require("@/app/[locale]/(composited)/rankings/_components/tier-list-filters") as typeof import("@/app/[locale]/(composited)/rankings/_components/tier-list-filters");

const router = {back() {}, forward() {}, refresh() {}, push() {}, replace() {}, prefetch() {}};
const draw = (element: ReactElement) => renderToStaticMarkup(createElement(AppRouterContext.Provider, {value: router}, element));
const count = (text: string, part: string) => text.split(part).length - 1;
const plain = (html: string) => html.replace(/<[^>]*>/g, "").replace(/&quot;/g, "\"").replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const all = (html: string, pattern: RegExp) => Array.from(html.matchAll(pattern), (match) => match[1]);
/** The animals' rows of every tier. (A tier's title is a row too, the one with an id.) */
const rowsOf = (html: string) => all(html, /<tbody>([\s\S]*?)<\/tbody>/g).flatMap((body) => all(body, /<tr>([\s\S]*?)<\/tr>/g));
const cellsOf = (row: string) => all(row, /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g);

/** The first element of a kind in what a page returns. */
function findElement(node: ReactNode, type: unknown): ReactElement | null {
    if (Array.isArray(node)) return node.reduce<ReactElement | null>((found, child) => found ?? findElement(child, type), null);
    if (!node || typeof node !== "object" || !("props" in node)) return null;
    return node.type === type ? node : findElement(node.props.children, type);
}

const labels = {
    rank: "Rank", animal: "Animal", metric: "Number", tier: "Tier", whyItRanks: "Why it ranks", search: "Search animals",
    searchPlaceholder: "Search", tierFilter: "Tier", domainFilter: "Movement", all: "All", showing: "Showing", of: "of"
};
const words = {title: "The list", description: "What it ranks.", labels};
const fox: RankingTableItem = {rank: 1, tier: "S", speciesSlug: "red-fox", speciesName: "Red Fox", iconSrc: "/img/species/red-fox.webp", primaryMetric: "Fast & quiet", shortReason: "It hears a mouse under the snow.", domain: "Land"};
const goose: RankingTableItem = {rank: 2, tier: "A", speciesSlug: "canada-goose", speciesName: "Canada Goose", iconSrc: "/api/species-artwork/canada-goose", primaryMetric: "88 km/h", shortReason: "It flies in turns.", domain: "Air"};
const pallas: RankingTableItem = {rank: 3, tier: "A", speciesSlug: "pallas-cat", speciesName: "Pallas's Cat", iconSrc: "/img/species/pallas-cat.webp", primaryMetric: "Thick fur", shortReason: "It sits out the wind.", domain: ""};

// A row of the rarest list says what was counted and links two sources, so it may weigh more.
for (const [slug, many, perRow, perRowSent] of [["strongest-animals", 100, 700, 300], ["rarest-animals", 64, 900, 450]] as const) {
    test(`${slug}: ${many} animals, each of them once in the page, with all it had`, async () => {
        const {default: RankingPage} = require("@/app/[locale]/(composited)/rankings/[slug]/page") as unknown as Page;
        const table = findElement(await RankingPage({params: {locale: "en", slug}}), RankingTable)!;
        const {items} = table.props as {items: RankingTableItem[]};
        const html = draw(table);
        const rows = rowsOf(html);
        assert.equal(items.length, many);
        assert.equal(rows.length, many);
        assert.equal(count(html, "<table"), 1);
        assert.equal(count(html, "<article"), 0, "no second list for phones");

        items.forEach((item, index) => {
            const row = rows[index];
            assert.deepEqual(cellsOf(row).map(plain), [`#${item.rank}`, item.speciesName, item.tier, item.primaryMetric,
                // A sourced row also says how sure it is and names its sources, after the reason.
                [item.shortReason, item.status, ...(item.sources ?? []).map((source) => source.name)].filter(Boolean).join("")]);
            assert.equal(count(row, `href="/animals/${item.speciesSlug}"`), 1, "the picture and the name are its link");
            assert.equal(count(row, `<th scope="row">`), 1);
            assert.ok(row.includes(`<img src="${item.iconSrc}" alt="" loading="lazy"`), item.speciesSlug);
            assert.deepEqual(all(row, /class="([^"]*)"/g), [`tier-${item.tier}`], "a row carries no styling but its tier");
        });

        // Outside the rows an animal stands only in the list for search engines, by name.
        const outside = html.replace(/<tbody>[\s\S]*?<\/tbody>/g, "").replace(/<script[\s\S]*?<\/script>/g, "");
        for (const item of items) assert.ok(!outside.includes(item.speciesName) && !(item.shortReason && plain(outside).includes(item.shortReason)), item.speciesName);
        const [list, ...others] = all(html, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g).map((text) => JSON.parse(text));
        assert.deepEqual(others, []);
        assert.deepEqual(list.itemListElement, items.map((item) => ({"@type": "ListItem", position: item.rank, name: item.speciesName, url: `${getSiteUrl()}/animals/${item.speciesSlug}`})));

        // Measured: 620 characters an animal in the HTML (it was 4,000) and 240 in what the browser is sent for them.
        assert.ok(html.length < 15_000 + many * perRow, `${html.length} characters`);
        const sent = JSON.stringify(packRankingRows(items, "en")).length;
        assert.ok(sent < many * perRowSent, `${sent} characters sent again`);
    });
}

test("the rows come out of the packing as they went in", () => {
    const items: RankingTableItem[] = [
        fox, goose, {...pallas, rank: 7},
        {...fox, rank: 8, speciesSlug: "vulpes-vulpes", href: "/ark?focus=vulpes-vulpes", iconSrc: "https://pictures.invalid/fox.webp"},
        {...goose, rank: 9, status: "Measured", sources: [{name: "A study", url: "https://study.invalid/1"}, {name: "A museum", url: "https://museum.invalid/2"}]}
    ];
    for (const locale of ["en", "id"]) {
        const packed = packRankingRows(items, locale);
        assert.deepEqual(packed.tiers, ["S", "A"]);
        assert.deepEqual(packed.domains, ["Air", "Land"]);
        assert.equal(packed.rows[0].length, 5, "nothing is sent that follows from the rest");
        assert.deepEqual(JSON.parse(JSON.stringify(unpackRankingRows(packed))), JSON.parse(JSON.stringify(items.map((item) => ({
            rank: item.rank, name: item.speciesName, metric: item.primaryMetric, reason: item.shortReason, tier: item.tier, domain: item.domain,
            href: item.href ? getLocalePath(locale, item.href) : `/animals/${item.speciesSlug}`, icon: item.iconSrc,
            status: item.status, sources: item.sources?.map(({name, url}) => [name, url])
        })))));
    }
});

test("the search and the two filters take rows away, and nothing else does", () => {
    const rows = unpackRankingRows(packRankingRows([fox, goose, pallas], "en"));
    const left = (over: Partial<{query: string; tier: string; domain: string}>) => filterRankingRows(rows, {query: "", tier: "all", domain: "all", ...over}).map((row) => row.name);
    assert.deepEqual(left({}), ["Red Fox", "Canada Goose", "Pallas's Cat"]);
    assert.deepEqual(left({query: "  GOOSE "}), ["Canada Goose"]);
    assert.deepEqual(left({query: "under the snow"}), ["Red Fox"], "the reason is searched");
    assert.deepEqual(left({query: "km/h"}), ["Canada Goose"], "the number is searched");
    assert.deepEqual(left({tier: "A"}), ["Canada Goose", "Pallas's Cat"]);
    assert.deepEqual(left({domain: "Land"}), ["Red Fox"]);
    assert.deepEqual(left({tier: "A", domain: "Land"}), []);
});

test("each tier can be jumped to, and has the colours of its badge", () => {
    const html = draw(createElement(RankingTable, {...words, items: [fox, goose, pallas]}));
    assert.deepEqual(all(html, /href="#(tier-[A-Z])"/g), ["tier-S", "tier-A"]);
    assert.deepEqual(all(html, / id="(tier-[A-Z])"/g), ["tier-S", "tier-A"], "the title of each tier");
    assert.match(html, /Showing 3 of 3/);

    const looks = new Set(plain(/<table class="([^"]*)"/.exec(html)![1]).split(" "));
    const badge = readFileSync(join(process.cwd(), "src/app/[locale]/(composited)/rankings/_components/tier-badge.tsx"), "utf8");
    const colours = Array.from(badge.matchAll(/^ {4}([SABCDE]): "([^"]+)"/gm));
    assert.equal(colours.length, 6);
    for (const [, tier, classes] of colours) for (const name of classes.split(" ")) assert.ok(looks.has(`[&_.tier-${tier}]:${name}`), `tier ${tier}: ${name}`);
});

test("lists without tiers, two on one page: no tier anywhere, ids of their own, links of their own", () => {
    const ark = (name: string, slug: string): RankingTableItem => ({...fox, tier: "", speciesName: name, speciesSlug: slug, href: `/ark?focus=${slug}`});
    const list = (idPrefix: string, items: RankingTableItem[]) => createElement(RankingTable, {...words, items, idPrefix, showTier: false, locale: "id"});
    const html = draw(createElement("main", null, list("kinds-", [ark("Red Fox", "red-fox")]), list("animals-", [ark("Canada Goose", "canada-goose")])));
    const ids = all(html, / id="([^"]*)"/g);
    assert.deepEqual(ids, ["kinds-ranking-table-heading", "kinds-animal-ranking-search", "animals-ranking-table-heading", "animals-animal-ranking-search"]);
    for (const target of all(html, / (?:for|aria-labelledby)="([^"]*)"/g)) assert.ok(ids.includes(target), target);
    assert.equal(count(html, `<th scope="col"`), 8, "four columns each");
    assert.equal(count(html, "<select"), 2, "the group filter only");
    assert.deepEqual(rowsOf(html).map((row) => cellsOf(row).map(plain)), [["#1", "Red Fox", "Fast & quiet", fox.shortReason], ["#1", "Canada Goose", "Fast & quiet", fox.shortReason]]);
    assert.equal(count(html, `href="${getLocalePath("id", "/ark?focus=red-fox")}"`), 1);
    assert.doesNotMatch(html, /application\/ld\+json/, "these pages print their own list");
});

test("a sourced row says how sure its number is and where it comes from, once", () => {
    const sources = [{name: "A study", url: "https://study.invalid/?a=1&b=2"}, {name: "A museum", url: "https://museum.invalid/"}];
    const [withReason, without] = rowsOf(draw(createElement(RankingTable, {...words, items: [{...fox, status: "Measured", sources}, {...goose, shortReason: "", status: "Estimated", sources: []}]})));
    assert.equal(plain(cellsOf(withReason)[4]), `${fox.shortReason}MeasuredA studyA museum`);
    for (const {url} of sources) assert.equal(count(withReason, `<a href="${url.replace("&", "&amp;")}" target="_blank" rel="noopener noreferrer">`), 1);
    assert.equal(plain(cellsOf(without)[4]), "Estimated");
});

test("nothing in a name can end the list for search engines early", () => {
    const html = draw(createElement(RankingTable, {...words, items: [{...fox, speciesName: "</script><b>Fox"}], itemListOrigin: "https://animaldex.app"}));
    assert.equal(count(html, "</script>"), 1);
    assert.equal(JSON.parse(all(html, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)[0]).itemListElement[0].name, "</script><b>Fox");
});

test("the cards show each animal once, and what stands after the first card stays there", () => {
    const html = draw(createElement(RankingEntryCards, {items: [{...fox, summary: "A small dog of the north."}, {...goose, href: "/ark?focus=canada-goose", summary: "A big goose."}], readSpeciesLabel: "Read", locale: "id", afterFirst: createElement("aside", null, "The offer")}));
    const cards = all(html, /<article>([\s\S]*?)<\/article>/g);
    assert.equal(cards.length, 2);
    assert.match(html, /<\/article><aside>The offer<\/aside><article>/);
    assert.equal(plain(cards[0]), `#1 Red Fox${fox.primaryMetric}${fox.shortReason}A small dog of the north.Read`);
    assert.equal(count(cards[1], `href="${getLocalePath("id", "/ark?focus=canada-goose")}"`), 2, "the picture and the last link");
    assert.doesNotMatch(cards.join(""), /class=/);

    const lessons = draw(createElement(RankingLessonCardList, {cards: [{rank: 1, name: "Red Fox", slug: "red-fox", icon: fox.iconSrc, principle: "Listening", lesson: "Wait, then jump.", bestFor: "patience", readLabel: "Read the lesson"}, {rank: 2, name: "Canada Goose", slug: "canada-goose", icon: goose.iconSrc, principle: "Taking turns", lesson: "Let another lead."}], principleLabel: "Principle", bestForLabel: "Best for"}));
    assert.deepEqual(all(lessons, /<article>([\s\S]*?)<\/article>/g).map(plain), ["#1 Red FoxPrinciple: ListeningWait, then jump.Best for: patienceRead the lesson", "#2 Canada GoosePrinciple: Taking turnsLet another lead."]);
    assert.deepEqual(all(lessons, /href="([^"]*)"/g), ["/animals/red-fox", "/animal-powers/red-fox", "/animals/canada-goose"]);
});

test("every page of the hub gives search engines the lists it shows, at their places among all", async () => {
    const {default: HubPage} = require("@/app/[locale]/(composited)/rankings/page") as unknown as Page;
    const read = async (page?: string) => {
        const element = await HubPage({params: {locale: "en", page}});
        const [collection, list] = JSON.parse((findElement(element, "script")!.props as {dangerouslySetInnerHTML: {__html: string}}).dangerouslySetInnerHTML.__html);
        assert.equal(collection["@type"], "CollectionPage");
        assert.equal(collection.url, getAbsoluteUrl("en", page ? `/tier-list/page/${page}` : "/tier-list"));
        assert.equal(list["@type"], "ItemList");
        return {list: list.itemListElement as {position: number; url: string}[], shown: (findElement(element, TierListFilters)!.props as {pageSlugs: string[]}).pageSlugs};
    };
    const hub = await read();
    assert.deepEqual(hub.list.map((entry) => entry.position), hub.list.map((_, index) => index + 1), "the hub names every list");
    const pages = tierListPagination.pageCount(hub.list.length);
    assert.ok(pages >= 4);
    for (let page = 2; page <= pages; page++) {
        const {list, shown} = await read(String(page));
        assert.deepEqual(list.map((entry) => entry.url), shown.map((slug) => getAbsoluteUrl("en", `/tier-list/${slug}`)));
        assert.deepEqual(list, tierListPagination.slice(hub.list, page));
    }
});
