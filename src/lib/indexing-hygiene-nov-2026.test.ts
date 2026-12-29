import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {dirname, join} from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";
import robots from "@/app/robots";
import type {PublishedContentVideoListing} from "@/lib/content-video/store";
import {serializeVideoSitemapXml} from "@/lib/video-sitemap";

// Search Console, 13 Nov 2026: 647 of 1,000 sampled "crawled, not indexed"
// URLs were /api; "discovered, not indexed" was led by /animal-frequencies/page/N;
// 45 videos were "not on a watch page". These pin the fixes.

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const require = createRequire(import.meta.url);

function readRepo(...parts: string[]) {
    return readFileSync(join(repoRoot, ...parts), "utf8");
}

type Header = {key: string; value: string};
type HeaderRule = {source: string; headers: Header[]};

test("robots.txt keeps crawlers off every /api path, and off nothing new", () => {
    const rules = robots().rules;
    const rule = Array.isArray(rules) ? rules[0] : rules;
    const disallow = ([] as string[]).concat(rule?.disallow ?? []);
    assert.ok(disallow.includes("/api/"), disallow.join(", "));
    for (const kept of ["/admin", "/api/admin", "/app", "/api/app", "/compare/"]) {
        assert.ok(disallow.includes(kept), kept);
    }
    assert.deepEqual(rule?.allow, ["/", "/api/og/"]);
    assert.equal(rule?.userAgent, "*");
});

test("only Google, Bing and the link preview robots may open people's own pages; nothing else differs for them", () => {
    const rules = ([] as Array<{userAgent?: string | string[]; allow?: string | string[]; disallow?: string | string[]}>).concat(robots().rules);
    const list = (value?: string | string[]) => ([] as string[]).concat(value ?? []);
    // A robot reads the group that names it, and "*" only when no group does.
    const groupFor = (robot: string) =>
        rules.find((rule) => list(rule.userAgent).some((agent) => agent.toLowerCase() === robot.toLowerCase()))
        ?? rules.find((rule) => list(rule.userAgent).includes("*"));
    const blocked = (robot: string, path: string) => {
        const group = groupFor(robot);
        const longest = (prefixes: string[]) => Math.max(-1, ...prefixes.filter((prefix) => path.startsWith(prefix)).map((prefix) => prefix.length));
        return longest(list(group?.disallow)) > longest(list(group?.allow));
    };
    for (const page of ["/u/someone", "/u/someone/ark", "/id/u/someone"]) {
        for (const robot of ["Googlebot", "bingbot"]) assert.equal(blocked(robot, page), false, `${robot} ${page}`);
        for (const robot of ["AhrefsBot", "DuckDuckBot", "SomeNewBot", "GPTBot"]) assert.equal(blocked(robot, page), true, `${robot} ${page}`);
    }
    // Pages that only start with the same letter stay open to every robot.
    for (const page of ["/", "/use-cases", "/id", "/animals/red-fox"]) assert.equal(blocked("SomeNewBot", page), false, page);

    const everyone = rules[0];
    const search = groupFor("Googlebot");
    assert.equal(groupFor("bingbot"), search);
    assert.deepEqual(list(search?.allow), list(everyone.allow));
    assert.deepEqual(list(everyone.disallow).filter((path) => !list(search?.disallow).includes(path)), ["/u/", "/id/u/"]);
    assert.deepEqual(list(search?.disallow).filter((path) => !list(everyone.disallow).includes(path)), []);

    // A shared profile link keeps its preview card.
    const previews = groupFor("Twitterbot");
    assert.notEqual(previews, everyone);
    assert.deepEqual([list(previews?.allow), list(previews?.disallow)], [list(search?.allow), list(search?.disallow)]);
    for (const robot of ["Twitterbot", "facebookexternalhit", "Facebot", "LinkedInBot", "Slackbot-LinkExpanding", "Slackbot", "WhatsApp", "TelegramBot", "Discordbot", "redditbot", "SkypeUriPreview"]) {
        assert.equal(groupFor(robot), previews, robot);
        assert.equal(blocked(robot, "/u/somebody"), false, robot);
        assert.equal(blocked(robot, "/admin"), true, robot);
    }
    // No robot stands in two groups, so the blocked list always wins.
    const names = rules.flatMap((rule) => list(rule.userAgent)).map((name) => name.toLowerCase());
    assert.equal(new Set(names).size, names.length);

    // The other half of the bargain: the pages really say noindex.
    assert.match(readRepo("src/app/[locale]/(composited)/u/[handle]/page.tsx"), /index: false/);
});

