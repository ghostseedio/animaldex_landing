import type {ShortAnswer, SourcedTable, SourceLink} from "@/lib/sourced-content";
import type {SourcedLanguage} from "@/data/sourced-rankings";

/**
 * /tier-list/ark-fastest-breeders since the weekly Ark: real animals with the most young or eggs, group by group. (The page used to count the
 * births on the Ark, where young do not add to the animals any more.) Every number was read on the page linked beside it on 30 December 2026.
 */

type Words = Record<SourcedLanguage, string>;
/** `slug`: the animal's own page here; without one the name stands alone. */
type Row = {slug?: string; name: string; many: Words; when?: Words; sources: SourceLink[]};
type Table = {id: string; title: Words; intro?: Words; note?: Words; rows: Row[]};

const adw = (page: string): SourceLink => ({name: "Animal Diversity Web", url: `https://animaldiversity.org/accounts/${page}/`});
const bto = (page: string): SourceLink => ({name: "British Trust for Ornithology", url: `https://www.bto.org/understanding-birds/birdfacts/${page}`});
const noaa = (page: string): SourceLink => ({name: "NOAA Fisheries", url: `https://www.fisheries.noaa.gov/species/${page}`});
const OFFSPRING: SourceLink = {name: "National Geographic", url: "https://www.nationalgeographic.com/animals/article/animals-with-most-offspring-fish-eggs-reproduction"};

const ONE_BROOD: Words = {en: "One brood a year", id: "Sekali setahun"};

