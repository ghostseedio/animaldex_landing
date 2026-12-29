import assert from "node:assert/strict";
import test from "node:test";
import {checkJsonLd, jsonLdBlocksOf} from "@/lib/seo/structured-data-check";
import {
    animalDexAppJsonLd,
    arkJsonLd,
    breadcrumbJsonLd,
    homeJsonLd,
    jsonLdGraph,
    jsonLdHtml,
    organizationJsonLd,
    siteNavigationJsonLd,
    speciesTaxonJsonLd,
    talkJsonLd,
    webPageJsonLd
} from "@/lib/seo/structured-data";

test("every builder passes the local schema check", () => {
    const blocks = [
        organizationJsonLd(),
        animalDexAppJsonLd({description: "Catch real animals.", image: "/images/og/ark.jpg", featureList: ["One"], inLanguage: "en"}),
        breadcrumbJsonLd("en", [{name: "Home", path: "/"}, {name: "The Ark", path: "/ark"}, {name: "How it works", path: "/ark/how-it-works"}]),
        webPageJsonLd({locale: "id", path: "/about", name: "Tentang", description: "d", type: "AboutPage", image: "/a.jpg", dateModified: "2026-11-12", mainEntity: {"@type": "Organization", "@id": "https://animaldex.app/#organization", name: "AnimalDex"}}),
        webPageJsonLd({locale: "en", path: "/ark/food-chain", name: "Who eats whom", description: "d", type: "CollectionPage", about: [{"@type": "Thing", name: "Food chain"}]}),
        arkJsonLd({locale: "en", name: "The Ark", description: "A shared world.", image: "/images/og/ark.jpg"}),
        arkJsonLd({locale: "id", name: "AnimalDex Ark", alternateName: "Ark", description: "A shared world.", image: "/images/og/ark.jpg"}),
        siteNavigationJsonLd("en", [{name: "AnimalDex Ark", path: "/ark"}, {name: "How the Ark works", path: "/ark/how-it-works"}]),
        talkJsonLd({locale: "en", name: "Talk to Animals", description: "Talk.", image: "/api/og/talk.png"}),
        ...homeJsonLd({locale: "en", name: "AnimalDex", description: "Catch real animals.", image: "/images/og/ark.jpg", featureList: ["One", "Two"]}),
        speciesTaxonJsonLd({scientificName: "Vulpes vulpes", commonName: "Red Fox", url: "https://animaldex.app/animals/red-fox"})!
    ];
    assert.deepEqual(checkJsonLd(blocks), []);
});

test("the Organization carries the brand's slogan, on its own and on the home page", () => {
    assert.equal(organizationJsonLd().slogan, "Every animal has a lesson.");
    const home = homeJsonLd({locale: "en", name: "AnimalDex", description: "d", image: "/a.jpg", featureList: []});
    assert.equal(home.find((block) => block["@type"] === "Organization")?.slogan, "Every animal has a lesson.");
});

