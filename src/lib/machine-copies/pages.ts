/** The plain-text copies of the two pages that are only words (/how-it-works.md, /advice-fatigue.md). */
import {ADVICE_FATIGUE_PATH, ADVICE_FATIGUE_UPDATED, getAdviceFatigueContent, type AdviceFatigueContent, type ArticleBlock} from "@/data/advice-fatigue";
import {animalsWorkPointBody} from "@/data/animal-perspective";
import {HOW_IT_WORKS_PATH, HOW_IT_WORKS_UPDATED} from "@/data/how-it-works";
import {ANIMAL_TRIALS_HREF, TALK_HREF} from "@/data/public-navigation";
import {flowTold, howTold, pointsTold} from "@/lib/ark-week/told";
import {parseInlineMarkup, plainInlineText} from "@/lib/inline-markup";
import {outCopy, rulesCopy, tellsCopy, weekCopy, weekInCopies} from "@/lib/machine-copies/ark-week";
import {animalLink} from "@/lib/machine-copies/catalogue";
import {pageUrl, quoteLine} from "@/lib/machine-copies/links";
import {blocks, day, escaped, facts, link, list, markdownDocument, plain, section, sentence, table, type Piece} from "@/lib/machine-copies/markdown";

/** The pages' own small markup ("**bold**", "[label](/path)") is Markdown already, but for where a link leads. */
function inline(text: string, page: string): string {
    return parseInlineMarkup(text).map((token) => {
        if (token.type === "bold") return `**${escaped(token.text)}**`;
        if (token.type === "text") return escaped(token.text);
        const target = token.href.startsWith("#") ? `${page}${token.href}` : token.href.startsWith("/") ? pageUrl(token.href) : token.href;
        return link(token.text, target);
    }).join("");
}

/** "1. Capture" carries its own number in the picture of the steps. */
const withoutNumber = (title: string) => title.replace(/^\d+\.\s*/, "");

function theSteps(): Piece {
    const flow = flowTold("en", weekInCopies());
    return blocks(
        flow.steps.map((step, index) => `${index + 1}. **${plain(withoutNumber(step.title))}:** ${sentence(step.body)}`).join("\n"),
        `**${plain(flow.branch.title)}:** ${sentence(flow.branch.body)}`
    );
}

export function howItWorksCopy(): string {
    const week = weekInCopies();
    const content = howTold("en", week);
    const url = pageUrl(HOW_IT_WORKS_PATH);
    const title = plainInlineText(content.title);
    return markdownDocument(
        {title: content.metaTitle, url, type: "page", updated: day(HOW_IT_WORKS_UPDATED)},
        title,
        plain(content.metaDescription),
        plain(content.intro),
        content.steps.map((step, index) => `${index + 1}. **${plain(step.title)}:** ${sentence(step.body)}`).join("\n"),
        week && weekCopy(week),
        section(content.pointsTitle,
            plain(content.pointsDescription),
            list(pointsTold("en", week).map((point) => `**${plain(point.title)}:** ${sentence(animalsWorkPointBody(point))}`))),
        section(content.loopTitle, plain(content.loopDescription), theSteps()),
        ...content.details.map((detail) => section(detail.title,
            ...detail.paragraphs.map(plain),
            detail.id === "ark" && (week ? tellsCopy(week) : list(content.arkModes.map((mode) => `**${plain(mode.title)}:** ${sentence(mode.body)}`))))),
        week && outCopy(week),
        week && rulesCopy(week),
        section(content.safetyTitle, plain(content.safetyBody)),
        section(content.collectionTitle, plain(content.collectionBody)),
        section(content.ctaTitle, plain(content.ctaBody)),
        section("Links", list([
            link("Talk to an animal", pageUrl(TALK_HREF)),
            link("Animal Trials", pageUrl(ANIMAL_TRIALS_HREF)),
            link("The Ark", pageUrl("/ark")),
            link("Why it matters: advice fatigue", pageUrl(ADVICE_FATIGUE_PATH))
        ])),
        section("Source", `Text: AnimalDex. ${quoteLine(url)}`)
    );
}

export function adviceFatigueCopy(): string {
    const content = getAdviceFatigueContent("en");
    const url = pageUrl(ADVICE_FATIGUE_PATH);
    return markdownDocument(
        {title: content.title, url, type: "article", updated: day(ADVICE_FATIGUE_UPDATED)},
        content.title,
        plain(content.dek),
        ...content.lead.map((text) => inline(text, url)),
        ...content.sections.map((part) => section(part.title, ...part.blocks.map((block) => blockCopy(block, content, url)))),
        section(content.faqTitle, ...content.faq.map((item) => `**${inline(item.question, url)}** ${inline(item.answer, url)}`)),
        section(content.referencesTitle, list(content.references.map((reference) =>
            [inline(reference.citation, url), reference.note && inline(reference.note, url), ...reference.links.map((item) => link(item.label, item.href))].filter(Boolean).join(" ")))),
        section("Source of this text", `Text: AnimalDex. ${quoteLine(url)}`)
    );
}

function blockCopy(block: ArticleBlock, content: AdviceFatigueContent, url: string): Piece {
    switch (block.kind) {
        case "p": return inline(block.text, url);
        case "h3": return `### ${plain(block.text)}`;
        case "ul": return list(block.items.map((item) => inline(item, url)));
        case "ol": return block.items.map((item, index) => `${index + 1}. ${inline(item, url)}`).join("\n");
        case "stats": return `${facts(block.items.map((item) => [plain(item.value), sentence(item.label)]))}\n\nSource: ${sentence(block.source)}`;
        case "panel": return block.panel === "flow" ? theSteps() : table([content.paradox.aspectLabel, ...content.paradox.headers.slice(1)].map(plain), content.paradox.rows.map((row) => row.map(plain)));
        case "example": return exampleCopy(content);
    }
}

/** One question, two animals: written by us as an illustration, and the page says so in the caption. */
function exampleCopy({example}: AdviceFatigueContent): Piece {
    return blocks(
        `**${plain(example.label)}:** ${plain(example.question)}`,
        ...example.animals.map((animal) => blocks(
            `**${animalLink(animal.slug, animal.name)}** (${plain(animal.power)}):`,
            ...animal.bubbles.map((bubble) => `> ${plain(bubble)}`),
            `${plain(example.stepLabel)}: ${sentence(animal.step)}`
        )),
        plain(example.caption)
    );
}