const RANKED: Table[] = [
    {
        id: "mammals",
        title: {en: "Mammals: the most young in one litter", id: "Mamalia: anak terbanyak sekali lahir"},
        rows: [
            {
                slug: "common-tenrec", name: "Common Tenrec",
                many: {en: "Up to 32, the most of any mammal", id: "Sampai 32, terbanyak di antara mamalia"},
                when: {en: "Usually one litter a year, with 10 to 20 on average, depending on where it lives", id: "Biasanya sekali setahun, rata-rata 10 sampai 20, tergantung tempat hidupnya"},
                sources: [adw("Tenrec_ecaudatus")]
            },
            {
                slug: "naked-mole-rat", name: "Naked Mole-Rat",
                many: {en: "About 12, at most about 30", id: "Sekitar 12, paling banyak sekitar 30"},
                when: {en: "Every 80 days or so, up to five times a year. Only the queen of the colony has young", id: "Kira-kira setiap 80 hari, sampai lima kali setahun. Hanya ratu koloninya yang melahirkan"},
                sources: [{name: "Smithsonian's National Zoo", url: "https://nationalzoo.si.edu/animals/naked-mole-rat"}]
            },
            {
                slug: "opossum", name: "Common Opossum",
                many: {en: "2 to 20", id: "2 sampai 20"},
                when: {en: "Born after 13 to 15 days, then in the pouch for about 50 more", id: "Lahir setelah 13 sampai 15 hari, lalu sekitar 50 hari lagi di dalam kantung"},
                sources: [adw("Didelphis_marsupialis")]
            },
            {
                slug: "golden-hamster", name: "Golden Hamster",
                many: {en: "8 to 12, at most 15", id: "8 sampai 12, paling banyak 15"},
                when: {en: "After only 16 days, the shortest pregnancy of all mammals with a placenta", id: "Setelah hanya 16 hari, kehamilan terpendek di antara semua mamalia berplasenta"},
                sources: [adw("Mesocricetus_auratus")]
            },
            {
                slug: "brown-rat", name: "Brown Rat",
                many: {en: "About 8, at most 14", id: "Sekitar 8, paling banyak 14"},
                when: {en: "About seven litters and up to 60 young a year", id: "Sekitar tujuh kali dan sampai 60 anak setahun"},
                sources: [adw("Rattus_norvegicus")]
            },
            {
                slug: "european-rabbit", name: "European Rabbit",
                many: {en: "5 or 6, at most 14", id: "5 atau 6, paling banyak 14"},
                when: {en: "After 30 days, several litters a year", id: "Setelah 30 hari, beberapa kali setahun"},
                sources: [adw("Oryctolagus_cuniculus")]
            },
            {
                slug: "house-mouse", name: "House Mouse",
                many: {en: "5 or 6, at most 12", id: "5 atau 6, paling banyak 12"},
                when: {en: "5 to 10 litters a year; as many as 14 have been reported", id: "5 sampai 10 kali setahun; pernah dilaporkan sampai 14 kali"},
                sources: [adw("Mus_musculus")]
            },
            {
                slug: "meadow-vole", name: "Meadow Vole",
                many: {en: "4 to 6, at most 11", id: "4 sampai 6, paling banyak 11"},
                when: {en: "About every three weeks from spring to autumn. Females are grown at about 25 days old", id: "Kira-kira setiap tiga minggu dari musim semi sampai musim gugur. Betinanya dewasa pada umur sekitar 25 hari"},
                sources: [adw("Microtus_pennsylvanicus")]
            }
        ]
    },
    {
        id: "birds",
        title: {en: "Birds: the most eggs in a nest", id: "Burung: telur terbanyak dalam satu sarang"},
        note: {
            en: "From the nests that the British Trust for Ornithology has on record: first what is typical, then the most that was seen.",
            id: "Dari sarang yang dicatat British Trust for Ornithology: pertama jumlah yang biasa, lalu yang terbanyak yang pernah terlihat."
        },
        rows: [
            {name: "Grey Partridge", many: {en: "13 to 16 eggs, at most 29", id: "13 sampai 16 telur, paling banyak 29"}, when: ONE_BROOD, sources: [bto("grey-partridge")]},
            {slug: "mallard", name: "Mallard", many: {en: "11 to 14 eggs, at most 18", id: "11 sampai 14 telur, paling banyak 18"}, when: ONE_BROOD, sources: [bto("mallard")]},
            {slug: "common-pheasant", name: "Common Pheasant", many: {en: "10 to 14 eggs, at most 18", id: "10 sampai 14 telur, paling banyak 18"}, when: ONE_BROOD, sources: [bto("pheasant")]},
            {slug: "common-quail", name: "Common Quail", many: {en: "8 to 13 eggs, at most 18", id: "8 sampai 13 telur, paling banyak 18"}, when: {en: "One or two broods a year", id: "Sekali atau dua kali setahun"}, sources: [bto("quail")]},
            {slug: "blue-tit", name: "Blue Tit", many: {en: "8 to 10 eggs, at most 16", id: "8 sampai 10 telur, paling banyak 16"}, when: {en: "One brood a year, very rarely two", id: "Sekali setahun, sangat jarang dua kali"}, sources: [bto("blue-tit")]}
        ]
    },
    {
        id: "reptiles-and-frogs",
        title: {en: "Frogs, toads and reptiles", id: "Katak dan reptil"},
        rows: [
            {
                slug: "cane-toad", name: "Cane Toad",
                many: {en: "More than 30,000 eggs at a time", id: "Lebih dari 30.000 telur sekaligus"},
                when: {en: "They hatch in 2 to 7 days", id: "Menetas dalam 2 sampai 7 hari"},
                sources: [adw("Rhinella_marina")]
            },
            {
                slug: "american-bullfrog", name: "American Bullfrog",
                many: {en: "Up to 20,000 eggs", id: "Sampai 20.000 telur"}, when: {en: "Once a year", id: "Sekali setahun"},
                sources: [adw("Lithobates_catesbeianus")]
            },
            {
                slug: "hawksbill-sea-turtle", name: "Hawksbill Sea Turtle",
                many: {en: "About 130 to 160 eggs in a nest", id: "Sekitar 130 sampai 160 telur dalam satu sarang"},
                when: {en: "Three to five nests in a season", id: "Tiga sampai lima sarang dalam satu musim"},
                sources: [noaa("hawksbill-turtle")]
            },
            {
                name: "Common Garter Snake",
                many: {en: "Mostly 10 to 40 live young, at most 80", id: "Umumnya 10 sampai 40 anak, paling banyak 80"},
                when: {en: "Born from late July to October", id: "Lahir dari akhir Juli sampai Oktober"},
                sources: [adw("Thamnophis_sirtalis")]
            }
        ]
    },
    {
        id: "sea",
        title: {en: "In the sea: millions of eggs", id: "Di laut: jutaan telur"},
        rows: [
            {
                slug: "ocean-sunfish", name: "Ocean Sunfish",
                many: {en: "About 300 million eggs, the most of any animal with a backbone", id: "Sekitar 300 juta telur, terbanyak di antara hewan bertulang belakang"},
                when: {
                    en: "An estimate from one female 1.5 metres long. She may have been a close relative, the bump-head sunfish",
                    id: "Perkiraan dari satu betina sepanjang 1,5 meter. Bisa jadi ia kerabat dekatnya, bump-head sunfish"
                },
                sources: [
                    adw("Mola_mola"), {name: "FishBase", url: "https://www.fishbase.se/summary/1732"},
                    {name: "Guinness World Records", url: "https://www.guinnessworldrecords.com/world-records/70711-most-eggs-produced-by-a-fish-in-a-single-spawning"}
                ]
            },
            {
                slug: "bluefin-tuna", name: "Bluefin Tuna",
                many: {en: "Up to 10 million eggs", id: "Sampai 10 juta telur"}, when: {en: "In a year", id: "Dalam setahun"},
                sources: [noaa("western-atlantic-bluefin-tuna")]
            },
            {
                slug: "atlantic-cod", name: "Atlantic Cod",
                many: {en: "3 to 9 million eggs", id: "3 sampai 9 juta telur"}, when: {en: "When a larger female spawns", id: "Saat betina yang lebih besar bertelur"},
                sources: [noaa("atlantic-cod")]
            },
            {
                slug: "blue-crab", name: "Blue Crab",
                many: {en: "750,000 to 3.2 million eggs", id: "750.000 sampai 3,2 juta telur"}, when: {en: "In one brood", id: "Dalam sekali bertelur"},
                sources: [noaa("blue-crab")]
            },
            {
                slug: "common-octopus", name: "Common Octopus",
                many: {en: "100,000 to 500,000 eggs", id: "100.000 sampai 500.000 telur"},
                when: {en: "Once in her life. She guards them, and usually doesn't eat", id: "Sekali seumur hidup. Ia menjaganya, dan biasanya tidak makan"},
                sources: [adw("Octopus_vulgaris")]
            }
        ]
    },
    {
        id: "insects",
        title: {en: "Insects and other small animals", id: "Serangga dan hewan kecil lain"},
        rows: [
            {
                slug: "driver-ant", name: "Driver Ant",
                many: {en: "3 to 4 million eggs from one queen", id: "3 sampai 4 juta telur dari satu ratu"}, when: {en: "Every 25 days", id: "Setiap 25 hari"},
                sources: [OFFSPRING]
            },
            {
                slug: "western-honey-bee", name: "Western Honey Bee",
                many: {en: "Up to 1,500 eggs a day from the queen", id: "Sampai 1.500 telur sehari dari ratunya"}, when: {en: "Up to 250,000 in a year", id: "Sampai 250.000 dalam setahun"},
                sources: [{name: "University of Delaware", url: "https://canr.udel.edu/maarec/honey-bee-biology/the-colony-and-its-organization/"}]
            },
            {
                slug: "house-fly", name: "House Fly",
                many: {en: "About 500 eggs, 75 to 150 at a time", id: "Sekitar 500 telur, 75 sampai 150 sekaligus"}, when: {en: "Within three or four days", id: "Dalam tiga atau empat hari"},
                sources: [adw("Musca_domestica")]
            },
            {
                slug: "fruit-fly", name: "Fruit Fly",
                many: {en: "Hundreds of young from one pair", id: "Ratusan anak dari satu pasang"},
                when: {en: "Within a couple of weeks, and they are grown within one", id: "Dalam sekitar dua minggu, dan mereka dewasa dalam satu minggu"},
                sources: [adw("Drosophila_melanogaster")]
            },
            {
                slug: "common-water-flea", name: "Common Water Flea",
                many: {en: "2 to 20 eggs at a time", id: "2 sampai 20 telur sekaligus"}, when: {en: "In summer mostly without a male", id: "Pada musim panas kebanyakan tanpa jantan"},
                sources: [adw("Daphnia_pulex")]
            },
            {
                slug: "green-peach-aphid", name: "Green Peach Aphid",
                many: {en: "About two to four young a day", id: "Sekitar dua sampai empat anak sehari"},
                when: {en: "A new generation in 10 to 12 days, up to 20 in a year", id: "Generasi baru dalam 10 sampai 12 hari, sampai 20 dalam setahun"},
                sources: [
                    {name: "University of Georgia", url: "https://ipm.uga.edu/2025/12/08/greenpeachaphid"},
                    {name: "University of Florida", url: "https://entnemdept.ufl.edu/projex/gallery/dl/vegetable_pests_ii/text/green_peach_aphid.htm"}
                ]
            }
        ]
    }
];

