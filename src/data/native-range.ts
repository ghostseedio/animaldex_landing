import type {SpeciesEntry} from "@/data/species";
import {rangeRegionsOf} from "@/lib/animal-range-regions";

export type NativeRangeTier = "specific_land" | "marine" | "broad_land";

export type NativeRangeRegionKey =
    | "north_america"
    | "south_america"
    | "europe"
    | "north_africa_middle_east"
    | "sub_saharan_africa"
    | "central_asia"
    | "south_asia"
    | "southeast_asia"
    | "east_asia"
    | "australia_oceania"
    | "arctic_antarctic"
    | "domestic_global"
    | "west_java"
    | "east_java"
    | "java"
    | "bali"
    | "sumatra"
    | "borneo"
    | "scotland"
    | "northern_thailand"
    | "southern_thailand"
    | "tasmania"
    | "north_atlantic"
    | "south_atlantic"
    | "north_pacific"
    | "south_pacific"
    | "indian_ocean"
    | "southern_ocean"
    | "mediterranean"
    | "red_sea"
    | "coral_triangle"
    | "arctic_ocean"
    | "southeast_asia_coastal"
    | "australia_coastal";

export type NativeRangeDescriptor = {
    regions: NativeRangeRegionKey[];
    rangeTier: NativeRangeTier;
    usesCombinedLandAndMarineOverlays: boolean;
    labelOverride: string | null;
    habitatText: string | null;
};

export type NativeRangePresentation =
    | {kind: "hidden"}
    | {kind: "textOnly"; title: string; body: string | null}
    | {kind: "mapped"; descriptor: NativeRangeDescriptor};

type NativeRangeMapping = {
    specificLandRegions: NativeRangeRegionKey[];
    marineRegions: NativeRangeRegionKey[];
    broadLandRegions: NativeRangeRegionKey[];
    combineLandAndMarine: boolean;
    labelOverride: string | null;
};

const REGION_LABELS: Record<NativeRangeRegionKey, string> = {
    north_america: "North America",
    south_america: "South America",
    europe: "Europe",
    north_africa_middle_east: "North Africa & Middle East",
    sub_saharan_africa: "Sub-Saharan Africa",
    central_asia: "Central Asia",
    south_asia: "South Asia",
    southeast_asia: "Southeast Asia",
    east_asia: "East Asia",
    australia_oceania: "Australia & Oceania",
    arctic_antarctic: "Arctic & Antarctic",
    domestic_global: "Domesticated worldwide",
    west_java: "West Java",
    east_java: "East Java",
    java: "Java",
    bali: "Bali",
    sumatra: "Sumatra",
    borneo: "Borneo",
    scotland: "Scotland",
    northern_thailand: "Northern Thailand",
    southern_thailand: "Southern Thailand",
    tasmania: "Tasmania",
    north_atlantic: "North Atlantic",
    south_atlantic: "South Atlantic",
    north_pacific: "North Pacific",
    south_pacific: "South Pacific",
    indian_ocean: "Indian Ocean",
    southern_ocean: "Southern Ocean",
    mediterranean: "Mediterranean",
    red_sea: "Red Sea",
    coral_triangle: "Coral Triangle",
    arctic_ocean: "Arctic Ocean",
    southeast_asia_coastal: "Southeast Asia Coastal",
    australia_coastal: "Australia Coastal"
};

const REGION_KEYS_BY_NAME = new Map(Object.entries(REGION_LABELS).map(([key, name]) => [name, key as NativeRangeRegionKey] as const));

/** The map regions of a range that is no more than their names ("Southeast Asia", "Europe, Central Asia"), or null for any other text. */
export function nativeRangeRegionsNamed(range: string): NativeRangeRegionKey[] | null {
    const keys = range.split(", ").map((name) => REGION_KEYS_BY_NAME.get(name.trim()));
    return keys.every(Boolean) ? keys as NativeRangeRegionKey[] : null;
}

