const path = require("path");
const withNextIntl = require('next-intl/plugin')();
const closedSeoNamespaceSlugs = require("./src/data/closed-seo-namespace-slugs.json");
const publishedSlugs = require("./src/data/published-seo-slugs.json");
const renamedSpeciesSlugs = require("./src/data/renamed-species-slugs.json");
const movedGuides = require("./src/data/moved-guides.json");
const edgeCache = require("./src/data/edge-cache.json");

/** Where the framed parts of an article fetch the site's fonts (src/app/_components/rendered-code-frame.tsx names it, too). */
const FRAME_FONTS = "/frame-fonts";

// Mirrors src/lib/comparison-slug.ts, which next.config.js cannot import.
const COMPARISON_TYPE_SUFFIXES = ["speed", "strength", "intelligence", "stealth", "durability", "agility"];

function reversedComparisonSlug(slug) {
    for (const type of COMPARISON_TYPE_SUFFIXES) {
        const suffix = `-${type}`;
        if (slug.endsWith(suffix)) {
            const [a, b] = slug.slice(0, -suffix.length).split("-vs-");
            return a && b ? `${b}-vs-${a}${suffix}` : null;
        }
    }
    const [a, b] = slug.split("-vs-");
    return a && b ? `${b}-vs-${a}` : null;
}

/**
 * `/comparisons/cheetah-vs-leopard` → `/comparisons/leopard-vs-cheetah`.
 *
 * Comparison pages are a closed SSG namespace (`dynamicParams = false`), so a
 * reversed pair order 404s before the page's own redirect can run. Every
 * published slug whose reverse is not itself published gets a redirect here,
 * for both the bare and the `/id` URL.
 */
function reversedComparisonRedirects() {
    const published = new Set(closedSeoNamespaceSlugs.comparisons ?? []);
    const redirects = [];
    for (const slug of published) {
        const reversed = reversedComparisonSlug(slug);
        if (!reversed || published.has(reversed)) continue;
        for (const prefix of ["", "/id"]) {
            redirects.push({
                source: `${prefix}/comparisons/${reversed}`,
                destination: `/comparisons/${slug}`,
                permanent: true
            });
        }
    }
    return redirects;
}

/**
 * The Ark's code version (src/ark-scene/code-version.ts): scripts/build-ark-bundle.mjs, which `npm run build` runs first
 * (the `prebuild` hook), writes it beside the bundles; the pages are built with it inlined, so a page and the workers it
 * asks for are one build's. Empty before the first bundle build (a test, `next dev` on a fresh checkout): the URLs stay bare.
 */
function arkCodeVersion() {
    try {
        return require("fs").readFileSync(path.join(__dirname, "public/ark/ark-version.txt"), "utf8").trim();
    } catch {
        return "";
    }
}

if (process.env.NEXT_PHASE === "phase-production-build" || process.argv.includes("build")) {
    process.env.ADEX_SEO_SSG_NO_REMOTE = "1";
}