const SLOWEST: Table = {
    id: "slowest",
    title: {en: "And the slowest", id: "Dan yang paling lambat"},
    intro: {en: "At the other end are large animals that grow old: few young, and years for each of them.", id: "Di ujung lain ada hewan besar yang berumur panjang: sedikit anak, dan bertahun-tahun untuk masing-masing."},
    rows: [
        {
            slug: "greenland-shark", name: "Greenland Shark",
            many: {en: "Ready to have young only at about 150 years old", id: "Baru bisa punya anak pada umur sekitar 150 tahun"},
            sources: [
                {name: "NOVA, PBS", url: "https://www.pbs.org/wgbh/nova/article/greenland-shark-is-officially-the-longest-living-vertebrate-on-earth"},
                {name: "NOAA Ocean Service", url: "https://oceanservice.noaa.gov/facts/greenland-shark.html"}
            ]
        },
        {
            slug: "african-bush-elephant", name: "African Bush Elephant",
            many: {en: "Pregnant for about 22 months. One calf every 3 to 9 years, about four in a lifetime", id: "Hamil sekitar 22 bulan. Satu anak setiap 3 sampai 9 tahun, sekitar empat seumur hidup"},
            sources: [adw("Loxodonta_africana")]
        },
        {
            slug: "bornean-orangutan", name: "Bornean Orangutan",
            many: {en: "One infant every 6 to 8 years", id: "Satu anak setiap 6 sampai 8 tahun"},
            sources: [adw("Pongo_pygmaeus")]
        }
    ]
};

