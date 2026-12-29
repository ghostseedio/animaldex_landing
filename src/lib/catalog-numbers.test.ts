import assert from "node:assert/strict";
import test from "node:test";
import comparisonPages from "@/data/published-seo-comparison-pages.json";
import publishedSeoSlugs from "@/data/published-seo-slugs.json";
import {challengeEntries} from "@/data/challenges";
import {APP_CARDS_WITHOUT_A_PAGE, GENERAL_PAGE_ANIMALS} from "@/data/general-page-animals";
import {isLegendaryEarthBeastSpeciesSlug} from "@/data/legendary-earth-beasts";
import {getExpandedRankingEntries, getRankingTableSize, rankingPages} from "@/data/rankings";
import {getSourcedRanking} from "@/data/sourced-rankings";
import {getSpeciesBySlug} from "@/data/species";
import {getAnimalBehindPage, getCatalogStats} from "@/lib/catalog-stats";
import {listSnapshotComparisons} from "@/lib/published-seo-page-data";
import {originalAnimalSlug} from "@/lib/same-animal-pages";
import {isBreedSpeciesEntry} from "@/lib/species-breed";
import {getPublishedSpeciesForContent} from "@/lib/static-species-overlay";

/*
 * The numbers on the website are the app's. Where a page had none on file it used to work some out from the words of its
 * own text: the lion had size 24, and a margay stood twelfth among the biggest animals of the world.
 */

const comparisons = [...challengeEntries, ...(comparisonPages as unknown as {entries: Array<{slug: string; animalASlug: string; animalBSlug: string}>}).entries];

test("every animal with a page or a comparison has numbers of the app", () => {
    const animals = (publishedSeoSlugs as unknown as {animals: string[]}).animals.filter((slug) => !isLegendaryEarthBeastSpeciesSlug(slug));
    const compared = comparisons.flatMap((pair) => [pair.animalASlug, pair.animalBSlug]);
    assert.ok(animals.length > 2500 && compared.length > 1500);
    // Missing here? Name the animal it shows in src/data/general-page-animals.ts.
    assert.deepEqual(Array.from(new Set([...animals, ...compared])).filter((slug) => !getCatalogStats(slug)), []);
});

test("a general page shows the numbers of one real animal that has a page of its own", () => {
    for (const [page, animal] of Object.entries(GENERAL_PAGE_ANIMALS)) {
        assert.equal(getAnimalBehindPage(page), animal, `${page} has numbers of its own by now: take it out of the list`);
        assert.equal(getAnimalBehindPage(animal), null, `${page} points to ${animal}, which has no numbers itself`);
        assert.equal(originalAnimalSlug(animal), animal, `${page} points to a second page`);
        assert.ok(getPublishedSpeciesForContent(animal), `${page} points to ${animal}, which has no page`);
        assert.deepEqual(getCatalogStats(page), getCatalogStats(animal));
    }
});

test("numbers are kept by hand only for animals the website's files have none for", () => {
    for (const [page, {card, stats}] of Object.entries(APP_CARDS_WITHOUT_A_PAGE)) {
        assert.deepEqual(getCatalogStats(page), stats, `${page} (${card}) has numbers on file by now: take it out of the list`);
        assert.ok(!(page in GENERAL_PAGE_ANIMALS), page);
    }
});

test("no comparison shows one animal's numbers on both sides", () => {
    const shown = (slug: string) => getAnimalBehindPage(slug) ?? originalAnimalSlug(slug);
    assert.deepEqual(comparisons.filter((pair) => shown(pair.animalASlug) === shown(pair.animalBSlug)).map((pair) => pair.slug), []);
});

test("a comparison's text quotes no number that the page does not show", () => {
    // Wrong here after a change of numbers? The sentence goes into src/data/outdated-number-texts.ts.
    const wrong = listSnapshotComparisons().flatMap((page) => {
        const shown = [page.animalASlug, page.animalBSlug].flatMap((slug) => Object.values(getCatalogStats(slug)!));
        const quotes = Array.from(JSON.stringify(page).matchAll(/\b(?:scores|size|speed|dominance|intelligence|rarity) \(?(\d{1,3}) vs (\d{1,3})\b|\bscore of (\d{1,3})\b/g));
        return quotes.filter((quote) => quote.slice(1).some((number) => number && !shown.includes(Number(number)))).map((quote) => `${page.slug}: ${quote[0]}`);
    });
    assert.deepEqual(wrong, []);
});

test("a list by one number is in the order of that number, from the first row to the last", () => {
    const lists = rankingPages.filter((page) => page.statRankingKey && !getSourcedRanking(page.slug));
    assert.ok(lists.some((page) => page.slug === "biggest-animals"));

    for (const page of lists) {
        const rows = getExpandedRankingEntries(page);
        const animals = rows.map((row) => getPublishedSpeciesForContent(row.speciesSlug)!);
        const numbers = rows.map((row) => getCatalogStats(row.speciesSlug)!);
        const key = page.statRankingKey!;

        assert.equal(rows.length, getRankingTableSize(page));
        rows.forEach((row, index) => {
            assert.ok(row.primaryMetric.startsWith(`${numbers[index][key]}/100 `), `${row.speciesSlug}: ${row.primaryMetric}`);
            if (index === 0) return;
            const [above, here] = [numbers[index - 1], numbers[index]];
            assert.ok(above[key] > here[key] || (above[key] === here[key] && above.rarity >= here.rarity), `${row.speciesSlug} stands too low`);
        });

        // The ten rows written by hand are used on other pages with their rank, so they must be the true first ten.
        assert.deepEqual(page.entries.map((entry) => [entry.rank, entry.speciesSlug]), rows.slice(0, page.entries.length).map((row) => [row.rank, row.speciesSlug]));

        // Each animal once: not under a second name, not as its breeds, and "Elephant" stands for the African bush elephant.
        const shown = rows.map((row) => getAnimalBehindPage(row.speciesSlug) ?? originalAnimalSlug(row.speciesSlug));
        assert.equal(new Set(shown).size, rows.length);
        assert.deepEqual(animals.filter((animal) => isBreedSpeciesEntry(animal)).map((animal) => animal.slug), []);

        // A row's sentence ends where the animal's own does, not inside "1.5 metres" or "U.S. habitats".
        for (const row of rows.slice(page.entries.length)) {
            const summary = (getSpeciesBySlug(row.speciesSlug) ?? getPublishedSpeciesForContent(row.speciesSlug)!).analysis.summary;
            const sentence = row.shortReason.match(/ profile\. (.*), which places it in [SABCDE] tier for this list\.$/)?.[1];
            assert.ok(sentence && summary.startsWith(sentence), row.shortReason);
            assert.match(summary.slice(sentence.length), /^\.?(?:\s|$)/, row.shortReason);
        }
    }
});
