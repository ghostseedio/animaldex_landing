import test from "node:test";
import assert from "node:assert/strict";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {AppRouterContext} from "next/dist/shared/lib/app-router-context.shared-runtime";
import {blogPosts, type BlogPost} from "@/data/blog";
import {buildNarrationText, isReadFromPage, readMarkedWords} from "@/app/[locale]/(composited)/blog/_components/article-narration";

// "Listen to this story" reads the words marked on the page. The saved AI readings are found by their exact words, so
// a word that is marked wrongly is not only read wrongly: the article is voiced, and paid for, once more.

(globalThis as {React?: typeof React}).React = React;
const serverOnly = require.resolve("server-only");
require.cache[serverOnly] = {id: serverOnly, filename: serverOnly, loaded: true, exports: {}} as unknown as NodeModule;
const nextImage = require.resolve("next/image");
require.cache[nextImage] = {id: nextImage, filename: nextImage, loaded: true, exports: {__esModule: true, default: ({src, alt}: {src: string; alt: string}) => createElement("img", {src, alt})}} as unknown as NodeModule;

const router = {back() {}, forward() {}, refresh() {}, push() {}, replace() {}, prefetch() {}};

async function render(slug: string) {
    const page = require("@/app/[locale]/(composited)/blog/[slug]/page").default;
    return renderToStaticMarkup(createElement(AppRouterContext.Provider, {value: router}, await page({params: {locale: "en", slug}})));
}

type Element = {tag: string; attributes: Record<string, string>; parent: Element | null; textContent: string; dataset: {say?: string}};

const decode = (text: string) => text.replace(/&#x27;/g, "'").replace(/&quot;/g, "\"").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const VOID = new Set(["img", "br", "hr", "input", "meta", "link", "source"]);

/** The page's elements, in order, as much of them as the button asks a browser for. */
function elements(html: string) {
    const all: Element[] = [];
    const open: Element[] = [];
    for (const [token, tag, attributes, text] of Array.from(html.matchAll(/<\/?([a-z0-9]+)((?:\s+[a-zA-Z:-]+(?:="[^"]*")?)*)\s*\/?>|([^<]+)/g))) {
        if (text !== undefined) {
            for (const element of open) element.textContent += decode(text);
        } else if (token.startsWith("</")) {
            assert.equal(open.pop()?.tag, tag);
        } else {
            const named = Object.fromEntries(Array.from(attributes.matchAll(/([a-zA-Z:-]+)(?:="([^"]*)")?/g), ([, name, value = ""]) => [name, decode(value)]));
            const element: Element = {tag, attributes: named, parent: open[open.length - 1] ?? null, textContent: "", dataset: {say: named["data-say"]}};
            all.push(element);
            if (!VOID.has(tag) && !token.endsWith("/>")) open.push(element);
        }
    }
    assert.equal(open.length, 0);
    return all;
}

function wordsOf(html: string) {
    const article = html.slice(html.indexOf("<article"), html.lastIndexOf("</article>") + 10).replace(/<(script|style)\b[^>]*>.*?<\/\1>/gs, "");
    const root = {querySelectorAll(selector: string) {
        assert.equal(selector, "[data-say], [data-say-cells] th, [data-say-cells] td");
        const inCells = ({parent}: Element) => { for (let at = parent; at; at = at.parent) if ("data-say-cells" in at.attributes) return true; return false; };
        return elements(article).filter((element) => element.dataset.say !== undefined || (/^t[hd]$/.test(element.tag) && inCells(element)));
    }};
    return readMarkedWords(root as unknown as ParentNode);
}

test("what the page marks to be read aloud is the whole article, word for word, in every post", async () => {
    const warn = console.warn;
    console.warn = () => {};
    let read = 0;
    try {
        for (const post of blogPosts) {
            const html = await render(post.slug);
            if (!isReadFromPage(post)) continue;
            read += 1;
            assert.equal(wordsOf(html), buildNarrationText(post), post.slug);
        }
    } finally {
        console.warn = warn;
    }
    assert.ok(read > 100, `${read} posts`);
});

test("a post with a part that is a frame of its own is sent its words, as before", () => {
    const post = blogPosts[0];
    assert.equal(isReadFromPage(post), true);
    assert.equal(isReadFromPage({...post, headerHtml: "<h1>Hello</h1>"} as BlogPost), false);
    assert.equal(isReadFromPage({...post, sections: [...post.sections, {title: "Chart", paragraphs: [], html: "<b>1</b>"}]} as BlogPost), false);
    assert.equal(isReadFromPage({...post, description: ""} as BlogPost), false);
});
