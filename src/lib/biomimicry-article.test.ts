import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {join} from "node:path";
import test from "node:test";
import sharp from "sharp";
import {BIOMIMICRY_EXAMPLES, biomimicryTable, MISTOLD_STORIES, moreIdeasTable} from "@/data/blog/biomimicry-examples";
import {biomimicryInAnimalsPost as post} from "@/data/blog/biomimicry-in-animals";
import {articleCopy} from "@/lib/machine-copies/articles";
import {isPublishedAnimalSlug} from "@/lib/published-seo-slugs";
import {answerProblems, photoProblems, tableProblems, type CreditedPhoto} from "@/lib/sourced-content";

const file = (src: string) => join(process.cwd(), "public", src);
const isThere = (src: string) => existsSync(file(src));

test("every invention has its source in the table, beside its example and in the text copy", () => {
    const examples = post.sections.filter((section) => section.title.startsWith("Examples ")).flatMap((section) => section.subsections ?? []);
    const copy = articleCopy(post);

    assert.deepEqual([...tableProblems(biomimicryTable), ...tableProblems(moreIdeasTable), ...MISTOLD_STORIES.flatMap(answerProblems)], []);
    assert.equal(biomimicryTable.rows.length, 35);
    assert.equal(moreIdeasTable.rows.length, 12);
    assert.deepEqual(examples.map((item) => item.sources), biomimicryTable.rows.map((row) => row.sources));
    examples.forEach((item, index) => assert.ok(item.title.startsWith(`${index + 1}. ${BIOMIMICRY_EXAMPLES[index].animal}: `), item.title));

    for (const {url} of [...biomimicryTable.rows, ...moreIdeasTable.rows, ...MISTOLD_STORIES].flatMap(({sources = []}) => sources)) {
        assert.ok(copy.includes(`](${url})`), url);
    }
});

test("the sentence over the table counts it rightly", () => {
    const planned = BIOMIMICRY_EXAMPLES.filter((item) => item.stage.startsWith("Planned"));
    const onlyTried = BIOMIMICRY_EXAMPLES.filter((item) => /^(Built|Tested)/.test(item.stage));
    const used = BIOMIMICRY_EXAMPLES.filter((item) => item.used);

    assert.equal(planned.length, 1);
    assert.equal(used.length + onlyTried.length + planned.length, BIOMIMICRY_EXAMPLES.length);
    assert.ok(post.sections[1].paragraphs[0].includes(`${used.length} of the ${BIOMIMICRY_EXAMPLES.length} `));
});

test("each animal in a table has a page", () => {
    for (const {speciesSlug} of [...biomimicryTable.rows, ...moreIdeasTable.rows]) {
        assert.ok(!speciesSlug || isPublishedAnimalSlug(speciesSlug), speciesSlug);
    }
});

test("each photo is there at its real size, with its maker and its licence", async () => {
    const photos = post.sections.flatMap((section) => [section, ...section.subsections ?? []]).flatMap(({media}) => (media?.type === "image" ? [media.image] : []));

    assert.equal(photos.length, 6);
    for (const photo of photos) {
        assert.deepEqual(photoProblems({...photo, ...photo.credit} as CreditedPhoto, isThere), []);
        const {width, height} = await sharp(file(photo.src)).metadata();
        assert.deepEqual([photo.width, photo.height], [width, height], photo.src);
    }
});

test("the contents name parts the article has", () => {
    const titles = post.sections.map((section) => section.title);
    assert.deepEqual((post.tableOfContents ?? []).filter((title) => !titles.includes(title)), []);
});
