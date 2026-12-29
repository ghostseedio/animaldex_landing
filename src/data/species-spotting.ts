import type {SpeciesEntry} from "@/data/species";
import {habitatPlaces} from "@/lib/species-habitat-lead";

export type SpeciesSpottingContent = {
    summary: string;
    locations: string[];
    tips: string[];
    /** Not looked for in the wild: the page then does not head this with "in the wild". */
    kept?: true;
};

const ON_A_HOST: ReadonlySet<string> = new Set(["cat-flea", "chicken-mite", "head-louse", "louse"]);

/**
 * Where an animal is met that nobody looks for in a landscape: with people, in a tank, on its host. (Until 29 Dec 2026
 * thirty of them had the advice of a wild animal: a domestic dog "on sunlit logs, exposed branches", a man-made fish in
 * "protected habitat blocks within its native range".)
 */
export function keptWhere(entry: SpeciesEntry): "people" | "tank" | "host" | null {
    const {category, nativeRange} = entry.analysis;
    if (ON_A_HOST.has(entry.slug)) return "host";
    if (/domestic breed/i.test(category)) return "people";
    if (!/^domesticated worldwide/i.test(nativeRange)) return null;
    return /fish|crustacean/i.test(category) ? "tank" : "people";
}

function hasKeyword(value: string, pattern: RegExp) {
    return pattern.test(value.toLowerCase());
}

function sentenceCase(value: string) {
    return value.charAt(0).toUpperCase() + value.slice(1);
}

function lowerFirst(value: string) {
    return value.charAt(0).toLowerCase() + value.slice(1);
}

function unique(items: string[]) {
    return Array.from(new Set(items));
}

const SEAS = /\b(?:oceans?|seas?|atlantic|pacific|mediterranean|caribbean|coral triangle|coast(?:s|al)?|marine)\b/i;

/** A sea animal by its group, or a fish, crab or shell whose range is a sea: the habitat line does not always say so. */
export function isSeaAnimal(entry: SpeciesEntry): boolean {
    const {category, nativeRange, habitat} = entry.analysis;
    return /marine/i.test(category) || (
        /fish|crustacean|mollusk/i.test(category) && SEAS.test(nativeRange) && !/\b(?:fresh ?water|rivers?|lakes?|ponds?|streams?|forest|dry|damp|grassland)\b/i.test(habitat)
    );
}

const LIVES_WITH_US = new RegExp("\\b(?:homes?|houses?|buildings?|cellars?|ceilings?|walls?|closets?|kitchens?|drains?|corners?|sheds?|cupboards?|basements?|roofs?|barns?|compost|carrion|eaves"
    + "|crops?|cotton|legumes|grain stores?|indoors|lawns?|farmyards?|pastures?|cit(?:y|ies)|towns?|gardens?)\\b", "i");

function getLocationExamples(entry: SpeciesEntry) {
    const habitat = entry.analysis.habitat.toLowerCase();
    const nameKey = `${entry.slug} ${entry.name} ${entry.analysis.summary} ${entry.analysis.identification.join(" ")}`.toLowerCase();
    const examples: string[] = [];

    // "swamp forest" is a forest type (bonobo, orangutan), not a reedbed habitat.
    if (hasKeyword(habitat, /(marsh|wetland|swamp(?!\s+forest)|reedbed|floodplain|estuary|mangrove|river|lake|pond|lagoon)/)) {
        examples.push("quiet marsh edges, reedbeds, river bends, or shallow wetland margins");
    }

    if (hasKeyword(habitat, /(forest|rainforest|woodland|canopy|thicket|jungle|scrub forest|evergreen)/)) {
        examples.push("forest edge, canopy gaps, fruiting trees, or shaded trails where cover and food meet");
    }

    if (hasKeyword(habitat, /(mountain|alpine|cliff|ridge|highland|plateau|rocky slope|escarpment)/)) {
        examples.push("rocky slopes, ridge lines, cliff ledges, or open mountain meadows with a wide view");
    }

    if (hasKeyword(habitat, /(grassland|savannah|prairie|plain|steppe|meadow|veld|open country)/)) {
        examples.push("open grassland edges, lightly wooded plains, or raised ground where you can scan long distances");
    }

    if (hasKeyword(habitat, /(desert|arid|dune|wadi|semi-desert|thorn scrub|dry scrub)/)) {
        examples.push("water sources, dune bases, rocky wadis, or shaded scrub at first and last light");
    }

    if (hasKeyword(habitat, /(coast|coastal|ocean|sea|pelagic|reef|island|shore|seabed)/) || isSeaAnimal(entry)) {
        examples.push("headlands, reef edges, island colonies, tidal channels, or productive coastal water");
    }

    if (hasKeyword(nameKey, /(burrow|tunnel|hole|prairie dog colony|underground)/)) {
        examples.push("burrow systems, sandy banks, fallen logs, or ground with clear den entrances");
    }

    if (hasKeyword(nameKey, /(bask|sun|perch|branch|tree-trunk|log)/)) {
        examples.push("sunlit logs, exposed branches, warm rocks, or regular perch sites used for scanning");
    }

    if (examples.length === 0) {
        const places = habitatPlaces(entry.analysis.habitat);
        if (places) examples.push(places);
        // No protected land for what lives in houses, sheds and fields.
        if (places && LIVES_WITH_US.test(places)) return examples;
    }

    examples.push(`protected habitat blocks within ${lowerFirst(entry.analysis.nativeRange)}`);

    return unique(examples).slice(0, 3);
}

