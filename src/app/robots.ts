import {MetadataRoute} from "next";
import {getSiteUrl} from "@/lib/site";

/**
 * Crawlers that gather pages and pictures to train or feed AI models, kept out of the whole site (owner 12-11: other
 * people's capture photos must not be scraped). Search engines are unaffected: Googlebot and Bingbot match the "*" rule
 * below, so pages stay indexed. Google-Extended and Applebot-Extended are opt-out tokens, not crawlers: Disallow is how
 * a site says no to AI training while staying in search. The fetchers that act for a person asking an assistant about a
 * page (ChatGPT-User, Claude-User, OAI-SearchBot, Claude-SearchBot) are left alone, as the pages are public and SEO matters.
 */
const AI_SCRAPER_USER_AGENTS = [
    "GPTBot",
    "CCBot",
    "Google-Extended",
    "ClaudeBot",
    "anthropic-ai",
    "Claude-Web",
    "Bytespider",
    "PerplexityBot",
    "Applebot-Extended",
    "Amazonbot",
    "meta-externalagent",
    "FacebookBot",
    "cohere-ai",
    "Diffbot",
    "ImagesiftBot",
    "Omgilibot",
    "Omgili",
    "Timpibot",
    "YouBot",
    "AI2Bot",
    "Ai2Bot-Dolma",
    "Webzio-Extended",
    "img2dataset",
    "Scrapy"
];

export default function robots(): MetadataRoute.Robots {
    return {
        rules: [{
            userAgent: "*",
            // /api/og/: the share-card images link previews fetch (X, Slack, iMessage); still noindex by header.
            allow: ["/", "/api/og/"],
            // Operator tooling. The pages already require a session and carry
            // noindex; this keeps crawlers off the paths as well, so the admin
            // surface is not advertised by a robots.txt fetch.
            // /compare: on-demand comparisons for pairs not yet published as
            // static pages (noindex; each view reads the database).
            // /get: the smart link for social posts and bios (a redirect, never a page).
            // /api/: JSON, streams and share-card images, never a page. Search
            // Console (Nov 2026) had 647 of 1,000 sampled crawled-not-indexed
            // URLs under /api; next.config.js also marks every /api response
            // noindex, nofollow.
            disallow: ["/admin", "/api/admin", "/app", "/api/app", "/api/", "/compare/", "/get/", "/get$"]
        }, {
            // Must stay after the "*" rule: tests and tools read rules[0] as the search-engine rule.
            userAgent: AI_SCRAPER_USER_AGENTS,
            disallow: "/"
        }],
        sitemap: [`${getSiteUrl()}/sitemap.xml`, `${getSiteUrl()}/video-sitemap.xml`]
    };
}