/** One of each group, large at the top of the page. `table`: the list it leads to. */
const FIRST: Array<{table: string; slug: string; name: string; number: Words; what: Words}> = [
    {table: "mammals", slug: "common-tenrec", name: "Common Tenrec", number: {en: "32", id: "32"}, what: {en: "young in one litter, at most", id: "anak sekali lahir, paling banyak"}},
    {table: "birds", slug: "mallard", name: "Mallard", number: {en: "11 to 14", id: "11 sampai 14"}, what: {en: "eggs in a nest", id: "telur dalam satu sarang"}},
    {table: "reptiles-and-frogs", slug: "cane-toad", name: "Cane Toad", number: {en: "30,000", id: "30.000"}, what: {en: "eggs at a time, and more", id: "telur sekaligus, bahkan lebih"}},
    {table: "sea", slug: "ocean-sunfish", name: "Ocean Sunfish", number: {en: "300 million", id: "300 juta"}, what: {en: "eggs in one female, about", id: "telur dalam satu betina, kira-kira"}},
    {table: "insects", slug: "driver-ant", name: "Driver Ant", number: {en: "3 to 4 million", id: "3 sampai 4 juta"}, what: {en: "eggs in 25 days", id: "telur dalam 25 hari"}}
];

const TEXT = {
    metaTitle: {en: "Fastest Breeding Animals: Who Has the Most Young", id: "Hewan Paling Cepat Berkembang Biak: Siapa Anaknya Terbanyak"},
    metaDescription: {
        en: "Which animals have the most babies at once? Up to 32 for the common tenrec, about 300 million eggs for the ocean sunfish. A source for every number.",
        id: "Hewan mana yang paling banyak anaknya? Common tenrec sampai 32 sekaligus, ocean sunfish sekitar 300 juta telur. Setiap angka ada sumbernya."
    },
    title: {en: "Fastest breeding animals", id: "Hewan yang paling cepat berkembang biak"},
    description: {
        en: "Some animals have one baby every few years, others millions of eggs at once. These have the most, group by group, with a source for every number.",
        id: "Ada hewan yang punya satu anak setiap beberapa tahun, ada yang bertelur jutaan sekaligus. Inilah yang terbanyak, kelompok demi kelompok, dengan sumber untuk setiap angka."
    },
    animals: {en: "Animals", id: "Hewan"},
    animal: {en: "Animal", id: "Hewan"},
    many: {en: "How many", id: "Berapa banyak"},
    when: {en: "When", id: "Kapan"},
    slow: {en: "How slowly", id: "Seberapa lambat"},
    source: {en: "Source", id: "Sumber"},
    measure: {en: "Young or eggs, with sources", id: "Anak atau telur, dengan sumber"},
    firstTitle: {en: "One from each group", id: "Satu dari tiap kelompok"},
    firstIntro: {en: "Each one leads to the list of its group.", id: "Masing-masing menuju ke daftar kelompoknya."},
    whyTitle: {en: "Why so many?", id: "Mengapa sebanyak itu?"},
    why1: {
        en: "Because most of them never grow up. Where the number of animals stays about the same, two of a pair's young live to take their place, whether there were two of them or 300 million.",
        id: "Karena kebanyakan tidak pernah dewasa. Di tempat jumlah hewannya kira-kira tetap, dua anak dari satu pasang hidup untuk menggantikan induknya, entah anaknya dua atau 300 juta."
    },
    why2: {
        en: "Of wild rabbits, often more than nine in ten don't live through their first year.",
        id: "Dari kelinci liar, sering lebih dari sembilan dari sepuluh tidak melewati tahun pertamanya."
    },
    arkTitle: {en: "And on the Ark?", id: "Dan di Ark?"},
    ark: {
        en: "On the Ark, our simulation, two of a kind can have young once a week at most. Each parent gets a heart back, and the young don't take part. This page used to count the births there; it is about real animals now.",
        id: "Di Ark, simulasi kami, dua hewan sejenis bisa punya anak paling banyak sekali seminggu. Tiap induknya mendapat satu hati kembali, dan anak-anaknya tidak ikut. Dulu halaman ini menghitung kelahiran di sana; sekarang tentang hewan sungguhan."
    },
    methodTitle: {en: "How this list is made", id: "Bagaimana daftar ini dibuat"},
    method1: {
        en: "We read every number on the page linked beside it, on 30 December 2026. In each group the animal with the most stands first.",
        id: "Setiap angka kami baca di halaman yang ditautkan di sebelahnya, pada 30 Desember 2026. Di setiap kelompok, hewan dengan jumlah terbanyak berada di urutan pertama."
    },
    method2: {
        en: "Eggs in the sea are estimates: nobody counts millions of them one by one.",
        id: "Telur di laut adalah perkiraan: tak ada yang menghitung jutaan telur satu per satu."
    },
    method3: {
        en: "It is a selection, not every animal there is. Giant clams and termite queens are often named too, but we found no page we could check their number on, so they are not here.",
        id: "Ini sebuah pilihan, bukan semua hewan yang ada. Kima raksasa dan ratu rayap juga sering disebut, tetapi kami tidak menemukan halaman untuk memeriksa angkanya, jadi keduanya tidak ada di sini."
    }
} satisfies Record<string, Words>;

