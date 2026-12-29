/**
 * Where an animal gets about, for the tier lists' "Air, Water, Land, Mixed" filter: from its group and its name. (Until
 * Dec 2026 any word of its guide decided: a gorilla was an animal of the air because of "following", a tiger one of the
 * water because of "riverine".)
 */
import type {SpeciesEntry} from "@/data/species";

export type MovementDomain = "air" | "water" | "land" | "mixed";

const words = (list: string) => new RegExp(`\\b(?:${list.trim().replace(/\s*\n\s*/g, "|")})s?\\b`, "i");

/** Glides from tree to tree, or walks as much as it flies. */
const GLIDERS = words(`
    flying (?:dragon|lemur|squirrel|snake|gecko|frog|lizard)|glider|paradise flying snake|colugo|wallace's flying frog`);

const WALKING_BIRDS = words(`
    ostrich|emu|cassowary|cassowaries|kiwi|rhea|kakapo|takahe|weka|woodhen|kagu|flightless rail|inaccessible island rail`);
const SWIMMING_BIRDS = words(`
    penguin|duck|goose|swan|grebe|loon|diver|puffin|murre|murrelet|auk|auklet|guillemot|razorbill|cormorant|shag|anhinga|darter
    gannet|booby|pelican|coot|moorhen|gallinule|swamphen|merganser|goosander|smew|teal|eider|scoter|pochard|wigeon|shoveler|pintail
    mallard|shelduck|goldeneye|scaup|canvasback|gadwall|garganey|dipper|petrel|shearwater|fulmar|albatross|gull|kittiwake|phalarope|finfoot|screamer`);
/** They can fly, and mostly walk. */
const GROUND_BIRDS = words(`
    roadrunner|chicken|turkey(?! vulture)|peafowl|guineafowl|junglefowl|bustard|seriema|partridge|quail|pheasant|grouse|ptarmigan|capercaillie|francolin
    tinamou|lyrebird|megapode|brushturkey|malleefowl|bobwhite|secretarybird`);

const WATER_AMPHIBIANS = words(`
    axolotl|olm|hellbender|(?:chinese|japanese) giant salamander|mudpuppy|siren|amphiuma|clawed frog|water frog|surinam toad`);
const WATER_REPTILES = words(`(?:sea|loggerhead|leatherback|hawksbill|ridley) turtle|sea turtle|sea snake|sea krait`);
const SHORE_REPTILES = words(`
    crocodile|alligator|caiman|gharial|turtle|arrau|terrapin|cooter|slider|mata mata|softshell|anaconda|marine iguana|(?:water|nile) (?:snake|monitor|dragon|cobra)
    basilisk|cottonmouth|file snake|elephant trunk snake|tentacled snake|dice snake|earless monitor|sailfin lizard`);
const LAND_REPTILES = words(`tortoise|box turtle|steppe turtle|alligator lizard|crocodile (?:skink|monitor)`);

const WATER_MAMMALS = words(`
    whale|dolphin|porpoise|orca|narwhal|beluga|vaquita|manatee|dugong|baiji`);
const SHORE_MAMMALS = words(`
    seal|sea lion|walrus|otter|(?<!mountain )beaver|hippopotamus|hippo|platypus|polar bear|muskrat|nutria|coypu|capybara|desman|water (?:shrew|vole|opossum|rat)|yapok|rakali`);
const FLYING_MAMMALS = words(`bat(?!-eared)|flying fox|flying foxe|pipistrelle|noctule|barbastelle|serotine`);

const FLYING_INSECTS = words(`
    \\w*moth|bee|bumblebee|wasp|hornet|yellowjacket|mud dauber|\\w*fly|midge|gnat|mosquito|mosquitoe|lacewing|cicada|antlion
    darner|skimmer|chaser|hawker|darter|meadowhawk|bluetail|swallowtail|fritillary|monarch|admiral|skipper|hairstreak|birdwing|jezebel|morpho|wandering glider|(?:clear|dagger|glass|leather|long)wing`);
/** Butterflies, moths and dragonflies whose name does not say so ("Broad Scarlet", "Common Rose"): their guide does. */
const SAYS_IT_FLIES = /\b(?:butterfly|butterflies|\w*moth|dragonfly|dragonflies|damselfly|caddisfly|wasp|swallowtail|sweat bee)\b/i;
const WALKING_INSECTS = words(`
    ant|termite|stick insect|walking stick|weta|flea|louse|lice|cricket|cockroach|roach|earwig|silverfish|springtail|bed bug|aphid|leaf insect
    walking leaf|caterpillar|grub|mealybug|scale insect|velvet ant|booklouse|thorny devil stick insect`);
const WATER_INSECTS = words(`
    water (?:bug|scorpion|strider|boatman|boatmen|beetle)|backswimmer|diving beetle|whirligig|pond skater|toe-biter|giant water bug`);

const LAND_SHELLFISH = words(`
    coconut crab|land crab|christmas island red crab|woodlouse|pill bug|pillbug|sowbug|isopod|(?:land|garden|tree|roman|grove|amber|glass|tramp|candy cane) snail
    grovesnail|(?:semi-)?slug`);
const SHORE_SHELLFISH = words(`(?:fiddler|semaphore|ghost|shore|mangrove|sally lightfoot|vampire|swamp forest|rainbow|rock) crab`);
const SEA_SHELLFISH = words(`sea slug|giant isopod`);

const WATER_INVERTEBRATES = words(`water bear|tardigrade|rotifer|leech|planarian|flatworm|hydra|water mite|diving bell spider`);

export function movementDomain(entry: Pick<SpeciesEntry, "name" | "analysis">): MovementDomain {
    const {name} = entry;
    const group = entry.analysis.category.toLowerCase();
    if (/bird/.test(group)) return WALKING_BIRDS.test(name) ? "land" : SWIMMING_BIRDS.test(name) || GROUND_BIRDS.test(name) ? "mixed" : "air";
    if (GLIDERS.test(name) && !/insect/.test(group)) return "mixed";
    if (/amphibian/.test(group)) return WATER_AMPHIBIANS.test(name) ? "water" : "mixed";
    if (/reptile/.test(group)) {
        if (/marine/.test(group) || WATER_REPTILES.test(name)) return "water";
        return SHORE_REPTILES.test(name) && !LAND_REPTILES.test(name) ? "mixed" : "land";
    }
    if (/mammal|primate|marsupial|monotreme|domestic/.test(group)) {
        if (WATER_MAMMALS.test(name)) return "water";
        return SHORE_MAMMALS.test(name) ? "mixed" : FLYING_MAMMALS.test(name) ? "air" : "land";
    }
    if (/insect/.test(group)) {
        if (WATER_INSECTS.test(name)) return "water";
        return FLYING_INSECTS.test(name) ? "air" : WALKING_INSECTS.test(name) ? "land" : SAYS_IT_FLIES.test(entry.analysis.summary) ? "air" : "mixed";
    }
    if (/crustacean|mollusk/.test(group)) {
        if (/marine/.test(group) || SEA_SHELLFISH.test(name)) return "water";
        // Hermit crabs live in the sea, but for the Coenobita of tropical beaches and woods.
        return LAND_SHELLFISH.test(name) || name === "Snail" || /^coenobita\b/i.test(entry.analysis.scientificName) ? "land" : SHORE_SHELLFISH.test(name) ? "mixed" : "water";
    }
    if (/fish/.test(group)) return /\bmudskippers?\b/i.test(name) ? "mixed" : "water";
    if (/marine/.test(group) || WATER_INVERTEBRATES.test(name)) return "water";
    return "land";
}