const REGION_TIERS: Record<NativeRangeRegionKey, NativeRangeTier> = {
    north_america: "broad_land",
    south_america: "broad_land",
    europe: "broad_land",
    north_africa_middle_east: "broad_land",
    sub_saharan_africa: "broad_land",
    central_asia: "broad_land",
    south_asia: "broad_land",
    southeast_asia: "broad_land",
    east_asia: "broad_land",
    australia_oceania: "broad_land",
    arctic_antarctic: "broad_land",
    domestic_global: "broad_land",
    west_java: "specific_land",
    east_java: "specific_land",
    java: "specific_land",
    bali: "specific_land",
    sumatra: "specific_land",
    borneo: "specific_land",
    scotland: "specific_land",
    northern_thailand: "specific_land",
    southern_thailand: "specific_land",
    tasmania: "specific_land",
    north_atlantic: "marine",
    south_atlantic: "marine",
    north_pacific: "marine",
    south_pacific: "marine",
    indian_ocean: "marine",
    southern_ocean: "marine",
    mediterranean: "marine",
    red_sea: "marine",
    coral_triangle: "marine",
    arctic_ocean: "marine",
    southeast_asia_coastal: "marine",
    australia_coastal: "marine"
};

const REGION_ACCENTS: Record<NativeRangeRegionKey, string> = {
    north_america: "rgba(34, 211, 238, 0.92)",
    south_america: "rgba(74, 222, 128, 0.92)",
    europe: "rgba(96, 165, 250, 0.92)",
    north_africa_middle_east: "rgba(251, 146, 60, 0.92)",
    sub_saharan_africa: "rgba(250, 204, 21, 0.92)",
    central_asia: "rgba(129, 140, 248, 0.92)",
    south_asia: "rgba(52, 211, 153, 0.92)",
    southeast_asia: "rgba(45, 212, 191, 0.92)",
    east_asia: "rgba(244, 114, 182, 0.88)",
    australia_oceania: "rgba(192, 132, 252, 0.88)",
    arctic_antarctic: "rgba(255, 255, 255, 0.82)",
    domestic_global: "rgba(56, 189, 248, 0.9)",
    west_java: "rgba(45, 212, 191, 0.92)",
    east_java: "rgba(45, 212, 191, 0.92)",
    java: "rgba(45, 212, 191, 0.92)",
    bali: "rgba(45, 212, 191, 0.92)",
    sumatra: "rgba(45, 212, 191, 0.92)",
    borneo: "rgba(45, 212, 191, 0.92)",
    scotland: "rgba(96, 165, 250, 0.9)",
    northern_thailand: "rgba(52, 211, 153, 0.9)",
    southern_thailand: "rgba(52, 211, 153, 0.9)",
    tasmania: "rgba(192, 132, 252, 0.9)",
    north_atlantic: "rgba(34, 211, 238, 0.85)",
    south_atlantic: "rgba(34, 211, 238, 0.85)",
    north_pacific: "rgba(129, 140, 248, 0.9)",
    south_pacific: "rgba(129, 140, 248, 0.9)",
    indian_ocean: "rgba(96, 165, 250, 0.88)",
    southern_ocean: "rgba(255, 255, 255, 0.8)",
    mediterranean: "rgba(251, 146, 60, 0.88)",
    red_sea: "rgba(248, 113, 113, 0.85)",
    coral_triangle: "rgba(244, 114, 182, 0.86)",
    arctic_ocean: "rgba(34, 211, 238, 0.7)",
    southeast_asia_coastal: "rgba(45, 212, 191, 0.82)",
    australia_coastal: "rgba(45, 212, 191, 0.82)"
};

const AVAILABLE_VECTOR_REGIONS = new Set<NativeRangeRegionKey>([
    "north_america",
    "south_america",
    "europe",
    "north_africa_middle_east",
    "sub_saharan_africa",
    "central_asia",
    "south_asia",
    "southeast_asia",
    "east_asia",
    "australia_oceania",
    "arctic_antarctic",
    "arctic_ocean",
    "southern_ocean",
    "indian_ocean",
    "coral_triangle",
    "southeast_asia_coastal",
    "australia_coastal"
]);

const REGION_OVERLAY_FALLBACKS: Partial<Record<NativeRangeRegionKey, NativeRangeRegionKey>> = {
    arctic_ocean: "arctic_antarctic",
    southern_ocean: "arctic_antarctic"
};

export const DIRECTORY_NATIVE_RANGE_REGION_KEYS: NativeRangeRegionKey[] = [
    "north_america",
    "south_america",
    "europe",
    "north_africa_middle_east",
    "sub_saharan_africa",
    "central_asia",
    "south_asia",
    "southeast_asia",
    "east_asia",
    "australia_oceania",
    "arctic_antarctic"
];

