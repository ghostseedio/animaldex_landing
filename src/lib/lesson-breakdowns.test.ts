import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import React, {createElement, type ReactElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {AppRouterContext} from "next/dist/shared/lib/app-router-context.shared-runtime";
import {beliefTable, featureTable, getArticleBreakdown, getLessonBreakdown, lessonBreakdowns, OWN_READING_SENTENCE} from "@/data/lesson-breakdowns";
import type {BlogPost} from "@/data/blog/types";
import {articleCopy} from "@/lib/machine-copies/articles";
import {lessonCopy} from "@/lib/machine-copies/lessons";
import {isPublishedLessonSlug} from "@/lib/published-seo-slugs";
import {sourceProblems, tableProblems} from "@/lib/sourced-content";

(globalThis as {React?: typeof React}).React = React;
const serverOnly = require.resolve("server-only");
require.cache[serverOnly] = {id: serverOnly, filename: serverOnly, loaded: true, exports: {}} as unknown as NodeModule;

const router = {back() {}, forward() {}, refresh() {}, push() {}, replace() {}, prefetch() {}};
const html = (element: ReactElement) => renderToStaticMarkup(createElement(AppRouterContext.Provider, {value: router}, element));
/** A text as React writes it into the page. */
const inPage = (text: string) => text.replace(/&/g, "&amp;").replace(/'/g, "&#x27;").replace(/"/g, "&quot;");
/** A text as the plain-text copy writes it, without its escaping. */
const unescaped = (text: string) => text.replace(/\\(?=[^\n])/g, "");

test("every breakdown belongs to a published lesson, once", () => {
    assert.deepEqual(lessonBreakdowns.map((data) => data.slug).filter((slug) => !isPublishedLessonSlug(slug)), []);
    assert.equal(new Set(lessonBreakdowns.map((data) => data.slug)).size, lessonBreakdowns.length);
});

test("eight to fourteen features, each with what it does, what it suggests and a source", () => {
    for (const data of lessonBreakdowns) {
        assert.ok(data.features.length >= 8 && data.features.length <= 14, `${data.slug}: ${data.features.length} features`);
        assert.deepEqual(tableProblems(featureTable(data)), []);
        for (const row of data.features) assert.ok(row.sources.length > 0, `${data.slug}: ${row.feature}`);
    }
});

test("every belief has a people, a place, a period and a source", () => {
    for (const data of lessonBreakdowns) {
        assert.ok(data.beliefs.length >= 4, data.slug);
        assert.deepEqual(tableProblems(beliefTable(data)), []);
        for (const row of data.beliefs) {
            for (const part of [row.people, row.place, row.period, row.belief]) assert.ok(part.trim(), `${data.slug}: ${row.people}`);
            assert.ok(row.sources.length > 0, `${data.slug}: ${row.people}`);
        }
        assert.ok(data.agreement.length > 0, data.slug);
        assert.deepEqual(sourceProblems(data.slug, data.agreement.flatMap((part) => part.sources ?? [])), []);
    }
});

test("one thing in a word or two, a question to ask, and no note to ourselves", () => {
    for (const data of lessonBreakdowns) {
        assert.ok(data.oneThing.split(" ").length <= 2, data.slug);
        assert.ok(data.about.includes(data.oneThing), `${data.slug}: the two sentences name the one thing`);
        assert.ok(data.life.question.endsWith("?"), data.slug);
        assert.match(data.updatedAt, /^\d{4}-\d{2}-\d{2}$/);
        const text = JSON.stringify({...data, features: undefined, beliefs: undefined});
        assert.doesNotMatch(text, /\b(TODO|TBD|FIXME|SEO|undefined)\b|\bPower\b/, data.slug);
    }
});

test("the lesson page shows the story and says the lesson is our own reading", () => {
    const LessonBreakdownSections = require("@/app/[locale]/(composited)/(answers)/animal-powers/[slug]/_components/lesson-breakdown").default;

    for (const data of lessonBreakdowns) {
        const page = html(createElement(LessonBreakdownSections, {slug: data.slug}));
        assert.ok(page.includes(inPage(OWN_READING_SENTENCE)), data.slug);
        for (const row of data.features) assert.ok(page.includes(inPage(row.does)), `${data.slug}: ${row.feature}`);

        if (data.article) {
            // Two pages with the same table would compete: the lesson page only sums it up and links to the article.
            assert.ok(page.includes(`href="/blog/${data.article.slug}#what-people-have-believed"`), data.slug);
            for (const row of data.beliefs) assert.ok(!page.includes(inPage(row.belief)), `${data.slug} repeats: ${row.people}`);
        } else {
            for (const row of data.beliefs) assert.ok(page.includes(inPage(row.belief)), `${data.slug}: ${row.people}`);
        }
    }

    assert.equal(html(createElement(LessonBreakdownSections, {slug: "lion-without-a-story"})), "");
    const route = readFileSync("src/app/[locale]/(composited)/(answers)/animal-powers/[slug]/page.tsx", "utf8");
    assert.match(route, /params\.locale === "en" \? <LessonBreakdownSections slug=\{lesson\.slug\} \/>/);
});

test("the article shows the table of beliefs, in English only", () => {
    const ArticleBeliefs = require("@/app/[locale]/(composited)/blog/_components/article-beliefs").default;

    for (const data of lessonBreakdowns.filter((entry) => entry.article)) {
        const slug = data.article!.slug;
        assert.equal(getArticleBreakdown(slug), data);
        const page = html(createElement(ArticleBeliefs, {slug, locale: "en"}));
        for (const row of data.beliefs) assert.ok(page.includes(inPage(row.belief)), `${slug}: ${row.people}`);
        assert.ok(page.includes(`href="/animal-powers/${data.slug}"`), slug);
        assert.equal(html(createElement(ArticleBeliefs, {slug, locale: "id"})), "");
    }

    assert.equal(html(createElement(ArticleBeliefs, {slug: "axolotl-symbolism", locale: "en"})), "");
    assert.match(readFileSync("src/app/[locale]/(composited)/blog/[slug]/page.tsx", "utf8"), /<ArticleBeliefs slug=\{post\.slug\} locale=\{locale\} \/>/);
});

test("the text copies say the same", async () => {
    for (const data of lessonBreakdowns) {
        assert.equal(getLessonBreakdown(data.slug), data);
        const copy = unescaped((await lessonCopy(data.slug)) ?? "");
        assert.ok(copy.includes(OWN_READING_SENTENCE), data.slug);
        for (const row of data.features) assert.ok(copy.includes(row.does), `${data.slug}: ${row.feature}`);

        const beliefs = data.article
            ? unescaped(articleCopy({slug: data.article.slug, title: "t", description: "d", publishedAt: "2026-12-01", sections: []} as unknown as BlogPost))
            : copy;
        for (const row of data.beliefs) assert.ok(beliefs.includes(row.belief), `${data.slug}: ${row.people}`);
        if (data.article) assert.ok(copy.includes(`/blog/${data.article.slug}`), data.slug);
    }
});