module.exports = withNextIntl({
    output: 'standalone',
    // No X-Powered-By: Next.js on every response (WEB-22).
    poweredByHeader: false,
    env: {NEXT_PUBLIC_ARK_CODE_V: arkCodeVersion()},
    // Stable SEO pages SSG from checked-in snapshots. Sitemap stays a
    // request-time route so it does not block static generation.
    staticPageGenerationTimeout: 600,
    experimental: {
        // Keep sharp as a native Node dependency so /api/admin/assets can boot on Vercel.
        // satori (share cards, /api/og) loads its yoga layout wasm at runtime; keep it unbundled.
        serverComponentsExternalPackages: ["sharp", "satori"],
        // src/instrumentation.ts: logs every paid AI call for /admin/ai-spend.
        instrumentationHook: true,
        // Static generation workers. Next defaults to CPUs - 1 (3 on the 4-vCPU image builder,
        // whose main thread sits idle while 8,700+ pages render); the Dockerfile sets
        // NEXT_STATIC_WORKERS to every vCPU. Unset (local builds): Next's default.
        ...(Number(process.env.NEXT_STATIC_WORKERS) > 0 ? {cpus: Number(process.env.NEXT_STATIC_WORKERS)} : {})
    },
    async redirects() {
        return [
            // Do NOT add /en → unprefixed redirects here. next-intl `as-needed`
            // rewrites unprefixed English to /en/... internally; a config
            // redirect on /en/:path* then 308s back to the same public URL
            // (self-redirect loop on standalone / next start). Middleware
            // collapses external /en URLs with 308 instead.

            // An address copied together with the full stop of its sentence: "…/animals/red-fox." and "…/red-fox.md.".
            // Never a profile: a name may end with a full stop, and without it could be somebody else's.
            {
                source: "/:path((?!(?:[a-z-]+/)?u/)[a-z][\\w-]*(?:/[\\w-]+)*(?:\\.md|\\.json|\\.xml|\\.txt)?)\\.",
                destination: "/:path",
                permanent: true
            },
            {
                source: "/privacy",
                destination: "/legal/privacy",
                permanent: true
            },
            {
                source: "/terms",
                destination: "/legal/terms",
                permanent: true
            },
            // Oct 2026 rename: Animal Lessons → Animal Powers, Animal Powers
            // (traits) → Animal Qualities, Animal Behaviours → Animal
            // Frequencies, Challenge Yourself → Animal Trials. Each old URL
            // lands on its final destination in one hop.
            // Lesson detail pages are English-only (see the /id/...:slug block below).
            {
                source: "/id/animal-lessons/:slug",
                destination: "/animal-powers/:slug",
                permanent: true
            },
            // The Hybrid Lab used to page on the client at ?page=<n>; shared links
            // land on the matching /page/<n> URL now.
            ...["", "/id"].map((prefix) => ({
                source: `${prefix}/animal-hybrids`,
                has: [{type: "query", key: "page", value: "(?<page>[2-9]|[1-9]\\d+)"}],
                destination: `${prefix}/animal-hybrids/page/:page`,
                permanent: true
            })),
            // So did the blog, whose old pager links showed page 1 whatever the number.
            ...["", "/id"].map((prefix) => ({
                source: `${prefix}/blog`,
                has: [{type: "query", key: "page", value: "(?<page>[2-9]|[1-9]\\d+)"}],
                destination: `${prefix}/blog/page/:page`,
                permanent: true
            })),
            // Earnings stand on "Your shop & earnings", as in the iPhone app. Links in older e-mails still name their own page.
            ...["", "/id"].map((prefix) => ({
                source: `${prefix}/app/earnings`,
                destination: `${prefix}/app/shop`,
                permanent: false
            })),
            // Page 1 of a paged hub (src/data/hub-pagination.ts) is the hub itself.
            ...[
                ["/animal-trials", "/animal-trials"],
                ["/animal-frequencies", "/animal-frequencies"],
                ["/tier-list", "/tier-list"],
                ["/animal-hybrids", "/animal-hybrids"],
                ["/comparisons", "/comparisons"],
                ["/blog", "/blog"],
                ["/challenge-yourself", "/animal-trials"],
                ["/animal-behaviours", "/animal-frequencies"]
            ].flatMap(([from, to]) => ["", "/id"].map((prefix) => ({
                source: `${prefix}${from}/page/1`,
                destination: `${prefix}${to}`,
                permanent: true
            }))),
            ...[
                ["/animal-meanings", "/animal-powers"],
                ["/animal-lessons", "/animal-powers"],
                ["/powers", "/qualities"],
                ["/principles", "/qualities"],
                ["/animal-behaviours", "/animal-frequencies"],
                ["/challenge-yourself", "/animal-trials"]
            ].flatMap(([from, to]) => ["", "/id"].flatMap((prefix) => [
                {source: `${prefix}${from}`, destination: `${prefix}${to}`, permanent: true},
                {source: `${prefix}${from}/:path*`, destination: `${prefix}${to}/:path*`, permanent: true}
            ])),
            // Oct 2026: Wildlife Guides are virtual only. The in-person experiences
            // directory and the seller application are gone; their indexed URLs
            // land on the virtual guides list in one hop.
            ...["/wildlife-experiences", "/become-a-wildlife-guide"].flatMap((from) => ["", "/id"].flatMap((prefix) => [
                {source: `${prefix}${from}`, destination: `${prefix}/wildlife-guides`, permanent: true},
                {source: `${prefix}${from}/:path*`, destination: `${prefix}/wildlife-guides`, permanent: true}
            ])),
            // 3.2: Debates replaced battles; the battles use case is the debates one.
            ...["", "/id"].map((prefix) => ({
                source: `${prefix}/use-cases/species-collecting-game-battles-trading-app`,
                destination: `${prefix}/use-cases/species-collecting-game-debates-trading-app`,
                permanent: true
            })),
            ...reversedComparisonRedirects(),
            // Guides that share another guide's page (src/data/moved-guides.json
            // says why each does). Plus species whose published slug was renamed
            // or merged in a snapshot refresh (lutra-lutra → european-otter),
            // kept by scripts/refreshRenamedSpeciesSlugs.mts.
            ...[
                ...["comparisons", "animals", "animal-powers", "tier-list"].flatMap((family) =>
                    Object.entries(movedGuides[family]).map(([from, to]) => [family, from, to])),
                ...Object.entries(renamedSpeciesSlugs.redirects ?? {}).flatMap(([from, to]) => [
                    ["animals", from, to],
                    ["talk", from, to],
                    // Its lesson moves with it too (a species without one has no page to lead to).
                    ...(publishedSlugs.lessons.includes(to) ? [["animal-powers", from, to]] : [])
                ])
            ].flatMap(([family, from, to]) => ["", "/id"].map((prefix) => ({
                source: `${prefix}/${family}/${from}`,
                // Guides are English only; a chat is there in both languages.
                destination: to.startsWith("/") ? to : `${family === "talk" ? prefix : ""}/${family}/${to}`,
                permanent: true
            }))),
            // Entries taken out of the dex because they are no animals (Venus
            // Flytrap): their old pages lead to the directory.
            ...(renamedSpeciesSlugs.removed ?? []).flatMap((slug) => ["", "/id"].flatMap((prefix) => ["animals", "animal-powers"].map((section) => ({
                source: `${prefix}/${section}/${slug}`,
                destination: `${prefix}/${section}`,
                permanent: true
            })))),
            // The Ark's two live rankings read in any of its 45 languages at /tier-list/<slug>/lang/<language>, so each
            // page stays static and cached like the tier lists; `?lang=<language>` (as /ark takes it) lands there.
            ...["ark-survival", "ark-fastest-breeders"].map((slug) => ({
                source: `/tier-list/${slug}`,
                has: [{type: "query", key: "lang", value: "(?<lang>[A-Za-z]{2,3}(?:[-_][A-Za-z0-9]{2,8})?)"}],
                destination: `/tier-list/${slug}/lang/:lang`,
                permanent: false
            })),
            // /ark/how-it-works in the Ark's 45 languages (lane ARK-SIMPLE), the same way.
            {
                source: "/ark/how-it-works",
                has: [{type: "query", key: "lang", value: "(?<lang>[A-Za-z]{2,3}(?:[-_][A-Za-z0-9]{2,8})?)"}],
                destination: "/ark/how-it-works/lang/:lang",
                permanent: false
            },
            {
                source: "/rankings",
                destination: "/tier-list",
                permanent: true
            },
            {
                source: "/rankings/:path*",
                destination: "/tier-list/:path*",
                permanent: true
            },
            {
                source: "/id/rankings",
                destination: "/id/tier-list",
                permanent: true
            },
            // The film that counted down an older order of this list was taken off on 30 December 2026: its page leads to the
            // list. (Take this out when the list gets a new film.)
            {
                source: "/videos/ranking/biggest-animals",
                destination: "/tier-list/biggest-animals",
                permanent: true
            },
            {
                // Straight to English: /id/tier-list/<slug> itself 308s there.
                source: "/id/rankings/:path*",
                destination: "/tier-list/:path*",
                permanent: true
            },
            {
                source: "/id/tier-list/:slug",
                destination: "/tier-list/:slug",
                permanent: true
            },
            {
                source: "/id/animals/:slug",
                destination: "/animals/:slug",
                permanent: true
            },
            {
                source: "/id/animal-powers/:slug",
                destination: "/animal-powers/:slug",
                permanent: true
            },
            {
                source: "/id/pokemon-animals/:slug",
                destination: "/pokemon-animals/:slug",
                permanent: true
            },
            {
                source: "/id/animal-hybrids/:slug",
                destination: "/animal-hybrids/:slug",
                permanent: true
            },
            {
                source: "/id/comparisons/:slug",
                destination: "/comparisons/:slug",
                permanent: true
            },
            // Pictures have no language: Google found these in the page data of Indonesian pages until December 2026.
            {
                source: "/id/images/:path*",
                destination: "/images/:path*",
                permanent: true
            },
            // Three photos of the biomimicry article were replaced in December 2026.
            {
                source: "/images/blog/biomimicry-in-animals/beaver.webp",
                destination: "/images/blog/biomimicry-in-animals/beaver-dam.webp",
                permanent: true
            },
            {
                source: "/images/blog/biomimicry-in-animals/spider-web.webp",
                destination: "/images/blog/biomimicry-in-animals/orb-weaver-web.webp",
                permanent: true
            },
            {
                source: "/images/blog/biomimicry-in-animals/humpback-fluke.webp",
                destination: "/images/blog/biomimicry-in-animals/humpback-flipper.webp",
                permanent: true
            },
            {
                source: "/id/api/species-images/:slug",
                destination: "/api/species-images/:slug",
                permanent: true
            },
            {
                source: "/journal",
                destination: "/blog",
                permanent: true
            },
            {
                source: "/journal/feed.xml",
                destination: "/blog/feed.xml",
                permanent: true
            },
            {
                source: "/journal/how-to-identify-animals-from-a-photo",
                destination: "/blog/how-to-identify-animals-in-the-wild-2026-guide",
                permanent: true
            },
            {
                source: "/journal/:slug",
                destination: "/blog/:slug",
                permanent: true
            },
            {
                source: "/id/journal",
                destination: "/id/blog",
                permanent: true
            },
            {
                source: "/id/journal/feed.xml",
                destination: "/id/blog/feed.xml",
                permanent: true
            },
            {
                source: "/id/journal/how-to-identify-animals-from-a-photo",
                destination: "/id/blog/how-to-identify-animals-in-the-wild-2026-guide",
                permanent: true
            },
            {
                source: "/id/journal/:slug",
                destination: "/id/blog/:slug",
                permanent: true
            },
            {
                source: "/blog/legendary-earth-beasts",
                destination: "/legendary-earth-beasts",
                permanent: true
            },
            {
                source: "/id/blog/legendary-earth-beasts",
                destination: "/id/legendary-earth-beasts",
                permanent: true
            },
            {
                source: "/blog/capture-animals-app",
                destination: "/capture-animals-app",
                permanent: true
            },
            {
                source: "/id/blog/capture-animals-app",
                destination: "/id/capture-animals-app",
                permanent: true
            },
            {
                source: "/animal-identification-app",
                destination: "/animal-identifier-app",
                permanent: true
            },
            {
                source: "/id/animal-identification-app",
                destination: "/id/animal-identifier-app",
                permanent: true
            },
            {
                source: "/ai-animal-scanner",
                destination: "/animal-identifier-app",
                permanent: true
            },
            {
                source: "/id/ai-animal-scanner",
                destination: "/id/animal-identifier-app",
                permanent: true
            },
            {
                source: "/use-cases/ai-animal-scanner-identification-app",
                destination: "/animal-identifier-app",
                permanent: true
            },
            {
                source: "/id/use-cases/ai-animal-scanner-identification-app",
                destination: "/id/animal-identifier-app",
                permanent: true
            },
            {
                source: "/real-life-pokedex",
                destination: "/pokemon-like-animal-game",
                permanent: true
            },
            {
                source: "/id/real-life-pokedex",
                destination: "/id/pokemon-like-animal-game",
                permanent: true
            },
            {
                source: "/wildlife-spotting-app",
                destination: "/collect-real-animals-app",
                permanent: true
            },
            {
                source: "/id/wildlife-spotting-app",
                destination: "/id/collect-real-animals-app",
                permanent: true
            }
        ];
    },
    async headers() {
        // Baseline security headers for every response. CSP is intentionally
        // left out here: a wrong policy breaks GA, Supabase and Next's inline
        // runtime, so it should be rolled out separately in report-only first.
        const securityHeaders = [
            {key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload"},
            {key: "X-Content-Type-Options", value: "nosniff"},
            {key: "Referrer-Policy", value: "strict-origin-when-cross-origin"},
            {key: "X-Frame-Options", value: "SAMEORIGIN"},
            // The web app uses the camera and microphone for in-browser capture
            // and geolocation for nearby wildlife, so these stay allowed for
            // same-origin; only the Topics API is switched off.
            {key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(self), browsing-topics=()"}
        ];

        return [
            {
                source: "/:path*",
                headers: securityHeaders
            },
            // The parts that draw themselves in an article run in a sandboxed frame, which has no origin
            // (rendered-code-frame.tsx): a browser gives it the site's fonts only when the files say anybody may use them.
            {
                source: `${FRAME_FONTS}/:file*`,
                headers: [{key: "Access-Control-Allow-Origin", value: "*"}]
            },
            // The operations panel is never a search result or a shared cache
            // entry, whatever a page's own metadata says.
            ...["/admin", "/admin/:path*", "/api/admin/:path*"].map((source) => ({
                source,
                headers: [
                    {key: "X-Robots-Tag", value: "noindex, nofollow"},
                    {key: "Cache-Control", value: "private, no-store"}
                ]
            })),
            // No /api response is a page: JSON, streams, redirects and the
            // share-card images under /api/og. robots.ts disallows the prefix;
            // this covers anything a crawler already holds a link to (Search
            // Console, Nov 2026: 647 of 1,000 sampled crawled-not-indexed URLs
            // were /api). Handlers that set their own X-Robots-Tag keep it.
            {
                source: "/api/:path*",
                headers: [{key: "X-Robots-Tag", value: "noindex, nofollow"}]
            },
            // Pages made of other people's captures ask AI robots to leave the words and the pictures (owner 12-11). The
            // guides are open to them since 12-28 (robots.ts), so species and location pages, which also show a few
            // capture photos, ask only for the pictures. `noai, noimageai` are not indexing rules: Google and Bing ignore
            // them. The capture photo responses carry both tags themselves (capture-photo-credit.ts).
            {
                source: "/:prefix(id)?/:section(u|p|app|ark|shop|guides)/:rest*",
                headers: [{key: "X-Robots-Tag", value: "noai, noimageai"}]
            },
            {
                source: "/:prefix(id)?/:section(animals|locations)/:rest*",
                headers: [{key: "X-Robots-Tag", value: "noimageai"}]
            },
            // (The Ark's rules as plain text are our own words, and /llms.txt sends AI readers to them. The last rule counts.)
            {
                source: "/ark/how-it-works.md",
                headers: [{key: "X-Robots-Tag", value: "noimageai"}]
            },
            // The name Cloudflare throws stored pages away by (scripts/edge-cache.sh purge; Cloudflare removes the header
            // before a visitor sees it). On every public page and on nothing the cache rules leave alone: both read
            // src/data/edge-cache.json.
            {
                source: `/((?!(?:id/)?(?:${edgeCache.neverStored.join("|")})(?:/|$)|_next/|.*\\.).*)`,
                headers: [{key: "Cache-Tag", value: edgeCache.tag}]
            },
            // Signed-in and per-person pages (WEB-22). Next sends no Cache-Control
            // on these dynamic routes, and a CDN rule that caches HTML would then
            // fall back to its own default TTL and could serve one person's page
            // to another. Say it outright: never stored in a shared cache.
            ...[
                "/app", "/app/:path*", "/id/app", "/id/app/:path*",
                "/account", "/account/:path*", "/id/account", "/id/account/:path*",
                "/auth/:path*", "/checkout", "/checkout/:path*", "/id/checkout", "/id/checkout/:path*"
                // API routes set their own Cache-Control (the chat stream needs no-transform).
            ].map((source) => ({
                source,
                headers: [{key: "Cache-Control", value: "private, no-store"}]
            })),
            {
                // The installable Ark (GROWTH item 5): its service worker and the manifest are asked again every time,
                // so a new worker or manifest reaches an installed app on its next open (the worker caches only its
                // offline page; ark-sw.js).
                source: "/:file(ark-sw\\.js|site\\.webmanifest)",
                headers: [
                    {key: "Cache-Control", value: "public, no-cache"}
                ]
            },
            {
                // Static art under /public/images is not content-hashed, so keep
                // a one-week browser TTL with a long stale-while-revalidate
                // window rather than `immutable`. Lighthouse flags the current
                // 4h TTL as too short for these assets.
                source: "/images/:path*",
                headers: [
                    {key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000"}
                ]
            },
            {
                // The Ark's poster frames (the first thing /ark and the apps' Ark panel show while the world loads):
                // the same week, as they change only when re-rendered.
                source: "/ark/poster/:path*",
                headers: [
                    {key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000"}
                ]
            },
            // The Ark's scenery (trees, rocks, plants and forest floor: 308 small .glb files on a visit), its ground and
            // town textures, the sky and the texture transcoder. Next serves /public with `max-age=0`, and the CDN keeps
            // none of these types by default, so every visit asked the origin about every one of them again (measured
            // on the live site, a phone profile: 308 conditional requests on a second visit, the first frame no sooner
            // than on the first). They are not content-hashed and are redrawn in place now and then, so a day in the
            // browser and a month stale-while-revalidate rather than `immutable`: a returning reader (and the apps'
            // panel every time it opens) reads them from its own cache, and a changed file reaches them within a day.
            ...["/ark/assets/:path*", "/ark/graphics/:path*", "/ark/basis/:path*", "/ark/sound/:path*"].map((source) => ({
                source,
                headers: [
                    {key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=2592000"}
                ]
            })),
            // The Ark's scripts (the packed scene and the prebuild and town workers: /ark/*.js, built by
            // scripts/build-ark-bundle.mjs, not content-hashed in their names). Next serves /public with `max-age=0` and the
            // CDN turned that into `max-age=14400`, so a browser kept the old scene's worker beside the new scene for up to
            // four hours after a deploy (2026-11-17: the zoo dome missing an hour after b2662ec6, hard refresh or not).
            // Now every script URL the site and the apps' panel ask for carries the build's `?v=` (src/ark-scene/code-version.ts):
            // that address is the same bytes for good, `immutable`. A bare address (an older panel, a bookmark) is asked
            // again every time (`no-cache`: the etag makes that a 304). The second rule wins over the first where both match.
            {
                source: "/ark/:file([^/]+\\.js)",
                headers: [
                    {key: "Cache-Control", value: "public, no-cache"}
                ]
            },
            {
                source: "/ark/:file([^/]+\\.js)",
                has: [{type: "query", key: "v"}],
                headers: [
                    {key: "Cache-Control", value: "public, max-age=31536000, immutable"}
                ]
            },
            // The panel's styles and the scene's lazy data (scripts/build-ark-bundle.mjs: the drawn rocks' meshes, the two
            // canopy graphs, the mouths) are asked for with `?v=` too (the code version; the data's content hash), but the
            // rules above are the scripts' only: a second open asked for each of them again (2026-12-23: `max-age=0`).
            ...["/ark/ark-ui.css", "/ark/:file(rock-meshes|canopy-graph|canopy-graph-v3|mouths).json"].map((source) => ({
                source,
                has: [{type: "query", key: "v"}],
                headers: [
                    {key: "Cache-Control", value: "public, max-age=31536000, immutable"}
                ]
            })),
            {
                // The rigged people's files (src/ark-scene/humans/people-rig.ts) are asked for by their content hash
                // (`?v=`, PEOPLE_FILES_V, held to the bytes by a test): the same address is the same bytes for good. A
                // redrawn body is a new address, so no browser keeps a day-old one after a deploy.
                source: "/ark/assets/people-v1/:file",
                has: [{type: "query", key: "v"}],
                headers: [
                    {key: "Cache-Control", value: "public, max-age=31536000, immutable"}
                ]
            },
            {
                // The positions atlas is asked for by its content hash (`?v=`, src/ark-scene/hunting.ts): the same
                // address is the same bytes for good.
                source: "/ark/positions-atlas.json",
                has: [{type: "query", key: "v"}],
                headers: [
                    {key: "Cache-Control", value: "public, max-age=31536000, immutable"}
                ]
            }
        ];
    },
    async rewrites() {
        return [
            {
                source: "/.well-known/apple-app-site-association",
                destination: "/api/apple-app-site-association"
            },
            {
                source: "/.well-known/assetlinks.json",
                destination: "/api/assetlinks"
            },
            // The site's fonts a second time, for the sandboxed frames of the articles. (The answers at their first address are
            // stored for weeks at Cloudflare and on the server, without the header such a frame needs.)
            {
                source: `${FRAME_FONTS}/:file([\\w.-]+\\.woff2)`,
                destination: "/_next/static/media/:file"
            },
            // Plain-text copies of the guides for AI assistants and scripts: "/animals/red-fox.md" (src/lib/machine-copies).
            // The route itself knows which guides there are, and says so in a line of text for any other address.
            {
                source: "/:family/:slug.md",
                destination: "/md/:family/:slug"
            },
            // The pages that have one: COPY_PAGES in src/lib/machine-copies/paths.ts (machine-copies.test.ts compares them).
            {
                source: "/:page(animals|locations|animal-powers|comparisons|animal-hybrids|pokemon-animals|tier-list|qualities|blog|legendary-earth-beasts|index|how-it-works|ark|about|support|advice-fatigue).md",
                destination: "/md/:page"
            }
        ];
    },
    webpack: (config, {dev, isServer, webpack}) => {
        // Localhost only: the Ark asks for ~230 files at once and the one dev server compiles and serves them in turn,
        // so a code chunk could queue past webpack's 120 s and fail (ChunkLoadError; the practice panel never arrived).
        // Wait up to 10 minutes instead. Production serves prebuilt files and keeps the default.
        if (dev && !isServer) config.output.chunkLoadTimeout = 600000;
        config.resolve.alias = {
            ...config.resolve.alias,
            "react$": path.resolve(__dirname, "src/lib/react-with-cache.ts"),
        };
        config.module.rules.push({
            test: /\.md$/,
            use: 'raw-loader',
        });
        // The Ark on WebGPU, GATED OFF until its first view is near the WebGL Ark's (the owner, 2026-12-05): with
        // ARK_WEBGPU_DEFAULT=1 at build time the browser's bundles get the bare `three` as the node build under the stock
        // names (src/ark-scene/gpu/webgpu/three-shim.ts, as scripts/build-ark-bundle.mjs makes ark-scene-webgpu.js), and
        // the scene's ports are registered before it mounts (`gpu/load-ports.ts`). The server's bundles keep the stock
        // build (three.webgpu.js needs a browser to load), and so does the Ask's voice call (its own WebGL renderer).
        // Without it (the default): the WebGL Ark as today.
        if (!isServer && process.env.ARK_WEBGPU_DEFAULT === "1") {
            const threeShim = path.resolve(__dirname, "src/ark-scene/gpu/webgpu/three-shim.ts");
            const stockThree = path.resolve(__dirname, "node_modules/three/build/three.module.js");
            config.resolve.alias = {...config.resolve.alias, three$: threeShim};
            config.module.rules.push(
                // (The shim itself, and the voice call: the stock build.)
                {include: [threeShim, path.resolve(__dirname, "src/components/ask-animaldex/voice-call")], resolve: {alias: {three$: stockThree}}}
            );
            config.plugins.push(new webpack.DefinePlugin({"process.env.ARK_GPU": JSON.stringify("webgpu")}));
        } else {
            // (The server's bundles, and the default build: the WebGL Ark, the ports' dynamic import dropped as dead code.)
            config.plugins.push(new webpack.DefinePlugin({"process.env.ARK_GPU": JSON.stringify("webgl")}));
        }
        return config;
    },
    images: {
        // WebP only. AVIF is ~20% smaller for photographic content, but the
        // first encode of each variant measured 4-5x slower than WebP
        // (0.62 s vs 0.13 s for one 828 px variant on an M-series Mac, i.e.
        // multiple seconds on the 2 vCPU e2-small origin): a blog hero LCP
        // image took 7 s to load in production. WebP keeps the optimizer
        // cheap enough for a cold cache on this VM.
        formats: ['image/webp'],
        // Supabase storage answers with max-age=3600 (or no-cache), so without
        // a floor the optimizer re-fetched and re-encoded every variant at
        // least hourly. Image content is content-addressed or rarely changes,
        // so cache optimized variants for 30 days.
        minimumCacheTTL: 2592000,
        deviceSizes: [640, 828, 1080, 1200, 1920],
        imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
        remotePatterns: [
            {
                protocol: 'https',
                hostname: 'images.unsplash.com',
            },
            {
                protocol: 'https',
                hostname: 'avatars.githubusercontent.com',
            },
            {
                protocol: 'https',
                hostname: 'wwhsdzpczekgdlobwaej.supabase.co',
                pathname: '/storage/v1/object/public/**',
            },
            {
                protocol: 'https',
                hostname: 'static.wikia.nocookie.net',
            },
            {
                protocol: 'https',
                hostname: 'static0.thegamerimages.com',
            },
            {
                protocol: 'https',
                hostname: 'www.dexerto.com',
            },
            {
                protocol: 'https',
                hostname: 'comicbook.com',
            },
            {
                protocol: 'https',
                hostname: 'www.pokemon.com',
            },
            {
                protocol: 'https',
                hostname: 'media.tenor.com',
            },
            {
                protocol: 'https',
                hostname: 'i.ytimg.com',
            },
            {
                protocol: 'https',
                hostname: 'img.jakpost.net',
            },
            {
                protocol: 'https',
                hostname: 'miro.medium.com',
            },
            {
                protocol: 'https',
                hostname: 'www.ujungkulon.net',
            },
            {
                protocol: 'https',
                hostname: 'thesevenseas.net',
            },
            {
                protocol: 'https',
                hostname: 'www.indonesia.travel',
            },
            {
                protocol: 'https',
                hostname: 'upload.wikimedia.org',
            },
            {
                protocol: 'https',
                hostname: 'www.regent-holidays.co.uk',
            },
            {
                protocol: 'https',
                hostname: 'a-z-animals.com',
            },
            {
                protocol: 'https',
                hostname: 'p.potaufeu.asahi.com',
            },
            {
                protocol: 'https',
                hostname: 'www.medibank.com.au',
            },
            {
                protocol: 'https',
                hostname: 'brazilgreentravel.com',
            },
            {
                protocol: 'https',
                hostname: 'cdn.wisemove.ca',
            },
            {
                protocol: 'https',
                hostname: 'j6m3f5v5.delivery.rocketcdn.me',
            },
            {
                protocol: 'https',
                hostname: 'images.christineabroad.com',
            },
            {
                protocol: 'https',
                hostname: 'www.machutravelperu.com',
            },
            {
                protocol: 'https',
                hostname: 'cheetahsafaris.com',
            },
            {
                protocol: 'https',
                hostname: 'encrypted-tbn0.gstatic.com',
            },
            {
                protocol: 'https',
                hostname: 'cdn.kimkim.com',
            },
            {
                protocol: 'https',
                hostname: 's7g10.scene7.com',
            },
            {
                protocol: 'https',
                hostname: 'a.storyblok.com',
            },
            {
                protocol: 'https',
                hostname: 'cdn-imgix.headout.com',
            },
            {
                protocol: 'https',
                hostname: 'www.outlooktravelmag.com',
            },
            {
                protocol: 'https',
                hostname: 'www.nwf.org',
            },
            {
                protocol: 'https',
                hostname: 'chameleons101.com',
            },
            {
                protocol: 'https',
                hostname: 'plunketts.net',
            },
            {
                protocol: 'https',
                hostname: 'd4g0cdul6yygp.cloudfront.net',
            },
            {
                protocol: 'https',
                hostname: 'www.worldatlas.com',
            },
            {
                protocol: 'https',
                hostname: 'blog.padi.com',
            },
            {
                protocol: 'https',
                hostname: 'www.goeco.org',
            },
            {
                protocol: 'https',
                hostname: 'media.gadventures.com',
            },
            {
                protocol: 'https',
                hostname: 'www.campervaniceland.com',
            },
            {
                protocol: 'https',
                hostname: 'www.visitdubai.com',
            },
            {
                protocol: 'https',
                hostname: 'www.leonetwork.org',
            },
            {
                protocol: 'https',
                hostname: 'www.envpk.com',
            },
            {
                protocol: 'https',
                hostname: 'cdn.britannica.com',
            },
            {
                protocol: 'https',
                hostname: 'www.balitecturerealty.com',
            },
        ],
        dangerouslyAllowSVG: true
    }
});