const REGION_FILTER_ALIASES: Partial<Record<NativeRangeRegionKey, NativeRangeRegionKey[]>> = {
    europe: ["scotland"],
    north_africa_middle_east: ["red_sea", "mediterranean"],
    southeast_asia: [
        "west_java",
        "east_java",
        "java",
        "bali",
        "sumatra",
        "borneo",
        "northern_thailand",
        "southern_thailand",
        "southeast_asia_coastal",
        "coral_triangle"
    ],
    australia_oceania: ["tasmania", "australia_coastal", "coral_triangle"],
    arctic_antarctic: ["arctic_ocean", "southern_ocean"]
};

/**
 * The drawings' version, part of their address: Cloudflare and browsers keep /images for seven days, so a drawing that
 * changes needs a new number here (web-public-pass.test.ts watches the files).
 */
const DRAWINGS = "?v=2";

export const NATIVE_RANGE_WORLD_BASE_ASSET = `/images/native-range/world_base.svg${DRAWINGS}`;

function nativeRangeMapping({
    specific = [],
    marine = [],
    broad = [],
    combineLandAndMarine = false,
    labelOverride = null
}: {
    specific?: NativeRangeRegionKey[];
    marine?: NativeRangeRegionKey[];
    broad?: NativeRangeRegionKey[];
    combineLandAndMarine?: boolean;
    labelOverride?: string | null;
}): NativeRangeMapping {
    return {
        specificLandRegions: specific,
        marineRegions: marine,
        broadLandRegions: broad,
        combineLandAndMarine,
        labelOverride
    };
}

function dedupeRegions(regions: NativeRangeRegionKey[]) {
    return regions.reduce<NativeRangeRegionKey[]>((result, region) => {
        if (!result.includes(region)) {
            result.push(region);
        }

        return result;
    }, []);
}

/**
 * The land of a range. A small place ("Tasmania") has no shape of its own, so beside the large region it lies in only
 * the large one is kept: that one is drawn, and holds the small place. The other way round the hooded crow of Europe,
 * Scotland and the Middle East was shown in Scotland alone.
 */
function landRegionsOf({specificLandRegions, broadLandRegions}: NativeRangeMapping) {
    const lone = specificLandRegions.filter((place) => !broadLandRegions.some((region) => REGION_FILTER_ALIASES[region]?.includes(place)));
    return dedupeRegions([...broadLandRegions, ...lone]);
}

function resolveRegionsFromMapping(mapping: NativeRangeMapping) {
    const landTier: NativeRangeTier = mapping.broadLandRegions.length > 0 ? "broad_land" : "specific_land";

    if (mapping.combineLandAndMarine) {
        const landRegions = landRegionsOf(mapping);

        if (landRegions.length > 0 && mapping.marineRegions.length > 0) {
            return {
                regions: dedupeRegions([...landRegions, ...mapping.marineRegions]),
                rangeTier: landTier,
                usesCombinedLandAndMarineOverlays: true
            };
        }
    }

    if (mapping.specificLandRegions.length > 0) {
        return {
            regions: landRegionsOf(mapping),
            rangeTier: landTier,
            usesCombinedLandAndMarineOverlays: false
        };
    }

    if (mapping.marineRegions.length > 0) {
        return {
            regions: dedupeRegions(mapping.marineRegions),
            rangeTier: "marine" as NativeRangeTier,
            usesCombinedLandAndMarineOverlays: false
        };
    }

    if (mapping.broadLandRegions.length > 0) {
        return {
            regions: dedupeRegions(mapping.broadLandRegions),
            rangeTier: "broad_land" as NativeRangeTier,
            usesCombinedLandAndMarineOverlays: false
        };
    }

    return null;
}

function descriptorFromMapping(mapping: NativeRangeMapping, habitatText: string | null): NativeRangeDescriptor | null {
    const resolved = resolveRegionsFromMapping(mapping);

    if (!resolved) {
        return null;
    }

    return {
        regions: resolved.regions,
        rangeTier: resolved.rangeTier,
        usesCombinedLandAndMarineOverlays: resolved.usesCombinedLandAndMarineOverlays,
        labelOverride: mapping.labelOverride,
        habitatText
    };
}

function getCandidateTokens(entry: SpeciesEntry) {
    return [
        entry.normalizedIdentityKey,
        entry.analysis.scientificName,
        entry.name,
        entry.slug
    ]
        .map((token) => token?.trim().toLowerCase())
        .filter((token): token is string => Boolean(token));
}

