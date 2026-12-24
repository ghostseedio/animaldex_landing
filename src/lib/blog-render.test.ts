import test from "node:test";
import assert from "node:assert/strict";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {AppRouterContext} from "next/dist/shared/lib/app-router-context.shared-runtime";
import {blogPosts} from "@/data/blog";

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

test("every compiled post renders", async () => {
    const info = console.warn;
    console.warn = () => {};
    const failed: string[] = [];
    try {
        for (const post of blogPosts) {
            try {
                assert.ok((await render(post.slug)).length > 1000);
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
    const fetchBefore = globalThis.fetch;
    const env = {...process.env};
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://stored.invalid";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";
    globalThis.fetch = (async () => new Response(JSON.stringify([{slug: "stored-post", is_published: true, payload}]))) as typeof fetch;
    try {
        const html = await render("stored-post");
        assert.match(html, /href="\/animals\/domestic-cat"[^>]*>Domestic cat: facts and behaviour</);
        assert.doesNotMatch(html, />nowhere</);
    } finally {
        globalThis.fetch = fetchBefore;
        process.env = env;
    }
});
