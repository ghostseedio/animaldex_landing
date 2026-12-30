import assert from "node:assert/strict";
import test from "node:test";

import heldBack from "@/data/held-back-animals.json";
import publishedSeoSlugs from "@/data/published-seo-slugs.json";

const waiting: Array<[string, {animalDexNumber: number; reason: string; pageName?: string; shownName?: string}]> = Object.entries(heldBack.animals);
const published = new Set(publishedSeoSlugs.animals);

test("an animal that waits has no page yet, and says why it waits", () => {
    for (const [slug, {animalDexNumber, reason}] of waiting) {
        assert.ok(!published.has(slug), `${slug} has its page: take it out of src/data/held-back-animals.json`);
        assert.ok(animalDexNumber <= heldBack.lookedAtUpTo, `${slug}: a higher number than lookedAtUpTo waits anyway`);
        assert.ok(reason, slug);
    }
});

test("the page name we propose is free", () => {
    const names = waiting.flatMap(([slug, {pageName}]) => pageName ? [[slug, pageName]] : []);
    for (const [slug, pageName] of names) assert.ok(!published.has(pageName), `${slug}: ${pageName} is the page of another animal, or this one has its page now`);
    assert.equal(new Set(names.map(([, pageName]) => pageName)).size, names.length);
});
