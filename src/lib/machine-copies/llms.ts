/**
 * /llms.txt: what AnimalDex is, and where a program finds the facts of its guides without our HTML. The home page's copy
 * ("/index.md") says the same. Written from the data, so its numbers are always the ones of this version of the site.
 */
import closedSlugs from "@/data/closed-seo-namespace-slugs.json";
import {legendaryEarthBeastEntries} from "@/data/legendary-earth-beasts";
import {publishedLessonCount} from "@/data/lesson-index";
import {locationPages} from "@/data/locations";
import {rankingPages} from "@/data/rankings";
import {getQualityHubIndex} from "@/data/species-behavior-lessons";
import {formatAnimalCount} from "@/lib/animal-count";
import {ANIMAL_MAP_DATA_PATH, ANIMAL_MAP_LISTS_PATH} from "@/lib/animal-map";
import {howTold, pointsTold} from "@/lib/ark-week/told";
import {weekInCopies} from "@/lib/machine-copies/ark-week";
import {animalCatalogue} from "@/lib/machine-copies/catalogue";
import {pageUrl} from "@/lib/machine-copies/links";
import {link, list, markdownDocument, plain, sentence} from "@/lib/machine-copies/markdown";
import type {CopyFamily} from "@/lib/machine-copies/paths";
import {getAbsoluteAssetUrl} from "@/lib/site";

const count = (value: number) => value.toLocaleString("en-US");

const copyOf = (path: string) => pageUrl(`${path}.md`);

/** One line for a family: what its guides are, how many there are, the list of all, and the address of one. */
function family(basePath: `/${CopyFamily}`, what: string, slug = "{slug}"): string {
    return `${what}: ${link("list", copyOf(basePath))}, each at ${pageUrl(basePath)}/${slug}.md`;
}

function families(): string | null {
    const {comparisons, hybrids, pokemon} = closedSlugs;
    return list([
        family("/animals", `Animals (${count(animalCatalogue().length)})`),
        family("/locations", `Locations (${count(locationPages.length)})`),
        family("/animal-powers", `Animal lessons (${count(publishedLessonCount)}), what people can take from how an animal lives`),
        family("/comparisons", `Comparisons (${count(comparisons.length)}), two animals trait by trait`, "{animal}-vs-{animal}"),
        family("/animal-hybrids", `Imagined hybrids (${count(hybrids.length)})`),
        family("/pokemon-animals", `Pokémon (${count(pokemon.filter((slug) => !slug.startsWith("generation-")).length)}), each with the real animal it looks most like`),
        family("/tier-list", `Tier lists (${count(rankingPages.length)}), such as strongest-animals`),
        family("/qualities", `Qualities (${count(getQualityHubIndex().length)}), such as patience, and the animals that show them`),
        family("/blog", `Articles (newest in the ${link("feed", pageUrl("/blog/feed.xml"))})`),
        `Legendary Earth Beasts (${count(legendaryEarthBeastEntries.length)}), rocks and places that look like an animal: ${link("list", copyOf("/legendary-earth-beasts"))}`,
        `Wildlife guides, only as pages: ${pageUrl("/wildlife-guides")}/{slug}`
    ]);
}

/** The app's loop in the order of the app, as How it works tells it. */
function theLoop(): string {
    return howTold("en", weekInCopies()).steps.map((step, index) => `${index + 1}. **${plain(step.title)}:** ${sentence(step.body)}`).join("\n");
}

