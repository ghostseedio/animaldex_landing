import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import {join} from "node:path";
import test from "node:test";
import {NextRequest} from "next/server";
import {getPathMatch} from "next/dist/shared/lib/router/utils/path-match";
import {GET as copyOfGuide} from "@/app/md/[family]/[slug]/route";
import {GET as copyOfPage} from "@/app/md/[family]/route";
import {GET as negotiatedCopy} from "@/app/md/negotiated/[...path]/route";
import {blogPosts} from "@/data/blog";
import closedSlugs from "@/data/closed-seo-namespace-slugs.json";
import englishOnlyLocations from "@/data/english-only-location-slugs.json";
import {locationPages} from "@/data/locations";
import {countPlaceAnimals} from "@/data/place-animals";
import published from "@/data/published-seo-slugs.json";
import {rankingPages} from "@/data/rankings";
import en from "@/data/locales/en.json";
import renamedSpecies from "@/data/renamed-species-slugs.json";
import {getQualityHubIndex} from "@/data/species-behavior-lessons";
import {arkHowText} from "@/lib/ark-how-text";
import {buildContentMetadata} from "@/lib/content-metadata";
import {markdownAlternateTypes} from "@/lib/machine-copies/alternate";
import {isPublishedAnimal} from "@/lib/machine-copies/catalogue";
import {movedGuidePath, originalPathOf, renderCopy} from "@/lib/machine-copies/families";
import {animalsData, locationsData} from "@/lib/machine-copies/indexes";
import {llmsText} from "@/lib/machine-copies/llms";
import {wantsMarkdown} from "@/lib/machine-copies/negotiation";
import {COPY_FAMILIES, COPY_PAGES, copyTargetFor, markdownPathFor, publicPathOfCopyRoute, type CopyFamily} from "@/lib/machine-copies/paths";
import {originalAnimalSlug, originalLessonSlug} from "@/lib/same-animal-pages";
import {middleware} from "@/middleware";
import addedByHand from "../../scripts/place-animals/also-here.json";
import {lessonBreakdowns} from "@/data/lesson-breakdowns";

// Every guide has a plain-text copy for AI assistants and scripts: "/animals/red-fox.md". These tests write the real
// copies from the real data, so a guide that is added later is held to the same rules.

const SITE = "https://animaldex.app";
const KB = 1024;

// An article is read with the admin's reader, which only loads on the server. Without a key it gives the compiled one.
const serverOnly = require.resolve("server-only");
require.cache[serverOnly] = {id: serverOnly, filename: serverOnly, loaded: true, exports: {}} as unknown as NodeModule;
for (const name of ["SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL"]) delete process.env[name];
// (And says so for each of them, which would bury everything else this file prints.)
const warn = console.warn;
console.warn = (...what: unknown[]) => { if (!String(what[0]).includes("compiled blog post")) warn(...what); };

/** Which guides of a family are written here, and how long the longest copy may be. */
const FAMILIES: Record<CopyFamily, {slugs: readonly string[]; limit: number}> = {
    "animals": {slugs: published.animals, limit: 12 * KB},
    "locations": {slugs: locationPages.map((page) => page.slug), limit: 40 * KB},
    // (Each looks for its relatives among all the others, so one in ten.)
    "animal-powers": {slugs: [...published.lessons.filter((_, index) => index % 10 === 0), ...lessonBreakdowns.map((data) => data.slug)], limit: 4 * KB},
    "comparisons": {slugs: closedSlugs.comparisons, limit: 12 * KB},
    "animal-hybrids": {slugs: closedSlugs.hybrids, limit: 6 * KB},
    "pokemon-animals": {slugs: closedSlugs.pokemon, limit: 20 * KB},
    // (A list with a source in every row carries a hundred rows and their links.)
    "tier-list": {slugs: rankingPages.map((page) => page.slug), limit: 48 * KB},
    "qualities": {slugs: closedSlugs.powers, limit: 20 * KB},
    // (48: the petrified giants article carries a table of 25 places, each row with its sources.)
    "blog": {slugs: blogPosts.map((post) => post.slug).filter((slug) => markdownPathFor(`/blog/${slug}`)), limit: 48 * KB}
};

