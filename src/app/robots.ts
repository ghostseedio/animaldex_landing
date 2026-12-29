import {MetadataRoute} from "next";
import {getSiteUrl} from "@/lib/site";

/**
 * Robots that collect pictures in bulk or resell scraped pages, kept out of the whole site (owner 12-11: other people's
 * capture photos must not be scraped). They bring nobody to AnimalDex. Search engines have a group of their own below.
 */
const BLOCKED_SCRAPER_USER_AGENTS = [
    "Bytespider",
    "FacebookBot",
    "Diffbot",
    "ImagesiftBot",
    "Omgilibot",
    "Omgili",
    "Timpibot",
    "Webzio-Extended",
    "img2dataset",
    "Scrapy"
];

/**
 * The crawlers behind the AI assistants. Since 12-28 they may read the guides (owner: "ensure the site is accessible for
 * an ai to scrape and get info fast"): species, locations, lessons, comparisons, the blog and their plain-text copies.
 * Google-Extended and Applebot-Extended are not crawlers but the names a site answers to about AI use.
 * People's own pages and photo posts stay closed to them, and every capture photo still says noai, noimageai in its own
 * headers (capture-photo-credit.ts), so opening the guides opens no photo.
 * The fetchers that act for a person asking an assistant about one page (ChatGPT-User, Claude-User, Perplexity-User) and
 * the assistants' search robots (OAI-SearchBot, Claude-SearchBot) follow "*", as before.
 */
const AI_READER_USER_AGENTS = [
    "GPTBot",
    "ClaudeBot",
    "anthropic-ai",
    "Claude-Web",
    "Google-Extended",
    "PerplexityBot",
    "Applebot-Extended",
    "Amazonbot",
    "meta-externalagent",
    "CCBot",
    "cohere-ai",
    "YouBot",
    "AI2Bot",
    "Ai2Bot-Dolma"
];

/** Seconds between two pages, for the AI crawlers that read this line (Anthropic's does): the site runs on one small server. */
const AI_READER_CRAWL_DELAY = 1;

/**
 * Google and Bing. A robot that finds a group with its own name reads that group alone, never "*" as well, so this group
 * carries every general rule. Googlebot-Image, -News and -Video follow the Googlebot group.
 */
const SEARCH_ENGINE_USER_AGENTS = ["Googlebot", "bingbot"];

/**
 * Robots that fetch a shared link to draw its preview card. Same rules as Google and Bing, so that a shared profile keeps
 * its card. A robot that is also in the blocked list stays out of the whole site: that list wins.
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
].filter((robot) => !BLOCKED_SCRAPER_USER_AGENTS.some((scraper) => scraper.toLowerCase() === robot.toLowerCase()));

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

/**
 * More pages of one person: a photo post, a print of somebody's capture, the card videos made from captures, a wildlife
 * guide with its author, the account pages. Open to search and sharing where they were, closed to the AI crawlers.
 */
const PEOPLES_WORK = ["p/", "shop/", "guides/", "videos/card-video", "account"].flatMap((path) => [`/${path}`, `/id/${path}`]);

export default function robots(): MetadataRoute.Robots {
    return {
        // The order is read by tests: [0] every other robot, [1] blocked scrapers, [2] Google and Bing, [3] link previews,
        // [4] the AI assistants' crawlers.
        rules: [{
            userAgent: "*",
            allow: ALLOW,
            disallow: [...DISALLOW, ...PEOPLES_PAGES]
        }, {
            userAgent: BLOCKED_SCRAPER_USER_AGENTS,
            disallow: "/"
        }, {
            userAgent: SEARCH_ENGINE_USER_AGENTS,
            allow: ALLOW,
            disallow: DISALLOW
        }, {
            userAgent: LINK_PREVIEW_USER_AGENTS,
            allow: ALLOW,
            disallow: DISALLOW
        }, {
            // No "Allow" line: what no rule names is open anyway, and many a robot stops at the first line that fits, so
            // that an "Allow: /" above the rest would open everything to it.
            userAgent: AI_READER_USER_AGENTS,
            disallow: [...DISALLOW, ...PEOPLES_PAGES, ...PEOPLES_WORK],
            crawlDelay: AI_READER_CRAWL_DELAY
        }],
        sitemap: [`${getSiteUrl()}/sitemap.xml`, `${getSiteUrl()}/video-sitemap.xml`]
    };
}
