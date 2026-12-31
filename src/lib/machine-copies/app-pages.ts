/**
 * The plain-text copies of the pages that say what AnimalDex is: the Ark, how the Ark works, About and Help. The words are
 * the pages' own. Server only, like the readers of the pages' words. (The home page's copy is made in llms.ts.)
 */
import {readArkHeartsRules} from "@/data/ark-hearts-rules";
import {readArkSeeds} from "@/data/ark-seeds";
import {getSupportContent} from "@/data/support-content";
import {getPageWords, word} from "@/loaders/page-words";
import {formatAnimalCount} from "@/lib/animal-count";
import {arkHowText} from "@/lib/ark-how-text";
import {ARK_WEEK_WRITTEN} from "@/lib/ark-week/on";
import {pointsTold} from "@/lib/ark-week/told";
import {arkRulesInCopy, outCopy, rulesCopy, tellsCopy, weekCopy, weekInCopies} from "@/lib/machine-copies/ark-week";
import {pageUrl, quoteLine} from "@/lib/machine-copies/links";
import {day, facts, link, list, markdownDocument, plain, section, sentence} from "@/lib/machine-copies/markdown";
import {ABOUT_PATH, ANIMAL_SIMULATION_PATH, ARK_FOOD_CHAIN_PATH, ARK_HOW_IT_WORKS_PATH, ARK_PAGES_UPDATED, ARK_PATH} from "@/lib/seo/ark-pages";
import {survival36Words} from "@/lib/survival-36-words";
import {readSurvivalPublicFlow} from "@/lib/survival-public-config";
import {getSupportArticlePath, slugifySupportText} from "@/lib/support-articles";

const source = (url: string) => section("Source", `Text: AnimalDex. ${quoteLine(url)}`);

/** "/ark.md". The live numbers are left out: a copy is kept for a day, and they change every hour. */
export async function arkCopy(): Promise<string> {
    const [seo, how] = await Promise.all([getPageWords("en", "ark.seo"), getPageWords("en", "ark.how")]);
    const url = pageUrl(ARK_PATH);
    const week = weekInCopies();
    if (week) return markdownDocument(
        {title: week.metaTitle, url, type: "page"},
        "The Ark",
        plain(week.metaDescription),
        plain(week.aboutBody),
        weekCopy(week),
        section(week.arriveTitle, plain(week.arriveBody)),
        section(week.livesTitle, plain(week.livesBody), plain(word(seo, "lifeNote"))),
        section(week.lastsTitle, plain(week.lastsBody), plain(week.lastsNote)),
        section(week.tellTitle, plain(week.tellBody), tellsCopy(week)),
        outCopy(week),
        rulesCopy(week),
        section("Links", list([
            `${link("The week that is on", url)}: how many are left, the last ten and the winner stand in the page itself, live`,
            `${link("How it works", pageUrl("/how-it-works"))}, also as plain text: ${pageUrl("/how-it-works.md")}`,
            `${link("Every rule of the Ark", pageUrl(ARK_HOW_IT_WORKS_PATH))}, also as plain text: ${pageUrl(`${ARK_HOW_IT_WORKS_PATH}.md`)}`,
            `${link("Which animals last longest", pageUrl("/tier-list/ark-survival"))}, also as plain text: ${pageUrl("/tier-list/ark-survival.md")}`,
            `${link("Who eats whom", pageUrl(ARK_FOOD_CHAIN_PATH))}: the food chains of the animals that are aboard now`,
            link("The animal simulation", pageUrl(ANIMAL_SIMULATION_PATH))
        ])),
        source(url)
    );
    return markdownDocument(
        {title: word(seo, "metaTitle"), url, type: "page"},
        "The Ark",
        plain(word(seo, "metaDescription")),
        plain(word(seo, "aboutBody")),
        section("How it works, in short", list(["capture", "islands", "thrive", "food", "babies", "time", "fair"].map((step) =>
            `**${plain(word(how, step))}:** ${sentence(word(how, `${step}Caption`))}`))),
        section(word(seo, "arriveTitle"), plain(word(seo, "arriveBody"))),
        section(word(seo, "lifeTitle"), ...["lifeBody", "lifeRules", "lifeNote"].map((key) => plain(word(seo, key)))),
        section("Links", list([
            `${link("Every rule of the Ark", pageUrl(ARK_HOW_IT_WORKS_PATH))}, also as plain text: ${pageUrl(`${ARK_HOW_IT_WORKS_PATH}.md`)}`,
            `${link("Who eats whom", pageUrl(ARK_FOOD_CHAIN_PATH))}: the food chains of the animals that are aboard now`,
            `${link("Endangered on the Ark", pageUrl("/ark/endangered"))}: the kinds that could be lost`,
            link("The animal simulation", pageUrl(ANIMAL_SIMULATION_PATH))
        ])),
        source(url)
    );
}

