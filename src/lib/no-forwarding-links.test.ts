import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {test} from "node:test";

import {answerPages, getRelatedAnswerPages, linkableAnswerPages} from "@/data/answer-pages";
import {blogPosts, getBlogPostsForSpecies, getMentionedSpeciesSlugs, getRelatedBlogPosts} from "@/data/blog";
import {getRelatedUseCases, linkableUseCases, useCases} from "@/data/use-cases";

test("lists of guides, articles and use cases link the final address, never one that next.config.js forwards", async () => {
    const config = createRequire(__filename)("../../next.config.js") as {redirects: () => Promise<Array<{source: string}>>};
    const forwarded = new Set((await config.redirects()).map((entry) => entry.source));
    assert.ok(forwarded.has("/blog/capture-animals-app") && forwarded.has("/ai-animal-scanner"));

    for (const page of linkableAnswerPages()) assert.ok(!forwarded.has(`/${page.slug}`), page.slug);
    for (const {slug} of answerPages) for (const page of getRelatedAnswerPages(slug)) assert.ok(!forwarded.has(`/${page.slug}`), `${slug} links ${page.slug}`);
    for (const page of linkableUseCases) assert.ok(!forwarded.has(`/use-cases/${page.slug}`), page.slug);
    for (const {slug} of useCases) for (const page of getRelatedUseCases(slug)) assert.ok(!forwarded.has(`/use-cases/${page.slug}`), `${slug} links ${page.slug}`);
    for (const {slug} of blogPosts) for (const post of getRelatedBlogPosts(slug)) assert.ok(!forwarded.has(`/blog/${post.slug}`), `${slug} links ${post.slug}`);
    const animals = new Set(blogPosts.flatMap((post) => getMentionedSpeciesSlugs(post)));
    for (const animal of Array.from(animals)) for (const post of getBlogPostsForSpecies(animal)) assert.ok(!forwarded.has(`/blog/${post.slug}`), `${animal} links ${post.slug}`);
});
