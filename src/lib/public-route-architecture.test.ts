import assert from "node:assert/strict";
import {readdirSync, readFileSync, statSync} from "node:fs";
import {dirname, join, relative} from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const appRoot = join(root, "app");

const DYNAMIC_ALLOWLIST = [
    "app/admin/",
    "app/api/",
    "app/auth/",
    // The smart store link (/get, /get/<source>/<medium>): not a page but a noindex, no-store redirect that reads the
    // visitor's user agent to send an iPhone to the App Store and an Android phone to Google Play, and counts that visit.
    "app/get/",
    "app/[locale]/(authenticated)/",
    "app/[locale]/(composited)/checkout/page.tsx",
    // Sign-in: noindex, already per-request (it reads the session to redirect
    // signed-in visitors); reads the intro-language cookie and Accept-Language.
    "app/[locale]/(composited)/account/page.tsx",
    "app/[locale]/(composited)/u/[handle]/page.tsx",
    // One person's animals in the Ark (Ark 3.3): noindex, read per request as
    // the visitor (your own page lists yours), as the profile and /ark are.
    "app/[locale]/(composited)/u/[handle]/ark/page.tsx",
    // The shared Ark: noindex until launch, read per request as the visitor
    // (their own animals come back `mine`), with development's ?fixture= switch.
    "app/[locale]/(composited)/ark/page.tsx",
    "app/[locale]/(composited)/animals/search/page.tsx",
    // On-demand comparisons for unpublished pairs: noindex, robots-disallowed,
    // reads the generated row fresh so a just-generated pair shows at once.
    "app/[locale]/(composited)/compare/[slug]/page.tsx",
    "app/[locale]/(composited)/blog/feed.xml/route.ts",
    "app/blog/feed.xml/route.ts",
    // Built per request with an in-process cache: a build-time copy (no database
    // at build) served Google an empty video sitemap after every deploy.
    "app/video-sitemap.xml/route.ts",
    // The same, for the sections of the sitemap that the admin writes: a build has no key for them, and its
    // copies missed 56 blog posts and 168 video pages for a day after every deploy (Dec 2026).
    "app/sitemaps/blog.xml/route.ts",
    "app/sitemaps/videos.xml/route.ts",
    // Species artwork relayed from the public bucket for Google Images (SEO pass 2): an image,
    // not a page; Cloudflare holds each file for 30 days (s-maxage), so the app is rarely asked.
    "app/img/species/[file]/route.ts",
    // The same drawings, small and cut to the animal, for the world animal map: drawn once, then kept by Cloudflare and here.
    "app/img/species/map/[file]/route.ts",
    // The guides as plain text for AI assistants (/animals/red-fox.md, or the page asked for as text/markdown):
    // written in a few milliseconds from data files the server already holds (an article: from the page's own cached
    // reader). Kept as files, they would be one for every made-up address on the disk of a small server.
    "app/md/[family]/[slug]/route.ts",
    "app/md/negotiated/[...path]/route.ts",
    // The two lists that can change without a deploy: the articles (the admin publishes them) and Help (a switch).
    "app/md/blog/route.ts",
    "app/md/support/route.ts",
    // /llms.txt and the pages' own copies: they follow the switch of the weekly Ark, which a kept route never hears of. A few milliseconds from memory.
    "app/llms.txt/route.ts",
    "app/md/[family]/route.ts",
    // A public card's lesson/upload video (3.4 P3c): noindex, its file is a signed link that expires, so it is
    // signed per request (a published Ark moment canonicalises to the cached /videos/ark-moment page).
    "app/[locale]/(composited)/videos/card-video/[id]/page.tsx"
];

const CATALOG_WALK_ALLOWLIST: string[] = [];

