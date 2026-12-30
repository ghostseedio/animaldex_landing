import {getNativeRangeRegionTier, type NativeRangeRegionKey} from "@/data/native-range";

/**
 * The places that a range text names, which of them its map leaves out, and what the map shows beyond them. The two stand
 * side by side on an animal's page, so a text of "Eastern and southern Africa" beside a map of Europe and North America is
 * a mistake that everybody sees (the aardwolf, until Dec 2026). Read by scripts/checkRangeMaps.mts and by the tests, never
 * by a page.
 *
 * Seas are left out: a text names them for coasts and islands too ("Pacific islands").
 */
export type NamedPlace = {name: string; shownBy: NativeRangeRegionKey[]};

const SOUTHEAST_ASIA: NativeRangeRegionKey[] = ["southeast_asia", "southeast_asia_coastal", "coral_triangle"];
const AUSTRALIA: NativeRangeRegionKey[] = ["australia_oceania", "australia_coastal"];
const POLAR: NativeRangeRegionKey[] = ["arctic_antarctic", "arctic_ocean", "southern_ocean"];
const AMERICAS: NativeRangeRegionKey[] = ["north_america", "south_america"];
const EUROPE: NativeRangeRegionKey[] = ["europe"];
const ISLANDS: NativeRangeRegionKey[] = ["java", "west_java", "east_java", "bali", "sumatra", "borneo"];
const ASIA: NativeRangeRegionKey[] = ["north_africa_middle_east", "central_asia", "south_asia", "east_asia", ...SOUTHEAST_ASIA, ...ISLANDS];