/** What a copy must never carry: signs of a missing value, and anything that belongs to a person. */
const NEVER: Array<[what: string, pattern: RegExp]> = [
    ["a missing value", /\b(?:undefined|NaN)\b|\[object |: null\b|\(null\)/],
    ["a heading with nothing under it", /^#{2,3} .*\n\n(?=#{2,3} |$)/m],
    ["an empty link", /\]\(\)|\[\]\(/],
    // ("by @username" on the pages about the Ark is nobody's.)
    ["a person's handle", /(?:^|[\s(])@(?!username\b)[a-z0-9_]/im],
    ["a person's page or photo post", /animaldex\.app\/(?:id\/)?(?:u|p)\//],
    ["a capture photo or a file in our storage", /capture-images|supabase|\/storage\//i],
    ["a note to ourselves", /canonical rarity score|live indexed species profile|launch candidate/i],
    // A program takes the full stop for a part of the address, and asks for a page that does not exist.
    ["an address with a punctuation mark right after it", /(?<!\()https?:\/\/[^\s()"]+[.,;:!?](?=[\s"]|$)/]
];

/** An animal with two pages is on the lists once, and both of its copies name the page that is the original. */
const originals = published.animals.filter((slug) => originalAnimalSlug(slug) === slug);
const pageOf = (path: string) => path.replace(/^\/animals\/(.+)$/, (_, slug: string) => `/animals/${originalAnimalSlug(slug)}`)
    .replace(/^\/animal-powers\/(.+)$/, (_, slug: string) => `/animal-powers/${originalLessonSlug(slug)}`);

function checkCopy(path: string, text: string | null): asserts text is string {
    assert.ok(text, `${path} has a copy`);
    const [, front = "", body = ""] = text.match(/^---\n([\s\S]*?)\n---\n\n([\s\S]+)\n$/) ?? [];
    const fields = Object.fromEntries(front.split("\n").map((line) => [line.slice(0, line.indexOf(": ")), JSON.parse(line.slice(line.indexOf(": ") + 2))]));
    assert.equal(fields.url, `${SITE}${pageOf(path)}`, `${path} names its page`);
    assert.ok(fields.title && fields.type, `${path} says what it is`);
    assert.match(body, /^# \S/, `${path} starts with its title`);
    assert.equal(body.match(/^# /gm)?.length, 1, `${path} has one title`);
    for (const [what, pattern] of NEVER) {
        const at: number = text.search(pattern);
        assert.equal(at, -1, `${path} carries ${what}: "${text.slice(Math.max(0, at - 40), at + 60)}"`);
    }
    const places = new Set(locationPages.map((page) => page.slug));
    for (const [, family, slug] of text.matchAll(/https:\/\/animaldex\.app\/(animals|locations)\/([a-z0-9-]+)/g)) {
        assert.ok(family === "animals" ? isPublishedAnimal(slug) : places.has(slug), `${path} links to a guide that does not exist: /${family}/${slug}`);
    }
}

for (const family of COPY_FAMILIES) {
    test(`/${family}/<slug>.md: whole, small, and nobody's name in it`, async () => {
        const {slugs, limit} = FAMILIES[family];
        assert.ok(slugs.length > 0);
        for (const slug of slugs) {
            const path = `/${family}/${slug}`;
            const text = await renderCopy({family, slug});
            checkCopy(path, text);
            assert.match(text, new RegExp(`You may quote this guide, with a link to it: ${SITE}${pageOf(path)}\\n$`), path);
            // A lesson with the story behind it (features, beliefs, their sources) is longer, and may be. So is the smartest list:
            // it links the study behind every ability.
            // And the ugliest list: a source in all hundred rows, and 25 credited photos. And the biomimicry article: 35 inventions,
            // each in the table and told in full, with its source at both places.
            const most = family === "animal-powers" && lessonBreakdowns.some((data) => data.slug === slug) ? 12 * KB
                : ["smartest-animals", "ugliest-animals", "biomimicry-in-animals"].includes(slug) ? 64 * KB : limit;
            assert.ok(Buffer.byteLength(text) <= most, `${path}: ${Buffer.byteLength(text)} bytes, at most ${most}`);
        }
        assert.equal(await renderCopy({family, slug: "no-such-guide-here"}), null, "an unknown guide has no copy");
    });
}

/** Every guide that must be on its family's list. (The Pokémon are on the list of their generation.) */
const LISTED: Record<CopyFamily, readonly string[]> = {
    "animals": originals,
    "locations": locationPages.map((page) => page.slug),
    "animal-powers": published.lessons.filter((slug) => originalLessonSlug(slug) === slug),
    "comparisons": closedSlugs.comparisons,
    "animal-hybrids": closedSlugs.hybrids,
    "pokemon-animals": closedSlugs.pokemon.filter((slug) => slug.startsWith("generation-")),
    "tier-list": rankingPages.map((page) => page.slug),
    "qualities": getQualityHubIndex().map((quality) => quality.principleSlug),
    "blog": FAMILIES.blog.slugs
};

test("the pages that say what AnimalDex is, and the list of every family with all of its guides", async () => {
    for (const page of COPY_PAGES) checkCopy(page === "index" ? "/" : `/${page}`, await renderCopy({page}));
    for (const family of COPY_FAMILIES) {
        const text = await renderCopy({page: family}) ?? "";
        assert.ok(LISTED[family].length > 0, family);
        for (const slug of LISTED[family]) assert.ok(text.includes(`(${SITE}/${family}/${slug})`), `/${family}.md has ${slug}`);
    }
    for (const generation of LISTED["pokemon-animals"]) {
        const text = await renderCopy({family: "pokemon-animals", slug: generation}) ?? "";
        assert.ok((text.match(/animaldex\.app\/pokemon-animals\//g)?.length ?? 0) > 50, `${generation} names its Pokémon`);
    }
});

test("the copies of the pages tell the pages' own words", async () => {
    const ark = await renderCopy({page: "ark"}) ?? "", rules = await renderCopy({page: "ark/how-it-works"}) ?? "", help = await renderCopy({page: "support"}) ?? "";
    assert.match(ark, /## How animals arrive\n\nNobody places an animal by hand\./);
    for (const {title} of arkHowText((key) => key.endsWith(".title") ? key : "", {fair: false, heartsRules: null, surviving: null})) {
        const words = en.pages.howItWorks as unknown as Record<string, {title: string; p1: string}>;
        const {title: heading, p1} = words[title.split(".")[0]];
        assert.ok(rules.includes(`## ${heading}\n\n${p1.slice(0, 40)}`), heading);
    }
    assert.match(help, /\*\*\[Is AnimalDex free\?\]\(https:\/\/animaldex\.app\/support\/getting-started\/is-animaldex-free\)\*\* /);
    // The home page's copy and /llms.txt are one text.
    assert.ok((await renderCopy({page: "index"}))?.endsWith(llmsText()));
});

test("a copy answers the question it is asked for", async () => {
    const fox = await renderCopy({family: "animals", slug: "red-fox"});
    assert.match(fox ?? "", /Vulpes vulpes/);
    assert.match(fox ?? "", /## Where it has been recorded/);
    assert.match(fox ?? "", /\*\*How common it is:\*\* Red foxes remain common/, "conservation, where somebody wrote it down");
    const bali = await renderCopy({family: "locations", slug: "bali"});
    assert.match(bali ?? "", /## Animals to look for in Bali/);
    assert.match(bali ?? "", /## Every animal recorded in Bali \(\d+\)/);
    assert.match(bali ?? "", /Sighting records shared under/, "where the list comes from, and its licence");
    assert.match(await renderCopy({family: "animal-hybrids", slug: "cheetah-axolotl-hybrid"}) ?? "", /This animal is imagined\. It does not exist\./);
});

test("an animal that no open record shows in a place is named there, but never called recorded", async () => {
    const recordedIn = new Map(locationsData().locations.map((place) => [place.slug, place.animalsRecorded]));
    const places = Object.entries(addedByHand as Record<string, string[]>);
    assert.ok(places.length > 0);
    for (const [slug, animals] of places) {
        const text = await renderCopy({family: "locations", slug}) ?? "";
        const recorded = countPlaceAnimals(slug) - animals.length;
        assert.match(text, new RegExp(`^animals_recorded: ${recorded}$`, "m"), slug);
        // The number of the page's title: one place, one number.
        assert.match(text, new RegExp(`^animals: ${countPlaceAnimals(slug)}$`, "m"), slug);
        assert.match(text, new RegExp(`^\\*\\*Added by hand \\(${animals.length}\\):\\*\\* `, "m"), slug);
        assert.equal(recordedIn.get(slug), recorded, slug);
    }
    // The okapi's places are all like that; the red fox has two of them.
    const okapi = await renderCopy({family: "animals", slug: "okapi"}) ?? "";
    assert.match(okapi, /## Where it lives\n\nIt lives here \(added by hand/);
    assert.doesNotMatch(okapi, /recorded in|GBIF, the/i);
    assert.match(await renderCopy({family: "animals", slug: "red-fox"}) ?? "", /\nIt also lives here \(added by hand, because no open record shows it\): \[/);
});

test("the data files: the same guides, fixed fields, no people", () => {
    const animals = animalsData();
    assert.equal(animals.count, originals.length);
    for (const animal of animals.animals) assert.deepEqual(Object.keys(animal), ["slug", "name", "scientificName", "group", "url", "markdown", "image", "places"]);
    const places = locationsData();
    assert.equal(places.count, locationPages.length);
    for (const place of places.locations) {
        assert.deepEqual(Object.keys(place), ["slug", "name", "type", "region", "countryCode", "lat", "lng", "url", "markdown", "animals", "animalsRecorded", "firstAnimals"]);
        assert.ok(place.firstAnimals.length <= 12 && place.firstAnimals.every(isPublishedAnimal), place.slug);
    }
    const text = JSON.stringify([animals, places]);
    for (const [what, pattern] of NEVER.slice(3)) assert.doesNotMatch(text, pattern, what);
});

test("which addresses have a copy", () => {
    assert.equal(markdownPathFor("/animals/45-khz-pipistrelle"), "/animals/45-khz-pipistrelle.md");
    assert.equal(markdownPathFor("/locations"), "/locations.md");
    assert.equal(markdownPathFor("/"), "/index.md", "the home page has no name of its own");
    assert.equal(markdownPathFor("/ark/how-it-works"), "/ark/how-it-works.md");
    // Pages under a guide, tools, the Indonesian pages (the copies are English) and people's pages have none.
    for (const path of ["/id", "/ark/food-chain", "/talk", "/locations/bali/zoos", "/animals/a-z", "/animals/search", "/tier-list/ark-survival", "/id/animals/red-fox", "/u/somebody", "/p/some-photo", "/wildlife-guides/some-guide", "/app"]) {
        assert.equal(markdownPathFor(path), null, path);
    }
    assert.deepEqual(markdownAlternateTypes("/animals/red-fox"), {"text/markdown": `${SITE}/animals/red-fox.md`});
    assert.equal(markdownAlternateTypes("/wildlife-guides/some-guide"), undefined);
    assert.equal(publicPathOfCopyRoute("/md/animals/red-fox"), "/animals/red-fox.md");
    assert.equal(publicPathOfCopyRoute("/md/negotiated/locations"), "/locations.md");
    assert.equal(publicPathOfCopyRoute("/md/negotiated/index"), "/index.md");
});

test("a guide whose page forwards to another guide's: its copy forwards too, in one hop, to a copy there is", async () => {
    const rules: {source: string; destination: string}[] = await require(join(process.cwd(), "next.config.js")).redirects();
    const guide = /^\/([a-z-]+)\/([a-z0-9-]+)$/;
    const moved = rules.flatMap(({source, destination}) => {
        const target = guide.test(source) && guide.test(destination) ? copyTargetFor(source) : null;
        return target && "family" in target && target.family !== "blog" ? [{source, destination, target}] : [];
    });
    assert.ok(moved.length > 1000, `${moved.length} forwarded guides`);
    for (const {source, destination, target} of moved) assert.equal(movedGuidePath(target), destination, source);
    // (Every tenth and the hand-listed ones: a thousand copies would take a while.)
    for (const {source, destination} of moved.filter(({source}, index) => index % 10 === 0 || !source.includes("-vs-"))) {
        const target = copyTargetFor(destination);
        assert.ok(target && await renderCopy(target), `${source} leads to ${destination}, which has a copy`);
        assert.equal(target && movedGuidePath(target), null, `${destination} does not lead on`);
    }
    for (const path of ["/animals/red-fox", "/comparisons/leopard-vs-cheetah", "/comparisons/dodo-vs-unicorn", "/locations/bali", "/animals"]) {
        const target = copyTargetFor(path);
        assert.ok(target, path);
        assert.equal(movedGuidePath(target), null, path);
    }
});

test("of two pages about one animal, both copies name the same one as the original, in their text and to a robot", async () => {
    for (const family of ["animals", "animal-powers"] as const) {
        const target = {family, slug: "pallas-cat"};
        assert.equal(originalPathOf(target), `/${family}/pallass-cat`);
        assert.match(await renderCopy(target) ?? "", new RegExp(`^url: "?${SITE}/${family}/pallass-cat"?$`, "m"));
    }
    assert.equal(originalPathOf({family: "animals", slug: "red-fox"}), "/animals/red-fox");
    assert.equal(originalPathOf({page: "locations"}), "/locations");
    // No copy sends a reader to the second page of an animal.
    for (const slug of originals.filter((_, index) => index % 8 === 0)) {
        const text = await renderCopy({family: "animals", slug}) ?? "";
        for (const [, linked] of text.matchAll(/\]\(https:\/\/[^/)]+\/animals\/([a-z0-9-]+)\)/g)) assert.equal(originalAnimalSlug(linked), linked, `${slug} links to ${linked}`);
        for (const [, linked] of text.matchAll(/\]\(https:\/\/[^/)]+\/animal-powers\/([a-z0-9-]+)\)/g)) assert.equal(originalLessonSlug(linked), linked, `${slug} links to the lesson of ${linked}`);
    }
});

test("next.config.js sends these addresses to the copies, and leaves the pages alone", async () => {
    const rules: {source: string; destination: string}[] = await require(join(process.cwd(), "next.config.js")).rewrites();
    // (Next's own matcher, with the options Next gives it.)
    const routeOf = (path: string) => {
        for (const {source, destination} of rules) {
            const params = getPathMatch(source, {strict: true, removeUnnamedParams: true})(path);
            if (params) return destination.replace(/:(\w+)/g, (_, name) => String(params[name]));
        }
        return null;
    };
    for (const family of COPY_FAMILIES) {
        assert.equal(routeOf(`/${family}/45-khz-pipistrelle.md`), `/md/${family}/45-khz-pipistrelle`);
        assert.equal(routeOf(`/${family}/red-fox`), null, "the page itself");
        assert.equal(routeOf(`/${family}`), null, "its hub");
    }
    for (const page of COPY_PAGES) assert.equal(routeOf(`/${page}.md`), `/md/${page}`);
    for (const path of ["/talk.md", "/llms.txt", "/data/animals.json", "/locations/bali/zoos.md", "/blog/feed.xml"]) assert.equal(routeOf(path), null, path);
});

test("the Ark's rules as plain text are open to AI readers, and are asked for again within the hour", async () => {
    const rules: {source: string; headers: {key: string; value: string}[]}[] = await require(join(process.cwd(), "next.config.js")).headers();
    // (The last rule that fits counts.)
    const robots = (path: string) => rules.filter(({source}) => getPathMatch(source, {strict: true, removeUnnamedParams: true})(path))
        .flatMap(({headers}) => headers).filter(({key}) => key === "X-Robots-Tag").pop()?.value;
    assert.equal(robots("/ark/how-it-works.md"), "noimageai");
    assert.equal(robots("/ark/how-it-works"), "noai, noimageai", "the page itself, with its pictures, stays as the owner set it");
    const rulesText = await copyOfGuide(new Request(SITE), {params: {family: "ark", slug: "how-it-works"}});
    assert.equal(rulesText.status, 200);
    assert.match(rulesText.headers.get("cache-control") ?? "", /^public, max-age=3600,/, "they follow switches that are turned without a deploy");
});

test("an address copied with the full stop of its sentence leads to its page, never to another site", async () => {
    const rules: {source: string; destination: string; permanent: boolean}[] = await require(join(process.cwd(), "next.config.js")).redirects();
    const {source, destination, permanent} = rules[0];
    const leadsTo = (path: string) => {
        const params = getPathMatch(source, {strict: true, removeUnnamedParams: true})(path);
        return params ? destination.replace(/:(\w+)/g, (_, name) => String(params[name])) : null;
    };
    assert.equal(permanent, true);
    for (const path of ["/animals", "/comparisons/lion-vs-gorilla", "/id/locations/bali", "/animals/red-fox.md", "/data/animals.json", "/llms.txt"]) {
        assert.equal(leadsTo(`${path}.`), path);
        assert.equal(leadsTo(path), null, path);
    }
    for (const path of ["//example.com.", "/example.com.", "/\\example.com.", "/animals/red-fox..", "/_next/static."]) assert.equal(leadsTo(path), null, path);
    for (const path of ["/u/somebody.", "/id/u/somebody."]) assert.equal(leadsTo(path), null, "a name may end with a full stop, and without it could be somebody else's");
});

const guide = (family: string, slug: string) => copyOfGuide(new Request(SITE), {params: {family, slug}});

test("what a program is answered at a .md address: the text, where it moved, or that there is none, never HTML", async () => {
    const fox = await guide("animals", "red-fox");
    assert.equal(fox.status, 200);
    assert.equal(fox.headers.get("content-type"), "text/markdown; charset=utf-8");
    assert.equal(fox.headers.get("link"), `<${SITE}/animals/red-fox>; rel="canonical"`, "search engines show the page");
    assert.match(fox.headers.get("cache-control") ?? "", /^public, max-age=86400, stale-while-revalidate=604800$/);
    assert.equal((await copyOfPage(new Request(SITE), {params: {family: "animals"}})).status, 200);

    // Whatever the rewrite lets through that is no guide with a copy: a made-up animal, a doubled ending, a person's page.
    for (const answer of [await guide("animals", "no-such-animal"), await guide("animals", "red-fox.md"), await guide("u", "somebody"), await guide("wildlife-guides", "some-guide")]) {
        assert.equal(answer.status, 404);
        assert.equal(answer.headers.get("content-type"), "text/plain; charset=utf-8");
    }
    const [old, now] = Object.entries(renamedSpecies.redirects)[0];
    const moved = await guide("animals", old);
    assert.equal(moved.status, 308);
    assert.equal(moved.headers.get("location"), `${SITE}/animals/${now}.md`);
});

const BROWSERS = {
    "Chrome": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7",
    "Safari": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Firefox": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/png,image/svg+xml,*/*;q=0.8",
    "any type": "*/*",
    "an empty header": "",
    "HTML first": "text/html, text/markdown;q=0.5",
    "no Markdown, please": "text/markdown;q=0, */*"
};
const ASSISTANTS = ["text/markdown", "text/markdown, text/html;q=0.9, */*;q=0.1", "text/html, text/markdown", "Text/Markdown; charset=utf-8", "text/markdown;q=0.9, text/plain;q=0.8"];

test("only a request that names Markdown gets Markdown at the page's own address", async () => {
    const answerTo = (path: string, accept?: string) => middleware(new NextRequest(`${SITE}${path}`, {headers: accept === undefined ? {} : {accept}}));
    const pageShown = async (path: string, accept?: string) => (await answerTo(path, accept)).headers.get("x-middleware-rewrite");

    assert.equal(wantsMarkdown(null), false);
    assert.equal(await pageShown("/animals/red-fox"), `${SITE}/en/animals/red-fox`, "no header: the page");
    for (const [who, accept] of Object.entries(BROWSERS)) {
        assert.equal(wantsMarkdown(accept), false, who);
        assert.equal(await pageShown("/animals/red-fox", accept), `${SITE}/en/animals/red-fox`, who);
    }
    for (const accept of ASSISTANTS) {
        assert.equal(wantsMarkdown(accept), true, accept);
        assert.equal(await pageShown("/animals/red-fox", accept), `${SITE}/md/negotiated/animals/red-fox`, accept);
    }
    assert.equal(await pageShown("/talk", "text/markdown"), `${SITE}/en/talk`, "a page without a copy stays a page");

    // Cloudflare does not look at Accept when it names a stored page: this answer must never be stored under it.
    const answer = await negotiatedCopy(new Request(SITE), {params: {path: ["animals", "red-fox"]}});
    assert.equal(answer.headers.get("content-type"), "text/markdown; charset=utf-8");
    assert.equal(answer.headers.get("cache-control"), "private, no-store");
    assert.equal(answer.headers.get("vary"), "Accept");
    assert.equal(answer.headers.get("content-location"), `${SITE}/animals/red-fox.md`);
    assert.equal(await answer.text(), await renderCopy({family: "animals", slug: "red-fox"}), "the same text as at the .md address");
    assert.equal((await negotiatedCopy(new Request(SITE), {params: {path: ["animals", "no-such-animal"]}})).headers.get("cache-control"), "private, no-store");
});

test("the copies have one public address each, and an English-only place has one page", async () => {
    const goTo = async (path: string) => {
        const answer = await middleware(new NextRequest(`${SITE}${path}`));
        return [answer.status, answer.headers.get("location")];
    };
    assert.deepEqual(await goTo("/md/animals/red-fox"), [308, `${SITE}/animals/red-fox.md`]);
    assert.deepEqual(await goTo("/md/negotiated/animals/red-fox"), [308, `${SITE}/animals/red-fox.md`]);
    assert.deepEqual(await goTo("/md/nonsense"), [404, null]);
    const [place] = englishOnlyLocations as string[];
    assert.deepEqual(await goTo(`/id/locations/${place}`), [308, `${SITE}/locations/${place}`]);
    assert.deepEqual(await goTo("/id/locations/bali"), [200, null], "the older guides keep their Indonesian page");
});

test("a page says that it has a copy, in English only", () => {
    const metadata = (locale: string, pathname: string) => buildContentMetadata({
        locale, pathname, title: "A guide", description: "A guide.", keywords: [], featuredImage: {src: "/images/a.webp", alt: "A", width: 1200, height: 630}, publishedAt: "2026-01-01"
    }).alternates;
    assert.deepEqual(metadata("en", "/locations/bali")?.types, {"text/markdown": `${SITE}/locations/bali.md`});
    assert.equal(metadata("id", "/locations/bali")?.types, undefined);
    const [place] = englishOnlyLocations as string[];
    assert.deepEqual(Object.keys(metadata("en", `/locations/${place}`)?.languages ?? {}).sort(), ["en", "x-default"]);
    assert.deepEqual(Object.keys(metadata("en", "/locations/bali")?.languages ?? {}).sort(), ["en", "id", "x-default"]);
});

test("every page tells a program in its Link header where to read it without the HTML", async () => {
    const linksOf = async (path: string) => (await middleware(new NextRequest(`${SITE}${path}`))).headers.get("link") ?? "";
    const guide = `<${SITE}/llms.txt>; rel="describedby"; type="text/plain"`;
    const copy = (path: string) => `<${SITE}${path}>; rel="alternate"; type="text/markdown"`;
    assert.equal(await linksOf("/comparisons"), `${copy("/comparisons.md")}, ${guide}`);
    assert.equal(await linksOf("/"), `${copy("/index.md")}, ${guide}`);
    assert.equal(await linksOf("/talk"), guide, "a page without a copy names only the site's guide");
    const fox = await linksOf("/animals/red-fox");
    assert.match(fox, /^<https:\/\/animaldex\.app\/animals\/red-fox>; rel="alternate"; hreflang="en", /, "the languages stay");
    assert.ok(fox.endsWith(`${copy("/animals/red-fox.md")}, ${guide}`), fox);
    assert.doesNotMatch(await linksOf("/id/animals"), /text\/markdown/, "the copies are English");
    // No copy where there is no page: the copy of the front page is called /index.md, but there is no page /index.
    for (const path of ["/index", "/locations/nowhere-at-all", "/id/locations/nowhere-at-all"]) assert.equal(await linksOf(path), guide, path);
    // Where there is no page to read, there is nothing to name.
    for (const path of ["/app/collection", "/en/animals", "/md/nonsense"]) assert.equal(await linksOf(path), "", path);
});

/** Every address the app folder answers, as patterns: a "(group)" adds nothing, "[locale]" may be left out, "[slug]" is any one part. */
function appAddresses(folder: string, address = ""): RegExp[] {
    return readdirSync(folder, {withFileTypes: true}).flatMap((entry) => {
        if (entry.name === "robots.ts") return [/^\/robots\.txt$/];
        if (!entry.isDirectory()) return /^(?:page\.tsx|route\.ts)$/.test(entry.name) ? [new RegExp(`^${address || "/"}$`)] : [];
        if (entry.name.startsWith("[...")) return [];
        const part = entry.name.startsWith("(") ? "" : entry.name === "[locale]" ? "(?:/id)?" : entry.name.startsWith("[") ? "/[^/.]+" : `/${entry.name.replace(/\./g, "\\.")}`;
        return appAddresses(join(folder, entry.name), address + part);
    });
}

test("llms.txt: short, and every address in it exists", async () => {
    const text = llmsText();
    assert.ok(Buffer.byteLength(text) <= 6 * KB, `${Buffer.byteLength(text)} bytes`);
    assert.throws(() => readFileSync("public/llms.txt"), /ENOENT/, "a file in public/ would hide the route");

    const pages = appAddresses("src/app");
    const addresses = Array.from(text.matchAll(/https:\/\/animaldex\.app(\/[^\s)]*)/g), ([, path]) => path);
    assert.ok(addresses.length > 20);
    for (const path of addresses) {
        const copy = path.match(/^(.+)\.md$/)?.[1];
        if (path.includes("{")) assert.ok(copy ? copyTargetFor(copy.replace(/\{[a-z]+\}/g, "x")) : path === "/wildlife-guides/{slug}", path);
        else if (copy) assert.ok(await renderCopy(copyTargetFor(copy) ?? assert.fail(path)), path);
        else assert.ok(pages.some((page) => page.test(path)), path);
    }
    for (const family of COPY_FAMILIES) assert.ok(addresses.some((path) => path.startsWith(`/${family}/{`) && path.endsWith(".md")), family);
    for (const path of ["/animals.md", "/locations.md", "/data/animals.json", "/data/locations.json", "/robots.txt"]) assert.ok(addresses.includes(path), path);

    // Its numbers are the ones of the site as it is.
    const count = (value: number) => `(${value.toLocaleString("en-US")})`;
    for (const number of [originals.length, locationPages.length, closedSlugs.comparisons.length, rankingPages.length]) assert.ok(text.includes(count(number)), String(number));
    assert.match(text, /People's profiles, photo posts and photos are not to be collected/);
});