/** Dogs, cats and their breeds, by name: whole names, because "cat" also stands in "Lemur catta", "catfish" and "truncatus". */
const DOMESTIC_NAME = /^(?:(?:domestic|house|pet) )?(?:dog|cat)$|^(?:canis lupus familiaris|canis familiaris|felis catus)\b|\b(?:dachshund|samoyed|golden retriever|poodle|persian cat|siamese cat|maine coon)\b|\b(?:labrador|bulldog)$/;

function shouldTreatAsDomesticated(entry: SpeciesEntry, descriptor: NativeRangeDescriptor | null) {
    if (getCandidateTokens(entry).some((token) => DOMESTIC_NAME.test(token.replace(/[_-]+/g, " ")))) {
        return true;
    }

    return descriptor === null && entry.analysis.category.toLowerCase().includes("domestic");
}

/**
 * Field guides written by the catalog pipeline prefix `typical_habitat` with an
 * explicit `Native range keys: a, b.` line. Those keys are already canonical
 * region keys, so they are authoritative and beat prose keyword matching —
 * which otherwise misses any species whose habitat text names no geography
 * (e.g. Northern Pig-tailed Macaque, keyed southeast_asia but described only as
 * "tropical and subtropical forests, forest edges, bamboo areas").
 */
function readDeclaredRangeKeys(text: string): NativeRangeRegionKey[] {
    const match = /native range keys:\s*([^.]+)\./i.exec(text);
    if (!match) return [];

    const keys: NativeRangeRegionKey[] = [];
    for (const raw of match[1].split(",")) {
        const key = raw.trim().toLowerCase();
        if (key && isAnyNativeRangeRegionKey(key) && !keys.includes(key)) {
            keys.push(key);
        }
    }

    return keys;
}

const DECLARED_KEYS_LINE = /^\s*native range keys:\s*([^.]*)\.\s*/i;

/**
 * The catalog's `Native range keys: north_america, south_asia.` prefix is
 * machine data, but it arrives inside `typical_habitat`, which is also the
 * page's habitat and native-range copy. Move the keys to `nativeRangeKeys` and
 * leave readers the prose; a field that was only keys becomes region names.
 */
export function withReadableRangeText(analysis: SpeciesEntry["analysis"]): SpeciesEntry["analysis"] {
    const habitat = DECLARED_KEYS_LINE.exec(analysis.habitat);
    const nativeRange = DECLARED_KEYS_LINE.exec(analysis.nativeRange);
    const declared = habitat ?? nativeRange;
    if (!declared) return analysis;

    const keys = readDeclaredRangeKeys(declared[0]);
    const regionNames = keys.map((key) => REGION_LABELS[key]).join(", ");
    const readable = (text: string, match: RegExpExecArray | null) => {
        if (!match) return text;
        return text.slice(match[0].length).trim() || regionNames || text;
    };

    return {
        ...analysis,
        habitat: readable(analysis.habitat, habitat),
        // The native-range fact reads better as the regions than as habitat prose.
        nativeRange: nativeRange && regionNames ? regionNames : readable(analysis.nativeRange, nativeRange),
        nativeRangeKeys: analysis.nativeRangeKeys ?? keys
    };
}

function mappingFromDeclaredKeys(keys: NativeRangeRegionKey[]): NativeRangeMapping | null {
    if (!keys.length) return null;

    const specific = keys.filter((key) => REGION_TIERS[key] === "specific_land");
    const marine = keys.filter((key) => REGION_TIERS[key] === "marine");
    const broad = keys.filter((key) => REGION_TIERS[key] === "broad_land");

    if (!specific.length && !marine.length && !broad.length) return null;

    return nativeRangeMapping({
        specific,
        marine,
        broad,
        // Both halves present means the animal genuinely spans land and water.
        combineLandAndMarine: marine.length > 0 && (broad.length > 0 || specific.length > 0)
    });
}

