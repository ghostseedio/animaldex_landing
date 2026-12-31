/**
 * The list of every guide family as Markdown: "/comparisons.md" has all "/comparisons/<slug>.md". With them a program that
 * starts at /llms.txt reaches every guide in two steps. (The animals and the places are in indexes.ts; the articles, which
 * change without a deploy, in blog.ts.)
 */
import {getFusableSpecies, publishedAnimalFusions} from "@/data/animal-fusions";
import {animalHybridEntries} from "@/data/animal-hybrids";
import {comparisonAnimalNames, getPublishedComparisons} from "@/data/comparison-library";
import {legendaryEarthBeastEntries} from "@/data/legendary-earth-beasts";
import {publishedLessons} from "@/data/lesson-index";
import {getPokemonAnimalEntriesByGeneration, pokemonAnimalGenerations} from "@/data/pokemon-animal-counterparts";
import {getRankingHeadline, rankingPages, sortRankingPagesForHub} from "@/data/rankings";
import {getQualityHubIndex} from "@/data/species-behavior-lessons";
import {arkListsInCopies} from "@/lib/machine-copies/ark-lists";
import {animalLink, animalName} from "@/lib/machine-copies/catalogue";
import {pageUrl, quoteLine} from "@/lib/machine-copies/links";
import {link, list, markdownDocument, plain, section, sentence, type Piece} from "@/lib/machine-copies/markdown";

const count = (value: number) => value.toLocaleString("en-US");
const byText = (left: string, right: string) => left.localeCompare(right, "en");
const COPY_OF_A_GUIDE = "Add .md to a link for the guide as plain text.";

type ListCopy = {title: string; path: string; guides: number; about: string};

function listDocument({title, path, guides, about}: ListCopy, ...parts: readonly Piece[]): string {
    const url = pageUrl(path);
    return markdownDocument({title, url, type: "index", guides}, title, `${about} ${COPY_OF_A_GUIDE}`, ...parts, section("Source", `Text: AnimalDex. ${quoteLine(url)}`));
}

/** "/animal-powers.md": every animal's lesson. */
export async function lessonsListCopy(): Promise<string> {
    const lessons = await publishedLessons();
    return listDocument({
        title: "Animal lessons on AnimalDex", path: "/animal-powers", guides: lessons.length,
        about: `Every animal lesson on AnimalDex, ${count(lessons.length)} in all, from A to Z by animal: the animal and the name of its lesson. `
            + "A lesson is what people can take from how an animal lives: the behaviour is real, the lesson is AnimalDex's own reading of it."
    }, list(lessons.map((lesson) => `${link(lesson.displayName, pageUrl(`/animal-powers/${lesson.slug}`))}: ${plain(lesson.principleName)}`)));
}

/** "/comparisons.md": every pair of animals side by side. */
export function comparisonsListCopy(): string {
    const pairs = getPublishedComparisons().map((entry) => ({slug: entry.slug, title: comparisonAnimalNames(entry).join(" and ")}));
    return listDocument({
        title: "Animals side by side on AnimalDex", path: "/comparisons", guides: pairs.length,
        about: `Every pair of animals side by side on AnimalDex, ${count(pairs.length)} in all, from A to Z. A guide goes trait by trait and setting by setting and says which of the two has the edge there.`
    }, list([...pairs].sort((left, right) => byText(left.title, right.title)).map(({slug, title}) => link(title, pageUrl(`/comparisons/${slug}`)))));
}

/** "/tier-list.md": every tier list, with the animal at the top of it. */
export function tierListsListCopy(): string {
    const lists = sortRankingPagesForHub(rankingPages), arkLists = arkListsInCopies(), all = lists.length + arkLists.length;
    return listDocument({
        title: "Animal tier lists on AnimalDex", path: "/tier-list", guides: all,
        about: `Every animal tier list on AnimalDex, ${count(all)} in all. A guide has the ranking with a reason for each animal, and how the list is made.`
    }, list([...arkLists.map(({title, url, about}) => `${link(title, url)}: ${plain(about)}`), ...lists.map((ranking) => {
        const first = ranking.entries.find((entry) => entry.rank === 1);
        return `${link(getRankingHeadline(ranking), pageUrl(`/tier-list/${ranking.slug}`))}${first ? `: number one is the ${plain(animalName(first.speciesSlug))}` : ""}`;
    })]));
}

