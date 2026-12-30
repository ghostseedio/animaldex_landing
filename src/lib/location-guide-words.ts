/**
 * The words that came with the location guides of December 2026: the list of all recorded animals, the picture pins on
 * the map, the links between guides, and the directory on the hub. English and Indonesian side by side; the older words
 * of these pages are in the `locations` messages and in page-locations-words.ts.
 *
 * `{phrase}` is the place after its preposition ("in Zambia", "on Kangaroo Island", "di Zambia"), `{place}` its name.
 */

const EN = {
    /** The seventh part of the world on the hub, beside the six continents of `locations.regions`. */
    polarAndOceans: "Poles and oceans",

    /** The name of the page's list of animals for search engines. */
    animalsIn: "Animals {phrase}",
    /** The number of a place is the same everywhere (title, quick facts, hub): all animals on its list. */
    animalsCounted: "AnimalDex animals {phrase}",
    recordedTitle: "All animals recorded {phrase}",
    recordedSpecies: "{count} species",
    recordedSeeList: "See the full list",
    recordedIntro: "These are the {count} AnimalDex species with open sighting records inside this area, in groups, the most often recorded first. It is not a full checklist, and a record is no promise that you will see the animal.",
    /** Animals put on the list by hand: they live here, but no open record shows it. */
    recordedMore: "{count} more live here but have no open record, mostly because their positions are kept secret, so the list has {total} animals.",
    recordedMoreOne: "One more lives here but has no open record, so the list has {total} animals. Sightings of threatened animals are often kept secret.",
    recordedWithout: "Without an open record",
    recordedSource: "Source:",
    recordedSourceText: "sighting records shared under CC0 or CC BY 4.0.",

    legendLabel: "What the pins mean",
    legendPlaces: "Place to visit",
    legendSightings: "Animal recorded here",
    legendCaptures: "Photo by an AnimalDex player",
    mapSightings: "The picture pins show animals recorded in this area, one pin for each animal. Each is a sighting of a wild animal that the iNaturalist community has confirmed, shared under CC0 or CC BY, with its position rounded.",
    pinRecordedNear: "Recorded near this point",
    pinOpenAnimal: "Open animal guide",
    mapOnAnimalMap: "See it on the animal map",

    familyPartOf: "Part of",
    familyInside: "Guides inside {place}",
    familyNearby: "Nearest guides",

    hubMapTitle: "The animal map of the world",
    hubMapText: "Every place with a guide and the animals recorded there, on one map.",
    hubMapLink: "Open the animal map",
    hubNumbers: "The number beside a place is how many AnimalDex species its guide lists: those with open sighting records there (GBIF), and in some places a few that live there without one.",
    hubPhotoCredit: "The credit for each photo is in its guide.",
    hubGuide: "1 guide",
    hubGuides: "{count} guides",
    /** Under an empty result of the smaller search, which only knows the pages about zoos and reserves. */
    hubSearchAll: "Search all {count} location guides",
    hubMatches: "{count} of {total} guides",
    /** After the number of guides, when the search found an animal: "59 of 642 guides · places where Lion lives". */
    hubWithAnimal: "places where {animal} lives",
    /** Or several of that name: "places where African Bush Elephant, Asian Elephant, and 2 more live". */
    hubWithAnimals: "places where {animals} live",
    hubMoreAnimals: "{count} more",
    hubLooking: "Looking for an animal called that…",
    hubFailed: "The lists of animals could not be loaded, so only names of places were searched.",
    hubRetry: "Try again",
    hubAcross: "Regions across borders"
};

export type LocationGuideWords = typeof EN;

const ID: LocationGuideWords = {
    polarAndOceans: "Kutub dan samudra",

    animalsIn: "Hewan {phrase}",
    animalsCounted: "Hewan AnimalDex {phrase}",
    recordedTitle: "Semua hewan yang tercatat {phrase}",
    recordedSpecies: "{count} spesies",
    recordedSeeList: "Lihat daftar lengkap",
    recordedIntro: "Ini {count} spesies AnimalDex yang punya catatan penampakan terbuka di dalam area ini, dibagi per kelompok, yang paling sering tercatat lebih dulu. Ini bukan daftar lengkap, dan sebuah catatan bukan janji bahwa kamu akan melihat hewannya.",
    recordedMore: "{count} spesies lain juga hidup di sini tetapi tidak punya catatan terbuka, sebagian besar karena posisinya dirahasiakan, jadi daftarnya berisi {total} hewan.",
    recordedMoreOne: "Satu spesies lain juga hidup di sini tetapi tidak punya catatan terbuka, jadi daftarnya berisi {total} hewan. Penampakan hewan yang terancam sering dirahasiakan.",
    recordedWithout: "Tanpa catatan terbuka",
    recordedSource: "Sumber:",
    recordedSourceText: "catatan penampakan yang dibagikan dengan lisensi CC0 atau CC BY 4.0.",

    legendLabel: "Arti pin",
    legendPlaces: "Tempat yang bisa dikunjungi",
    legendSightings: "Hewan yang tercatat di sini",
    legendCaptures: "Foto dari pemain AnimalDex",
    mapSightings: "Pin bergambar menunjukkan hewan yang tercatat di area ini, satu pin untuk setiap hewan. Setiap pin adalah penampakan hewan liar yang sudah dikonfirmasi komunitas iNaturalist, dibagikan dengan lisensi CC0 atau CC BY, dan posisinya dibulatkan.",
    pinRecordedNear: "Tercatat di dekat titik ini",
    pinOpenAnimal: "Buka panduan hewan",
    mapOnAnimalMap: "Lihat di peta hewan",

    familyPartOf: "Bagian dari",
    familyInside: "Panduan di dalam {place}",
    familyNearby: "Panduan terdekat",

    hubMapTitle: "Peta hewan dunia",
    hubMapText: "Semua tempat yang punya panduan dan hewan yang tercatat di sana, dalam satu peta.",
    hubMapLink: "Buka peta hewan",
    hubNumbers: "Angka di samping nama tempat adalah jumlah spesies AnimalDex dalam daftar panduannya: yang punya catatan penampakan terbuka di sana (GBIF), dan di beberapa tempat ada yang hidup di sana tanpa catatan itu.",
    hubPhotoCredit: "Kredit setiap foto ada di panduannya.",
    hubGuide: "1 panduan",
    hubGuides: "{count} panduan",
    hubSearchAll: "Cari di semua {count} panduan lokasi",
    hubMatches: "{count} dari {total} panduan",
    hubWithAnimal: "tempat hidup {animal}",
    hubWithAnimals: "tempat hidup {animals}",
    hubMoreAnimals: "{count} lainnya",
    hubLooking: "Mencari hewan dengan nama itu…",
    hubFailed: "Daftar hewan tidak dapat dimuat, jadi hanya nama tempat yang dicari.",
    hubRetry: "Coba lagi",
    hubAcross: "Wilayah lintas negara"
};

export const LOCATION_GUIDE_WORDS: Record<"en" | "id", LocationGuideWords> = {en: EN, id: ID};

export function locationGuideWords(locale: string): LocationGuideWords {
    return locale === "id" ? ID : EN;
}
