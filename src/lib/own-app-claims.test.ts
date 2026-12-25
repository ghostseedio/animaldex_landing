import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {answerPages} from "@/data/answer-pages";
import {blogPosts} from "@/data/blog";
import {ANSWERS_WORDS_EN} from "@/lib/page-answers-words";

/**
 * We make AnimalDex: a text about our own app never calls itself independent or unbiased, and a page that compares it
 * with other apps says whose page it is.
 */
const CLAIM = /\b(independent(ly)?|unbiased|impartial|independen|netral|tidak memihak|tanpa bias)\b/i;
/** Other people the words are true of: a local guide or operator is independent of AnimalDex. */
const ABOUT_OTHERS = /\b(guide|operator)[^.]* is independent of AnimalDex|\bguide or operator you introduce is independent of AnimalDex|are independent of AnimalDex/i;
const OUR_APP = /AnimalDex|\bour (app|guide|comparison)\b|\bbuying guide\b|panduan membeli/i;

type Said = {path: string; text: string};
function texts(value: unknown, path: string, into: Said[] = []): Said[] {
    if (typeof value === "string") into.push({path, text: value});
    else if (value && typeof value === "object") for (const [key, inner] of Object.entries(value)) texts(inner, `${path}.${key}`, into);
    return into;
}
const wrong = (said: Said[], ours: (text: string) => boolean) =>
    said.flatMap(({path, text}) => text.split(/(?<=[.!?])\s+/).filter((line) => CLAIM.test(line) && ours(line) && !ABOUT_OTHERS.test(line)).map((line) => `${path}: ${line}`));

const locale = (name: string) => JSON.parse(readFileSync(`src/data/locales/${name}.json`, "utf8")) as Record<string, Record<string, string>>;
const PAGE = "src/app/[locale]/(composited)/(answers)/best-animal-identification-app/page.tsx";

test("no text about our own app calls it, or our comparison of it, independent or unbiased", () => {
    // The answer pages are about our app from the first word to the last.
    assert.deepEqual(wrong([...texts(answerPages, "answer-pages"), ...texts(ANSWERS_WORDS_EN, "words")], () => true), []);
    for (const name of ["en", "id"]) {
        const {pageAnswers, answerPages: shared, ...rest} = locale(name);
        assert.deepEqual(wrong([...texts(pageAnswers, name), ...texts(shared, name)], () => true), []);
        assert.deepEqual(wrong(texts(rest, name), (line) => OUR_APP.test(line)), []);
    }
    assert.deepEqual(wrong(texts(blogPosts, "blog"), (line) => OUR_APP.test(line)), []);
    // The check sees what it is there for.
    assert.equal(wrong([{path: "x", text: "An independent comparison of AnimalDex and Seek."}], () => true).length, 1);
    assert.equal(wrong([{path: "x", text: "Panduan membeli independen"}], (line) => OUR_APP.test(line)).length, 1);
});

test("the page that compares AnimalDex with other apps says who made it", () => {
    const en = locale("en").pageAnswers;
    const id = locale("id").pageAnswers;
    for (const words of [en, ANSWERS_WORDS_EN]) {
        assert.match(words.bestEyebrow, /^By the makers of AnimalDex · Updated /);
        assert.match(words.bestLead, /^We make AnimalDex, so we have a favourite\./);
        assert.match(words.bestSchemaDescription, /makers of AnimalDex/);
    }
    assert.match(id.bestEyebrow, /^Dari pembuat AnimalDex · Diperbarui /);
    assert.match(id.bestLead, /^Kami yang membuat AnimalDex, /);
    assert.match(id.bestSchemaDescription, /Pembuat AnimalDex/);
    // The other answer pages set AnimalDex beside "typical apps".
    assert.match(readFileSync("src/app/[locale]/(composited)/(answers)/_shared.tsx", "utf8"), /\{t\("ourView"\)\}/);
    assert.match(locale("en").answerPages.ourView, /^We make AnimalDex/);
    assert.match(locale("id").answerPages.ourView, /^Kami yang membuat AnimalDex/);
});

test("the comparison does not rate our own app in its structured data", () => {
    const page = readFileSync(PAGE, "utf8");
    assert.doesNotMatch(page, /"@type": "(Review|AggregateRating|Rating)"|reviewRating|aggregateRating|ratingValue/);
    assert.match(page, /author: \{"@type": "Organization", name: "AnimalDex"\}/);
    assert.doesNotMatch(page, /bestReviewed/);
});