const WHY_SOURCES: SourceLink[] = [OFFSPRING, adw("Oryctolagus_cuniculus")];

const QUESTIONS: Array<{question: Words; answer: Words; sources: SourceLink[]}> = [
    {
        question: {en: "Which animal has the most babies at once?", id: "Hewan apa yang anaknya paling banyak sekaligus?"},
        answer: {
            en: "Counted in eggs, the ocean sunfish: about 300 million in one female, the most of any animal with a backbone. Among mammals it is the common tenrec of Madagascar, with up to 32 young in one litter.",
            id: "Kalau dihitung telurnya, ocean sunfish: sekitar 300 juta dalam satu betina, terbanyak di antara hewan bertulang belakang. Di antara mamalia, common tenrec dari Madagaskar, dengan sampai 32 anak sekali lahir."
        },
        sources: [adw("Mola_mola"), adw("Tenrec_ecaudatus")]
    },
    {
        question: {en: "How short can a pregnancy be?", id: "Seberapa singkat kehamilan bisa berlangsung?"},
        answer: {
            en: "In the Virginia opossum 12 to 13 days. Its young are as small as honey bees when they are born, and grow on in the pouch. Of all mammals with a placenta, the golden hamster has the shortest: 16 days.",
            id: "Pada Virginia opossum 12 sampai 13 hari. Anaknya sekecil lebah madu saat lahir, lalu tumbuh di dalam kantung. Di antara semua mamalia berplasenta, golden hamster punya yang terpendek: 16 hari."
        },
        sources: [adw("Didelphis_virginiana"), adw("Mesocricetus_auratus")]
    },
    {
        question: {en: "Which animal breeds fastest?", id: "Hewan apa yang paling cepat berkembang biak?"},
        answer: {
            en: "Small insects. A green peach aphid can have a few young every day without mating, and 10 to 12 days later those are the next generation. Among mammals the meadow vole is very fast: grown at about 25 days old, with a new litter about every three weeks.",
            id: "Serangga kecil. Green peach aphid bisa punya beberapa anak setiap hari tanpa kawin, dan 10 sampai 12 hari kemudian itulah generasi berikutnya. Di antara mamalia, meadow vole sangat cepat: dewasa pada umur sekitar 25 hari, dan beranak lagi kira-kira setiap tiga minggu."
        },
        sources: [{name: "University of Georgia", url: "https://ipm.uga.edu/2025/12/08/greenpeachaphid"}, adw("Microtus_pennsylvanicus")]
    },
    {
        question: {en: "Which animals have the fewest young?", id: "Hewan apa yang anaknya paling sedikit?"},
        answer: {
            en: "Large animals that grow old. An African bush elephant has about four calves in her life, and a Bornean orangutan one infant every 6 to 8 years.",
            id: "Hewan besar yang berumur panjang. African bush elephant punya sekitar empat anak seumur hidupnya, dan Bornean orangutan satu anak setiap 6 sampai 8 tahun."
        },
        sources: [adw("Loxodonta_africana"), adw("Pongo_pygmaeus")]
    }
];