test("every /api response carries X-Robots-Tag: noindex, nofollow", async () => {
    const config = require(join(repoRoot, "next.config.js"));
    const rules: HeaderRule[] = await config.headers();
    const api = rules.filter((rule) => rule.source === "/api/:path*");
    assert.equal(api.length, 1, "one /api/:path* header rule");
    assert.deepEqual(api[0].headers, [{key: "X-Robots-Tag", value: "noindex, nofollow"}]);
    // The admin rules stay as they were (noindex + never shared-cached).
    const admin = rules.find((rule) => rule.source === "/api/admin/:path*");
    assert.ok(admin?.headers.some((header) => header.key === "X-Robots-Tag" && header.value === "noindex, nofollow"));
    assert.ok(admin?.headers.some((header) => header.key === "Cache-Control" && header.value === "private, no-store"));

    // Middleware never runs for public /api (its matcher excludes `api`), so the
    // header must come from next.config; the admin API guard keeps its own copy.
    const middleware = readRepo("src/middleware.ts");
    assert.match(middleware, /matcher: \["\/\(\(\?!api\|/);
    assert.match(middleware, /response\.headers\.set\("X-Robots-Tag", "noindex, nofollow"\)/);
});

test("/animal-frequencies pages 2..n are noindex, follow with the hub as canonical, and out of the sitemap", () => {
    const view = readRepo("src/app/[locale]/(composited)/animal-frequencies/animal-frequencies-view.tsx");
    // The metadata function alone: from its start to the next top-level export (its English moved to words, batch 3).
    const start = view.indexOf("export function buildAnimalFrequenciesMetadata");
    assert.ok(start >= 0);
    const next = view.indexOf("\nexport ", start + 1);
    const metadata = view.slice(start, next > start ? next : undefined);
    assert.match(metadata, /const canonicalPath = page === 1 \? path : pagination\.pagePath\(1\);/);
    assert.match(metadata, /\.\.\.\(page > 1 \? \{robots: \{index: false, follow: true\}\} : \{\}\)/);
    assert.match(metadata, /canonical: getLocalePath\(locale, canonicalPath\)/);
    assert.match(metadata, /all\[item\] = getLocalePath\(item, canonicalPath\)/);
    assert.match(metadata, /"x-default": getLocalePath\(localeConfig\.defaultLocale, canonicalPath\)/);
    // Page 1 keeps its own canonical: pagePath(1) is the hub path itself.
    assert.doesNotMatch(metadata, /canonical: getLocalePath\(locale, path\)/);

    const sitemap = readRepo("src/lib/build-sitemap.ts");
    assert.doesNotMatch(sitemap, /hubPageEntries\(locale, animalFrequenciesPagination/);
    assert.match(sitemap, /\{url: getAbsoluteUrl\(locale, "\/animal-frequencies"\)\}/);
    // The other paged hubs are unchanged: self-canonical and listed.
    for (const pagination of ["tierListPagination", "animalTrialsPagination", "animalHybridsPagination"]) {
        assert.match(sitemap, new RegExp(`hubPageEntries\\(locale, ${pagination}`), pagination);
    }
});

const video = (overrides: Partial<PublishedContentVideoListing>): PublishedContentVideoListing => ({
    type: "comparison",
    slug: "tiger-vs-lion",
    videoUrl: "https://example.supabase.co/storage/v1/object/public/content-videos/a.mp4",
    posterUrl: "https://example.supabase.co/storage/v1/object/public/content-videos/a.jpg",
    durationSeconds: 41.6,
    title: "Tiger vs Lion",
    hookText: "Who wins & why",
    timeline: [],
    publishedAt: "2026-10-10T07:04:24Z",
    sourceTitle: "Tiger vs Lion: Who Would Win?",
    ...overrides
});

test("the video sitemap lists watch pages only, never a source article, and skips a type with no watch page", () => {
    const xml = serializeVideoSitemapXml("https://animaldex.app", [
        video({}),
        video({type: "ranking", slug: "fastest-animals"}),
        video({type: "blog", slug: "why-cats-purr"}),
        video({type: "lesson", slug: "birth-month-january"}),
        video({type: "ark", slug: "dawn-chorus"}),
        video({type: "not-a-type" as PublishedContentVideoListing["type"], slug: "ghost"})
    ]);
    const locs = Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g), (match) => match[1]);
    assert.equal(locs.length, 5, locs.join("\n"));
    for (const loc of locs) {
        assert.match(loc, /^https:\/\/animaldex\.app\/videos\/[a-z_]+\/[a-z0-9-]+$/, loc);
    }
    assert.doesNotMatch(xml, /animaldex\.app\/(comparisons|tier-list|blog|animal-powers|ark)\//);
    assert.doesNotMatch(xml, /ghost/);
});

test("the video sitemap route is served per request from the watch-page serializer", () => {
    const route = readRepo("src/app/video-sitemap.xml/route.ts");
    assert.match(route, /export const dynamic = "force-dynamic"/);
    assert.match(route, /serializeVideoSitemapXml\(getSiteUrl\(\), videos(, \w+)?\)/);
    const watch = readRepo("src/app/[locale]/(composited)/videos/[type]/[slug]/page.tsx");
    assert.match(watch, /alternates: \{canonical: path\}/);
    assert.doesNotMatch(watch, /robots:\s*\{\s*index:\s*false/);
});
