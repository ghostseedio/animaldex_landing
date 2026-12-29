import {strict as assert} from "node:assert";
import {test} from "node:test";
import {
    buildSpeciesTextLinks,
    createSpeciesLinkMatcher,
    markSpeciesLinks,
    markSpeciesListItem,
    splitSpeciesLinks
} from "@/lib/species-text-links";

const links = buildSpeciesTextLinks([
    {text: "Wolf", slug: "gray-wolf"},
    {text: "Red Wolf", slug: "red-wolf"},
    {text: "Leopard", slug: "leopard"},
    {text: "Lion", slug: "lion"}
]);
const onLionPage = createSpeciesLinkMatcher(links, "lion");

test("names and their plurals are known, the longest first", () => {
    assert.deepEqual(links.filter((link) => link.slug === "gray-wolf").map((link) => link.text), ["wolves", "wolf"]);
    assert.equal(links[0].text, "red wolves");
});

test("the first mention of each other animal is a link, the page's own animal is not", () => {
    assert.equal(
        markSpeciesLinks("A lion is not a leopard, and leopards are no wolves.", onLionPage),
        "A lion is not a [[leopard|leopard]], and leopards are no [[gray-wolf|wolves]]."
    );
    assert.equal(markSpeciesLinks("The red wolf and the wolf.", onLionPage), "The [[red-wolf|red wolf]] and the [[gray-wolf|wolf]].");
    assert.equal(markSpeciesLinks("Wolfram and lions.", onLionPage), "Wolfram and lions.");
    assert.equal(markSpeciesLinks("No other animals.", null), "No other animals.");
});

test("a list item that starts with a name links as a whole", () => {
    assert.equal(markSpeciesListItem("Leopard (smaller, spotted)", "lion", links, onLionPage), "[[leopard|Leopard (smaller, spotted)]]");
    assert.equal(markSpeciesListItem("Lion cubs", "lion", links, onLionPage), "Lion cubs");
});

test("the name of an animal with two pages leads to its original one, and is that page's own name", () => {
    const twoPages = buildSpeciesTextLinks([
        {text: "Zebra Mongoose", slug: "zebra-mongoose"},
        {text: "Banded Mongoose", slug: "banded-mongoose"},
        {text: "Zebra", slug: "zebra"},
        {text: "Lion", slug: "lion"}
    ]);
    const marked = (slug: string, text: string) => markSpeciesLinks(text, createSpeciesLinkMatcher(twoPages, slug));
    const listed = (slug: string, text: string) => markSpeciesListItem(text, slug, twoPages, createSpeciesLinkMatcher(twoPages, slug));
    assert.equal(marked("lion", "Zebra mongooses, or banded mongooses, avoid it."), "[[banded-mongoose|Zebra mongooses]], or banded mongooses, avoid it.");
    assert.equal(listed("lion", "Zebra mongoose (much smaller)"), "[[banded-mongoose|Zebra mongoose (much smaller)]]");
    // As a whole: it is no "zebra" either.
    assert.equal(marked("banded-mongoose", "The zebra mongoose fears lions."), "The zebra mongoose fears [[lion|lions]].");
    assert.equal(listed("banded-mongoose", "Zebra mongoose (the same)"), "Zebra mongoose (the same)");
    assert.equal(marked("zebra-mongoose", "It is the banded mongoose."), "It is the [[banded-mongoose|banded mongoose]].");
});

test("a marked text comes apart into words and links, and nothing is lost", () => {
    const marked = markSpeciesLinks("It fears the wolf, not the leopard.", onLionPage);
    const parts = splitSpeciesLinks(marked);
    assert.deepEqual(parts, ["It fears the ", {slug: "gray-wolf", text: "wolf"}, ", not the ", {slug: "leopard", text: "leopard"}, "."]);
    assert.equal(parts.map((part) => (typeof part === "string" ? part : part.text)).join(""), "It fears the wolf, not the leopard.");
    assert.deepEqual(splitSpeciesLinks("[sic] plain [[not closed"), ["[sic] plain [[not closed"]);
});
