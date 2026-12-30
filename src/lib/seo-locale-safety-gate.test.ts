import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";

import robots from "@/app/robots";
import {
    isCollapsedEnglishDetailPath,
    matchCollapsedIdDetailPath
} from "@/lib/english-detail-routes";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");

function read(relativePath: string) {
    return readFileSync(join(root, relativePath), "utf8");
}

test("comparison detail articles are English DB bodies, so /id twins may consolidate", () => {
    const page = read("app/[locale]/(composited)/comparisons/[slug]/page.tsx");
    const metadata = page.slice(
        page.indexOf("export async function generateMetadata"),
        page.indexOf("export default async function ComparisonDetailPage")
    );

    // Indexable title/description come from the comparison row, not locale JSON.
    assert.match(metadata, /title: challenge\.seoTitle \?\? challenge\.title/);
    // Description leads with the data-driven verdict's first sentence (row summary
    // as fallback), then a reason to click: the scenarios the underdog wins.
    assert.match(
        metadata,
        /description: challenge\.seoDescription \?\? buildComparisonMetaDescription\(challenge\.quickVerdict, challenge\.description, challenge\.scenarioBreakdown \?\? \[\], animalA\.name, animalB\.name\)/
    );
    assert.doesNotMatch(metadata, /description: t\(/);
    assert.doesNotMatch(metadata, /t\("metaTitle"/);
    // The article body is the shared component the page renders.
    const article = read("app/[locale]/(composited)/comparisons/_components/comparison-article.tsx");
    assert.match(page, /renderComparisonArticle/);
    // The page's own headline is "{A} and {B}, side by side" (WEB-9): the
    // searchers' "who would win" stays in the meta title, not the JSON-LD.
    assert.match(article, /headline: sideBySideTitle/);
    assert.match(article, /splitVerdict\(challenge\.quickVerdict\)/);
    assert.match(article, /\[verdictRest, \.\.\.challenge\.shortAnswer\]/);
    assert.match(article, /challenge\.faq\.map/);
    assert.equal(isCollapsedEnglishDetailPath("/comparisons/tiger-vs-lion"), true);
    assert.deepEqual(matchCollapsedIdDetailPath("/id/comparisons/tiger-vs-lion"), {
        family: "comparisons",
        englishPath: "/comparisons/tiger-vs-lion"
    });
});

test("tier-list bodies are English ranking data, so /id twins consolidate on English", () => {
    const page = read("app/[locale]/(composited)/rankings/[slug]/page.tsx");
    const wrapper = read("app/[locale]/(composited)/tier-list/[slug]/page.tsx");

    // Title/description come from rankings.ts, not locale JSON.
    assert.match(page, /title: getRankingSeoTitle\(ranking\)/);
    assert.match(page, /description: ranking\.description/);
    assert.doesNotMatch(wrapper, /locale: "id"/);
    assert.equal(isCollapsedEnglishDetailPath("/tier-list/strongest-animals"), true);
    assert.deepEqual(matchCollapsedIdDetailPath("/id/tier-list/strongest-animals"), {
        family: "tier-list",
        englishPath: "/tier-list/strongest-animals"
    });
});

test("quality detail title and intro are localized, so /id/qualities must stay", () => {
    const page = read("app/[locale]/(composited)/qualities/[slug]/page.tsx");
    const idLocale = read("data/locales/id.json");
    const nextConfig = readFileSync(join(root, "..", "next.config.js"), "utf8");

    assert.match(page, /t\("detailMetaTitle"/);
    assert.match(page, /t\("detailMetaDescription"/);
    assert.match(page, /t\("clusterIntro"\)/);
    assert.match(idLocale, /"detailMetaTitle": "Hewan dan Kualitas \{principle\} \| AnimalDex"/);
    assert.match(idLocale, /"clusterIntro": "Hewan di sini menunjukkan kualitas/);
    assert.match(page, /locale: "id"/);
    assert.doesNotMatch(nextConfig, /source: "\/id\/qualities\/:slug"/);
    assert.equal(matchCollapsedIdDetailPath("/id/qualities/resilience"), null);
    assert.equal(isCollapsedEnglishDetailPath("/qualities/resilience"), false);
});

test("safety gate does not noindex ready power pages or robots-block search crawlers", () => {
    // Search engines, SEO tools and (since 12-28) the AI assistants are never named in a blocking rule. Picture scrapers
    // and data resellers (img2dataset, Bytespider, ...) are blocked on purpose since owner 12-11 (other people's capture
    // photos must not be scraped); capture-photo-credit.test.ts pins that list.
    const rules = ([] as Array<{userAgent?: string | string[]; disallow?: string | string[]}>).concat(robots().rules);
    const blocking = rules.filter((rule) => ([] as string[]).concat(rule.disallow ?? []).includes("/"));
    assert.ok(blocking.length > 0, "the picture scrapers' group blocks the whole site");
    const named = blocking.flatMap((rule) => ([] as string[]).concat(rule.userAgent ?? [])).filter((agent) => agent !== "*");
    for (const searchCrawler of ["Googlebot", "Googlebot-Image", "Bingbot", "AhrefsBot", "GPTBot", "ClaudeBot", "PerplexityBot"]) {
        assert.ok(!named.some((agent) => agent.toLowerCase() === searchCrawler.toLowerCase()), `${searchCrawler} must not be blocked`);
    }
    assert.doesNotMatch(read("app/[locale]/(composited)/qualities/[slug]/page.tsx"), /robots:\s*\{\s*index:\s*false/);
});
