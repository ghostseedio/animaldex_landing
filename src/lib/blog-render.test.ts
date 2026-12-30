import test from "node:test";
import assert from "node:assert/strict";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {AppRouterContext} from "next/dist/shared/lib/app-router-context.shared-runtime";
import {blogPosts} from "@/data/blog";
import {originalAddress} from "@/lib/same-animal-pages";

// Every post is rendered through the real article page, so a post that would answer 500 fails here first.

(globalThis as {React?: typeof React}).React = React;
const serverOnly = require.resolve("server-only");
require.cache[serverOnly] = {id: serverOnly, filename: serverOnly, loaded: true, exports: {}} as unknown as NodeModule;

// next.config.js (which names the image hosts) is not loaded here, so pictures are drawn as plain <img>.
const nextImage = require.resolve("next/image");
require.cache[nextImage] = {id: nextImage, filename: nextImage, loaded: true, exports: {__esModule: true, default: ({src, alt}: {src: string; alt: string}) => createElement("img", {src, alt})}} as unknown as NodeModule;

const router = {back() {}, forward() {}, refresh() {}, push() {}, replace() {}, prefetch() {}};

async function render(slug: string, locale = "en") {
    const page = require("@/app/[locale]/(composited)/blog/[slug]/page").default;
    const element = await page({params: {locale, slug}});
    return renderToStaticMarkup(createElement(AppRouterContext.Provider, {value: router}, element));
}

/** A post as the admin or the generator stores it, drawn by the same page. */
async function renderStored(payload: {slug: string}) {
    const fetchBefore = globalThis.fetch;
    const env = {...process.env};
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://stored.invalid";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";
    globalThis.fetch = (async () => new Response(JSON.stringify([{slug: payload.slug, is_published: true, payload}]))) as typeof fetch;
    try {
        return await render(payload.slug);
    } finally {
        globalThis.fetch = fetchBefore;
        process.env = env;
    }
}

/** Links in a page or a text copy that lead to the second page of an animal or of its lesson. */
function linksToSecondPages(text: string) {
    return Array.from(text.matchAll(/(?:href="|\]\()([^"\s)]+)/g), ([, address]) => new URL(address, "https://animaldex.app").pathname)
        .filter((path) => originalAddress(path) !== path);
}

const drawn = new Map<string, string>();

test("every compiled post renders", async () => {
    const info = console.warn;
    console.warn = () => {};
    const failed: string[] = [];
    try {
        for (const post of blogPosts) {
            try {
                drawn.set(post.slug, await render(post.slug));
                assert.ok(drawn.get(post.slug)!.length > 1000);
            } catch (error) {
                failed.push(`${post.slug}: ${error instanceof Error ? error.message : error}`);
            }
        }
    } finally {
        console.warn = info;
    }
    assert.deepEqual(failed, []);
});

test("a stored post whose links have a label and no text or slug still renders them", async () => {
    // The shape that took /blog/new-cat-first-day-home and /blog/talk-to-a-pet-who-died-ai down.
    const payload = {
        slug: "stored-post", title: "Stored post", description: "A stored post.", publishedAt: "2026-12-01", updatedAt: "2026-12-01",
        featuredImage: {src: "/images/x.webp", alt: "x", width: 1200, height: 800}, readingMinutes: 2, author: "AnimalDex",
        tags: ["cats"], searchIntents: ["new cat"], speciesSlugs: ["domestic-cat"], tableOfContents: ["The short answer"],
        sections: [{
            title: "The short answer",
            paragraphs: ["A domestic cat checks every surface."],
            inlineLinks: [{href: "/animals/domestic-cat", label: "Domestic cat: facts and behaviour"}, {label: "nowhere"}],
            cards: [{label: "One", body: "Two", links: [{href: "/animals/lion", label: "Lion"}]}]
        }]
    };
    const html = await renderStored(payload);
    assert.match(html, /href="\/animals\/domestic-cat"[^>]*>Domestic cat: facts and behaviour</);
    assert.doesNotMatch(html, />nowhere</);
});

test("an article and its text copy link an animal's original page, whichever of its names the article uses", async () => {
    const {articleCopy} = require("@/lib/machine-copies/articles") as typeof import("@/lib/machine-copies/articles");
    const wrong = blogPosts.flatMap((post) => [drawn.get(post.slug) ?? "", articleCopy(post)].flatMap(linksToSecondPages).map((path) => `${post.slug}: ${path}`));
    assert.deepEqual(wrong, []);

    const html = await renderStored({
        slug: "stored-names-post", title: "Stored post", description: "A stored post.", publishedAt: "2026-12-01", updatedAt: "2026-12-01",
        featuredImage: {src: "/images/x.webp", alt: "x", width: 1200, height: 800}, readingMinutes: 2, author: "AnimalDex",
        tags: ["animals"], searchIntents: ["animals"], speciesSlugs: ["pig", "brown-bear", "grizzly-bear"], tableOfContents: ["Memory"],
        sections: [{
            title: "Memory", speciesSlugs: ["pig"], paragraphs: ["A pig remembers where food was.", "A brown bear is what others call a grizzly bear."],
            inlineLinks: [{text: "Its lesson", href: "https://animaldex.app/animal-powers/pig"}]
        }]
    } as {slug: string});
    const linked = Array.from(html.matchAll(/href="\/animals\/([^"]+)"[^>]*>([^<]+)</g), ([, page, name]) => `${name} > ${page}`);
    assert.deepEqual(linked, [
        // The words in the text. (The section's own animal, the pig, is not named again under them: its link is there.)
        "pig > domestic-pig", "brown bear > brown-bear",
        "Pig > domestic-pig", "Brown Bear > brown-bear" // the list at the end
    ]);
    assert.match(html, /href="https:\/\/animaldex\.app\/animal-powers\/domestic-pig"[^>]*>Its lesson</);
    assert.deepEqual(linksToSecondPages(html), []);
});
