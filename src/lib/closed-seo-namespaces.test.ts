import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";

import closedSeoNamespaceSlugs from "@/data/closed-seo-namespace-slugs.json";
import {
    englishOnlyDetailLinkHeader,
    isClosedSeoNamespaceFamily,
    isPublishedClosedSeoSlug,
    resolveClosedSeoNamespacePath
} from "@/lib/closed-seo-namespaces";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");

test("closed SEO namespaces treat unknown detail slugs as blocked", () => {
    assert.equal(isClosedSeoNamespaceFamily("animals"), true);
    assert.equal(isClosedSeoNamespaceFamily("animal-powers"), true);
    assert.equal(isClosedSeoNamespaceFamily("pokemon-animals"), true);
    assert.equal(isClosedSeoNamespaceFamily("animal-hybrids"), true);
    assert.equal(isClosedSeoNamespaceFamily("qualities"), true);
    assert.equal(isClosedSeoNamespaceFamily("comparisons"), true);
    assert.equal(isClosedSeoNamespaceFamily("blog"), false);

    assert.deepEqual(resolveClosedSeoNamespacePath("/animals/mata-mata"), {
        action: "allow",
        reason: "published",
        family: "animals",
        slug: "mata-mata"
    });
    assert.deepEqual(resolveClosedSeoNamespacePath("/animals/definitely-not-real-928341"), {
        action: "block",
        reason: "unknown-slug",
        family: "animals",
        slug: "definitely-not-real-928341"
    });
    assert.deepEqual(resolveClosedSeoNamespacePath("/animal-powers/definitely-not-real-928341"), {
        action: "block",
        reason: "unknown-slug",
        family: "animal-powers",
        slug: "definitely-not-real-928341"
    });
    assert.deepEqual(resolveClosedSeoNamespacePath("/qualities/definitely-not-real-928341"), {
        action: "block",
        reason: "unknown-slug",
        family: "qualities",
        slug: "definitely-not-real-928341"
    });
    assert.deepEqual(resolveClosedSeoNamespacePath("/pokemon-animals/definitely-not-real-928341"), {
        action: "block",
        reason: "unknown-slug",
        family: "pokemon-animals",
        slug: "definitely-not-real-928341"
    });
    assert.deepEqual(resolveClosedSeoNamespacePath("/animal-hybrids/definitely-not-real-928341"), {
        action: "block",
        reason: "unknown-slug",
        family: "animal-hybrids",
        slug: "definitely-not-real-928341"
    });
    assert.deepEqual(resolveClosedSeoNamespacePath("/animals/search"), {
        action: "allow",
        reason: "reserved",
        family: "animals",
        slug: "search"
    });
    assert.equal(resolveClosedSeoNamespacePath("/animals")?.action, "allow");
    assert.deepEqual(resolveClosedSeoNamespacePath("/qualities/resilience"), {
        action: "allow",
        reason: "published",
        family: "qualities",
        slug: "resilience"
    });
    assert.equal(resolveClosedSeoNamespacePath("/blog/animal-symbolism"), null);
    assert.deepEqual(resolveClosedSeoNamespacePath("/comparisons/tiger-vs-lion"), {
        action: "allow",
        reason: "published",
        family: "comparisons",
        slug: "tiger-vs-lion"
    });
    assert.deepEqual(resolveClosedSeoNamespacePath("/comparisons/definitely-not-real-928341"), {
        action: "block",
        reason: "unknown-slug",
        family: "comparisons",
        slug: "definitely-not-real-928341"
    });
    assert.equal(resolveClosedSeoNamespacePath("/comparisons")?.action, "allow");
    assert.equal(resolveClosedSeoNamespacePath("/animals/tiger/extra")?.action, "block");
});

test("the species and lesson indexes and the paged comparison hub pass, their neighbours stay blocked", () => {
    assert.deepEqual(resolveClosedSeoNamespacePath("/animals/a-z"), {
        action: "allow",
        reason: "reserved",
        family: "animals",
        slug: "a-z"
    });
    assert.deepEqual(resolveClosedSeoNamespacePath("/animal-powers/a-z"), {
        action: "allow",
        reason: "reserved",
        family: "animal-powers",
        slug: "a-z"
    });
    // Reserved for the animals and their lessons alone, and only that exact word.
    assert.equal(resolveClosedSeoNamespacePath("/animals/a-z/mammals")?.action, "block");
    assert.equal(resolveClosedSeoNamespacePath("/animal-powers/a-z/wolf")?.action, "block");
    assert.equal(resolveClosedSeoNamespacePath("/animal-powers/search")?.action, "block");
    assert.equal(resolveClosedSeoNamespacePath("/animals/a-z-mammals")?.action, "block");
    assert.equal(resolveClosedSeoNamespacePath("/animals/a")?.action, "block");
    assert.equal(resolveClosedSeoNamespacePath("/comparisons/a-z")?.action, "block");

    for (const pathname of ["/comparisons/page/2", "/id/comparisons/page/2", "/comparisons/page/84"]) {
        assert.deepEqual(resolveClosedSeoNamespacePath(pathname), {
            action: "allow",
            reason: "paged-hub",
            family: "comparisons"
        }, pathname);
    }
    // Only canonical page numbers, and only the families that page.
    for (const pathname of ["/comparisons/page", "/comparisons/page/0", "/comparisons/page/02", "/comparisons/page/two", "/comparisons/page/2/extra", "/comparisons/page/85", "/comparisons/page/99999999999999999999", "/animals/page/2", "/pokemon-animals/page/2"]) {
        assert.equal(resolveClosedSeoNamespacePath(pathname)?.action, "block", pathname);
    }
});

test("closed SEO slug index covers local Pokemon and hybrid catalogs", () => {
    assert.ok(closedSeoNamespaceSlugs.pokemon.length >= 1000);
    assert.ok(closedSeoNamespaceSlugs.hybrids.length >= 500);
    assert.equal(isPublishedClosedSeoSlug("qualities", "resilience"), true);
    assert.equal(isPublishedClosedSeoSlug("qualities", "definitely-not-real-928341"), false);
    assert.equal(isPublishedClosedSeoSlug("comparisons", "tiger-vs-lion"), true);
    assert.equal(isPublishedClosedSeoSlug("comparisons", "definitely-not-real-928341"), false);
    assert.equal(isPublishedClosedSeoSlug("pokemon-animals", "naganadel"), true);
    assert.equal(isPublishedClosedSeoSlug("animal-hybrids", "zebra-rhino-hybrid"), true);
    assert.equal(isPublishedClosedSeoSlug("pokemon-animals", "definitely-not-real-928341"), false);
});

test("collapsed detail Link headers never advertise redirected /id URLs", () => {
    const header = englishOnlyDetailLinkHeader("https://animaldex.app", "/animals/mata-mata");
    assert.match(header, /hreflang="en"/);
    assert.match(header, /hreflang="x-default"/);
    assert.doesNotMatch(header, /hreflang="id"/);
    assert.doesNotMatch(header, /\/id\/animals\//);

    const middleware = readFileSync(join(root, "middleware.ts"), "utf8");
    const closed = readFileSync(join(here, "closed-seo-namespaces.ts"), "utf8");
    const i18n = readFileSync(join(root, "i18n.ts"), "utf8");
    assert.match(middleware, /applyEnglishOnlyDetailLinkHeader/);
    assert.match(closed, /englishOnlyDetailLinkHeader\(publicSiteOrigin\(\)/);
    assert.doesNotMatch(closed, /englishOnlyDetailLinkHeader\(request\.nextUrl\.origin/);
    assert.match(i18n, /alternateLinks: false/);
});
