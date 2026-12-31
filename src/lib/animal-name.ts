/**
 * How an animal's name reads inside a sentence: "Canada goose", "South American coati", "Reeves' turtle", "lion".
 * The one place that knows it (until Dec 2026 two lists disagreed: "wild canada goose", "King cobra", "an Eurasian lynx").
 */
import {withArticle} from "@/lib/with-article";

/** Places, peoples and persons in the names of our animals. */
const PROPER_WORDS = new Set(`
    abyssinian adelie african africanized alaskan aldabra alula amano amazon amazonian amboina american amur andean anegada angoumois
    ankole annam antarctic antillean arabian arctic argentine asian asiatic assamese atlantic atlas australasian australian
    bactrian bali balkan baluchistan banggai barbary bawean belize bengal bolivian bornean brazilian british burmese buru
    cairo caledonian california californian canada canadian cape caribbean carolina cayenne celebes chaco chihuahuan chilean
    chinese chinook christmas congo coromandel cozumel cristobal cuban cyclodes dall dalmatian damaraland danube denison diana dione dory eciton egyptian
    elysia english española ethiopian eupterote eurasian european fiji florida french gaboon galapagos galápagos gau german gila gouldian
    grant greek greenland guadalupe guianan gulf hawaiian hecale hercules himalayan hispaniolan hoff honduran hottentot humboldt
    iberia iberian ili inca indian indo indochinese indonesian indus io irish isabella jamaican japanese java javan javanese jeju
    jerusalem john joro june kangal kenya kikiki kirk komodo koran korean lanka lankan lasioglossum laysan lightfoot luzon madagascan
    madagascar magellanic maine malabar malagasy malayan malaysian mangshan manx mary may mediterranean menelaus mexican mississippi
    mohol mojave mongolian monte montezuma moorish mormon muscovy namaqua namib napoleon new nicobar niger nile nilgiri norway
    norwegian nubian orinoco oriental pachyrhynchus pacific panamanian pandorus patagonian pennsylvania pere persian peruvian philippine
    picasso polyphemus pompeii portuguese przewalski pyrenean raggiana russian sahara saimaa sally san saxony scottish senegal
    senkaku seychelles siamese siberian sinai socorro somali sonoran spanish sri sumatran sunda sundas surinam tapanuli tasmanian telamonia
    texas thomson tibetan timneh titicaca ugandan uinta victoria visayan vogelkop walia watusi weddell xantus yangtze yucatan zealand
`.trim().split(/\s+/));

/** And in the names of breeds: "Jersey cattle", "Akita". A "beagle" or a "silkie chicken" is named after none. */
const BREED_WORDS = new Set(`
    akita amiata ancona andalusian angora angus appleyard araucana australorp ayrshire barnevelder belgian berkshire bernese boer boston
    brahma brahman brangus campbell catalan cayuga charolais cheviot chihuahua cochin dexter doberman dorper dorset duroc dutch
    faverolles flemish friesian galloway garut gloucestershire guernsey hampshire havana hereford holland holstein icelandic jacob
    jersey kiko labrador lamancha landrace leghorn leicester limousin lincoln malinois maltese mangalitsa marans meishan merino
    netherland newfoundland nigerian oberhasli orpington ossabaw pekin pinzgauer poitou polish pomeranian pygora romney rouen saanen
    samoyed shetland simmental southdown suffolk sussex swedish tamworth texel toggenburg valais weimaraner welsh welsummer wyandotte
    yorkshire
`.trim().split(/\s+/));

/** Names of several words of which one alone would not be a name ("Barren", "Howe", "Lake"), and words that are one for a single breed. */
const PROPER_NAMES = new RegExp(`\\b(?:${[
    "Ayam Cemani", "Brown Swiss", "Cape Barren", "Clun Forest", "Great Dane", "Great Plains", "King Charles", "King of Saxony", "Lady Amherst", "Lake Oku",
    "Little Barrier", "Lord Howe(?: Island)?", "Marco Polo", "Middle East", "New Guinea", "Plymouth Rock", "Rhode Island Red", "Shiba Inu", "Shih Tzu", "St Mark",
    "Alpine(?= Goat)", "Highland(?= Cattle)", "Large Black(?= Pig)", "Silver Fox(?= Rabbit)"
].join("|")})\\b`, "g");
/** And the ones that only look like names. */
const NOT_NAMES = /\bmonito del monte\b/gi;

const DIRECTIONS = new Set(["north", "south", "east", "west", "central"]);
const LANDFORMS = new Set(["island", "river", "desert"]);
/** "Grevy's zebra", "Reeves' turtle"; but a devil's coach horse belongs to nobody. */
const SOMEBODYS = /(?:['’]s|s['’])$/;
const NOBODYS = /^(?:death|devil|dragon|ram)['’]s$/i;

/** "Canada goose", "Christmas Island red crab", "North American river otter", "X-ray tetra", but "lion", "king cobra". */
export function animalInSentence(name: string): string {
    const whole = new Set<number>();
    for (const match of name.matchAll(PROPER_NAMES)) for (let at = match.index!; at < match.index! + match[0].length; at += 1) whole.add(at);
    const common = new Set<number>();
    for (const match of name.matchAll(NOT_NAMES)) for (let at = match.index!; at < match.index! + match[0].length; at += 1) common.add(at);

    let at = 0;
    const parts = name.split(/([ -])/).map((text) => {
        const start = at;
        at += text.length;
        const proper = whole.has(start) || (!common.has(start) && (
            PROPER_WORDS.has(text.toLowerCase()) || BREED_WORDS.has(text.toLowerCase()) || (SOMEBODYS.test(text) && !NOBODYS.test(text)) || /^[A-Z](?:$|[A-Z])/.test(text)
        ));
        return {text, proper};
    });
    return parts.map(({text, proper}, index) => {
        const word = text.toLowerCase();
        const belongsToAName = (DIRECTIONS.has(word) && parts[index + 2]?.proper)
            || (LANDFORMS.has(word) && parts[index - 2]?.proper && !/^(?:american|african|asian|european)$/i.test(parts[index - 2].text));
        return proper || belongsToAName ? text : word;
    }).join("");
}

/** A few of our animals are named in the plural: "Jersey cattle live", but "the fox lives". */
export function isNamedInPlural(name: string): boolean {
    return /\b(?:cattle|oysters)$/i.test(name);
}

/** "the fox", "the Canada goose", "Jersey cattle". */
export function theAnimalInSentence(name: string): string {
    return `${isNamedInPlural(name) ? "" : "the "}${animalInSentence(name)}`;
}

/** "a Canada goose", "an owl", "a Eurasian lynx". */
export function anAnimalInSentence(name: string): string {
    return withArticle(animalInSentence(name));
}
