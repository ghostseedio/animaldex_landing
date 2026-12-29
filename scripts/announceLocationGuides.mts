#!/usr/bin/env -S npx tsx
/**
 * Tells Bing and the other IndexNow engines (src/lib/indexnow.ts) about the location guides, once, after the release
 * that brings them. Google does not take part: it reads the sitemap.
 *
 *   npx tsx scripts/announceLocationGuides.mts                      counts the addresses, sends nothing
 *   npx tsx scripts/announceLocationGuides.mts --send               sends every guide changed since the newest date
 *   npx tsx scripts/announceLocationGuides.mts --since=2026-12-01   the same for an earlier date
 *
 * It asks the live site for three of the pages first and stops when one of them is not there yet.
 */
import {createRequire} from "node:module";

const require = createRequire(import.meta.url);
const guard = require.resolve("server-only");
require.cache[guard] = {id: guard, filename: guard, loaded: true, exports: {}} as unknown as NodeJS.Module;

const {locationPages} = await import("@/data/locations");
const {submitIndexNow} = await import("@/lib/indexnow");
const {getSiteUrl} = await import("@/lib/site");

const args = process.argv.slice(2);
const newest = locationPages.map((page) => page.updatedAt || page.publishedAt).sort().at(-1) ?? "";
const since = args.find((arg) => arg.startsWith("--since="))?.slice("--since=".length) ?? newest;
const paths = locationPages.filter((page) => (page.updatedAt || page.publishedAt) >= since).map((page) => `/locations/${page.slug}`);
const urls = [...paths, "/locations", "/animal-map"];
console.log(`${urls.length} addresses changed since ${since}, for example ${urls.slice(0, 3).join(" ")}`);

if (!args.includes("--send")) {
    console.log("Nothing sent. Add --send after the release.");
} else {
    const site = getSiteUrl().replace(/\/$/, "");
    for (const path of [paths[0], paths[Math.floor(paths.length / 2)], "/animal-map"]) {
        const response = await fetch(site + path, {method: "HEAD", redirect: "manual"});
        if (response.status !== 200) {
            console.error(`${path} answers ${response.status}: release first. Nothing sent.`);
            process.exit(1);
        }
    }
    console.log(await submitIndexNow(urls) ? "Sent." : "Not accepted, see the warning above.");
}
