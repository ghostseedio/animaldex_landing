/**
 * Words of the hub pages that the locale files do not hold: the later pages of /comparisons, the
 * species index (/animals/a-z) and the links to it from /animals. English and Indonesian, same keys.
 */

const EN = {
    /** /comparisons/page/<n> */
    comparisonsPageTitle: "Animal Comparisons — Page {page}",
    comparisonsPageDescription: "Page {page} of {pages}: published animal comparisons {from} to {to} of {total}. Each one sets two species side by side, stat by stat, with the biology behind it.",
    comparisonsPageIntro: "Published comparisons {from} to {to} of {total}. Each one sets two species side by side, stat by stat.",
    /** /comparisons: the library file did not arrive. */
    comparisonsLoadFailed: "The comparisons did not load. Check your connection and try again.",
    comparisonsRetry: "Try again",
    /** /animals/a-z */
    speciesIndexTitle: "Every Animal, A to Z",
    speciesIndexMetaTitle: "All {count} Animal Guides, A to Z",
    speciesIndexDescription: "Every animal guide on AnimalDex in one list: {count} guides to mammals, birds, reptiles, amphibians, fish, insects and sea creatures, by group from A to Z.",
    speciesIndexIntro: "AnimalDex has {count} animal guides. Here is every one of them by group, from A to Z.",
    speciesIndexGroupsLabel: "Animal groups",
    speciesIndexOther: "More animals",
    speciesIndexLegendary: "Legendary Earth Beasts",
    speciesIndexLegendaryNote: "Rocks and places that look like an animal or are tied to a story about one. They are not living species.",
    /** /animals: the summary under the directory. */
    speciesSummaryTitle: "Every animal by group",
    speciesSummaryIntro: "{count} animal guides: how to recognise each animal, where it lives and how it behaves. These are a few from each group to start with.",
    speciesSummaryCount: "{count} guides",
    speciesSummaryAll: "See all {count} guides, A to Z",
    speciesSummaryAllNote: "One plain list with a link to every guide.",
    /** /qualities: the folded list under the cards. */
    qualitiesIndexTitle: "All {count} qualities, A to Z",
    /** /animal-powers/a-z and the links to it */
    lessonsIndexTitle: "Every Animal Lesson, A to Z",
    lessonsIndexMetaTitle: "All {count} Animal Lessons, A to Z",
    lessonsIndexDescription: "Every animal lesson on AnimalDex in one list, from A to Z: {count} animals, each with the name of the lesson its behaviour teaches.",
    lessonsIndexIntro: "{count} animals, each with the lesson AnimalDex takes from how it lives. Open a line to read the behaviour behind it.",
    lessonsIndexLetters: "Letters",
    lessonsIndexFound: "{count} lessons match",
    lessonsIndexNone: "No lessons match “{query}”.",
    lessonsIndexLink: "See all {count} lessons, A to Z",
    /** /animal-trials: the title in search results. */
    trialsMetaTitle: "Animal Trials: Challenges From Real Animals"
};

export type HubIndexWords = typeof EN;

const ID: HubIndexWords = {
    comparisonsPageTitle: "Perbandingan Hewan — Halaman {page}",
    comparisonsPageDescription: "Halaman {page} dari {pages}: perbandingan hewan {from} sampai {to} dari {total}. Setiap halaman menyandingkan dua spesies, statistik demi statistik, dengan penjelasan biologinya.",
    comparisonsPageIntro: "Perbandingan {from} sampai {to} dari {total}. Setiap perbandingan menyandingkan dua spesies, statistik demi statistik.",
    comparisonsLoadFailed: "Perbandingan tidak termuat. Periksa koneksimu lalu coba lagi.",
    comparisonsRetry: "Coba lagi",
    speciesIndexTitle: "Semua Hewan, A sampai Z",
    speciesIndexMetaTitle: "Semua {count} Panduan Hewan, A sampai Z",
    speciesIndexDescription: "Semua panduan hewan di AnimalDex dalam satu daftar: {count} panduan tentang mamalia, burung, reptil, amfibi, ikan, serangga, dan hewan laut, per kelompok dari A sampai Z.",
    speciesIndexIntro: "AnimalDex punya {count} panduan hewan. Ini semuanya, disusun per kelompok dari A sampai Z.",
    speciesIndexGroupsLabel: "Kelompok hewan",
    speciesIndexOther: "Hewan lainnya",
    speciesIndexLegendary: "Legendary Earth Beasts",
    speciesIndexLegendaryNote: "Batu dan tempat yang bentuknya mirip hewan atau punya kisah tentang hewan. Ini bukan spesies hidup.",
    speciesSummaryTitle: "Semua hewan per kelompok",
    speciesSummaryIntro: "{count} panduan hewan: cara mengenali tiap hewan, tempat hidupnya, dan perilakunya. Berikut beberapa dari tiap kelompok untuk memulai.",
    speciesSummaryCount: "{count} panduan",
    speciesSummaryAll: "Lihat semua {count} panduan, A sampai Z",
    speciesSummaryAllNote: "Satu daftar sederhana dengan tautan ke setiap panduan.",
    qualitiesIndexTitle: "Semua {count} kualitas, A sampai Z",
    lessonsIndexTitle: "Semua Pelajaran Hewan, A sampai Z",
    lessonsIndexMetaTitle: "Semua {count} Pelajaran Hewan, A sampai Z",
    lessonsIndexDescription: "Semua pelajaran hewan di AnimalDex dalam satu daftar, dari A sampai Z: {count} hewan, masing-masing dengan nama pelajaran dari perilakunya.",
    lessonsIndexIntro: "{count} hewan, masing-masing dengan pelajaran yang AnimalDex ambil dari cara hidupnya. Buka satu baris untuk membaca perilaku di baliknya.",
    lessonsIndexLetters: "Huruf",
    lessonsIndexFound: "{count} pelajaran cocok",
    lessonsIndexNone: "Tidak ada pelajaran yang cocok dengan “{query}”.",
    lessonsIndexLink: "Lihat semua {count} pelajaran, A sampai Z",
    trialsMetaTitle: "Uji Coba Hewan: Tantangan dari Hewan Nyata"
};

export const HUB_INDEX_WORDS: Record<"en" | "id", HubIndexWords> = {en: EN, id: ID};

export function hubIndexWords(locale: string): HubIndexWords {
    return locale === "id" ? ID : EN;
}

/** Fills `{name}` tokens from `values`; an unknown token stays as written. */
export function fillHubIndex(text: string, values: Record<string, string | number>): string {
    return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in values ? String(values[name]) : match));
}