/** Any one of the regions shows the place. The first name that fits is taken, so a name inside another one comes later. */
const PLACES: Array<[string, NativeRangeRegionKey[]]> = [
    // Names that hold the name of another place.
    ["Papua New Guinea|New Guinea|New Zealand|New Caledonia|Solomon Islands|Lord Howe Island|Pacific islands", ["australia_oceania", "coral_triangle"]],
    // New Guinea counts as Oceania, whichever country owns it: see the note in src/data/animal-range-regions.json.
    ["Raja Ampat Islands(?:, Indonesia)?|West Papua", ["australia_oceania"]],
    ["Bali(?:, Indonesia)?", [...SOUTHEAST_ASIA, "bali"]],
    ["Java(?:, Indonesia)?", [...SOUTHEAST_ASIA, "java", "west_java", "east_java"]],
    ["Sumatra(?:, Indonesia)?", [...SOUTHEAST_ASIA, "sumatra"]],
    ["Borneo", [...SOUTHEAST_ASIA, "borneo"]],
    ["Tasmania(?:, Australia)?", ["tasmania", "australia_oceania"]],
    ["(?:northern|southern) Thailand", ["southeast_asia", "northern_thailand", "southern_thailand"]],
    ["European Russia", ["europe", "central_asia"]],
    ["Russian Far East|Far East", ["central_asia", "east_asia"]],
    ["(?:South|East) China Sea|Java Sea|Arabian Sea|Gulf of Mexico|Indian Ocean|Indian and Pacific Oceans?|South Georgia", []],
    ["South Africa|Equatorial Guinea|Central African Republic", ["sub_saharan_africa"]],
    ["Christmas Island", ["australia_oceania", "southeast_asia"]],
    // Parts of the world.
    ["Middle East|Near East|Arabian Peninsula|Arabian?|Levant|Anatolia|Caucasus|Asia Minor", ["north_africa_middle_east"]],
    ["Indian subcontinent|Western Ghats|Assam", ["south_asia"]],
    ["Himalayas?|Himalayan|Tibetan|Tibet", ["south_asia", "east_asia"]],
    ["Indochina|Mekong|Malay Peninsula|Peninsular Malaysia|Lesser Sunda Islands|Sulawesi", SOUTHEAST_ASIA],
    ["Caribbean|West Indies|Greater Antilles|Central America", ["north_america"]],
    ["Amazon(?:ian)?|Andes|Andean|Patagonia|Gal[aá]pagos", ["south_america"]],
    ["Iberian Peninsula|Iberia|Balkans|Pyrenees|Alps|Scandinavia|Britain|British Isles", EUROPE],
    ["Scotland", ["scotland", "europe"]],
    ["Congo Basin|Sahel|Kalahari|Namib", ["sub_saharan_africa"]],
    ["Australasia|Oceania|Queensland|Australian?", AUSTRALIA],
    ["(?:sub-?)?Antarctica?", POLAR],
    ["(?<!sub-?)Arctic", POLAR],
    // Countries, by the region of the map that draws them (scripts/generateNativeRangeWebAssets.mjs).
    ["Belize|Bermuda|Canada|Costa Rica|Cuba|Dominican Republic|El Salvador|Greenland|Guatemala|Haiti|Hispaniola|Honduras|Jamaica|Mexico|Nicaragua|Panama|Puerto Rico|Bahamas|Trinidad|Virgin Islands|United States|USA|Alaska|Hawai[iʻ']*i|California|Florida|Texas", ["north_america"]],
    ["Argentina|Bolivia|Brazil|Chile|Colombia|Ecuador|Falkland Islands|French Guiana|Guyana|Paraguay|Peru|Suriname|Uruguay|Venezuela", ["south_america"]],
    ["Albania|Austria|Belarus|Belgium|Bosnia|Bulgaria|Croatia|Czech Republic|Denmark|Estonia|Finland|France|Germany|Greece|Hungary|Iceland|Ireland|Italy|Kosovo|Latvia|Lithuania|Luxembourg|Macedonia|Malta|Moldova|Montenegro|Netherlands|Norway|Poland|Portugal|Romania|Slovakia|Slovenia|Spain|Sweden|Switzerland|Ukraine|United Kingdom", EUROPE],
    ["Algeria|Armenia|Azerbaijan|Cyprus|Egypt|Iran|Iraq|Israel|Jordan|Kuwait|Lebanon|Libya|Mauritania|Morocco|Oman|Qatar|Sudan|Syria|Tunisia|Turkey|United Arab Emirates|Western Sahara|Yemen", ["north_africa_middle_east"]],
    ["Angola|Benin|Botswana|Burkina Faso|Burundi|Cameroon|Chad|Congo|Djibouti|Eritrea|Ethiopian?|Gabon|Gambia|Ghana|Guinea|Ivory Coast|Kenya|Lesotho|Liberia|Madagascar|Malawi|Mali|Mozambique|Namibia|Niger|Nigeria|Rwanda|Senegal|Sierra Leone|Somalia|Eswatini|Tanzania|Togo|Uganda|Zambia|Zimbabwe", ["sub_saharan_africa"]],
    ["Afghanistan|Kazakhstan|Kyrgyzstan|Mongolia|Russia|Siberia|Tajikistan|Turkmenistan|Uzbekistan", ["central_asia"]],
    ["Bangladesh|Bhutan|India|Nepal|Pakistan|Sri Lanka", ["south_asia"]],
    ["Brunei|Cambodia|Timor|Indonesia|Laos|Malaysia|Myanmar|Philippines|Thailand|Vietnam|Singapore", SOUTHEAST_ASIA],
    ["China|Japan|Korea|Taiwan|Hong Kong", ["east_asia"]],
    ["Fiji|Vanuatu", ["australia_oceania"]]
];
const PLACE = new RegExp(PLACES.map(([names]) => `(?<![A-Za-z])(${names})(?![a-z])`).join("|"), "g");

const DIRECTION = "(?:(?:north|south)[- ]?(?:east|west)|north|south|east|west)(?:ern)?|central|latin|(?:sub-?)?saharan|equatorial|tropical|subtropical|temperate";
const STEP = "(?:,? (?:and|or|to|through) |, |/)";
const CONTINENT = new RegExp(`(?:\\b((?:${DIRECTION})(?:(?:${STEP}| )(?:${DIRECTION}))*) )?\\b(Eurasia|Americas|America|Africa|Asia|Europe)(?:a?n)?\\b`, "gi");

