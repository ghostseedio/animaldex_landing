import {strict as assert} from "node:assert";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {test} from "node:test";
import {checkJsonLd} from "@/lib/seo/structured-data-check";
import {buildSpeciesGraph, speciesNodeId, type SpeciesGraphInput} from "@/lib/seo/species-graph";

const url = "https://animaldex.app/animals/lion";
const lion: SpeciesGraphInput = {
    locale: "en",
    path: "/animals/lion",
    name: "Lion",
    scientificName: "Panthera leo",
    subject: "species",
    gbifUrl: "https://www.gbif.org/species/5219404",
    title: "Lion: Facts, Meaning & Symbolism",
    description: "The lion is a social big cat.",
    headline: "Lion",
    summary: "Lions are social big cats.",
    image: ["https://animaldex.app/api/og/species/lion.png", "https://example.com/lion.webp"],
    imageCaption: "Lion (Panthera leo) on AnimalDex",
    publishedAt: "2026-01-01T00:00:00.000Z",
    modifiedAt: "2026-12-01T00:00:00.000Z",
    sections: ["Habitat", "Diet"],
    keywords: ["lion"],
    faq: [{question: "What does the lion eat?", answer: "Meat."}],
    videos: [{
        "@type": "VideoObject",
        "@id": `${url}#story-video`,
        name: "Lion story",
        thumbnailUrl: ["https://example.com/still.webp"],
        uploadDate: "2026-10-01T00:00:00Z",
        contentUrl: "https://example.com/story.mp4"
    }]
};
type Node = Record<string, unknown>;
const nodesOf = (input: SpeciesGraphInput) => buildSpeciesGraph(input)["@graph"] as Node[];
const nodeOf = (input: SpeciesGraphInput, type: string) => nodesOf(input).find((node) => node["@type"] === type);

test("one graph with a named node for each thing, and no line that ends nowhere", () => {
    const graph = buildSpeciesGraph(lion);
    assert.deepEqual(checkJsonLd(graph), []);
    assert.equal(graph["@context"], "https://schema.org");
    assert.deepEqual(nodesOf(lion).map((node) => [node["@type"], node["@id"]]), [
        ["WebPage", `${url}#webpage`],
        ["Article", `${url}#article`],
        ["Taxon", `${url}#animal`],
        ["ImageObject", `${url}#image`],
        ["BreadcrumbList", `${url}#breadcrumb`],
        ["FAQPage", `${url}#faq`],
        ["VideoObject", `${url}#story-video`]
    ]);
    assert.ok(nodesOf(lion).every((node) => !("@context" in node)), "the context is said once, around the graph");
    assert.equal(speciesNodeId(url, "animal"), `${url}#animal`);
});

test("the page, the article and the video are about the animal", () => {
    const animal = {"@id": `${url}#animal`};
    for (const type of ["WebPage", "Article", "VideoObject"]) assert.deepEqual(nodeOf(lion, type)?.about, animal, type);
    assert.deepEqual(nodeOf(lion, "WebPage")?.breadcrumb, {"@id": `${url}#breadcrumb`});
    assert.deepEqual(nodeOf(lion, "WebPage")?.primaryImageOfPage, {"@id": `${url}#image`});
    assert.deepEqual(nodeOf(lion, "FAQPage")?.isPartOf, {"@id": `${url}#webpage`});
});

test("a species has its name, rank, genus and GBIF page", () => {
    const taxon = nodeOf(lion, "Taxon");
    assert.equal(taxon?.name, "Panthera leo");
    assert.equal(taxon?.alternateName, "Lion");
    assert.equal(taxon?.taxonRank, "species");
    assert.deepEqual(taxon?.parentTaxon, {"@type": "Taxon", name: "Panthera", taxonRank: "genus"});
    assert.equal(taxon?.sameAs, "https://www.gbif.org/species/5219404");
    assert.ok(!("sameAs" in (nodeOf({...lion, gbifUrl: null}, "Taxon") ?? {})), "no sure match, no link");
});

test("a subspecies stands under its species", () => {
    const taxon = nodeOf({...lion, scientificName: "Panthera leo persica"}, "Taxon");
    assert.equal(taxon?.taxonRank, "subspecies");
    assert.deepEqual(taxon?.parentTaxon, {
        "@type": "Taxon", name: "Panthera leo", taxonRank: "species",
        parentTaxon: {"@type": "Taxon", name: "Panthera", taxonRank: "genus"}
    });
});

test("a breed is a thing and a rock is a place: neither claims a rank or a GBIF page", () => {
    const breed = {...lion, name: "Maine Coon", scientificName: null, subject: "other" as const, gbifUrl: null};
    assert.deepEqual(checkJsonLd(buildSpeciesGraph(breed)), []);
    assert.equal(nodeOf(breed, "Taxon"), undefined);
    assert.equal(nodeOf(breed, "Thing")?.name, "Maine Coon");
    const rock = {...breed, name: "AlUla Sand Elephant", subject: "place" as const, address: "AlUla, Saudi Arabia"};
    assert.deepEqual(checkJsonLd(buildSpeciesGraph(rock)), []);
    assert.equal(nodeOf(rock, "Place")?.address, "AlUla, Saudi Arabia");
});

test("an animal nothing is written about yet gets no description", () => {
    const bare = {...lion, summary: null};
    assert.deepEqual(checkJsonLd(buildSpeciesGraph(bare)), []);
    assert.ok(!("description" in (nodeOf(bare, "Taxon") ?? {})));
    assert.equal(nodeOf(bare, "Article")?.description, lion.description, "the article says what the page says of itself");
});

test("without questions and videos the graph is still whole", () => {
    const small = {...lion, faq: [], videos: [], image: [lion.image[0]], keywords: undefined};
    assert.deepEqual(checkJsonLd(buildSpeciesGraph(small)), []);
    assert.equal(nodeOf(small, "FAQPage"), undefined);
    // The share card stands in for a picture of the animal; its size is known.
    assert.deepEqual([nodeOf(small, "ImageObject")?.contentUrl, nodeOf(small, "ImageObject")?.width], [lion.image[0], 1200]);
});

test("the species page writes one graph, and names the parts the browser draws through one module", () => {
    const folder = join(process.cwd(), "src/app/[locale]/(composited)/animals/[slug]");
    const page = readFileSync(join(folder, "page.tsx"), "utf8");
    assert.equal(page.match(/application\/ld\+json/g)?.length, 1);

    // Each client module a server file names adds a line of about 1.3 KB to all 2,700 pages.
    for (const file of ["page.tsx", "species-ark-section.tsx", "species-group-members.tsx", "native-range-map-card.tsx"]) {
        const source = readFileSync(join(folder, file), "utf8");
        const direct = Array.from(source.matchAll(/from "@\/((?:app|components)\/[^"]+)"/g), (match) => match[1])
            .filter((path) => !/\/(?:species-client-parts|link)$/.test(path))
            .filter((path) => /^\s*["']use client["']/.test(readFileSync(join(process.cwd(), "src", `${path}.tsx`), "utf8")));
        assert.deepEqual(direct, [], `${file}: use the part from species-client-parts.tsx`);
    }
});
