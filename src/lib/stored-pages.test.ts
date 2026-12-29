import assert from "node:assert/strict";
import {existsSync, readdirSync, readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import test from "node:test";
import {locationPages} from "@/data/locations";
import {animalHybridsPagination, comparisonsPagination} from "@/data/hub-pagination";
import {getAnimalHybridCards} from "@/data/animal-hybrid-cards";
import {getPublishedComparisons} from "@/data/comparison-library";
import storedSlugs from "@/data/stored-page-slugs.json";
import {resolveClosedSeoNamespacePath} from "@/lib/closed-seo-namespaces";
import {pageAboveMadeUpAddress} from "@/lib/stored-pages";
import {supportAddresses} from "@/lib/support-articles";
import {GUIDE_CATEGORIES} from "@/lib/virtual-wildlife-guides";

const REBUILD = "run: npx tsx scripts/refreshStoredPageSlugs.mts";

test("the middleware's lists are the help articles and location guides there are", () => {
    assert.deepEqual(storedSlugs.support, supportAddresses(), REBUILD);
    assert.deepEqual(storedSlugs.locations, locationPages.map((page) => page.slug).sort(), REBUILD);
});

test("every page there is passes, in both languages", () => {
    const pages = [
        "/", "/support", "/blog", "/blog/page/2", "/blog/page/40", "/blog/some-article", "/wildlife-guides", "/animals/red-fox", "/u/somebody",
        ...supportAddresses().map((address) => `/support/${address}`),
        ...locationPages.map((page) => `/wildlife-guides/${page.slug}`),
        ...Object.keys(GUIDE_CATEGORIES).map((category) => `/wildlife-guides/bali/${category}`)
    ];
    for (const page of pages) for (const prefix of ["", "/id"]) assert.equal(pageAboveMadeUpAddress(`${prefix}${page}`), null, `${prefix}${page}`);
});

test("a made-up address leads to the page above it, before anything is drawn and kept", () => {
    for (const [address, above] of [
        ["/support/getting-started/no-such-article", "/support"],
        ["/support/no-such-topic/how-do-i-sign-in", "/support"],
        ["/wildlife-guides/atlantis", "/wildlife-guides"],
        ["/wildlife-guides/atlantis/birds", "/wildlife-guides"],
        ["/wildlife-guides/bali/no-such-kind", "/wildlife-guides/bali"],
        ["/blog/page/0", "/blog"],
        ["/blog/page/02", "/blog"],
        ["/blog/page/1000", "/blog"],
        ["/blog/page/two", "/blog"]
    ]) {
        assert.equal(pageAboveMadeUpAddress(address), above, address);
        assert.equal(pageAboveMadeUpAddress(`/id${address}`), `/id${above}`, `/id${address}`);
    }
});

test("a paged hub has as many pages as the page itself counts, and not one more", () => {
    for (const [family, pagination, total] of [
        ["comparisons", comparisonsPagination, getPublishedComparisons().length],
        ["animal-hybrids", animalHybridsPagination, getAnimalHybridCards().length]
    ] as const) {
        const pages = pagination.pageCount(total);
        assert.ok(pages > 2, family);
        assert.equal(resolveClosedSeoNamespacePath(`/${family}/page/${pages}`)?.action, "allow", `${family}: its last page`);
        assert.equal(resolveClosedSeoNamespacePath(`/${family}/page/${pages + 1}`)?.action, "block", `${family}: one page further`);
    }
});

test("a page drawn when first asked for has no loading screen above it, so an address without a page answers 404", () => {
    const root = "src/app/[locale]/(composited)";
    // The middleware refuses their made-up addresses before anything is drawn (the tests above).
    const refusedEarlier = ["comparisons/page/[page]", "animal-hybrids/page/[page]", "wildlife-guides/[location]", "wildlife-guides/[location]/[category]"];
    const filesUnder = (folder: string): string[] => readdirSync(join(root, folder), {withFileTypes: true})
        .flatMap((entry) => entry.isDirectory() ? filesUnder(join(folder, entry.name)) : [join(folder, entry.name)]);
    const drawnOnRequest = filesUnder("")
        .filter((file) => /\[.+\].*\/page\.tsx$/.test(file) && !/dynamicParams = false/.test(readFileSync(join(root, file), "utf8")))
        .map((file) => dirname(file));

    assert.ok(drawnOnRequest.includes("blog/[slug]") && drawnOnRequest.includes("(no-loading-screen)/tier-list/page/[page]"));

    for (const page of drawnOnRequest.filter((path) => !refusedEarlier.includes(path))) {
        for (let folder = page; folder !== "."; folder = dirname(folder)) {
            assert.equal(existsSync(join(root, folder, "loading.tsx")), false, `${page}: loading screen in ${folder}`);
        }
        assert.equal(existsSync(join(root, "loading.tsx")), false);
    }
});