const PROHIBITED = [
    {name: "force-dynamic", pattern: /export const dynamic\s*=\s*["']force-dynamic["']/},
    {name: "revalidate=0", pattern: /export const revalidate\s*=\s*0\b/},
    {name: "next-intl server locale", pattern: /from ["']next-intl\/server["']/},
    {name: "cookies()", pattern: /\bcookies\s*\(/},
    {name: "headers()", pattern: /\bheaders\s*\(/},
    {name: "draftMode()", pattern: /\bdraftMode\s*\(/},
    {name: "noStore()", pattern: /\b(?:unstable_)?noStore\s*\(/},
    {name: "cache no-store", pattern: /cache:\s*["']no-store["']/},
    {name: "getAppCaptures", pattern: /\bgetAppCaptures\s*\(/},
    {name: "getSupportChatHref", pattern: /\bgetSupportChatHref\s*\(/},
    {name: "resolveSpeciesArtworkFiles", pattern: /\bresolveSpeciesArtworkFiles\s*\(/}
];

function walk(dir: string, files: string[] = []) {
    for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        const stat = statSync(full);
        if (stat.isDirectory()) {
            walk(full, files);
            continue;
        }
        if (entry === "page.tsx" || entry === "layout.tsx" || entry === "route.ts") {
            files.push(full);
        }
    }
    return files;
}

function isAllowlisted(rel: string, list: string[]) {
    return list.some((prefix) => rel.startsWith(prefix) || rel === prefix);
}

test("indexable public routes do not introduce request-dynamic contaminants", () => {
    const files = walk(appRoot);
    const violations: string[] = [];

    for (const file of files) {
        const rel = relative(root, file).replaceAll("\\", "/");
        if (isAllowlisted(rel, DYNAMIC_ALLOWLIST)) {
            continue;
        }

        const source = readFileSync(file, "utf8");
        for (const rule of PROHIBITED) {
            if (rule.pattern.test(source)) {
                violations.push(`${rel}: ${rule.name}`);
            }
        }
    }

    assert.deepEqual(violations, []);
});

test("public single-content pages cannot full-catalog walk", () => {
    const files = walk(appRoot);
    const violations: string[] = [];

    for (const file of files) {
        const rel = relative(root, file).replaceAll("\\", "/");
        if (!rel.endsWith("page.tsx")) continue;
        if (isAllowlisted(rel, DYNAMIC_ALLOWLIST) || isAllowlisted(rel, CATALOG_WALK_ALLOWLIST)) {
            continue;
        }
        if (rel.includes("/(authenticated)/") || rel.startsWith("app/admin/")) {
            continue;
        }

        const source = readFileSync(file, "utf8");
        if (/getUnifiedSpeciesEntries|buildAnimalDexNumberIndex/.test(source)) {
            violations.push(rel);
        }
    }

    assert.deepEqual(violations, []);
});

test("known disaster paths stay bounded and cacheable", () => {
    const animals = readFileSync(join(root, "app/[locale]/(composited)/animals/[slug]/page.tsx"), "utf8");
    const animalsIndex = readFileSync(join(root, "app/[locale]/(composited)/animals/page.tsx"), "utf8");
    const post = readFileSync(join(root, "app/[locale]/p/[postId]/page.tsx"), "utf8");
    const comparison = readFileSync(join(root, "app/[locale]/(composited)/comparisons/[slug]/page.tsx"), "utf8");
    const pokemon = readFileSync(join(root, "app/[locale]/(composited)/pokemon-animals/[slug]/page.tsx"), "utf8");
    const hybrid = readFileSync(join(root, "app/[locale]/(composited)/animal-hybrids/[slug]/page.tsx"), "utf8");
    const location = readFileSync(join(root, "app/[locale]/(composited)/locations/[slug]/page.tsx"), "utf8");
    const support = readFileSync(join(root, "app/[locale]/(composited)/support/[categorySlug]/[articleSlug]/page.tsx"), "utf8");
    const sitemap = readFileSync(join(root, "app/sitemap.xml/route.ts"), "utf8");
    const layout = readFileSync(join(root, "app/[locale]/(composited)/layout.tsx"), "utf8");
    const localeLayout = readFileSync(join(root, "app/[locale]/layout.tsx"), "utf8");

    assert.doesNotMatch(animals, /getUnifiedSpeciesEntries/);
    assert.match(animals, /export const revalidate = false/);
    assert.match(animals, /export const dynamicParams = false/);
    assert.doesNotMatch(animalsIndex, /getAppCaptures/);
    // Its list is the catalog's own first page, through the one kept answer (data/species-directory-list.ts): the
    // page reads nothing of the catalog itself, and nothing on a visitor's request.
    assert.doesNotMatch(animalsIndex, /getUnifiedSpeciesEntries|readSpeciesDirectoryList/);
    assert.match(animalsIndex, /getFirstSpeciesDirectoryList\(\)/);
    assert.match(readFileSync(join(root, "data/species-directory-list.ts"), "utf8"), /return cachedPublicRead\(\s*FIRST_LIST_KEY,/);
    assert.doesNotMatch(animalsIndex, /fetchTrendingSearches|buildSpeciesDirectoryImageState|createSignedStorageUrl|cache:\s*["']no-store["']/);
    assert.doesNotMatch(animalsIndex, /searchParams/);
    assert.match(animalsIndex, /export const revalidate = 86400/);
    assert.match(animalsIndex, /generateStaticParams/);
    assert.match(animalsIndex, /return \[\];/);
    assert.doesNotMatch(localeLayout, /generateStaticParams/);
    assert.doesNotMatch(layout, /generateStaticParams/);
    assert.match(readFileSync(join(root, "app/[locale]/(composited)/pokemon-animals/page.tsx"), "utf8"), /generateStaticParams/);
    assert.doesNotMatch(readFileSync(join(root, "app/[locale]/(composited)/pokemon-animals/page.tsx"), "utf8"), /searchParams/);
    assert.doesNotMatch(readFileSync(join(root, "app/[locale]/(composited)/blog/(list)/page.tsx"), "utf8"), /searchParams/);
    assert.doesNotMatch(readFileSync(join(root, "app/[locale]/(composited)/comparisons/page.tsx"), "utf8"), /searchParams/);
    assert.doesNotMatch(readFileSync(join(root, "app/[locale]/(composited)/(answers)/best-animal-identification-app/page.tsx"), "utf8"), /searchParams/);
    assert.doesNotMatch(post, /getAuthenticatedAppShellData|getDiscoverTimelineBundle/);
    assert.match(comparison, /publishedStaticComparisonRedirectSlug/);
    assert.match(pokemon, /generateStaticParams/);
    assert.match(hybrid, /generateStaticParams/);
    assert.doesNotMatch(location, /resolveSpeciesArtworkFiles|getResolvedSpeciesArtworkUrl/);
    assert.doesNotMatch(support, /getSupportChatHref|cookies\(/);
    assert.match(support, /PUBLIC_SUPPORT_CHAT_HREF/);
    assert.doesNotMatch(sitemap, /force-dynamic/);
    assert.match(sitemap, /export const revalidate = 86400/);
    assert.match(layout, /export const revalidate = false/);
    assert.doesNotMatch(layout, /next-intl\/server/);
    assert.match(readFileSync(join(root, "app/[locale]/(composited)/tier-list/page.tsx"), "utf8"), /export const revalidate = 86400/);
    assert.match(readFileSync(join(root, "app/[locale]/(composited)/tier-list/page.tsx"), "utf8"), /return \[\];/);

    const home = readFileSync(join(root, "app/[locale]/(composited)/(home)/page.tsx"), "utf8");
    const comparisonsHub = readFileSync(join(root, "app/[locale]/(composited)/comparisons/page.tsx"), "utf8");
    const lessonsHub = readFileSync(join(root, "app/[locale]/(composited)/(answers)/animal-powers/page.tsx"), "utf8");
    const powersHub = readFileSync(join(root, "app/[locale]/(composited)/qualities/page.tsx"), "utf8");

    assert.doesNotMatch(home, /signHomeFeatureCaptureImages|createSignedStorageUrl|cache:\s*["']no-store["']/);
    assert.match(home, /export const revalidate = 86400/);
    assert.doesNotMatch(comparisonsHub, /listMergedChallengeEntries|getUnifiedSpeciesEntries|countComparableAnimals|getStarterComparableAnimals|findComparableAnimal|resolveSpeciesArtworkFiles/);
    assert.match(comparisonsHub, /export const revalidate = 86400/);
    assert.match(lessonsHub, /export const revalidate = 86400/);
    assert.match(powersHub, /export const revalidate = 86400/);
});
