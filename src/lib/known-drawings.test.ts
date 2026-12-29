import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import {join} from "node:path";
import test from "node:test";
import {NextRequest} from "next/server";
import {ARK_PLACEHOLDER_ICON} from "@/ark-scene/placeholder-icon";
import {getAdviceFatigueContent} from "@/data/advice-fatigue";
import {getDisagreeExample} from "@/data/animal-perspective";
import {rankingPages} from "@/data/rankings";
import {ARTWORK_ALIASES, GROUP_ARTWORK, buildArtworkIndex, resolveArtworkFileInIndex, resolveOwnArtworkFileInIndex} from "@/data/species-artwork-resolution";
import snapshot from "@/data/species-artwork-snapshot.json";
import {arkNamedIconUrl, noteArkIcons} from "@/lib/ark-named-icon";

process.env.SUPABASE_URL = "https://testref.supabase.co";
process.env.SUPABASE_ANON_KEY = "anon-key";
const serverOnly = require.resolve("server-only");
require.cache[serverOnly] = {id: serverOnly, filename: serverOnly, loaded: true, exports: {}} as unknown as NodeModule;

/** A page asks the `animals` bucket only for a drawing the listing holds; any other animal gets the "no picture" one. */

const files = new Set(snapshot.files);
const NAMES_WITHOUT_A_FILE = [
    "animals-with-the-highest-mating-drive", "biggest-animals-in-the-world",
    "elephant", "fox", "dolphin", "snake", "deer", "cormorant", "finch", "yak",
    "black-skirt-tetra", "eastern-spiny-lizard", "eurasian-elk", "giant-oceanic-manta-ray", "jewel-beetle", "common-molly",
    "goffins-cockatoo", "giant-moray", "german-yellowjacket", "blue-discus", "common-toad", "freshwater-angelfish", "herring-gull",
    "red-tailed-tinfoil-barb", "banded-archerfish", "mound-building-termite", "two-spotted-cricket", "red-assassin-bug",
    "common-green-lacewing", "asian-arowana", "nile-tilapia", "southern-platyfish", "western-fence-lizard", "philippine-leaf-insect"
];

/** The route's answer while the live listing is unavailable (the committed one then), and every address it asked itself. */
async function answerFor(slug: string, own: string) {
    const {GET} = await import("@/app/api/species-artwork/[slug]/route");
    const asked: string[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
        asked.push(String(input));
        return new Response(null, {status: 500});
    }) as typeof fetch;
    try {
        const response = await GET(new NextRequest(`https://animaldex.app/api/species-artwork/${slug}?own=${own}`), {params: {slug}});
        return {status: response.status, location: response.headers.get("location"), type: response.headers.get("content-type"), body: await response.text(), asked};
    } finally {
        globalThis.fetch = real;
    }
}

test("known drawings: a name without a file leads to no request for one, and never to another animal's drawing", async () => {
    const index = buildArtworkIndex(snapshot.files);
    for (const slug of NAMES_WITHOUT_A_FILE) {
        assert.equal(files.has(`${slug}.webp`), false, slug);
        assert.equal(resolveOwnArtworkFileInIndex(index, slug), null, slug);
        // The page itself: not a file of the bucket.
        assert.equal(arkNamedIconUrl(slug), `/api/species-artwork/${slug}?own=ark`);
        const ark = await answerFor(slug, "ark");
        assert.equal(ark.status, 200);
        assert.equal(ark.location, null);
        assert.equal(ark.type, "image/svg+xml");
        assert.match(ark.body, /^<svg /);
        const site = await answerFor(slug, "1");
        assert.equal(site.location, "/images/placeholders/species-no-image.svg");
        for (const url of [...ark.asked, ...site.asked]) assert.match(url, /\/object\/list\/animals$/);
    }
});

test("known drawings: an animal with a drawing gets its own", async () => {
    for (const slug of ["red-fox", "lion", "pallas-cat"]) {
        const {status, location} = await answerFor(slug, "ark");
        assert.equal(status, 307);
        assert.match(location ?? "", new RegExp(`/animals/${slug === "pallas-cat" ? "pallass-cat" : slug}\\.webp$`));
    }
});

test("known drawings: own means own; a relative is only for the catalog's general names, as before", () => {
    const index = buildArtworkIndex(["bengal-tiger.webp", "pallass-cat.webp", "secretarybird.webp"]);
    assert.equal(resolveOwnArtworkFileInIndex(index, "tiger"), null);
    assert.equal(resolveArtworkFileInIndex(index, "tiger"), "bengal-tiger.webp");
    assert.equal(resolveOwnArtworkFileInIndex(index, " Pallas-Cat "), "pallass-cat.webp");
    assert.equal(resolveOwnArtworkFileInIndex(index, "secretary-bird"), "secretarybird.webp");
    for (const nothing of ["", "  ", "123", "constructor"]) assert.equal(resolveOwnArtworkFileInIndex(index, nothing), null);
});

test("known drawings: an animal page has its picture where the drawing stands under the animal's English name", async () => {
    const index = buildArtworkIndex(snapshot.files);
    for (const [slug, file] of Object.entries({...ARTWORK_ALIASES, ...GROUP_ARTWORK})) assert.ok(files.has(`${file}.webp`), `${slug}: no drawing ${file}`);
    // Drawn wrongly, so not used: see the alias table.
    const drawnWrongly = new Set(["physella-acuta", "musk-deer"]);
    const {getPublishedSpeciesForContent} = await import("@/lib/static-species-overlay");
    const {animals} = (await import("@/data/published-seo-slugs.json")).default;
    const missed = animals.flatMap((slug) => {
        if (drawnWrongly.has(slug) || resolveOwnArtworkFileInIndex(index, slug)) return [];
        const name = getPublishedSpeciesForContent(slug)?.name ?? "";
        const file = `${name.normalize("NFKD").toLowerCase().replace(/[^a-z0-9 -]/g, "").trim().replace(/[ -]+/g, "-")}.webp`;
        return files.has(file) && resolveArtworkFileInIndex(index, slug) !== file ? [`${slug} is drawn in ${file}`] : [];
    });
    assert.deepEqual(missed, []);
});

