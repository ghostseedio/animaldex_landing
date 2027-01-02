import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";
import {serializeSitemapXml, uniqueSitemapEntries} from "@/lib/sitemap-xml";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const serverOnly = require.resolve("server-only");
require.cache[serverOnly] = {id: serverOnly, filename: serverOnly, loaded: true, exports: {}} as unknown as NodeModule;

test("uniqueSitemapEntries keeps the first lastmod for a duplicated loc", () => {
    const unique = uniqueSitemapEntries([
        {url: "https://animaldex.app/wildlife-guides", lastModified: new Date("2026-08-01")},
        {url: "https://animaldex.app/wildlife-guides"},
        {url: "https://animaldex.app/id/wildlife-guides"}
    ]);

    assert.equal(unique.length, 2);
    assert.equal(unique[0]?.url, "https://animaldex.app/wildlife-guides");
    assert.ok(unique[0]?.lastModified);
    assert.equal(unique[1]?.url, "https://animaldex.app/id/wildlife-guides");
});

test("serializeSitemapXml escapes loc values", () => {
    const xml = serializeSitemapXml([
        {url: "https://animaldex.app/animals?q=bird&tier=S"}
    ]);

    assert.match(xml, /<loc>https:\/\/animaldex\.app\/animals\?q=bird&amp;tier=S<\/loc>/);
    assert.doesNotMatch(xml, /q=bird&tier/);
});

test("sitemap indexes the Indonesian homepage and localized qualities, not English /id copies", () => {
    const source = readFileSync(join(repoRoot, "src/lib/build-sitemap.ts"), "utf8");
    const idBranch = source.slice(
        source.indexOf("if (locale !== localeConfig.defaultLocale)"),
        source.indexOf("const staticEntries")
    );

    assert.match(idBranch, /getAbsoluteUrl\(locale\)/);
    assert.match(idBranch, /getAbsoluteUrl\(locale, "\/qualities"\)/);
    assert.match(idBranch, /\.\.\.qualityPages\.map/);
    assert.match(source, /const qualityPages = getQualityHubIndex\(\)/);
    assert.doesNotMatch(idBranch, /\/comparisons\//);
    assert.doesNotMatch(idBranch, /\/animals\//);
    assert.doesNotMatch(idBranch, /\/animal-powers\//);
    assert.match(source, /published-seo-comparison-pages/);
    assert.doesNotMatch(source, /listMergedChallengeSitemapEntries/);
});

test("the Ark (Part 4d) is listed in English and Indonesian", () => {
    const source = readFileSync(join(repoRoot, "src/lib/build-sitemap.ts"), "utf8");
    const split = source.indexOf("const staticEntries");
    assert.match(source.slice(source.indexOf("if (locale !== localeConfig.defaultLocale)"), split), /getAbsoluteUrl\(locale, "\/ark"\)/);
    assert.match(source.slice(split), /getAbsoluteUrl\(locale, "\/ark"\)/);
});

test("3.2: the sitemap lists no battle, arena or matchup pages, and the battles use case is the debates one", async () => {
    const source = readFileSync(join(repoRoot, "src/lib/build-sitemap.ts"), "utf8");
    assert.doesNotMatch(source, /\/app\/(arena|matchups|train)\b/);
    assert.doesNotMatch(source, /battle/i);

    const {useCases} = await import("@/data/use-cases");
    assert.ok(useCases.every((entry) => !/battle|arena|matchup/i.test(`${entry.slug} ${entry.title} ${entry.shortLabel}`)));
    assert.ok(useCases.some((entry) => entry.slug === "species-collecting-game-debates-trading-app"));

    const config = readFileSync(join(repoRoot, "next.config.js"), "utf8");
    assert.match(config, /species-collecting-game-battles-trading-app`,\s*destination: `\$\{prefix\}\/use-cases\/species-collecting-game-debates-trading-app`/);
});

test("the blog's older pages are listed, as many as its posts fill, and none while the posts are not read", () => {
    const source = readFileSync(join(repoRoot, "src/lib/build-sitemap.ts"), "utf8");
    assert.match(source.slice(source.indexOf("const staticEntries")), /hubPageEntries\(locale, blogPagination, blogPosts\.length\)/);
});

test("the animals and the places name their picture for the image search, at an address that is open", async () => {
    const plain = serializeSitemapXml([{url: "https://animaldex.app/talk"}]);
    assert.doesNotMatch(plain, /image/);
    assert.match(
        serializeSitemapXml([{url: "https://animaldex.app/animals/lion", image: "https://animaldex.app/img/species/lion.webp"}]),
        /<urlset xmlns="[^"]+" xmlns:image="http:\/\/www\.google\.com\/schemas\/sitemap-image\/1\.1"><url><loc>[^<]+<\/loc><image:image><image:loc>https:\/\/animaldex\.app\/img\/species\/lion\.webp<\/image:loc><\/image:image><\/url><\/urlset>$/
    );

    const {buildSitemapEntries} = await import("@/lib/build-sitemap");
    const {entries: animals} = await buildSitemapEntries("species");
    const drawn = animals.filter((entry) => entry.image);
    assert.ok(drawn.length > 2600, String(drawn.length));
    assert.ok(drawn.every((entry) => /^https?:\/\/[^/]+\/img\/species\/[a-z0-9-]+(?:\.\d+)?\.webp$/.test(entry.image!)));
    const {entries: places} = await buildSitemapEntries("locations");
    const guides = places.filter((entry) => /^\/locations\/[^/]+$/.test(new URL(entry.url).pathname));
    assert.ok(guides.length > 600, String(guides.length));
    assert.deepEqual(guides.filter((entry) => !/\.(?:webp|jpe?g|png)$/.test(entry.image ?? "")).map((entry) => entry.url), []);
});

test("a lesson page names its drawing, and carries a day only where its full case has one", async () => {
    const original = globalThis.fetch;
    const before = {...process.env};
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test";
    globalThis.fetch = (async (input: RequestInfo | URL) => new Response(JSON.stringify(
        String(input).includes("/animal_cases?") ? [{slug: "lion", updated_at: "2026-12-31T09:00:00Z"}, {slug: "common-wombat", updated_at: "2027-01-01T09:00:00Z"}] : []
    ))) as typeof fetch;
    try {
        const {buildSitemapEntries} = await import("@/lib/build-sitemap");
        const {entries} = await buildSitemapEntries("powers");
        const lessons = entries.filter((entry) => /^\/animal-powers\/[^/]+$/.test(new URL(entry.url).pathname) && !entry.url.endsWith("/a-z"));
        const dated = lessons.filter((entry) => entry.lastModified);
        // (/animal-powers/wombat shows the common wombat's case.)
        assert.deepEqual(dated.map((entry) => `${new URL(entry.url).pathname} ${new Date(entry.lastModified!).toISOString().slice(0, 10)}`).sort(), ["/animal-powers/lion 2026-12-31", "/animal-powers/wombat 2027-01-01"]);
        assert.match(dated[0].image ?? "", /\/img\/species\/[a-z0-9-]+(?:\.\d+)?\.webp$/);
        assert.ok(lessons.filter((entry) => entry.image).length > lessons.length / 2);
    } finally {
        globalThis.fetch = original;
        process.env = before;
    }
});
