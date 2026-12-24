import {MetadataRoute} from "next";
import {getSiteUrl} from "@/lib/site";

/**
 * Crawlers that gather pages and pictures to train or feed AI models, kept out of the whole site (owner 12-11: other
 * people's capture photos must not be scraped). Search engines are unaffected: Googlebot and Bingbot have a group of
 * their own below, so pages stay indexed. Google-Extended and Applebot-Extended are opt-out tokens, not crawlers: Disallow is how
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

/**
 * Google and Bing. A robot that finds a group with its own name reads that group alone, never "*" as well, so this group
 * carries every general rule. Googlebot-Image, -News and -Video follow the Googlebot group.
 */
const SEARCH_ENGINE_USER_AGENTS = ["Googlebot", "bingbot"];

/**
 * Robots that fetch a shared link to draw its preview card. Same rules as Google and Bing, so that a shared profile keeps
 * its card. A robot that is also in the AI list stays out of the whole site: that list wins.
 */
const LINK_PREVIEW_USER_AGENTS = [
    "Twitterbot",
    "facebookexternalhit",
    "Facebot",
    "LinkedInBot",
    "Slackbot-LinkExpanding",
    "Slackbot",
    "WhatsApp",
    "TelegramBot",
    "Discordbot",
    "redditbot",
    "SkypeUriPreview"
].filter((robot) => !AI_SCRAPER_USER_AGENTS.some((scraper) => scraper.toLowerCase() === robot.toLowerCase()));

// /api/og/: the share-card images link previews fetch (X, Slack, iMessage); still noindex by header.
const ALLOW = ["/", "/api/og/"];

// Operator tooling. The pages already require a session and carry
// noindex; this keeps crawlers off the paths as well, so the admin
// surface is not advertised by a robots.txt fetch.
// /compare: on-demand comparisons for pairs not yet published as
// static pages (noindex; each view reads the database).
// /get: the smart link for social posts and bios (a redirect, never a page).
// /api/: JSON, streams and share-card images, never a page.
// next.config.js also marks every /api response noindex, nofollow.
const DISALLOW = ["/admin", "/api/admin", "/app", "/api/app", "/api/", "/compare/", "/get/", "/get$"];

/**
 * People's own pages, in both languages. They are noindex. Google and Bing must be able to open them to read that, and
 * the link preview robots to draw the card, so only the other robots are kept out.
 */
const PEOPLES_PAGES = ["/u/", "/id/u/"];

export default function robots(): MetadataRoute.Robots {
    return {
        // The order is read by tests: [0] every other robot, [1] AI training, [2] Google and Bing, [3] link previews.
        rules: [{
            userAgent: "*",
            allow: ALLOW,
            disallow: [...DISALLOW, ...PEOPLES_PAGES]
        }, {
            userAgent: AI_SCRAPER_USER_AGENTS,
            disallow: "/"
        }, {
            userAgent: SEARCH_ENGINE_USER_AGENTS,
            allow: ALLOW,
            disallow: DISALLOW
        }, {
            userAgent: LINK_PREVIEW_USER_AGENTS,
            allow: ALLOW,
            disallow: DISALLOW
        }],
        sitemap: [`${getSiteUrl()}/sitemap.xml`, `${getSiteUrl()}/video-sitemap.xml`]
    };
}
