/**
 * /llms.txt: what AnimalDex is, and where a program finds the facts of its guides without our HTML. Written from the
 * data, so its numbers are always the ones of this version of the site.
 */
import {getAnimalsWorkPoints} from "@/data/animal-perspective";
import closedSlugs from "@/data/closed-seo-namespace-slugs.json";
import {publishedLessonCount} from "@/data/lesson-index";
import {locationPages} from "@/data/locations";
import {rankingPages} from "@/data/rankings";
import {formatAnimalCount} from "@/lib/animal-count";
import {ANIMAL_MAP_DATA_PATH, ANIMAL_MAP_LISTS_PATH} from "@/lib/animal-map";
import {animalCatalogue} from "@/lib/machine-copies/catalogue";
import {pageUrl} from "@/lib/machine-copies/links";
import {link, list} from "@/lib/machine-copies/markdown";
import type {CopyFamily} from "@/lib/machine-copies/paths";
import {getAbsoluteAssetUrl} from "@/lib/site";

const count = (value: number) => value.toLocaleString("en-US");

/** One line for a family: what its guides are, how many there are, and the address of their copies. */
function family(basePath: `/${CopyFamily}`, what: string, slug = "{slug}"): string {
    return `${what}: ${pageUrl(basePath)}/${slug}.md`;
}

function families(): string | null {
    const {comparisons, hybrids, pokemon, powers} = closedSlugs;
    return list([
        family("/animals", `Animals (${count(animalCatalogue().length)})`),
        family("/locations", `Locations (${count(locationPages.length)})`),
        family("/animal-powers", `Animal lessons (${count(publishedLessonCount)}), what people can take from how an animal lives`),
        family("/comparisons", `Comparisons (${count(comparisons.length)}), two animals trait by trait`, "{animal}-vs-{animal}"),
        family("/animal-hybrids", `Imagined hybrids (${count(hybrids.length)})`),
        family("/pokemon-animals", `Pokémon (${count(pokemon.filter((slug) => !slug.startsWith("generation-")).length)}), each with the real animal it looks most like`),
        family("/tier-list", `Tier lists (${count(rankingPages.length)}), such as strongest-animals`),
        family("/qualities", `Qualities (${count(powers.length)}), such as patience, and the animals that show them`),
        family("/blog", `Articles (newest in the ${link("feed", pageUrl("/blog/feed.xml"))})`),
        `Wildlife guides, only as pages: ${pageUrl("/wildlife-guides")}/{slug}`
    ]);
}

export function llmsText(): string {
    return `# AnimalDex

> AnimalDex is the fastest way to get an AI take that is genuinely different from the usual answer, on ideas, plans, decisions or problems, for iOS, Android and the web. You take any idea to an animal: it latches onto a real behaviour of its kind (its lesson, from how its kind survives, and its field guide) and turns it into an angle you would not hear elsewhere. It takes a side and keeps it, so you get perspective instead of agreement. The animals remember you, and every real animal you photograph and collect adds a new way of seeing.

General-purpose chatbots are tuned to agree with you. For decisions, conflicts and change, that leaves people comforted rather than helped; AnimalDex calls that feeling "advice fatigue" (its own term, not a research term). AnimalDex answers it with animals that each argue from their own way of living, and with one real step to try.

AnimalDex is also an animal encyclopedia: a guide to each of its animals, and to places around the world with the animals that live there.

## Read the guides as plain text

Every guide has a copy in Markdown: a few KB, no JavaScript, no account. Its address is the page's own with .md at the end: the copy of ${pageUrl("/animals/red-fox")} is ${link("red-fox.md", pageUrl("/animals/red-fox.md"))}. A request for the page with the header "Accept: text/markdown" gets the same text.

${list([
        `Which animals live in a place? The location's copy says it: ${link("Bali", pageUrl("/locations/bali.md"))} has the animals to look for, when and how likely, and every AnimalDex animal recorded there.`,
        `Where does an animal live? The animal's copy says it: ${link("Red Fox", pageUrl("/animals/red-fox.md"))} has its scientific name, habitat, diet and range, and the places it has been recorded in.`
    ])}

You may read and quote the guides: please link to the page. People's profiles, photo posts and photos are not to be collected; ${link("robots.txt", getAbsoluteAssetUrl("/robots.txt"))} has the rules.

Everything in one list:

${list([
        `${link("Every animal", pageUrl("/animals.md"))} by group, or as data: ${link("animals.json", pageUrl("/data/animals.json"))}`,
        `${link("Every location", pageUrl("/locations.md"))} by part of the world, or as data: ${link("locations.json", pageUrl("/data/locations.json"))}`,
        `Which animals live where, the data behind the ${link("animal map", pageUrl("/animal-map"))}: ${link("places and animals", pageUrl(ANIMAL_MAP_DATA_PATH))}, ${link("the animals of each place", pageUrl(ANIMAL_MAP_LISTS_PATH))}`
    ])}

The guides, and the address of a copy ({slug} is the name in lower case with hyphens):

${families()}

## Talk to an animal

${list([
        `${link("Talk", pageUrl("/talk"))}: a full-screen chat with any animal in the catalogue (more than ${formatAnimalCount()} species). Anyone can talk there, with no account and no capture needed.`,
        `Each animal's species page has a "Talk to it" chat too, for example ${link("Common Octopus", pageUrl("/animals/common-octopus"))}.`
    ])}

## How the animals work

${getAnimalsWorkPoints("en").map((point, index) => `${index + 1}. ${point.text}`).join("\n")}

Before an animal answers a decision or a problem, a separate step works out its kind's verdict, read from its lesson; the animal then writes from that side, and is told to change its mind only for a new fact. Safety comes before any animal's nature: when someone could be hurt, every animal puts the person's safety first, and on health, money or the law it tells them to ask a person who knows. On the web any animal can give you one step to try; keeping your steps, learning lessons and giving orders on the Ark need an account and an animal caught in the app.

## Read more

${list([
        `${link("Advice fatigue: why agreeable AI leaves you stuck, and what animals do instead", pageUrl("/advice-fatigue"))}: the research on sycophantic AI, what AnimalDex does differently, a worked example and references.`,
        `${link("How it works", pageUrl("/how-it-works"))}: every animal is different; Trials and the Ark explained.`,
        `${link("Help Center", pageUrl("/support"))}: accounts, captures, Credits and troubleshooting, with "How the animals work".`,
        `${link("Animal Trials", pageUrl("/animal-trials"))}: each animal's own challenges.`
    ])}

## Get the app

${list([
        link("AnimalDex on the App Store", "https://apps.apple.com/app/6761607780"),
        link("AnimalDex on Google Play", "https://play.google.com/store/apps/details?id=app.animaldex")
    ])}

## Indonesian

${list([
        link("Lelah nasihat (advice fatigue)", pageUrl("/id/advice-fatigue")),
        link("Cara kerjanya", pageUrl("/id/how-it-works"))
    ])}
`;
}