export type FastestBreeders = {
    text: Record<keyof typeof TEXT, string>;
    first: Array<{table: string; slug: string; name: string; number: string; what: string}>;
    ranked: SourcedTable[];
    slowest: SourcedTable;
    whySources: SourceLink[];
    questions: ShortAnswer[];
};

/** All of the page in one language. */
export function fastestBreeders(language: SourcedLanguage): FastestBreeders {
    const text = Object.fromEntries(Object.entries(TEXT).map(([key, words]) => [key, words[language]])) as FastestBreeders["text"];
    const tableOf = ({id, title, intro, note, rows}: Table, columns: string[], isRanked: boolean): SourcedTable => ({
        id, title: title[language], intro: intro?.[language], note: note?.[language], columns, ranked: isRanked,
        rows: rows.map(({slug, name, many, when, sources}) => ({cells: [name, many[language], ...(when ? [when[language]] : [])], sources, speciesSlug: slug}))
    });
    return {
        text,
        first: FIRST.map(({table, slug, name, number, what}) => ({table, slug, name, number: number[language], what: what[language]})),
        ranked: RANKED.map((table) => tableOf(table, [text.animal, text.many, text.when], true)),
        slowest: tableOf(SLOWEST, [text.animal, text.slow], false),
        whySources: WHY_SOURCES,
        questions: QUESTIONS.map(({question, answer, sources}) => ({question: question[language], answer: answer[language], sources}))
    };
}
