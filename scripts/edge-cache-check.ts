/**
 * The edge cache in front of a real build of the site (src/lib/edge-cache.test.ts is the quick half, in the suite).
 *
 *   npm run build && cp -r .next/static .next/standalone/.next/ && PORT=3100 node .next/standalone/server.js
 *   npx tsx scripts/edge-cache-check.ts http://127.0.0.1:3100
 *
 * A fake cache that obeys the real rules (scripts/edge-cache.sh rules) and ignores Vary, as Cloudflare does, asks the
 * build for everything. Prints one line per check and ends with 1 when one fails.
 */
import http from "node:http";
import {FakeEdgeCache, type EdgeAnswer, type Origin} from "@/lib/edge-cache-fake";
import edgeCache from "@/data/edge-cache.json";

const base = new URL(process.argv[2] ?? "http://127.0.0.1:3100");
const SITE = `https://${edgeCache.host}`;
const RSC = {RSC: "1", "Next-Router-Prefetch": "1"};
const SIGNED_IN = {cookie: "sb-check-auth-token=base64-e30"};

const PAGES = ["/", "/id", "/animals", "/animals/lion", "/id/animals", "/blog", "/comparisons", "/comparisons/tiger-vs-lion", "/tier-list", "/animal-powers",
    "/animal-hybrids", "/pokemon-animals", "/qualities/resilience", "/locations", "/talk", "/support", "/about", "/use-cases", "/legal/terms", "/animal-frequencies"];
const NEVER = ["/account", "/app", "/app/capture", "/u/someone", "/ark", "/ark/how-it-works", "/p/abc", "/animals/search?q=lion", "/challenges", "/shop", "/shop/abc", "/compare/lion-vs-wolf", "/checkout", "/api/health"];
const REDIRECTS = ["/en/animals", "/id/animals/lion", "/animal-hybrids?page=2", "/tier-list/ark-survival?lang=es"];
const MISSING = ["/animals/this-animal-does-not-exist", "/this-page-does-not-exist", "/blog/this-post-does-not-exist"];

