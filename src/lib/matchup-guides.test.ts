import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {join} from "node:path";
import test from "node:test";
import type {BlogPost} from "@/data/blog/types";
import {getChallenge} from "@/data/challenges";
import {articleUnderGuide, getArticleMatchupGuide, MATCHUP_GUIDES} from "@/data/matchup-guides";
import {articleCopy} from "@/lib/machine-copies/articles";
import {comparisonCopy} from "@/lib/machine-copies/comparisons";
import {answerProblems, photoProblems, tableProblems} from "@/lib/sourced-content";

const isThere = (src: string) => existsSync(join(process.cwd(), "public", src));
const sentences = (text: string) => text.split(/(?<=[.?!])\s+/).length;

for (const guide of MATCHUP_GUIDES) {
    test(`matchup guide ${guide.slug}: two sentences, two photos, a sourced table and whether they meet`, () => {
        for (const part of guide.answer) assert.equal(sentences(part), 1, part);
        assert.equal(guide.photos.length, 2);
        for (const photo of [...guide.photos, ...(guide.closeUps?.photos ?? [])]) assert.deepEqual(photoProblems(photo, isThere), []);
        for (const photo of guide.photos) assert.ok((photo.marks?.length ?? 0) > 0, `${photo.src} has no marks`);
        assert.deepEqual(tableProblems(guide.table), []);
        // Every number has its own source beside it, not only one for the row.
        for (const row of guide.table.rows) {
            for (const cell of row.cells.slice(1)) assert.ok(typeof cell !== "string" && cell.sources?.length, `${guide.slug}: ${String(row.cells[0])}`);
        }
        assert.ok(guide.meeting.length > 0 && /meet/i.test(guide.meetingTitle));
        assert.ok(guide.fight.length > 0 && guide.changes.length > 0);
        for (const item of [...guide.meeting, ...guide.fight, ...guide.changes]) assert.deepEqual(answerProblems(item), []);
    });

    test(`matchup guide ${guide.slug}: the page's entry and its text copy say the same`, () => {
        const entry = getChallenge(guide.slug)!;
        const answer = guide.answer.join(" ");
        assert.equal(entry.quickVerdict, answer);
        assert.equal(entry.description, answer);
        assert.equal(entry.updatedAt, "2026-12-29");
        assert.ok(entry.seoDescription && entry.seoDescription.length <= 165, "a search description of its own");

        const copy = comparisonCopy(guide.slug)!;
        for (const part of [answer.slice(0, 40), guide.photosTitle, guide.table.title, guide.meetingTitle, guide.fightTitle, guide.changesTitle]) {
            assert.ok(copy.includes(part), part);
        }
        for (const item of [...guide.meeting, ...guide.fight, ...guide.changes]) assert.ok(copy.includes(item.question), item.question);
        assert.ok(!copy.includes("## Trait by trait"), "the older blocks stay off a rebuilt page");
    });
}

test("the tiger and cheetah article shows the matchup's guide, on the page and in its text copy", () => {
    const guide = getArticleMatchupGuide("tiger-vs-cheetah");
    assert.ok(guide);
    assert.equal(guide.slug, "tiger-vs-cheetah-speed");
    // The article's text is in the database; a stand-in with no sections is enough here.
    const post = {slug: "tiger-vs-cheetah", title: "Tiger vs Cheetah", description: "", publishedAt: "2026-10-07", sections: []} as unknown as BlogPost;
    const copy = articleCopy(post);
    assert.ok(copy.includes(guide.photosTitle));
    assert.ok(copy.includes(guide.answer[0]));

    // What the article says differently from the guide's measured figures stays off the page; the rest is untouched.
    const part = (title: string) => ({title, paragraphs: [`About ${title}`]});
    const titles = ["Quick Answer: Tiger or Cheetah?", "Tiger vs Cheetah Compared", "Built for Power vs Built for Speed", "Who Would Win in a Fight?", "Explore More Big-Cat Matchups"];
    const saved = {...post, description: "The cheetah is nearly twice as fast.", faq: [{question: "Is a tiger faster than a cheetah?", answer: "Tigers are usually estimated at 50–65 km/h."}], sections: titles.map(part), tableOfContents: titles} as unknown as BlogPost;
    const shown = articleUnderGuide(saved);
    assert.deepEqual(shown.sections.map((section) => section.title), ["Built for Power vs Built for Speed", "Explore More Big-Cat Matchups"]);
    assert.deepEqual(shown.tableOfContents, shown.sections.map((section) => section.title), "its list of contents leads to no part that is left out");
    assert.doesNotMatch(articleCopy(saved), /nearly twice|50–65|112 km/);
    assert.ok(shown.description.length <= 155 && shown.faq?.length === 3);
    const other = {...saved, slug: "wolf-symbolism"};
    assert.equal(articleUnderGuide(other), other);
});
