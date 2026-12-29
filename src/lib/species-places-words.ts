/**
 * The words of the species page's list of places, and the plain questions the page answers, in both languages. The same
 * questions stand in its structured data (species-faq.ts), so a question is on the page in the words it is marked up in.
 */
const en = {
    title: "Where can you see the {animal} in the wild?",
    intro: "Open sighting records (GBIF) show the {animal} in {recorded} places that have an AnimalDex guide. The places where it is most typical come first. Zoo animals are left out.",
    introOne: "Open sighting records (GBIF) show the {animal} in one place that has an AnimalDex guide. Zoo animals are left out.",
    byHand: "It also lives in {byHand} more places that have no open record. We added those by hand.",
    byHandOne: "It also lives in one more place that has no open record. We added that one by hand.",
    titleByHand: "Where the {animal} lives",
    introByHand: "The {animal} lives here, but there are no open sighting records of it, so we added it to our place guides by hand.",
    some: "These are {shown} of the {total} places.",
    mapOne: "See it on the animal map",
    mapAll: "See all {total} on the animal map",
    source: "Source:",
    guides: "In our place guides",
    guidesToo: "Also in our place guides",
    regions: {
        "africa": "Africa",
        "asia": "Asia",
        "europe": "Europe",
        "north-america": "North and Central America",
        "south-america": "South America",
        "oceania": "Oceania",
        "polar-and-oceans": "Polar regions and oceans",
        "other": "Elsewhere"
    } as Record<string, string>,
    faq: {
        and: "and",
        seeAnswer: "Open sighting records (GBIF) show the {animal} in {recorded} places that have an AnimalDex guide. Among them: {places}.",
        seeAnswerOne: "Open sighting records (GBIF) show the {animal} in one place that has an AnimalDex guide: {places}.",
        live: "Where does the {animal} live?",
        range: "Native range:",
        eat: "What does the {animal} eat?",
        age: "How long does the {animal} live?"
    }
};

export type SpeciesPlacesWords = typeof en;

const id: SpeciesPlacesWords = {
    title: "Di mana {animal} bisa dilihat di alam liar?",
    intro: "Catatan penampakan terbuka (GBIF) menunjukkan {animal} di {recorded} tempat yang punya panduan AnimalDex. Tempat yang paling khas untuknya disebut lebih dulu. Hewan kebun binatang tidak dihitung.",
    introOne: "Catatan penampakan terbuka (GBIF) menunjukkan {animal} di satu tempat yang punya panduan AnimalDex. Hewan kebun binatang tidak dihitung.",
    byHand: "Hewan ini juga hidup di {byHand} tempat lain yang tidak punya catatan terbuka. Tempat itu kami tambahkan sendiri.",
    byHandOne: "Hewan ini juga hidup di satu tempat lain yang tidak punya catatan terbuka. Tempat itu kami tambahkan sendiri.",
    titleByHand: "Tempat {animal} hidup",
    introByHand: "{animal} hidup di sini, tetapi tidak ada catatan penampakan terbuka, jadi kami menambahkannya sendiri ke panduan tempat kami.",
    some: "Ini {shown} dari {total} tempat.",
    mapOne: "Lihat di peta hewan",
    mapAll: "Lihat semua {total} tempat di peta hewan",
    source: "Sumber:",
    guides: "Di panduan tempat kami",
    guidesToo: "Juga ada di panduan tempat kami",
    regions: {
        "africa": "Afrika",
        "asia": "Asia",
        "europe": "Eropa",
        "north-america": "Amerika Utara dan Tengah",
        "south-america": "Amerika Selatan",
        "oceania": "Oseania",
        "polar-and-oceans": "Wilayah kutub dan samudra",
        "other": "Tempat lain"
    },
    faq: {
        and: "dan",
        seeAnswer: "Catatan penampakan terbuka (GBIF) menunjukkan {animal} di {recorded} tempat yang punya panduan AnimalDex. Antara lain: {places}.",
        seeAnswerOne: "Catatan penampakan terbuka (GBIF) menunjukkan {animal} di satu tempat yang punya panduan AnimalDex: {places}.",
        live: "Di mana {animal} hidup?",
        range: "Sebaran asli:",
        eat: "Apa yang dimakan {animal}?",
        age: "Berapa lama {animal} hidup?"
    }
};

export function speciesPlacesWords(locale: string): SpeciesPlacesWords {
    return locale === "id" ? id : en;
}

/** "{animal}" and friends filled in; a name we do not have stays visible as it is written. */
export function fillPlacesWords(text: string, values: Record<string, string | number>): string {
    return text.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole));
}
