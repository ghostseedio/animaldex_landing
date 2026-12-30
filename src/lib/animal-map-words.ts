/**
 * The words on the world animal map itself, in both languages. They travel with the map's own script, which loads when
 * the map comes into view; the page around it has its words in animal-map-page-words.ts.
 *
 * No word here calls an animal recorded: most of a place's list comes from sighting records, but a few animals were added
 * by hand, because they live there and no open record shows it.
 */
const en = {
    // The map
    mapLabel: "World map with an animal or a dot for every place",
    mapHelp: "Drag to move, use + and - to zoom. Every place is also in the list, as a button.",
    zoomIn: "Zoom in",
    zoomOut: "Zoom out",
    loadingMap: "Loading the map",
    loadingAnimals: "Loading the animals",
    failed: "The map could not be loaded.",
    failedAnimals: "The list of animals could not be loaded.",
    retry: "Try again",

    // Search
    searchLabel: "Search a place or an animal",
    searchPlaces: "Places",
    searchAnimals: "Animals",
    searchNone: "Nothing found. Try another spelling.",
    searchResults: "{count} suggestions",

    // Filters
    filtersLabel: "Which places to show",
    allPlaces: "All places",
    regionLabel: "Part of the world",
    allRegions: "Whole world",
    photosSwitch: "Photos by AnimalDex players",
    photosOn: "Bigger dots: players have photographed more different animals there.",
    kinds: {country: "Countries", region: "Regions", island: "Islands", city: "Cities", park: "Parks and zoos"},
    types: {country: "Country", region: "Region", island: "Island", city: "City", park: "Park", safari: "Safari area", zoo: "Zoo"} as Record<string, string>,
    regions: {
        "africa": "Africa",
        "asia": "Asia",
        "europe": "Europe",
        "north-america": "North and Central America",
        "south-america": "South America",
        "oceania": "Oceania",
        "polar-and-oceans": "Polar regions and oceans"
    } as Record<string, string>,
    groups: {
        mammals: "Mammals",
        birds: "Birds",
        reptiles: "Reptiles",
        amphibians: "Amphibians",
        fish: "Fish, sharks and rays",
        insects: "Insects and spiders",
        sealife: "Crabs, molluscs, corals and more"
    } as Record<string, string>,

    // The list of places
    listTitle: "Places on the map",
    listInView: "{count} places in view, most animals first",
    listInViewOne: "1 place in view",
    listPhotos: "{count} places in view with photos by players, most animals photographed first",
    listPhotosOne: "1 place in view with photos by players",
    listNone: "No place in view. Zoom out or change the filters.",
    listHint: "Choose an animal, a dot or a name to see all the animals of that place. Zoom in, and more of them appear on the map.",
    listHintDots: "Choose a dot or a name to see all the animals of that place.",
    showMore: "Show more",
    showAll: "Show all {count}",

    // Counts
    animalsOne: "1 animal",
    animalsMany: "{count} animals",
    placesOne: "1 place",
    placesMany: "{count} places",
    photographedOne: "1 animal photographed by players",
    photographedMany: "{count} animals photographed by players",

    // One place
    backToPlaces: "All places",
    backToAnimal: "Back to {animal}",
    onListOne: "1 animal on the list",
    onListMany: "{count} animals on the list",
    noList: "There is no list of wild animals for this place. Its guide says which animals live there.",
    filterAnimals: "Filter these animals",
    filterNone: "No animal here has that name.",
    openGuide: "Open guide",
    photoCredit: "Photo credit in the guide",
    nearby: "Nearest places",
    alsoHere: "{animal} lives here.",
    onTheMap: "On the map: {animal}",
    allOnTheMap: "On the map",

    // One animal
    animalPlacesOne: "Lives in 1 place on the map",
    animalPlacesMany: "Lives in {count} places on the map",
    animalPlacesHint: "Places where it is most typical come first.",
    animalFilteredOne: "1 of them matches your filters.",
    animalFilteredMany: "{count} of them match your filters.",
    animalPage: "About {animal}"
};

export type AnimalMapWords = typeof en;