/** "/qualities.md": every quality, the ones most animals show first. */
export function qualitiesListCopy(): string {
    const qualities = getQualityHubIndex();
    return listDocument({
        title: "Animal qualities on AnimalDex", path: "/qualities", guides: qualities.length,
        about: `Every quality on AnimalDex, ${count(qualities.length)} in all, such as patience: the ones that most animals show come first. A quality is AnimalDex's own reading of real behaviour, not a scientific class of animals.`
    }, list(qualities.map((quality) => {
        const examples = quality.lessons.slice(0, 3).map((lesson) => plain(lesson.displayName));
        const animals = quality.speciesCount === 1 ? "1 animal" : `${count(quality.speciesCount)} animals, such as ${examples.join(", ")}`;
        return `${link(quality.principle, pageUrl(`/qualities/${quality.principleSlug}`))}: ${animals}`;
    })));
}

/** "/animal-hybrids.md": every imagined animal. */
export function hybridsListCopy(): string {
    const guide = (label: string, slug: string) => link(label, pageUrl(`/animal-hybrids/${slug}`));
    const nameOf = (slug: string) => animalName(slug, getFusableSpecies(slug)?.name ?? slug.replace(/-/g, " "));
    const hybrids = [...animalHybridEntries].sort((left, right) => byText(left.hybridName, right.hybridName));
    const guides = hybrids.length + publishedAnimalFusions.length;
    return listDocument({
        title: "Imagined animals on AnimalDex", path: "/animal-hybrids", guides,
        about: `Every imagined animal on AnimalDex, ${count(guides)} in all. None of them exists: a guide says what the two real animals are like, what a mix of them would look like, and whether it could be.`
    },
    section(`Imagined hybrids (${count(hybrids.length)})`, list(hybrids.map((entry) => `${guide(entry.hybridName, entry.slug)}: ${entry.parents.map((parent) => plain(parent.name)).join(" and ")}`))),
    section(`Fusions from the app (${count(publishedAnimalFusions.length)})`,
        "One animal keeps its own lesson and learns another's. Nothing is bred.",
        list(publishedAnimalFusions.map((fusion) => `${guide(fusion.name, fusion.slug)}: ${plain(nameOf(fusion.receiverSlug))} and ${plain(nameOf(fusion.donorSlug))}`))));
}

/** "/pokemon-animals.md": the generations; the list of each has its Pokémon with their animals. */
export function pokemonListCopy(): string {
    const generations = pokemonAnimalGenerations.map((generation) => ({...generation, entries: getPokemonAnimalEntriesByGeneration(generation.id)}));
    const guides = generations.reduce((sum, {entries}) => sum + entries.length, 0);
    return listDocument({
        title: "Pokémon and their closest real animals", path: "/pokemon-animals", guides,
        about: `${count(guides)} Pokémon, each with the real animal it looks most like and how close the match is. These are AnimalDex's own comparisons of looks, not statements by the makers of Pokémon. The Pokémon of a generation are on its own list.`
    }, list(generations.map(({label, region, slug, entries}) => `${link(label, pageUrl(`/pokemon-animals/${slug}`))} (${plain(region)}): ${entries.length} Pokémon, from ${plain(entries[0].name)} to ${plain(entries[entries.length - 1].name)}`)));
}

/** "/legendary-earth-beasts.md": the rocks and places that look like an animal, each with the real animal behind it. */
export function legendaryBeastsListCopy(): string {
    const url = pageUrl("/legendary-earth-beasts");
    const title = "Legendary Earth Beasts";
    return markdownDocument(
        {title, url, type: "index", guides: legendaryEarthBeastEntries.length},
        title,
        `${legendaryEarthBeastEntries.length} real rocks and places that look like an animal or are tied to a story about one, each with the living animal closest to it. The beasts themselves are not living species.`,
        list(legendaryEarthBeastEntries.map((beast) =>
            `**${link(beast.legendaryFormName, pageUrl(`/legendary-earth-beasts/${beast.slug}`))}:** ${sentence(beast.captureSite)} The real animal: ${beast.speciesSlug ? animalLink(beast.speciesSlug, beast.displayName) : plain(beast.displayName)}. Its lesson: ${sentence(beast.lesson)}`)),
        section("Source", `Text: AnimalDex. ${quoteLine(url)}`)
    );
}
