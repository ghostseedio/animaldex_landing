import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import test from "node:test";
import {optimizedImageUrl} from "@/lib/optimized-image-url";

/**
 * What a phone fetches before the main content of the pages a search leads to. Each check keeps one repair: a large
 * file that is not on the first screen must not be asked for ahead of what is.
 */

const read = (path: string) => readFileSync(`src/${path}`, "utf8");
const VIDEO_PAGE = "app/[locale]/(composited)/videos/[type]/[slug]/page.tsx";

test("a resized picture's address uses a width the image route allows", () => {
    const {images} = createRequire(import.meta.url)("../../next.config.js") as {images: {deviceSizes: number[]; imageSizes: number[]}};
    const allowed = [...images.deviceSizes, ...images.imageSizes];
    for (const width of [256, 384, 640, 828, 1080] as const) {
        assert.ok(allowed.includes(width), String(width));
        const url = new URL(optimizedImageUrl("https://example.com/a b.jpg?x=1&y=2", width), "https://animaldex.app");
        assert.equal(url.pathname, "/_next/image");
        assert.equal(url.searchParams.get("url"), "https://example.com/a b.jpg?x=1&y=2");
        assert.equal(url.searchParams.get("w"), String(width));
    }
});

test("an article's video asks for its poster only once the reader is near it", () => {
    const brief = read("app/[locale]/(composited)/blog/_components/article-video-brief.tsx");
    assert.match(brief, /poster=\{near && posterUrl \? optimizedImageUrl\(posterUrl, 640\) : undefined\}/);
    assert.match(brief, /useState\(false\);\s+useEffect\(\(\) => \{\s+const video = videoRef\.current;/);
    assert.match(brief, /preload="none"/);
});

test("a video page shows resized pictures; search engines still get the original thumbnail", () => {
    const page = read(VIDEO_PAGE);
    assert.match(page, /poster=\{video\.posterUrl \? optimizedImageUrl\(video\.posterUrl, 828\) : undefined\}/);
    assert.match(page, /<Image src=\{other\.posterUrl!\}[^>]*sizes=/);
    assert.doesNotMatch(page, /<img /);
    assert.match(page, /thumbnailUrl: video\.posterUrl \? \[video\.posterUrl\]/);
});

test("the tier list hub does not fetch its cards' pictures ahead of its text", () => {
    assert.doesNotMatch(read("app/[locale]/(composited)/rankings/_components/tier-list-filters.tsx"), /priority/);
});

test("the home page fetches its first picture ahead of the pictures lower down", () => {
    const home = read("app/[locale]/(composited)/(home)/page.tsx");
    assert.match(home, /const FETCH_FIRST = \{fetchPriority: "high"\};/);
    const preloads = home.match(/<link rel="preload" as="image"[^>]*>/g) ?? [];
    assert.equal(preloads.length, 2);
    for (const link of preloads) assert.match(link, /\{\.\.\.FETCH_FIRST\}/);
});

test("the animal list asks for its data after the first paint, once", () => {
    const page = read("app/[locale]/(composited)/animals/page.tsx");
    assert.doesNotMatch(page, /<link rel="preload" as="fetch"/, "a link in the document is fetched beside the stylesheet");
    const script = /const DIRECTORY_PRELOAD_SCRIPT = `(requestAnimationFrame\([^`]*)`;/.exec(page)?.[1];
    assert.ok(script);
    // The page's own fetch reuses the preload only when the mode and the address are the same.
    assert.match(script, /l\.crossOrigin="anonymous"/);
    assert.match(script, /l\.href="\$\{DIRECTORY_API_PATH\}\?page=1"/);
    assert.match(page, /<script dangerouslySetInnerHTML=\{\{__html: DIRECTORY_PRELOAD_SCRIPT\}\} \/>/);
});

test("a talk landing page loads the chat's code only for a reader who gets the chat", () => {
    const sw = read("app/[locale]/talk/[slug]/talk-landing-switch.tsx");
    assert.doesNotMatch(sw, /^import (?!type)[^;]*talk-chat"/m);
    const page = read("app/[locale]/talk/[slug]/page.tsx");
    assert.doesNotMatch(page, /talk\/talk-chat"/, "a page file's imports load with every page it renders");
    assert.match(read("app/[locale]/talk/talk-chat-entry.tsx"), /dynamic<TalkChatProps>\(\(\) => import\("@\/app\/\[locale\]\/talk\/talk-chat"\)\)/);
    assert.match(sw, /import\("@\/app\/\[locale\]\/talk\/talk-chat"\)/);
    assert.match(read("app/[locale]/talk/[slug]/talk-landing.tsx"), /src=\{hasExactSpeciesArtworkInSnapshot\(page\.slug\) \? optimizedImageUrl\(/);
});