/** The regions of one part of a continent: "southern Africa", "Southeast Asia". */
function partOf(continent: string, direction: string): NativeRangeRegionKey[] {
    // "northern South America" is a part of South America: the last word decides.
    const word = direction.toLowerCase().replace(/(?<=north|south)[- ](?=east|west)/, "").split(" ").at(-1) ?? "";
    const at = word.replace(/ern$/, "");
    if (continent === "America") {
        if (word === "north" || word === "central") return ["north_america"];
        // "Northern and central South America": "northern" only says where in South America.
        return word === "south" ? ["south_america"] : AMERICAS;
    }
    if (continent === "Africa") {
        if (at === "northeast") return ["north_africa_middle_east", "sub_saharan_africa"];
        // "Africa" alone is at least its larger part, south of the Sahara.
        return /^(?:north|saharan)/.test(at) ? ["north_africa_middle_east"] : ["sub_saharan_africa"];
    }
    if (continent !== "Asia") return EUROPE;
    if (at === "south") return ["south_asia"];
    if (at === "southeast") return [...SOUTHEAST_ASIA, ...ISLANDS];
    if (at === "east") return ["east_asia"];
    if (at === "central") return ["central_asia"];
    // Western Asia reaches from Turkey to western Siberia, northern Asia from there to the Pacific.
    if (at === "west" || at === "southwest") return ["north_africa_middle_east", "central_asia"];
    if (at === "north" || at === "northwest" || at === "northeast") return ["central_asia", "east_asia"];
    return ASIA;
}

/** Where the animal lives by nature, without the places it was brought to and those it is said to be missing from. */
function nativePart(range: string): string {
    return range
        .split(/;|\b(?:introduced|invasive)\b/i)[0]
        .replace(/\b(?:except(?: for)?|excluding|outside|without|absent from|but not|not in)\b[^,.]*/gi, " ");
}

export function placesNamedIn(range: string): NamedPlace[] {
    const places: NamedPlace[] = [];
    const rest = nativePart(range).replace(PLACE, (name: string, ...groups: unknown[]) => {
        const shownBy = PLACES[groups.findIndex((group) => typeof group === "string")][1];
        if (shownBy.length) places.push({name, shownBy});
        return "·";
    });
    for (const [name, directions = "", continent] of rest.matchAll(CONTINENT)) {
        if (/^Eurasia$/i.test(continent)) {
            // The Eurasian lynx's kind of word: anywhere in the two.
            if (/n$/i.test(name)) places.push({name, shownBy: [...EUROPE, ...ASIA]});
            else places.push({name: `${name} (Europe)`, shownBy: EUROPE}, {name: `${name} (Asia)`, shownBy: ASIA});
        } else if (/^Americas$/i.test(continent)) {
            places.push({name: "North America", shownBy: ["north_america"]}, {name: "South America", shownBy: ["south_america"]});
        } else {
            const steps = directions.split(new RegExp(STEP));
            for (const step of steps) {
                // "Central and eastern South America" can mean the middle of South America too, so either of the two shows it.
                const either = step !== steps.at(-1) && / south$/i.test(steps.at(-1) ?? "");
                places.push({name: `${step} ${continent}`.trim(), shownBy: either ? AMERICAS : partOf(continent[0].toUpperCase() + continent.slice(1).toLowerCase(), step)});
            }
        }
    }
    return places;
}

/** The names in a range text that a map of these regions leaves out. */
export function placesLeftOut(range: string, shown: readonly NativeRangeRegionKey[]): string[] {
    return placesNamedIn(range).filter(({shownBy}) => !shownBy.some((region) => shown.includes(region))).map(({name}) => name);
}

/** The regions of a map that no name in the range text stands for: Europe beside "Wyoming, USA". */
export function regionsNotNamed(range: string, shown: readonly NativeRangeRegionKey[]): NativeRangeRegionKey[] {
    const places = placesNamedIn(range);
    // A text without a place ("Worldwide", "Forest edge and savanna") says nothing about the map.
    if (!places.length) return [];
    const named = new Set(places.flatMap(({shownBy}) => shownBy));
    // Here "Africa" alone can be all of it.
    if (places.some(({name}) => name === "Africa")) named.add("north_africa_middle_east");
    return shown.filter((region) => getNativeRangeRegionTier(region) !== "marine" && region !== "domestic_global" && !named.has(region));
}