function getTimingTip(entry: SpeciesEntry) {
    const text = `${entry.analysis.summary} ${entry.analysis.identification.join(" ")}`.toLowerCase();

    if (hasKeyword(text, /(night|nocturnal|after dark|dusk|twilight|moonlit)/)) {
        return "Go at dusk or after dark, move slowly, and listen before using a light or stepping into cover.";
    }

    if (hasKeyword(text, /(dawn|morning|sunrise|early light)/)) {
        return "Be in position before sunrise so you can catch early feeding or movement before disturbance builds.";
    }

    if (hasKeyword(text, /(bask|sun|warming|perch hunting|perch|soaring)/)) {
        return "Early sun and calm weather usually give the best chance of seeing normal basking, perched, or soaring behavior.";
    }

    if (hasKeyword(entry.analysis.habitat, /(wetland|marsh|river|lake|coast|estuary|shore)/)) {
        return "First light and late afternoon are often best, when animals come out to feed along the edge of water.";
    }

    return "Start early, pick one strong patch of habitat, and stay long enough for movement to return after you arrive.";
}

function getFieldTips(entry: SpeciesEntry) {
    const habitat = entry.analysis.habitat.toLowerCase();
    const category = entry.analysis.category.toLowerCase();
    const nameKey = `${entry.slug} ${entry.name} ${entry.analysis.summary} ${entry.analysis.identification.join(" ")}`.toLowerCase();
    const tips: string[] = [];

    tips.push(getTimingTip(entry));

    if (hasKeyword(habitat, /(forest|rainforest|woodland|canopy|thicket|jungle)/)) {
        tips.push("Work edges, clearings, fruiting trees, and stream crossings rather than walking randomly through dense cover.");
    } else if (hasKeyword(habitat, /(grassland|savannah|prairie|plain|steppe|meadow)/)) {
        tips.push("Use binoculars from a track, ridge, or vehicle stop and scan far ahead before you move closer.");
    } else if (hasKeyword(habitat, /(mountain|alpine|cliff|ridge|highland|plateau)/)) {
        tips.push("Scan from a stable vantage point first; in steep country, patient glassing usually beats constant hiking.");
    } else if (hasKeyword(habitat, /(marsh|wetland|swamp|reedbed|river|lake|pond|lagoon|estuary)/)) {
        tips.push("Watch the transition line between open water and cover, because feeding and movement often happen on that edge.");
    } else if (hasKeyword(habitat, /(desert|arid|dune|wadi|scrub)/)) {
        tips.push("Check shaded cover, water points, and cooler hours, because many dry-country animals avoid peak heat.");
    } else if (hasKeyword(habitat, /(coast|coastal|ocean|sea|reef|island|shore)/) || isSeaAnimal(entry)) {
        tips.push("Time your search around tide, wind, and visibility, then focus on feeding lines, reef edges, and known haul-out or nesting spots.");
    } else {
        tips.push("Look for food, cover, and movement routes in the same place, because the best sightings usually happen where those overlap.");
    }

    if (hasKeyword(nameKey, /(owl|cat(?!erpillar)|fox|lynx|leopard|jaguar|civet|mongoose|ferret|quoll|marten|sloth|frogmouth|potoo)/)) {
        tips.push("Slow down and scan shapes, outlines, and eye-level silhouettes; many good sightings come from noticing what does not move.");
    } else if (category.includes("bird") || category.includes("bird of prey")) {
        tips.push("Use sound, flight lines, and perch trees as clues; birds often reveal themselves before they sit in the open.");
    } else if (category.includes("reptile") || category.includes("amphibian")) {
        tips.push("Warm rocks, trail edges, fallen timber, and quiet water margins are usually better than heavily disturbed ground.");
    } else if (category.includes("fish") || isSeaAnimal(entry)) {
        tips.push("Choose a viewing point with clean light and water visibility, then watch for repeated surfacing, feeding, or current lines.");
    } else {
        tips.push("Move quietly, stop often, and give the habitat time to settle; many mammals and insects show themselves only after the first pause.");
    }

    return tips.slice(0, 3);
}