function buildDescriptor(entry: SpeciesEntry, habitatText: string | null): NativeRangeDescriptor | null {
    const tokens = getCandidateTokens(entry);
    const habitatTokens = [
        habitatText,
        entry.analysis.nativeRange?.trim() ? entry.analysis.nativeRange.trim() : null
    ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
    const matches = (fragments: string[]) => tokens.some((token) => fragments.some((fragment) => token.includes(fragment)));
    // "Sub-Saharan" is the other half of Africa, not the Sahara.
    const containsFragment = (fragment: string) => (fragment === "sahara" ? habitatTokens.replace(/sub-saharan/g, "") : habitatTokens).includes(fragment);
    const isNegatedFragment = (fragment: string) => [
        `except ${fragment}`,
        `excluding ${fragment}`,
        `not ${fragment}`,
        `outside ${fragment}`
    ].some((pattern) => habitatTokens.includes(pattern));
    const habitatMatches = (fragments: string[]) => fragments.some((fragment) => containsFragment(fragment) && !isNegatedFragment(fragment));

    // Regions set by hand win over the catalog's keys, and those over prose inference. Entries built by
    // `withReadableRangeText` carry the catalog's keys parsed; older text still has the line.
    const parsedKeys = (rangeRegionsOf(entry.slug) ?? entry.analysis.nativeRangeKeys ?? []).filter(isAnyNativeRangeRegionKey);
    const declaredMapping = mappingFromDeclaredKeys(parsedKeys.length ? parsedKeys : readDeclaredRangeKeys(habitatTokens));
    if (declaredMapping) {
        return descriptorFromMapping(declaredMapping, habitatText);
    }

    const combinedIdentityMappings: Array<[string[], NativeRangeMapping]> = [
        [
            ["crocodylus porosus", "saltwater crocodile"],
            nativeRangeMapping({
                marine: ["southeast_asia_coastal", "australia_coastal"],
                broad: ["southeast_asia", "australia_oceania"],
                combineLandAndMarine: true
            })
        ],
        [
            ["enhydra lutris", "sea otter"],
            nativeRangeMapping({
                marine: ["north_pacific"],
                broad: ["north_america"],
                combineLandAndMarine: true
            })
        ]
    ];

    const specificIdentityMappings: Array<[string[], NativeRangeMapping]> = [
        [["rhinoceros sondaicus", "javan rhinoceros"], nativeRangeMapping({specific: ["west_java"]})],
        [["leucopsar rothschildi", "bali myna"], nativeRangeMapping({specific: ["bali"]})],
        [["sarcophilus harrisii", "tasmanian devil"], nativeRangeMapping({specific: ["tasmania"]})],
        [["pongo pygmaeus", "bornean orangutan", "borneo orangutan"], nativeRangeMapping({specific: ["borneo"]})],
        [["pongo abelii", "sumatran orangutan"], nativeRangeMapping({specific: ["sumatra"]})],
        [["felis silvestris grampia", "scottish wildcat"], nativeRangeMapping({specific: ["scotland"]})]
    ];

    const marineIdentityMappings: Array<[string[], NativeRangeMapping]> = [
        [["amphiprion", "clownfish", "anemonefish"], nativeRangeMapping({marine: ["coral_triangle"]})],
        [["dugong dugon", "dugong"], nativeRangeMapping({marine: ["indian_ocean", "coral_triangle", "australia_coastal"]})],
        [
            ["chelonia mydas", "eretmochelys imbricata", "green sea turtle", "hawksbill turtle", "sea turtle"],
            nativeRangeMapping({marine: ["indian_ocean", "coral_triangle", "southeast_asia_coastal", "australia_coastal"]})
        ],
        [
            ["carcharodon carcharias", "great white shark"],
            nativeRangeMapping({marine: ["north_pacific", "south_pacific", "north_atlantic", "south_atlantic", "indian_ocean", "southern_ocean"]})
        ],
        [["penguin", "aptenodytes", "pygoscelis"], nativeRangeMapping({marine: ["southern_ocean"]})]
    ];

    const broadIdentityMappings: Array<[string[], NativeRangeMapping]> = [
        [[
            "tyto alba",
            "barn owl",
            "cosmopolitan owl",
            "widely distributed owl"
        ], nativeRangeMapping({
            broad: [
                "north_america",
                "south_america",
                "europe",
                "north_africa_middle_east",
                "sub_saharan_africa",
                "central_asia",
                "south_asia",
                "southeast_asia",
                "east_asia",
                "australia_oceania"
            ],
            labelOverride: "Near-global land range"
        })],
        [["panthera leo", "lion"], nativeRangeMapping({broad: ["sub_saharan_africa"]})],
        [["giraffa", "giraffe"], nativeRangeMapping({broad: ["sub_saharan_africa"]})],
        [["african elephant", "loxodonta africana"], nativeRangeMapping({broad: ["sub_saharan_africa"]})],
        [["white rhinoceros", "black rhinoceros", "ceratotherium", "diceros"], nativeRangeMapping({broad: ["sub_saharan_africa"]})],
        [["zebra", "equus quagga"], nativeRangeMapping({broad: ["sub_saharan_africa"]})],
        [["gorilla", "pan troglodytes", "chimpanzee", "bonobo", "pan paniscus", "okapia"], nativeRangeMapping({broad: ["sub_saharan_africa"]})],
        [["meerkat", "suricata suricatta", "suricata"], nativeRangeMapping({broad: ["sub_saharan_africa"]})],
        [["panthera tigris", "tiger"], nativeRangeMapping({broad: ["south_asia", "southeast_asia", "east_asia"]})],
        [["elephas maximus", "asian elephant"], nativeRangeMapping({broad: ["south_asia", "southeast_asia"]})],
        [["orangutan", "pongo"], nativeRangeMapping({broad: ["southeast_asia"]})],
        [["komodo", "varanus komodoensis"], nativeRangeMapping({broad: ["southeast_asia"]})],
        [["tapirus indicus", "malayan tapir"], nativeRangeMapping({broad: ["southeast_asia"]})],
        [["ailuropoda melanoleuca", "giant panda", "panda"], nativeRangeMapping({broad: ["east_asia"]})],
        [["red-crowned crane"], nativeRangeMapping({broad: ["east_asia"]})],
        [["amur leopard", "panthera pardus orientalis"], nativeRangeMapping({broad: ["east_asia"]})],
        [["canis lupus", "gray wolf", "grey wolf", "wolf"], nativeRangeMapping({broad: ["north_america", "europe", "central_asia"]})],
        [["vulpes vulpes", "red fox"], nativeRangeMapping({broad: ["north_america", "europe", "central_asia"]})],
        [["moose", "alces alces"], nativeRangeMapping({broad: ["north_america", "europe", "central_asia"]})],
        [["ursus arctos", "brown bear"], nativeRangeMapping({broad: ["north_america", "europe", "central_asia"]})],
        [["bison", "bison bison"], nativeRangeMapping({broad: ["north_america"]})],
        [["raccoon", "procyon lotor"], nativeRangeMapping({broad: ["north_america"]})],
        [["lynx canadensis", "canada lynx", "american black bear"], nativeRangeMapping({broad: ["north_america"]})],
        [["panthera onca", "jaguar"], nativeRangeMapping({broad: ["south_america"]})],
        [["capybara", "hydrochoerus"], nativeRangeMapping({broad: ["south_america"]})],
        [["alpaca", "vicugna pacos", "llama", "guanaco", "vicuna", "vicuña", "andean condor"], nativeRangeMapping({broad: ["south_america"]})],
        [["kangaroo", "macropus"], nativeRangeMapping({broad: ["australia_oceania"]})],
        [["koala", "phascolarctos"], nativeRangeMapping({broad: ["australia_oceania"]})],
        [["wombat", "echidna"], nativeRangeMapping({broad: ["australia_oceania"]})],
        [["polar bear", "ursus maritimus", "walrus", "narwhal", "arctic fox"], nativeRangeMapping({broad: ["arctic_antarctic"]})],
        [["dromedary", "camelus dromedarius"], nativeRangeMapping({broad: ["north_africa_middle_east"]})],
        [["arabian oryx", "fennec fox"], nativeRangeMapping({broad: ["north_africa_middle_east"]})],
        [["snow leopard", "uncia uncia"], nativeRangeMapping({broad: ["central_asia"]})],
        [["saiga", "camelus bactrianus", "bactrian camel"], nativeRangeMapping({broad: ["central_asia"]})],
        [["european badger", "meles meles", "roe deer"], nativeRangeMapping({broad: ["europe"]})]
    ];

    const combinedHabitatMappings: Array<[string[], NativeRangeMapping]> = [
        [
            ["mangrove coast", "estuary coast", "coastal mangrove"],
            nativeRangeMapping({
                marine: ["southeast_asia_coastal"],
                broad: ["southeast_asia"],
                combineLandAndMarine: true
            })
        ],
        [
            ["temperate kelp coast", "rocky temperate coast"],
            nativeRangeMapping({
                marine: ["north_pacific"],
                broad: ["north_america"],
                combineLandAndMarine: true
            })
        ]
    ];

    const specificHabitatMappings: Array<[string[], NativeRangeMapping]> = [
        [["west java"], nativeRangeMapping({specific: ["west_java"]})],
        [["east java"], nativeRangeMapping({specific: ["east_java"]})],
        [["northern thailand"], nativeRangeMapping({specific: ["northern_thailand"]})],
        [["southern thailand"], nativeRangeMapping({specific: ["southern_thailand"]})],
        [["scotland"], nativeRangeMapping({specific: ["scotland"]})],
        [["tasmania"], nativeRangeMapping({specific: ["tasmania"]})],
        [["sumatra"], nativeRangeMapping({specific: ["sumatra"]})],
        [["borneo"], nativeRangeMapping({specific: ["borneo"]})],
        [["bali"], nativeRangeMapping({specific: ["bali"]})],
        [["java island", "on java", " java "], nativeRangeMapping({specific: ["java"]})]
    ];

    const marineHabitatMappings: Array<[string[], NativeRangeMapping]> = [
        [["indian ocean"], nativeRangeMapping({marine: ["indian_ocean"]})],
        [["coral triangle"], nativeRangeMapping({marine: ["coral_triangle"]})],
        [["southern ocean"], nativeRangeMapping({marine: ["southern_ocean"]})],
        [["north atlantic"], nativeRangeMapping({marine: ["north_atlantic"]})],
        [["south atlantic"], nativeRangeMapping({marine: ["south_atlantic"]})],
        [["north pacific"], nativeRangeMapping({marine: ["north_pacific"]})],
        [["south pacific"], nativeRangeMapping({marine: ["south_pacific"]})],
        [["mediterranean sea", "mediterranean"], nativeRangeMapping({marine: ["mediterranean"]})],
        [["red sea"], nativeRangeMapping({marine: ["red_sea"]})],
        [["arctic ocean"], nativeRangeMapping({marine: ["arctic_ocean"]})],
        [["southeast asia coastal"], nativeRangeMapping({marine: ["southeast_asia_coastal"]})],
        [["australia coastal"], nativeRangeMapping({marine: ["australia_coastal"]})]
    ];

    const broadHabitatMappings: Array<[string[], NativeRangeMapping]> = [
        [[
            "every continent except antarctica",
            "all continents except antarctica",
            "found on every continent except antarctica",
            "worldwide except antarctica",
            "worldwide except antarctic"
        ], nativeRangeMapping({
            broad: [
                "north_america",
                "south_america",
                "europe",
                "north_africa_middle_east",
                "sub_saharan_africa",
                "central_asia",
                "south_asia",
                "southeast_asia",
                "east_asia",
                "australia_oceania"
            ],
            labelOverride: "Near-global land range"
        })],
        [["north america", "canada", "united states", "alaska"], nativeRangeMapping({broad: ["north_america"]})],
        [["south america", "amazon", "andes", "patagonia"], nativeRangeMapping({broad: ["south_america"]})],
        [["europe", "scandinavia", "iberian", "mediterranean europe"], nativeRangeMapping({broad: ["europe"]})],
        [["north africa", "middle east", "arabian peninsula", "sahara"], nativeRangeMapping({broad: ["north_africa_middle_east"]})],
        [["sub-saharan africa", "savanna", "serengeti", "congo", "southern africa", "kalahari", "namib"], nativeRangeMapping({broad: ["sub_saharan_africa"]})],
        [
            ["tropical rainforest", "tropical rainforests", "lowland forest", "lowland forests"],
            nativeRangeMapping({
                broad: ["south_america", "sub_saharan_africa", "southeast_asia"],
                labelOverride: "Tropical rainforest belt"
            })
        ],
        [["central asia", "steppe", "mongolia", "kazakhstan", "tian shan"], nativeRangeMapping({broad: ["central_asia"]})],
        [["south asia", "india", "nepal", "bangladesh", "sri lanka"], nativeRangeMapping({broad: ["south_asia"]})],
        [["southeast asia", "indochina", "mekong"], nativeRangeMapping({broad: ["southeast_asia"]})],
        [["east asia", "china", "japan", "korea", "manchuria"], nativeRangeMapping({broad: ["east_asia"]})],
        [["australia", "oceania", "new guinea"], nativeRangeMapping({broad: ["australia_oceania"]})],
        [["arctic", "antarctic", "polar", "tundra"], nativeRangeMapping({broad: ["arctic_antarctic"]})]
    ];

    for (const mappings of [combinedIdentityMappings, specificIdentityMappings, marineIdentityMappings, broadIdentityMappings]) {
        const matched = mappings.find(([fragments]) => matches(fragments));

        if (matched) {
            const descriptor = descriptorFromMapping(matched[1], habitatText);

            if (descriptor) {
                return descriptor;
            }
        }
    }

    for (const mappings of [combinedHabitatMappings, specificHabitatMappings, marineHabitatMappings, broadHabitatMappings]) {
        const matched = mappings.find(([fragments]) => habitatMatches(fragments));

        if (matched) {
            const descriptor = descriptorFromMapping(matched[1], habitatText);

            if (descriptor) {
                return descriptor;
            }
        }
    }

    return null;
}

export function resolveNativeRangePresentation(entry: SpeciesEntry): NativeRangePresentation {
    const habitatText = entry.analysis.habitat.trim() ? entry.analysis.habitat.trim() : null;
    const descriptor = buildDescriptor(entry, habitatText);

    if (shouldTreatAsDomesticated(entry, descriptor)) {
        return {
            kind: "textOnly",
            title: REGION_LABELS.domestic_global,
            body: habitatText
        };
    }

    if (!descriptor) {
        return {kind: "hidden"};
    }

    return {
        kind: "mapped",
        descriptor
    };
}

export function getNativeRangeTierLabel(descriptor: NativeRangeDescriptor) {
    if (descriptor.usesCombinedLandAndMarineOverlays) {
        switch (descriptor.rangeTier) {
            case "specific_land":
                return "Specific land + marine range";
            case "marine":
                return "Marine range";
            default:
                return "Broad land + marine range";
        }
    }

    switch (descriptor.rangeTier) {
        case "specific_land":
            return "Specific land range";
        case "marine":
            return "Marine range";
        default:
            return "Broad land range";
    }
}

export function getNativeRangeRegionLabel(region: NativeRangeRegionKey) {
    return REGION_LABELS[region];
}

/** A region's name for one animal: a house fly lives with people everywhere, but nobody has domesticated it. */
export function getNativeRangeRegionLabelFor(entry: SpeciesEntry, region: NativeRangeRegionKey) {
    return region === "domestic_global" && !/domestic/i.test(entry.analysis.nativeRange) ? "Worldwide with people" : getNativeRangeRegionLabel(region);
}

export function getNativeRangeAccent(region: NativeRangeRegionKey) {
    return REGION_ACCENTS[region];
}

export function getNativeRangeOverlayAssetPath(region: NativeRangeRegionKey) {
    const resolvedRegion = AVAILABLE_VECTOR_REGIONS.has(region)
        ? region
        : REGION_OVERLAY_FALLBACKS[region];

    if (!resolvedRegion) {
        return null;
    }

    return `/images/native-range/range_${resolvedRegion}.svg${DRAWINGS}`;
}

export function getAvailableNativeRangeRegions(regions: NativeRangeRegionKey[]) {
    return regions.filter((region) => Boolean(getNativeRangeOverlayAssetPath(region)));
}

export function getNativeRangeDisplayLabel(descriptor: NativeRangeDescriptor) {
    if (descriptor.labelOverride) {
        return descriptor.labelOverride;
    }

    return descriptor.regions.map((region) => getNativeRangeRegionLabel(region)).join(", ");
}

export function getNativeRangeRegionTier(region: NativeRangeRegionKey) {
    return REGION_TIERS[region];
}

export function getDirectoryNativeRangeRegions() {
    return DIRECTORY_NATIVE_RANGE_REGION_KEYS;
}

function isAnyNativeRangeRegionKey(value: string): value is NativeRangeRegionKey {
    return Object.prototype.hasOwnProperty.call(REGION_TIERS, value);
}

export function isNativeRangeRegionKey(value: string): value is NativeRangeRegionKey {
    return (DIRECTORY_NATIVE_RANGE_REGION_KEYS as string[]).includes(value);
}

export function speciesMatchesNativeRangeRegion(entry: SpeciesEntry, region: NativeRangeRegionKey) {
    const presentation = resolveNativeRangePresentation(entry);

    if (presentation.kind !== "mapped") {
        return false;
    }

    const acceptedRegions = new Set<NativeRangeRegionKey>([
        region,
        ...(REGION_FILTER_ALIASES[region] ?? [])
    ]);

    return presentation.descriptor.regions.some((descriptorRegion) => acceptedRegions.has(descriptorRegion));
}
