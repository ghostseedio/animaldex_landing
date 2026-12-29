import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import test from "node:test";
import {getMiddlewareMatchers} from "next/dist/build/analysis/get-page-static-info";
import {localeConfig} from "@/i18n";
import {decodeArkFounder} from "@/lib/ark-founders";
import {arkProfileHref} from "@/lib/ark-profile-link";
import {isPublicHandle, normalizePublicHandle} from "@/lib/public-handle";

/** Names both apps let a person have; in December 2026 the site had no page for any but the first. */
const NAMES = ["redfox", "red.fox", "red.fox.", "red_fox_", "_redfox", "füchsin", "füchsin.rot", "лиса", "キツネ", "كيوي", "f".repeat(56)];

test("every name the apps allow has a page", () => {
    for (const name of NAMES) {
        assert.equal(isPublicHandle(name), true, name);
        // As the apps and the site write it into a link, and as Next hands it to the page.
        assert.equal(normalizePublicHandle(encodeURIComponent(name)), name);
        assert.equal(normalizePublicHandle(name), name);
    }
    assert.equal(normalizePublicHandle(" @Red.Fox "), "red.fox");
    assert.equal(normalizePublicHandle("F%C3%9CCHSIN"), "füchsin", "capital letters of any script become small ones");
});

test("what is no name is asked of nobody", () => {
    for (const value of ["", " ", ".", "..", "%2E", "red fox", "red/fox", "red%2Ffox", "..%2F..", "red%00fox", "red,fox", "red\"fox", "red*fox", "red%25fox", "%E0%A4%A", "🦊", "f".repeat(101)]) {
        assert.equal(normalizePublicHandle(value), null, JSON.stringify(value));
    }
});

test("the Ark names the person who brought an animal by the same rule", () => {
    for (const name of NAMES) assert.equal(decodeArkFounder({handle: name, display_name: null, avatar_url: null})?.handle, name);
    assert.equal(decodeArkFounder({handle: "red fox"}), null);
    assert.equal(arkProfileHref("füchsin."), "/u/f%C3%BCchsin.");
});

test("a profile address with a full stop in it goes through the middleware, which puts the language in front; a file does not", () => {
    // (Next's own reading of the list; it has to stand in the file as plain text.)
    const list = readFileSync(join(process.cwd(), "src/middleware.ts"), "utf8").match(/matcher: (\[.*\])/)?.[1];
    const rules = getMiddlewareMatchers(JSON.parse(list ?? "[]"), {} as Parameters<typeof getMiddlewareMatchers>[1]).map((rule) => new RegExp(rule.regexp));
    const goesThrough = (path: string) => rules.some((rule) => rule.test(path));

    for (const name of NAMES.map(encodeURIComponent)) {
        for (const front of ["", ...localeConfig.locales.map((locale) => `/${locale}`)]) {
            assert.equal(goesThrough(`${front}/u/${name}`), true, `${front}/u/${name}`);
            assert.equal(goesThrough(`${front}/u/${name}/ark`), true, `${front}/u/${name}/ark`);
        }
    }
    for (const path of ["/robots.txt", "/llms.txt", "/animals/red-fox.md", "/images/u/red.fox.webp", "/_next/static/u/red.js", "/api/og/profile/red.fox.png", "/id/blog/feed.xml"]) {
        assert.equal(goesThrough(path), false, path);
    }
});
