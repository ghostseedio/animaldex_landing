/**
 * Runs after `next build` (npm's `postbuild`): gives the middleware a short page list.
 *
 * Next 13.5 hands the middleware the list of every prebuilt page as one text (`.next/prerender-manifest.js`: 3 MB for
 * 9,400 pages) and parses all of it again for every page view, only to read the three keys under `preview` (`adapter` in
 * next/dist/server/web/adapter.js). That was two thirds of a page view's computing time (29 Dec 2026: 15 ms, 5 ms with the
 * short list), and every page we add made it more. The server reads its own list, `prerender-manifest.json`; that one stays.
 *
 * Edge routes would read the same file; the site has none (the test says so). After a Next upgrade: if `adapter` no longer
 * parses the list, delete this file and its line in package.json.
 */
import {existsSync, readFileSync, writeFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";

const START = "self.__PRERENDER_MANIFEST=";

/** The same file with everything the middleware reads (the draft mode's keys) and without the pages. */
export function shortPageList(file) {
    const text = file.trim().replace(/;$/, "");
    if (!text.startsWith(START)) throw new Error(`the page list does not start with ${START}`);
    const {version, preview} = JSON.parse(JSON.parse(text.slice(START.length)));
    if (!preview?.previewModeId) throw new Error("the page list has no preview keys");
    return START + JSON.stringify(JSON.stringify({version, routes: {}, dynamicRoutes: {}, notFoundRoutes: [], preview}));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
    // (`output: "standalone"` has copied the build by now: the copy is the one the server runs.)
    for (const place of [".next", ".next/standalone/.next"]) {
        const file = path.join(root, place, "prerender-manifest.js");
        if (!existsSync(file)) continue;
        const full = readFileSync(file, "utf8");
        const short = shortPageList(full);
        writeFileSync(file, short);
        console.log(`${place}/prerender-manifest.js: ${full.length} -> ${short.length} characters`);
    }
}