const ODD_PAGES = ["/", "/id", "/animals/lion", "/tier-list", "/blog/axolotl-symbolism"];
const ODD_HEADERS: Array<[string, string]> = [
    ["x-forwarded-host", "example.org"], ["x-forwarded-proto", "http"], ["x-original-url", "/account"], ["x-rewrite-url", "/account"],
    ["x-invoke-path", "/account"], ["x-invoke-status", "404"], ["x-now-route-matches", "1"], ["x-matched-path", "/account"], ["x-nextjs-data", "1"],
    ["x-middleware-prefetch", "1"], ["x-middleware-subrequest", "middleware"], ["next-router-prefetch", "1"], ["next-router-state-tree", "junk"],
    ["next-action", "junk"], ["range", "bytes=0-10"], ["accept", "application/json"], ["accept-language", "ar"],
    ["user-agent", "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"],
    ["user-agent", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"],
    ["cookie", "NEXT_LOCALE=ar"], ["cookie", "__prerender_bypass=junk"]
];

/** What may not change between two answers for one address (the build's own ids in the HTML may). */
type Seen = {status: number; type: string; tag: string; location: string; linkHeader: string; robots: string; lang: string; title: string; canonical: string; alternates: string; links: string; text: string};
function seen(answer: EdgeAnswer): Seen {
    const all = (pattern: RegExp) => (answer.body.match(pattern) ?? []).join("\n");
    const header = (name: string) => answer.headers[name] ?? "";
    return {
        status: answer.status, type: header("content-type"), tag: header("cache-tag"), location: header("location"), linkHeader: header("link"), robots: header("x-robots-tag") + all(/<meta name="robots"[^>]*>/g),
        lang: all(/<html[^>]*>/g), title: all(/<title>[^<]*<\/title>/g), canonical: all(/<link rel="canonical"[^>]*>/g), alternates: all(/<link rel="alternate"[^>]*>|<meta property="og:[^>]*>/g),
        links: all(/<a [^>]*href="[^"]*"/g).replace(/<a [^>]*href=/g, ""),
        text: answer.body.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, " ").replace(/\s+/g, " ")
    };
}
const differences = (a: Seen, b: Seen) => (Object.keys(a) as Array<keyof Seen>).filter((key) => a[key] !== b[key]).map((key) => `${key} differs`);

const origin: Origin = ({method, url, headers}) => new Promise((resolve, reject) => {
    const {pathname, search} = new URL(url);
    const request = http.request({
        host: base.hostname, port: base.port, method, path: pathname + search,
        // As the proxy in front of the site sends them; a header the visitor sent goes through as it came, the worst case.
        headers: {host: edgeCache.host, "x-forwarded-host": edgeCache.host, "x-forwarded-proto": "https", ...headers}
    }, (response) => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => { body += chunk; });
        response.on("end", () => resolve({
            status: response.statusCode ?? 0,
            headers: Object.fromEntries(Object.entries(response.headers).map(([name, value]) => [name, Array.isArray(value) ? value.join(", ") : value ?? ""])),
            body
        }));
    });
    request.setTimeout(60_000, () => request.destroy(new Error(`no answer: ${url}`)));
    request.on("error", reject);
    request.end();
});

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
    if (!ok) failed += 1;
    console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? `  (${detail})` : ""}`);
}
const isHtml = (answer: EdgeAnswer) => /^text\/html/.test(answer.headers["content-type"] ?? "") && /<html/i.test(answer.body);
const isRsc = (answer: EdgeAnswer) => /^text\/x-component/.test(answer.headers["content-type"] ?? "") && !/<html/i.test(answer.body);
const brief = (answer: EdgeAnswer) => `${answer.status} ${answer.headers["cache-control"] ?? "no cache-control"}`;

async function main() {
    const get = (cache: FakeEdgeCache, path: string, headers: Record<string, string> = {}) => cache.fetch({url: SITE + path, headers});
    const kept = new FakeEdgeCache(origin);

    for (const page of PAGES) {
        // Just after a start Next answers an outdated page without Cache-Control while it renews it (and it is not stored).
        for (let i = 0; i < 5; i++) {
            const warm = await origin({method: "GET", url: SITE + page, headers: {}});
            if (warm.headers["cache-control"]) break;
            await new Promise((resolve) => setTimeout(resolve, 1000));
        }
        const cache = new FakeEdgeCache(origin);
        const rscFirst = await get(cache, page, RSC);
        const first = await get(cache, page);
        const second = await get(cache, page);
        const rscAfter = await get(cache, page, RSC);
        const unlocked = await get(cache, `${page}?_rsc=abc12`);
        const campaign = await get(cache, `${page}?utm_source=x&gclid=1`);
        const mine = await get(cache, page, SIGNED_IN);
        const storable = /s-maxage=[1-9]/.test(first.headers["cache-control"] ?? "");
        check(`${page} HTML and RSC stay apart`, isHtml(first) && isHtml(second) && isHtml(campaign) && isRsc(rscFirst) && isRsc(rscAfter) && rscAfter.edge === "DYNAMIC" && unlocked.edge !== "HIT");
        check(`${page} is stored exactly when it says s-maxage`, first.status === 200 && second.edge === (storable ? "HIT" : "BYPASS"), brief(first));
        check(`${page} has its Cache-Tag and sets no cookie`, first.headers["cache-tag"] === edgeCache.tag && !first.headers["set-cookie"]);
        check(`${page} campaign parameters share the copy`, !storable || campaign.edge === "HIT");
        check(`${page} signed in: not from the cache`, mine.edge === "DYNAMIC", String(mine.status));
        await get(kept, page);
    }
    check("every one of these pages is stored", kept.size === PAGES.length,
        `${kept.size} of ${PAGES.length}${PAGES.filter((page) => !kept.stored().some(([key]) => key === edgeCache.host + page)).map((page) => `, not ${page}`).join("")}`);
    check("everything stored carries the tag", kept.stored().every(([, answer]) => answer.headers["cache-tag"] === edgeCache.tag));
    kept.purgeTag(edgeCache.tag);
    check("purge leaves nothing", kept.size === 0);

    for (const page of NEVER) {
        const cache = new FakeEdgeCache(origin);
        await get(cache, page);
        const again = await get(cache, page);
        check(`${page} is never stored and has no Cache-Tag`, again.edge === "DYNAMIC" && !again.headers["cache-tag"], brief(again));
    }
    for (const page of REDIRECTS) {
        const cache = new FakeEdgeCache(origin);
        const join = page.includes("?") ? "&" : "?";
        const answers = [await get(cache, `${page}${join}utm_source=a`), await get(cache, `${page}${join}utm_source=b`), await get(cache, `${page}${join}utm_source=b`)];
        const target = answers[1].headers.location ?? "";
        check(`${page} stays a redirect, for each visitor their own`, answers.every((a) => a.status >= 300 && a.status < 400) && !target.includes("utm_source=a") && cache.size === 0, `${brief(answers[1])} -> ${target}`);
    }
    for (const page of MISSING) {
        const cache = new FakeEdgeCache(origin);
        await get(cache, page);
        const again = await get(cache, page);
        const seconds = Math.max(0, ...cache.stored().map(([, answer]) => answer.until));
        // An unknown blog address answers 200 with noindex for five minutes; every other one is a 404.
        check(`${page} is not stored for long`, again.status === 404 ? cache.size === 0 : /noindex/.test(again.body) && seconds <= 600, `${brief(again)}, stored ${seconds} s`);
    }
    // A parameter written so that the rules do not see it must not leave a wrong page behind for everyone.
    for (const [disguised, plain] of [["/?%63ode=x", "/"], ["/animal-hybrids?p%61ge=2", "/animal-hybrids"], ["/tier-list/ark-survival?l%61ng=es", "/tier-list/ark-survival"], ["/?__nextDataReq=1", "/"], ["/?_nextLocale=id", "/"]]) {
        const cache = new FakeEdgeCache(origin);
        const honest = await get(new FakeEdgeCache(origin), plain);
        await get(cache, disguised);
        const next = await get(cache, plain);
        check(`${disguised} does not change ${plain} for the next visitor`, next.status === honest.status && isHtml(next) && next.headers["content-type"] === honest.headers["content-type"] && next.body.length === honest.body.length);
    }
    // One odd request must not spoil the shared copy: the page it leaves behind is the normal one, or none.
    const normal = new Map<string, Seen>();
    for (const page of ODD_PAGES) normal.set(page, seen(await get(new FakeEdgeCache(origin), page)));
    const [home, homeId] = [normal.get("/")!, normal.get("/id")!];
    check("the comparison sees a page and tells two apart", [...normal.values()].every((page) => page.title && page.canonical && page.links && page.text.length > 500)
        && ["lang", "title", "canonical", "links", "text"].every((key) => differences(home, homeId).some((d) => d.startsWith(key))), differences(home, homeId).join(", "));
    for (const [name, value] of ODD_HEADERS) {
        const wrong: string[] = [];
        const kinds = new Set<string>();
        for (const page of ODD_PAGES) {
            const cache = new FakeEdgeCache(origin);
            const odd = await get(cache, page, {[name]: value});
            const next = await get(cache, page);
            kinds.add(odd.edge === "MISS" ? "stored, the same page" : "not stored");
            for (const [, answer] of cache.stored()) wrong.push(...differences(normal.get(page)!, seen(answer)).map((d) => `${page}: ${d}`));
            wrong.push(...differences(normal.get(page)!, seen(next)).map((d) => `${page} for the next visitor: ${d}`));
        }
        check(`${name}: ${value.slice(0, 40)} leaves the normal page`, wrong.length === 0, wrong.length ? wrong.slice(0, 4).join("; ") : [...kinds].join(" / "));
    }
    console.log(failed ? `\n${failed} failed` : "\nall ok");
    process.exit(failed ? 1 : 0);
}
void main();