function buildDomesticSpotting(entry: SpeciesEntry): SpeciesSpottingContent {
    return {
        // (A breed without an article, "a truly wild Norwegian forest cat"; see entryForSpotting.)
        summary: /domestic breed/i.test(entry.analysis.category)
            ? `A truly wild ${entry.name} is uncommon. Your best real-world chance is to look for free-roaming, feral, or semi-wild populations in places where people, shelter, and food sources overlap.`
            : `Most people meet ${entry.name} in a town, on a farm or at home, not in the wild. Where it lives free, look for feral or half-wild groups in places where people, shelter and food overlap.`,
        locations: [
            /domestic breed/i.test(entry.analysis.category)
                ? `farm edges, village margins, or working landscapes within ${lowerFirst(entry.analysis.nativeRange)}`
                : "farm edges, village margins, or working landscapes",
            "ports, alleys, barns, or outbuildings where human food and cover are both available",
            "quiet early-morning or evening areas before regular activity pushes animals back into cover"
        ],
        tips: [
            "Search where food, water, and hiding cover all exist together instead of expecting truly remote wilderness sightings.",
            "Look for tracks, droppings, resting spots, and repeated movement routes before expecting a direct view.",
            "Keep distance and never bait, corner, or approach animals that are already used to human spaces."
        ],
        kept: true
    };
}

function buildTankSpotting(entry: SpeciesEntry): SpeciesSpottingContent {
    return {
        summary: `You are most likely to see ${entry.name} in ${/^(?:garden )?ponds\b/i.test(entry.analysis.habitat) ? "a garden pond, an ornamental lake or an aquarium" : "an aquarium or a fish shop"}. ${entry.analysis.habitat}`,
        locations: [],
        tips: [
            "Look in public aquariums and fish shops, and for goldfish and koi in garden ponds.",
            "Watch from the side and stay still: the animals come forward once nothing moves.",
            "Never release an aquarium animal into open water."
        ],
        kept: true
    };
}

function buildHostSpotting(entry: SpeciesEntry): SpeciesSpottingContent {
    return {
        summary: `${sentenceCase(entry.name)} is found on its host or close beside it, not by searching a landscape. ${entry.analysis.habitat}`,
        locations: [],
        tips: [
            "Look on the host and where it rests: hair, fur, feathers, bedding and nests.",
            "A fine comb, a white cloth or a hand lens shows what the eye misses.",
            "Ask a pharmacist, a doctor or a vet about treatment when one turns up on a person or a pet."
        ],
        kept: true
    };
}

function buildFallbackSpotting(entry: SpeciesEntry): SpeciesSpottingContent {
    const locations = getLocationExamples(entry);

    return {
        summary: `To find ${entry.name} in the wild, focus on the exact habitat patches that match its body design and daily behavior, not just the broad country where it exists. You usually do better by working one good piece of habitat inside ${lowerFirst(entry.analysis.nativeRange)} than by covering too much ground.`,
        locations,
        tips: getFieldTips(entry)
    };
}

export function getSpeciesSpottingContent(entry: SpeciesEntry): SpeciesSpottingContent {
    const kept = keptWhere(entry);
    if (kept === "people") return buildDomesticSpotting(entry);
    if (kept === "tank") return buildTankSpotting(entry);
    if (kept === "host") return buildHostSpotting(entry);
    return buildFallbackSpotting(entry);
}
