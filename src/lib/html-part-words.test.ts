import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {renderEmbed, type EmbedSpec} from "@/lib/blog-generator/embeds";
import {htmlPartInWords} from "@/lib/html-part-words";
import {articleCopy} from "@/lib/machine-copies/articles";
import type {BlogSection} from "@/data/blog/types";

const HAND_MADE = `<style>.a{color:red}</style><!-- a remark -->
<section><p class="kicker">Speed table</p><h2>The Fastest</h2><p>Speeds are <strong>typical</strong> figures&nbsp;&mdash; not records &#40;yet&#41;.</p>
<table><thead><tr><th>#</th><th>Animal</th></tr></thead><tbody><tr><td>1</td><td>Peregrine <em>falcon</em></td></tr><tr><td>2</td><td>Cheetah</td></tr></tbody></table>
<h3>On land</h3><ul><li><div><span>Land</span><h4>Cheetah</h4><p>Runs for seconds.</p></div></li><li>Pronghorn</li></ul>
<div><a href="/animals/cheetah"><span>Cheetah</span><span>Sprinter</span></a><a href="/animals/pronghorn">Pronghorn</a></div>
<svg><text>drawing</text></svg><script>const secret = "code";</script></section>`;

const post = (section: Partial<BlogSection>) => articleCopy({
    slug: "a-post", title: "A post", description: "d", publishedAt: "2026-12-01", updatedAt: "2026-12-01", featuredImage: {src: "/a.webp", alt: ""},
    sections: [{title: "The fastest", paragraphs: [], ...section}]
} as unknown as Parameters<typeof articleCopy>[0]);

test("a hand-made part is said in words: headings, text, tables and lists, without styles, scripts or drawings", () => {
    const part = htmlPartInWords("The fastest", HAND_MADE);

    assert.deepEqual(part.words, [
        {kind: "text", text: "Speeds are typical figures — not records (yet)."},
        {kind: "table", columns: ["#", "Animal"], rows: [["1", "Peregrine falcon"], ["2", "Cheetah"]]},
        {kind: "heading", text: "On land"},
        {kind: "list", items: ["Land. Cheetah. Runs for seconds.", "Pronghorn"]},
        {kind: "text", text: "Cheetah Sprinter"},
        {kind: "text", text: "Pronghorn"}
    ]);
    assert.deepEqual(part.links.map((link) => link.href), ["/animals/cheetah", "/animals/pronghorn"]);
});

test("a chart, a quiz and cards are said with their data and their own title", () => {
    const specs: [EmbedSpec, RegExp][] = [
        [{kind: "bar", title: "Bites", unit: "N", bars: [{label: "Alligator", value: 9452, note: "measured"}, {label: "Lion", value: 1768}, {label: "Wolf", value: 593}], caption: "Adults."}, /- Alligator: 9,452 N \(measured\)\.\n- Lion: 1,768 N\.[\s\S]*Adults\./],
        [{kind: "duel", title: "Who wins", left: "Lion", right: "Tiger", metrics: [{label: "Weight", left: 8, right: 9, leftLabel: "190 kg", rightLabel: "220 kg"}, {label: "Speed", left: 7, right: 6}, {label: "Bite", left: 5, right: 5}], caption: ""}, /\| Compared \| Lion \| Tiger \|\n\| --- \| --- \| --- \|\n\| Weight \| 190 kg \| 220 kg \|\n\| Speed \| 7 \| 6 \|/],
        [{kind: "timeline", title: "The story", events: [{when: "1911", title: "The reel test", body: "A line ran out."}, {when: "2015", title: "Measured", body: "36 km/h."}, {when: "2016", title: "The limit", body: "54 km/h."}], caption: ""}, /- 1911: The reel test\. A line ran out\./],
        [{kind: "quiz", title: "Know it?", questions: [{question: "Which bird dives fastest?", options: ["Swift", "Peregrine falcon"], answer: 1, explanation: "It folds its wings."}]}, /- Which bird dives fastest\? Peregrine falcon\. It folds its wings\./],
        [{kind: "flipcards", title: "Myth or proof?", cards: [{front: "Parrots just mimic", back: "Alex named 50 objects."}]}, /- Parrots just mimic: Alex named 50 objects\./]
    ];

    for (const [spec, words] of specs) {
        const copy = post({title: `${spec.kind}: ${spec.title}`, html: renderEmbed(spec)});
        assert.match(copy, words, spec.kind);
        assert.ok(copy.includes(`## ${spec.title}\n`), spec.kind);
        assert.doesNotMatch(copy, /This part is a picture|<style|querySelector|adx/, spec.kind);
    }
});

test("only a part without words is called a picture, and its links are among the related guides", () => {
    assert.match(post({html: "<svg><path d='M0 0'/></svg>"}), /This part is a picture, a video or a drawing/);
    const copy = post({html: HAND_MADE});
    assert.doesNotMatch(copy, /This part is a picture/);
    assert.match(copy, /## Related guides[\s\S]*\/animals\/pronghorn\)/);
});

test("the page carries the same words for readers that run no scripts, and only for them", () => {
    const blog = "src/app/[locale]/(composited)/blog";
    assert.match(readFileSync(`${blog}/[slug]/page.tsx`, "utf8"), /<RenderedCodeFrame [^\n]+section\.html[^\n]+\n\s*<HtmlPartWords title=\{section\.title\} html=\{section\.html\} \/>/);
    assert.match(readFileSync(`${blog}/_components/html-part-words.tsx`, "utf8"), /return \(\s*<noscript>[\s\S]+<\/noscript>\s*\);/);
});