/** "/ark/how-it-works.md": the rules as the server runs them now, like the page (`arkHowText`). */
export async function arkHowCopy(): Promise<string> {
    const week = weekInCopies();
    if (week) {
        const url = pageUrl(ARK_HOW_IT_WORKS_PATH), {title, about, lead, parts} = arkRulesInCopy(week);
        return markdownDocument(
            {title, url, type: "page", updated: ARK_WEEK_WRITTEN}, title, plain(about), plain(lead), ...parts,
            section("Links", list([link("The Ark", pageUrl(ARK_PATH)), link("Who eats whom", pageUrl(ARK_FOOD_CHAIN_PATH)), link("Which animals last longest", pageUrl("/tier-list/ark-survival"))])),
            source(url)
        );
    }
    const [page, seeds, heartsRules, survives] = await Promise.all([
        getPageWords("en", "pages.howItWorks"), readArkSeeds(3600), readArkHeartsRules(3600), readSurvivalPublicFlow()
    ]);
    const url = pageUrl(ARK_HOW_IT_WORKS_PATH);
    const {howTitle, how} = survival36Words("en");
    const sections = arkHowText((key) => word(page, key), {fair: seeds?.available === true, heartsRules, surviving: survives ? {title: howTitle, text: how} : null});
    return markdownDocument(
        {title: word(page, "metaTitle"), url, type: "page", updated: day(ARK_PAGES_UPDATED)},
        word(page, "title"),
        plain(word(page, "metaDescription")),
        plain(word(page, "intro")),
        ...sections.map(({title, paragraphs}) => section(title, ...paragraphs.map(plain))),
        section("Links", list([link("The Ark", pageUrl(ARK_PATH)), link("Who eats whom", pageUrl(ARK_FOOD_CHAIN_PATH))])),
        source(url)
    );
}

export async function aboutCopy(): Promise<string> {
    const about = await getPageWords("en", "pages.about");
    const url = pageUrl(ABOUT_PATH);
    const text = (key: string) => plain(word(about, key).replace("{catalog}", formatAnimalCount("en")));
    return markdownDocument(
        {title: word(about, "metaTitle"), url, type: "page", updated: day(ARK_PAGES_UPDATED)},
        word(about, "metaTitle"),
        text("intro"),
        section(word(about, "facts.title"), facts([
            [text("facts.whatLabel"), text("facts.what")],
            [text("facts.whoLabel"), text("facts.who")],
            [text("facts.contactLabel"), link(word(about, "facts.contactPage"), pageUrl("/contact"))]
        ])),
        ...["research", "pointOfView", "fieldGuides", "privacy"].map((part) => section(word(about, `${part}.title`), text(`${part}.p1`), text(`${part}.p2`))),
        section("Links", list([
            link("The Ark", pageUrl(ARK_PATH)), link("How the Ark works", pageUrl(ARK_HOW_IT_WORKS_PATH)), link("Talk to an animal", pageUrl("/talk"))
        ])),
        source(url)
    );
}

/** "/support.md": every question of the Help Center with its answer. */
export async function supportCopy(): Promise<string> {
    const content = getSupportContent("en", await readSurvivalPublicFlow());
    const url = pageUrl("/support");
    return markdownDocument(
        {title: content.metaTitle, url, type: "help", questions: content.sections.reduce((sum, topic) => sum + topic.items.length, 0)},
        content.metaTitle,
        plain(content.metaDescription),
        section(content.animalsWorkTitle, list(pointsTold("en", weekInCopies()).map((point) => plain(point.text)))),
        ...content.sections.map((topic) => section(topic.title, ...topic.items.map((item) => {
            const more = item.linkHref && item.linkLabel ? ` ${link(item.linkLabel, item.linkHref.startsWith("/") ? pageUrl(item.linkHref) : item.linkHref)}` : "";
            // An item's own slug wins, as on the article's page.
            const article = pageUrl(getSupportArticlePath({categorySlug: topic.id, slug: item.slug ?? slugifySupportText(item.question)}));
            return `**${link(item.question, article)}** ${sentence(item.answer)}${more}`;
        }))),
        section(content.deleteTitle, plain(content.deleteDescription), content.deleteSteps.map((step, index) => `${index + 1}. ${sentence(step)}`).join("\n"), plain(content.deleteNote)),
        section(content.contactTitle, plain(content.contactDescription), "Email: support@animaldex.app"),
        source(url)
    );
}