/** What the site is and what there is to read, without a title: /llms.txt and the home page's copy put theirs above it. */
function siteGuide(): string {
    const week = weekInCopies();
    return `> Photograph any animal. AnimalDex tells you which one it is and gives you its lesson${week ? ", and it starts on the Ark, where one is left standing every Sunday" : ", and one of its kind lives on in the Ark, a live 3D world that everyone shares"}. You can talk to any animal: it answers from how its kind really lives. On the web, and as an app for iPhone and Android.

${theLoop()}

Take an animal any idea, plan, decision or problem and you get an AI take that is genuinely different from the usual answer: it takes a side and keeps it. General-purpose chatbots are tuned to agree with you, which leaves people comforted rather than helped; AnimalDex calls that feeling "advice fatigue" (its own term, not a research term).

AnimalDex is also an animal encyclopedia: a guide to each of its animals, and to places around the world with the animals that live there.

## Read the guides as plain text

Every guide has a copy in Markdown (a few KB, no JavaScript, no account) at the page's own address with .md at the end. A request for the page with the header "Accept: text/markdown" gets the same text.

${list([
        `Which animals live in a place? ${link("Bali", copyOf("/locations/bali"))} has the animals to look for, when and how likely, and every AnimalDex animal recorded there.`,
        `Where does an animal live? ${link("Red Fox", copyOf("/animals/red-fox"))} has its scientific name, habitat, diet and range, its lesson, and the places it has been recorded in.`
    ])}

You may read and quote the guides: please link to the page. People's profiles, photo posts and photos are not to be collected; ${link("robots.txt", getAbsoluteAssetUrl("/robots.txt"))} has the rules.

The guides ({slug} is the name in lower case with hyphens):

${families()}

As data: ${link("animals.json", pageUrl("/data/animals.json"))}, ${link("locations.json", pageUrl("/data/locations.json"))}, and behind the ${link("animal map", pageUrl("/animal-map"))} ${link("places and animals", pageUrl(ANIMAL_MAP_DATA_PATH))} and ${link("the animals of each place", pageUrl(ANIMAL_MAP_LISTS_PATH))}.

## Talk to an animal

${link("Talk", pageUrl("/talk"))} is a full-screen chat with any animal in the catalogue (more than ${formatAnimalCount()} species). No account and no capture needed.

## How the animals work

${pointsTold("en", weekInCopies()).map((point, index) => `${index + 1}. ${point.text}`).join("\n")}

Before an animal answers a problem, a separate step works out its kind's verdict from its lesson; the animal writes from that side, and is told to change its mind only for a new fact. Safety comes before any animal's nature: when someone could be hurt, every animal puts the person's safety first, and on health, money or the law it tells them to ask a person who knows. Keeping your steps, learning lessons and giving orders on the Ark need an account and an animal caught in the app.

## About AnimalDex

The first five have a copy with .md too:

${list([
        `${link("How it works", pageUrl("/how-it-works"))}: the three steps, Trials and the Ark`,
        week ? `${link("The Ark", pageUrl("/ark"))}: the week, live, and ${link("every rule", pageUrl("/ark/how-it-works"))}` : `${link("The Ark", pageUrl("/ark"))}, and ${link("every rule of it", pageUrl("/ark/how-it-works"))}`,
        `${link("Help Center", pageUrl("/support"))}: every question with its answer`,
        `${link("About", pageUrl("/about"))}: who makes it, and what the Ark shows and does not show`,
        `${link("Advice fatigue", pageUrl("/advice-fatigue"))}: the research on AI that agrees too much`,
        `${link("Animal Trials", pageUrl("/animal-trials"))}: each animal's own challenges`,
        `In Indonesian: ${link("Cara kerjanya", pageUrl("/id/how-it-works"))}, ${link("Lelah nasihat", pageUrl("/id/advice-fatigue"))}`
    ])}

Get the app: ${link("App Store", "https://apps.apple.com/app/6761607780")}, ${link("Google Play", "https://play.google.com/store/apps/details?id=app.animaldex")}`;
}

export function llmsText(): string {
    return `# AnimalDex\n\n${siteGuide()}\n`;
}

/** "/index.md": the same for whoever asks for the home page as Markdown. */
export function homeCopy(): string {
    return markdownDocument({title: "AnimalDex", url: pageUrl("/"), type: "home"}, "AnimalDex", siteGuide());
}
