import assert from "node:assert/strict";
import {existsSync, readFileSync} from "node:fs";
import test from "node:test";

import {
    BRAZIL_DEATHS,
    dangerousAnimalsInPortuguese,
    dangerousPtAnswers,
    dangerousPtBlocks,
    dangerousPtCopy,
    DANGEROUS_PT_LIST,
    yearlyAverage
} from "@/data/dangerous-animals-pt";
import {humanDeathsTable} from "@/data/list-extras/human-deaths";
import {getExpandedRankingEntries, getRankingPage} from "@/data/rankings";
import {dangerShare} from "@/data/sourced-rankings";
import {resolveClosedSeoNamespacePath} from "@/lib/closed-seo-namespaces";
import {matchCollapsedIdDetailPath} from "@/lib/english-detail-routes";
import {CAMPAIGN_MAX, LIST_CAMPAIGNS, pageCampaign} from "@/lib/list-campaigns";
import {matchDefaultLocalePrefixedPath, splitLocalePath} from "@/lib/request-routing";
import {answerProblems, cellText, tableProblems, type SourcedTable} from "@/lib/sourced-content";
import {listLanguageAlternates, translatedListPages, translatedListPath, TRANSLATED_LISTS} from "@/lib/translated-lists";

const PATH = "/pt/tier-list/animais-mais-perigosos-do-mundo";
const english = getExpandedRankingEntries(getRankingPage(DANGEROUS_PT_LIST)!);
const portuguese = dangerousAnimalsInPortuguese();
const tables = dangerousPtBlocks().flatMap((block): SourcedTable[] => (block.kind === "table" ? [block.table] : []));
const answers = dangerousPtBlocks().flatMap((block) => (block.kind === "answers" ? block.items : []));

test("the Portuguese page ranks the same hundred animals in the same order, with the same counts and sources", () => {
    assert.equal(portuguese.length, 100);
    assert.deepEqual(portuguese.map((animal) => animal.speciesSlug), english.map((entry) => entry.speciesSlug));
    assert.equal(new Set(portuguese.map((animal) => animal.name)).size, 100);

    english.forEach((entry, index) => {
        const count = entry.sourced;
        assert.ok(count && "deaths" in count, entry.speciesSlug);
        const row = portuguese[index];
        const digits = (value: number) => value.toLocaleString("pt-BR");
        assert.ok(row.reason.includes(count.deaths === 0 ? "Nenhuma morte em" : `${digits(count.deaths)} morte`), row.reason);
        assert.ok(row.reason.includes(`em ${digits(count.cases)} `), row.reason);
        const printed = Number(row.metric.split("%")[0].replace(",", "."));
        assert.ok(Math.abs(printed - dangerShare(count)) <= 0.5, `${row.metric} for ${count.deaths} of ${count.cases}`);
        assert.deepEqual(row.sources.map((source) => source.url), [count.dangerSource, count.casesSource].flatMap((source) => (source ? [source.url] : [])));
    });
});

test("the table of deaths a year has every row of the English one, with its sources", () => {
    const table = tables.find((item) => item.id === "mortes-por-ano")!;
    const addresses = (rows: SourcedTable["rows"]) => rows.map((row) => row.sources?.map((source) => source.url));
    assert.deepEqual(addresses(table.rows), addresses(humanDeathsTable.rows));
    // The same figures, whichever way the language writes them: "760,000" and "760.000".
    const figures = (cells: readonly unknown[]) => cells.map((cell) => cellText(cell as string)).join(" ").replace(/(\d)[.,](?=\d{3})/g, "$1").match(/\d+/g)?.sort().join(" ");
    table.rows.forEach((row, index) => assert.equal(figures(row.cells), figures(humanDeathsTable.rows[index].cells), cellText(row.cells[0])));
});

test("the averages for Brazil are worked out from the ministry's totals", () => {
    assert.deepEqual(BRAZIL_DEATHS.map(yearlyAverage), [6200, 840, 690, 420, 118, 108, 39, 13]);
    assert.deepEqual([...BRAZIL_DEATHS].sort((left, right) => yearlyAverage(right) - yearlyAverage(left)), BRAZIL_DEATHS);
    for (const row of BRAZIL_DEATHS) for (const source of row.sources) assert.equal(new URL(source.url).hostname, "www.gov.br", row.animal);
});

test("every table row proves itself and nothing is left in English", () => {
    assert.deepEqual(tables.flatMap(tableProblems), []);
    assert.deepEqual(answers.flatMap(answerProblems), []);
    const words = [...tables.flatMap((table) => [table.title, table.intro ?? "", table.note ?? "", ...table.columns, ...table.rows.flatMap((row) => row.cells.map(cellText))]),
        ...answers.flatMap((item) => [item.question, item.answer]), ...Object.values(dangerousPtCopy).flatMap((value) => typeof value === "string" && value !== dangerousPtCopy.english ? [value] : [])];
    for (const text of words) assert.doesNotMatch(text, /\b(the|of|and|with|deaths?|attacks?|bites?|stings?|from|about|only|undefined)\b/i, text);
});

test("the page has one address, and both languages name each other", () => {
    assert.equal(TRANSLATED_LISTS["most-dangerous-animals"].pt, PATH);
    assert.deepEqual(translatedListPages().map((page) => page.path), [PATH]);
    assert.equal(translatedListPath("most-dangerous-animals", "pt"), PATH);
    assert.equal(translatedListPath("fastest-animals", "pt"), null);
    assert.deepEqual(listLanguageAlternates("most-dangerous-animals"), {en: "/tier-list/most-dangerous-animals", pt: PATH, "x-default": "/tier-list/most-dangerous-animals"});
    assert.equal(listLanguageAlternates("fastest-animals"), null);
    assert.equal(matchDefaultLocalePrefixedPath(PATH), null);
    assert.equal(matchCollapsedIdDetailPath(PATH), null);
    assert.equal(resolveClosedSeoNamespacePath(PATH), null);
    assert.deepEqual(splitLocalePath(PATH), {locale: "en", appPath: PATH});

    const page = `src/app/[locale]/(composited)${PATH}/page.tsx`;
    assert.ok(existsSync(page), page);
    const source = readFileSync(page, "utf8");
    assert.match(source, /canonical: PATH, languages: listLanguageAlternates\(DANGEROUS_PT_LIST\)/);
    assert.match(source, /<article lang=\{copy\.htmlLang\}/);
    assert.match(readFileSync("src/app/[locale]/(composited)/rankings/[slug]/page.tsx", "utf8"), /listLanguageAlternates\(ranking\.slug\)/);
    assert.match(readFileSync("src/lib/build-sitemap.ts", "utf8"), /translatedListPages\(\)\.map/);
});

test("the search result shows the whole title and description", () => {
    assert.ok(dangerousPtCopy.metaTitle.length <= 60, String(dangerousPtCopy.metaTitle.length));
    assert.ok(dangerousPtCopy.metaDescription.length <= 160, String(dangerousPtCopy.metaDescription.length));
    assert.ok(dangerousPtAnswers.every((item) => item.sources?.length), "every short answer has its source");
});

test("the store reports count the Portuguese page apart", () => {
    assert.equal(pageCampaign(PATH), "list_dangerous_pt");
    assert.ok("list_dangerous_pt".length <= CAMPAIGN_MAX);
    assert.ok(!(Object.values(LIST_CAMPAIGNS) as string[]).includes("list_dangerous_pt"));
});