const id: AnimalMapWords = {
    mapLabel: "Peta dunia dengan seekor hewan atau satu titik untuk setiap tempat",
    mapHelp: "Geser untuk memindahkan peta, pakai + dan - untuk memperbesar atau memperkecil. Setiap tempat juga ada di daftar sebagai tombol.",
    zoomIn: "Perbesar",
    zoomOut: "Perkecil",
    loadingMap: "Memuat peta",
    loadingAnimals: "Memuat daftar hewan",
    failed: "Peta tidak dapat dimuat.",
    failedAnimals: "Daftar hewan tidak dapat dimuat.",
    retry: "Coba lagi",

    searchLabel: "Cari tempat atau hewan",
    searchPlaces: "Tempat",
    searchAnimals: "Hewan",
    searchNone: "Tidak ditemukan. Coba ejaan lain.",
    searchResults: "{count} saran",

    filtersLabel: "Tempat yang ditampilkan",
    allPlaces: "Semua tempat",
    regionLabel: "Bagian dunia",
    allRegions: "Seluruh dunia",
    photosSwitch: "Foto pemain AnimalDex",
    photosOn: "Titik lebih besar: pemain memotret lebih banyak jenis hewan di sana.",
    kinds: {country: "Negara", region: "Wilayah", island: "Pulau", city: "Kota", park: "Taman dan kebun binatang"},
    types: {country: "Negara", region: "Wilayah", island: "Pulau", city: "Kota", park: "Taman", safari: "Kawasan safari", zoo: "Kebun binatang"},
    regions: {
        "africa": "Afrika",
        "asia": "Asia",
        "europe": "Eropa",
        "north-america": "Amerika Utara dan Tengah",
        "south-america": "Amerika Selatan",
        "oceania": "Oseania",
        "polar-and-oceans": "Wilayah kutub dan samudra"
    },
    groups: {
        mammals: "Mamalia",
        birds: "Burung",
        reptiles: "Reptil",
        amphibians: "Amfibi",
        fish: "Ikan, hiu, dan pari",
        insects: "Serangga dan laba-laba",
        sealife: "Kepiting, moluska, karang, dan lainnya"
    },

    listTitle: "Tempat di peta",
    listInView: "{count} tempat terlihat, hewan terbanyak lebih dulu",
    listInViewOne: "1 tempat terlihat",
    listPhotos: "{count} tempat terlihat dengan foto pemain, hewan terpotret terbanyak lebih dulu",
    listPhotosOne: "1 tempat terlihat dengan foto pemain",
    listNone: "Tidak ada tempat yang terlihat. Perkecil peta atau ubah filter.",
    listHint: "Pilih hewan, titik, atau nama untuk melihat semua hewan di tempat itu. Perbesar peta, dan lebih banyak hewan akan muncul.",
    listHintDots: "Pilih titik atau nama untuk melihat semua hewan di tempat itu.",
    showMore: "Tampilkan lebih banyak",
    showAll: "Tampilkan semua {count}",

    animalsOne: "1 hewan",
    animalsMany: "{count} hewan",
    placesOne: "1 tempat",
    placesMany: "{count} tempat",
    photographedOne: "1 hewan dipotret pemain",
    photographedMany: "{count} hewan dipotret pemain",

    backToPlaces: "Semua tempat",
    backToAnimal: "Kembali ke {animal}",
    onListOne: "1 hewan di daftar",
    onListMany: "{count} hewan di daftar",
    noList: "Belum ada daftar hewan liar untuk tempat ini. Panduannya menjelaskan hewan apa saja yang ada di sana.",
    filterAnimals: "Saring hewan ini",
    filterNone: "Tidak ada hewan dengan nama itu di sini.",
    openGuide: "Buka panduan",
    photoCredit: "Kredit foto ada di panduan",
    nearby: "Tempat terdekat",
    alsoHere: "{animal} hidup di sini.",
    onTheMap: "Di peta: {animal}",
    allOnTheMap: "Di peta",

    animalPlacesOne: "Hidup di 1 tempat di peta",
    animalPlacesMany: "Hidup di {count} tempat di peta",
    animalPlacesHint: "Tempat yang paling khas baginya ada di urutan atas.",
    animalFilteredOne: "1 di antaranya cocok dengan filtermu.",
    animalFilteredMany: "{count} di antaranya cocok dengan filtermu.",
    animalPage: "Tentang {animal}"
};

export function animalMapWords(locale: string): AnimalMapWords {
    return locale === "id" ? id : en;
}