test("known drawings: a general name shows an animal of its own group, never one that only shares a word", async () => {
    const index = buildArtworkIndex(snapshot.files);
    for (const [slug, file] of Object.entries({wolf: "gray-wolf", raven: "common-raven", shark: "great-white-shark", dolphin: "common-bottlenose-dolphin", tiger: "bengal-tiger"})) {
        assert.equal(resolveArtworkFileInIndex(index, slug), `${file}.webp`);
    }
    // The antelope is no marten.
    assert.equal(resolveArtworkFileInIndex(index, "sable"), null);
    // Any other page that borrows a drawing was looked at too: a new one has to be, then named here or in the two tables.
    const {animals} = (await import("@/data/published-seo-slugs.json")).default;
    const borrowed = animals.filter((slug) => !ARTWORK_ALIASES[slug] && !GROUP_ARTWORK[slug] && !resolveOwnArtworkFileInIndex(index, slug) && resolveArtworkFileInIndex(index, slug));
    assert.deepEqual(borrowed, ["musk-deer"]);
});

test("known drawings: on the Ark, a kind its answer spoke for is asked for directly; any other goes through the listing", () => {
    noteArkIcons(["axolotl", ["domestic-pigeon", "rock-pigeon"]], [{model_slug: "red-fox"}, {model_slug: "axolotl"}, {model_slug: "domestic-pigeon"}]);
    assert.match(arkNamedIconUrl("red-fox"), /\/public\/animals\/red-fox\.webp$/);
    assert.match(arkNamedIconUrl("domestic-pigeon"), /\/public\/animals\/rock-pigeon\.webp$/);
    assert.equal(arkNamedIconUrl("axolotl"), ARK_PLACEHOLDER_ICON);
    assert.equal(arkNamedIconUrl("fox"), "/api/species-artwork/fox?own=ark");
    // An answer that could not say which are missing vouches for none.
    noteArkIcons(undefined, [{model_slug: "red-fox"}]);
    assert.equal(arkNamedIconUrl("red-fox"), "/api/species-artwork/red-fox?own=ark");
    for (const none of [null, undefined, "", "placeholder--x"]) assert.equal(arkNamedIconUrl(none), ARK_PLACEHOLDER_ICON);
});

test("known drawings: every file name written or made in the code is in the listing", () => {
    const wanted = new Map<string, string>();
    // The tier lists' pictures, named after the page's title unless it has one of its own.
    for (const page of rankingPages) {
        const name = /\/public\/animals\/([^/]+)$/.exec(page.featuredImage.src)?.[1];
        if (name) wanted.set(name, page.slug);
    }
    for (const locale of ["en", "id"]) {
        for (const animal of getAdviceFatigueContent(locale).example.animals) wanted.set(`${animal.slug}.webp`, "advice-fatigue");
        getDisagreeExample(locale, (slug) => {
            wanted.set(`${slug}.webp`, "how-it-works");
            return slug;
        });
    }
    const source = (path: string) => readFileSync(join(process.cwd(), "src", path), "utf8");
    const how = source("app/[locale]/(composited)/ark/how-it-works/ark-how-visual.tsx");
    for (const [, slug] of Array.from(how.matchAll(/slug="([a-z-]+)"/g))) wanted.set(`${slug}.webp`, "ark/how-it-works");
    for (const [, list] of Array.from(how.matchAll(/\[((?:"[a-z-]+",? ?)+)\]\.map\(\(slug\)/g))) for (const [, slug] of Array.from(list.matchAll(/"([a-z-]+)"/g))) wanted.set(`${slug}.webp`, "ark/how-it-works");
    for (const [, slug] of Array.from(source("data/collection-binders.ts").matchAll(/coverArtworkKey: "([a-z-]+)"/g))) wanted.set(`${slug}.webp`, "binders");
    const packs = /PACK_PICTURES = new Set\(\s*\[([^\]]+)\]/.exec(source("app/[locale]/(authenticated)/app/train/packs/packs-client.tsx"))?.[1] ?? "";
    for (const [, theme] of Array.from(packs.matchAll(/"([a-z]+)"/g))) wanted.set(`${theme}-pack.webp`, "packs");
    assert.ok(wanted.size > 50, String(wanted.size));
    assert.deepEqual(Array.from(wanted).filter(([name]) => !files.has(name)), []);
});

test("known drawings: no page makes a file name of a slug by itself", () => {
    // The places that may: each hands over a file it has looked up, or a fixed slug the test above checks.
    const allowed = new Set([
        "app/[locale]/(composited)/advice-fatigue/page.tsx",
        "app/[locale]/(composited)/how-it-works/page.tsx"
    ]);
    const root = join(process.cwd(), "src");
    const sources = (folder: string): string[] => readdirSync(join(root, folder), {withFileTypes: true}).flatMap((entry) => {
        const path = join(folder, entry.name);
        return entry.isDirectory() ? sources(path) : /\.tsx?$/.test(entry.name) ? [path] : [];
    });
    const pages = ["app", "components"].flatMap(sources);
    const guessers = pages.filter((file) => {
        const text = readFileSync(join(root, file), "utf8");
        return /getSpeciesArtworkUrl\((?:[^(),]|\([^()]*\))*\)/.test(text) || text.includes('from "@/lib/species-artwork"');
    });
    assert.deepEqual(guessers.filter((file) => !allowed.has(file)), []);
});