test("the schema check catches what it should", () => {
    const issues = checkJsonLd([
        {"@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{"@type": "ListItem", position: 2, name: "x", item: "/relative"}]},
        {"@context": "https://schema.org", "@type": "Thing", name: "x", category: "Reptile"},
        {"@context": "https://schema.org", "@type": "Gadget", name: "x"},
        {"@context": "http://schema.org", "@type": "Organization", name: "", url: "https://a.b/"}
    ]);
    const messages = issues.map((issue) => issue.message).join("\n");
    assert.match(messages, /position 2, expected 1/);
    assert.match(messages, /not an absolute URL: \/relative/);
    assert.match(messages, /at least two levels/);
    assert.match(messages, /Thing has no property category/);
    assert.match(messages, /type Gadget is not in the local schema check/);
    assert.match(messages, /@context must be https:\/\/schema.org/);
    assert.match(messages, /empty string/);
});

test("in a graph the context is said once, and every reference must name a node of the same data", () => {
    const page = webPageJsonLd({locale: "en", path: "/animals/lion", name: "Lion", description: "d", about: {"@id": "#animal"}});
    const animal = {"@context": "https://schema.org", "@type": "Taxon", "@id": "#animal", name: "Panthera leo"};
    const graph = jsonLdGraph([page, animal]);
    assert.deepEqual(checkJsonLd(graph), []);
    assert.ok(graph["@graph"].every((node) => !("@context" in node)));
    assert.equal(page["@context"], "https://schema.org", "the nodes handed in stay as they are");

    const [dangling] = checkJsonLd(jsonLdGraph([page]));
    assert.match(dangling.message, /points at #animal, which is not in this data/);
    // Blocks of one page may point at each other; a reference that says its type needs no node.
    assert.deepEqual(checkJsonLd([page, animal]), []);
    assert.deepEqual(checkJsonLd(webPageJsonLd({locale: "en", path: "/x", name: "x", description: "d", breadcrumb: {"@type": "BreadcrumbList", "@id": "#crumbs"}})), []);
});

test("the check knows what the other page families write, and the mistakes they made", () => {
    const messages = (data: Record<string, unknown>) => checkJsonLd({"@context": "https://schema.org", ...data}).map((issue) => issue.message);
    assert.deepEqual(messages({"@type": "CollectionPage", name: "x", url: "https://a.b/", numberOfItems: 3}), ["CollectionPage has no property numberOfItems"]);
    // The count belongs to a list, which may leave its thousands of entries to the page.
    assert.deepEqual(messages({"@type": "CollectionPage", name: "x", url: "https://a.b/", mainEntity: {"@type": "ItemList", numberOfItems: 3}}), []);
    assert.deepEqual(messages({"@type": "ItemList", name: "x"}), ["ItemList is missing itemListElement"]);
    assert.deepEqual(messages({"@type": "BlogPosting", headline: "x", image: "/images/x.webp"}), ["not an absolute URL: /images/x.webp"]);
    const offer = {"@type": "Offer", price: "5.00", priceCurrency: "USD"};
    assert.deepEqual(messages({"@type": "Product", name: "x", offers: offer, brand: {"@type": "Person", name: "y"}}), ["Product.brand takes Brand or Organization, not Person"]);
    assert.deepEqual(messages({"@type": "Product", name: "x", offers: offer, brand: {"@type": "Brand", name: "AnimalDex"}}), []);
    assert.deepEqual(messages({
        "@type": "Country", name: "Zambia",
        geo: {"@type": "GeoCoordinates", latitude: -13.1, longitude: 27.8},
        containedInPlace: {"@type": "TouristDestination", name: "Africa"}
    }), []);
    assert.deepEqual(messages({"@type": "Park", name: "x", geo: {"@type": "GeoCoordinates", latitude: 1}}), ["GeoCoordinates is missing longitude"]);
});

test("the Ark is a WebApplication about ecology, never a video game, and claims no numbers", () => {
    const ark = arkJsonLd({locale: "id", name: "Ark", description: "Dunia bersama.", image: "/images/og/ark.jpg"});
    assert.equal(ark["@type"], "WebApplication");
    const text = JSON.stringify(ark);
    assert.doesNotMatch(text, /VideoGame|GameApplication|genre|gamePlatform/);
    assert.doesNotMatch(text, /aggregateRating|population(Size|Count)|"animals"/);
    assert.match(text, /Food chain/);
    assert.match(String(ark.url), /\/id\/ark$/);
});

test("the home page: one app entity, no SearchAction, no audiences", () => {
    const blocks = homeJsonLd({locale: "en", name: "AnimalDex", description: "Catch real animals.", image: "/images/og/ark.jpg", featureList: ["One"]});
    const types = blocks.map((block) => block["@type"]);
    assert.deepEqual(types, ["Organization", "WebSite", "MobileApplication"]);
    const text = JSON.stringify(blocks);
    assert.doesNotMatch(text, /SearchAction|SoftwareApplication|Audience|\/\/blog/);
});

test("a Taxon only for a real binomial, with its genus", () => {
    assert.deepEqual(speciesTaxonJsonLd({scientificName: "Varanus komodoensis", commonName: "Komodo Dragon"}), {
        "@context": "https://schema.org",
        "@type": "Taxon",
        name: "Varanus komodoensis",
        alternateName: "Komodo Dragon",
        taxonRank: "species",
        parentTaxon: {"@type": "Taxon", name: "Varanus", taxonRank: "genus"}
    });
    const southernLion = speciesTaxonJsonLd({scientificName: "Panthera leo melanochaita", commonName: "Southern Lion", sameAs: "https://www.gbif.org/species/1"});
    assert.equal(southernLion?.taxonRank, "subspecies");
    assert.equal((southernLion?.parentTaxon as {name: string}).name, "Panthera leo", "a subspecies belongs to its species");
    assert.equal(southernLion?.sameAs, "https://www.gbif.org/species/1");
    for (const bad of [null, "", "Canis lupus familiaris x", "Felis catus (domestic)", "varanus komodoensis", "Anatidae", "Equus spp."]) {
        assert.equal(speciesTaxonJsonLd({scientificName: bad, commonName: "x"}), null, String(bad));
    }
});

test("jsonLdHtml cannot close its script tag, and blocks parse back", () => {
    const html = `<script type="application/ld+json">${jsonLdHtml({"@type": "Thing", name: "</script><script>alert(1)</script>"})}</script>`;
    assert.equal((html.match(/<\/script>/g) ?? []).length, 1);
    const {blocks, issues} = jsonLdBlocksOf(html);
    assert.deepEqual(issues, []);
    assert.equal((blocks[0] as {name: string}).name, "</script><script>alert(1)</script>");
});
