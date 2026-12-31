/**
 * The plain-text copy of a blog article (/blog/<slug>.md). A pure function of the post: blog.ts reads the post, from the
 * repository or the admin's database. Charts, quizzes and hand-made HTML are said in words. Pictures and videos are on the
 * page only, and the copy says so where a section has nothing else.
 */
import {articleUnderGuide, getArticleMatchupGuide} from "@/data/matchup-guides";
import {matchupGuideInText} from "@/lib/machine-copies/comparisons";
import type {BlogLink, BlogPost, BlogSection, BlogSectionCard} from "@/data/blog/types";
import {getArticleBreakdown} from "@/data/lesson-breakdowns";
import type {ArticleLesson} from "@/data/symbolism-articles";
import {articleBeliefsInText} from "@/lib/machine-copies/breakdowns";
import type {ArticleBlock} from "@/lib/article-blocks";
import {htmlPartInWords, type PartWords} from "@/lib/html-part-words";
import {pageUrl, quoteLine} from "@/lib/machine-copies/links";
import {shortAnswers, sourcedRows, sourcesInText, videoInText} from "@/lib/machine-copies/sourced";
import {blocks, day, distinct, link, list, markdownDocument, plain, section, sentence, table, type Piece} from "@/lib/machine-copies/markdown";
import {originalAddress} from "@/lib/same-animal-pages";

/** `lesson`: for an article about an animal's symbolism, what it says of the animal's lesson page. */
export function articleCopy(saved: BlogPost, lesson: ArticleLesson | null = null): string {
    const post = articleUnderGuide(saved);
    const url = pageUrl(`/blog/${post.slug}`);
    const guide = getArticleMatchupGuide(post.slug);
    const breakdown = getArticleBreakdown(post.slug);
    return markdownDocument(
        {title: post.title, url, type: "article", published: day(post.publishedAt), updated: day(post.updatedAt)},
        post.title,
        plain(post.description),
        ...(guide ? [guide.answer.join(" "), ...matchupGuideInText(guide)] : []),
        lesson && section("Its lesson", `${link(lesson.title, pageUrl(`/animal-powers/${lesson.slug}`))}: ${sentence(lesson.text)}`),
        ...(breakdown ? articleBeliefsInText(breakdown) : []),
        ...post.sections.map((part) => sectionCopy(part, url)),
        section("Questions and answers", ...(post.faq ?? []).map((item) => `**${plain(item.question)}** ${sentence(item.answer)}`)),
        section("Related guides", list(guidesNamedIn(post))),
        section("Sources", list((post.sources ?? []).filter((source) => mayLinkTo(source.href)).map((source) => link(source.label, source.href)))),
        section("Source of this text", `Text: AnimalDex. ${quoteLine(url)}`)
    );
}

function sectionCopy(part: BlogSection, url: string): Piece {
    const drawn = part.html ? htmlPartInWords(part.title, part.html) : null;
    const written: Piece[] = [
        ...(drawn?.words ?? []).map(wordsCopy),
        ...part.paragraphs.map(plain),
        part.pullQuote && `> ${plain(part.pullQuote)}`,
        list((part.cards ?? []).map(cardCopy)),
        part.table && table(part.table.columns.map(plain), part.table.rows.map((row) => row.cells.map(plain))),
        ...(part.blocks ?? []).map(blockCopy),
        ...(part.subsections ?? []).flatMap((sub) => [
            `### ${plain(sub.title)}`,
            ...sub.paragraphs.map(plain),
            sub.pullQuote && `> ${plain(sub.pullQuote)}`,
            sub.sources?.length ? `Source: ${sourcesInText(sub.sources)}` : null
        ])
    ];
    const onThePageOnly = Boolean(part.html || part.media || part.codeBlocks?.length);
    return section(drawn?.title || part.title, ...written, written.every((piece) => !piece) && onThePageOnly && `This part is a picture, a video or a drawing: ${url}`);
}

function wordsCopy(words: PartWords): Piece {
    if (words.kind === "heading") return `### ${plain(words.text)}`;
    if (words.kind === "text") return plain(words.text);
    if (words.kind === "list") return list(words.items.map(sentence));
    return words.columns.length > 0
        ? table(words.columns.map(plain), words.rows.map((row) => row.map(plain)))
        : list(words.rows.map((row) => sentence(row.join(", "))));
}

function blockCopy(block: ArticleBlock): Piece {
    if (block.kind === "table") return blocks(block.table.intro && sentence(block.table.intro), sourcedRows(block.table), block.table.note && sentence(block.table.note));
    // (Its heading is the section's own.)
    if (block.kind === "answers") return shortAnswers("Short answers", block.items);
    // The copy carries no pictures, so it names what the page shows; each photo's maker and licence stand beside it there.
    if (block.kind === "photos") return sentence(`The page shows photos of: ${block.photos.map((item) => plain(item.name)).join("; ")}`);
    if (block.kind === "videos") return blocks(...block.videos.map(videoInText));
    // The map says nothing the table of places does not.
    return null;
}

function cardCopy(card: BlogSectionCard): string {
    return `**${plain(card.label)}:** ${sentence(card.body)}`;
}

/** Where a link inside an article leads: a full address, one of our pages, or an animal or comparison by its slug. */
function linkTarget({href, kind, slug}: BlogLink): string {
    const address = originalAddress(href || `/${kind === "challenge" ? "comparisons" : "animals"}/${slug}`);
    return address.startsWith("/") ? pageUrl(address) : address;
}

/** Every guide the article links to, once. */
function guidesNamedIn(post: BlogPost): string[] {
    const links = post.sections.flatMap((part) => [...part.inlineLinks ?? [], ...(part.cards ?? []).flatMap((card) => card.links ?? [])]);
    const inDrawnParts = post.sections.flatMap((part) => part.html ? htmlPartInWords(part.title, part.html).links.map((item) => ({...item, slug: ""})) : []);
    const named = [...links, ...inDrawnParts].map((item) => ({label: item.text, target: linkTarget(item)}))
        .filter(({target}) => target.startsWith(pageUrl("/")) && mayLinkTo(target));
    return distinct(named.map(({target}) => target)).map((target) => link(named.find((item) => item.target === target)?.label ?? target, target));
}

/** Never to a person's profile or photo post, nor to a file in our storage. */
function mayLinkTo(address: string): boolean {
    return /^https?:\/\//.test(address) && !/\/(?:u|p)\/|\/storage\/|supabase\.co/.test(address);
}
