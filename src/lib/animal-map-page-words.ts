/**
 * The words of the page around the world animal map (/animal-map and /id/animal-map): title, introduction, how to use it,
 * the heads of the directory and the questions. Server only; the map's own words are in animal-map-words.ts.
 *
 * {places}, {listed}, {animals}, {byHand}, {byHandPlaces} and {date} are filled in from the data, so no number in here can go stale.
 * {places} are all places on the map, {listed} the ones with a list of animals: a zoo has a guide, but no list of wild animals.
 *
 * Only what comes from a sighting record may be called recorded: {byHand} animals on the lists were added by hand, because
 * they live in the place and no open record shows it.
 */
const en = {
    metaTitle: "Animal Map of the World: Animals in {listed} Places",
    metaDescription: "See which animals live where. Open any of {listed} places on the world map for its full list of animals, or pick an animal to see all its places.",
    title: "Animal map of the world",
    intro: "Every animal and every dot on this map is a place. Open one for its full list of animals, or search for an animal to see all its places.",
    introCounts: "The map covers {places} places (countries, regions, islands, cities and parks) and {animals} different animals. The lists are made from open sighting records shared through {source}, read on {date}. A few animals were added by hand: they live in a place, but no open record shows it.",
    locationsLink: "All location guides",
    animalsLink: "All animals",

    howTitle: "How to use the map",
    how: [
        "Choose an animal or a dot, or type the name of a place or an animal into the search box.",
        "Zoom in to see more animals. A map of the whole world has room for some of them only; the other places are dots until you come closer.",
        "For a place you get its full list of animals, sorted into mammals, birds, reptiles and other groups. Each name opens that animal's page.",
        "For an animal, its picture stands on the places where it lives, all other places fade, and a list names every one of them.",
        "Use the buttons above the map to show only countries, regions, islands, cities or parks, and the menu to show one part of the world.",
        "Turn on \"Photos by AnimalDex players\" to see dots only, sized by how many different animals players have photographed in each place."
    ],

    directoryTitle: "Animals by place",
    directoryIntro: "All {places} places on the map, by part of the world and by country. After each name: how many animals are on its list, and a few of them.",
    directoryLine: "{count} animals, such as {names}.",
    directoryLineOne: "1 animal: {names}.",
    directoryNoList: "the guide names its animals.",
    directoryPlaces: "{count} places",
    directoryPlacesOne: "1 place",
    directoryAcross: "Regions across borders",
    regions: {
        "africa": "Africa",
        "asia": "Asia",
        "europe": "Europe",
        "north-america": "North and Central America",
        "south-america": "South America",
        "oceania": "Oceania",
        "polar-and-oceans": "Polar regions and oceans"
    } as Record<string, string>,

    faqTitle: "Questions about the map",
    faq: [
        {
            question: "Where do the lists come from?",
            answer: "From GBIF, the Global Biodiversity Information Facility. Museums, universities and nature-watching projects around the world share their sightings there. We use sightings from the year 2000 on that are shared under CC0 or CC BY 4.0. The lists on this page were made on {date}. {byHand} entries in {byHandPlaces} places were added by hand: the animal lives there, but no open record shows it. Sightings of threatened animals are often kept secret."
        },
        {
            question: "How was the animal that stands for a place chosen?",
            answer: "By hand, from the place's own list: an animal the place is known for, or one that lives in few other places. It is not always the most common animal there. A very big place, such as Russia or Brazil, has a few of them, each drawn in a part of it where the animal lives. A zoo has no list of wild animals, so its animal comes from its guide. Open the place to see all the others."
        },
        {
            question: "Does an animal on a list live there in the wild?",
            answer: "Yes. Nearly every animal on a list has been seen in that place by somebody who shared the sighting, and the place lies in a part of the world where its species lives. The few others were added by hand. Some animals only pass through or stay for one season, such as migrating birds and whales. Animals that people brought in and that now live wild are listed too."
        },
        {
            question: "Why is an animal missing from a place?",
            answer: "We list an animal when it has a page on AnimalDex and has been recorded in the place often enough, or when we know that it lives there although no open record shows it. Small, shy and night-active animals are recorded less often than big or common ones, so a missing name does not mean that the animal is not there. We leave out zoo animals, escaped pets, birds blown off course and records that look like a mistake."
        },
        {
            question: "How often is the map updated?",
            answer: "There is no fixed day. We read the records again from time to time and make all the lists new. The ones you see now are from {date}."
        },
        {
            question: "What does the photo switch show?",
            answer: "How many different animals AnimalDex players have photographed in each place, as a number only. The map shows no names, no photos and no exact spots."
        },
        {
            question: "Can I read the data without the map?",
            answer: "Yes. Everything on the map is written out on this page and in the location guides. Programs can read two files: {placesFile} has the places and the animals, {listsFile} says which animals are on the list of which place, and which of them were added by hand. The records come from GBIF, so please credit GBIF when you use them."
        }
    ],

    datasetName: "Which animals live in {listed} places of the world",
    datasetDescription: "For each of {listed} countries, regions, islands, cities and parks: which of {animals} animals on AnimalDex live there, most often recorded first. Made from open sighting records in GBIF, the Global Biodiversity Information Facility. {byHand} entries were added by hand, because the animal lives in the place but no open record shows it; the lists file marks them."
};

export type AnimalMapPageWords = typeof en;

const id: AnimalMapPageWords = {
    metaTitle: "Peta Hewan Dunia: Hewan di {listed} Tempat",
    metaDescription: "Lihat hewan apa hidup di mana. Buka salah satu dari {listed} tempat di peta dunia untuk melihat daftar lengkap hewannya, atau pilih satu hewan.",
    title: "Peta hewan dunia",
    intro: "Setiap hewan dan setiap titik di peta ini adalah sebuah tempat. Buka satu untuk melihat daftar lengkap hewannya, atau cari seekor hewan untuk melihat semua tempatnya.",
    introCounts: "Peta ini mencakup {places} tempat (negara, wilayah, pulau, kota, dan taman) dan {animals} hewan yang berbeda. Daftarnya dibuat dari catatan pengamatan terbuka yang dibagikan lewat {source}, dibaca pada {date}. Beberapa hewan kami tambahkan sendiri: mereka hidup di suatu tempat, tetapi tidak ada catatan terbuka yang menunjukkannya.",
    locationsLink: "Semua panduan lokasi",
    animalsLink: "Semua hewan",

    howTitle: "Cara memakai peta",
    how: [
        "Pilih seekor hewan atau sebuah titik, atau ketik nama tempat atau hewan di kotak pencarian.",
        "Perbesar peta untuk melihat lebih banyak hewan. Peta seluruh dunia hanya cukup untuk sebagian hewan; tempat lainnya berupa titik sampai kamu mendekat.",
        "Untuk sebuah tempat, kamu melihat daftar lengkap hewannya, dibagi menjadi mamalia, burung, reptil, dan kelompok lain. Setiap nama membuka halaman hewan itu.",
        "Untuk seekor hewan, gambarnya berdiri di tempat-tempat ia hidup, semua tempat lain memudar, dan sebuah daftar menyebutkan semuanya.",
        "Pakai tombol di atas peta untuk menampilkan hanya negara, wilayah, pulau, kota, atau taman, dan menu untuk satu bagian dunia.",
        "Nyalakan \"Foto pemain AnimalDex\" untuk melihat titik saja, dengan ukuran menurut banyaknya hewan berbeda yang dipotret pemain di setiap tempat."
    ],

    directoryTitle: "Hewan menurut tempat",
    directoryIntro: "Semua {places} tempat di peta, menurut bagian dunia dan negara. Setelah setiap nama: berapa banyak hewan ada di daftarnya, dan beberapa di antaranya.",
    directoryLine: "{count} hewan, misalnya {names}.",
    directoryLineOne: "1 hewan: {names}.",
    directoryNoList: "hewannya disebut di panduan.",
    directoryPlaces: "{count} tempat",
    directoryPlacesOne: "1 tempat",
    directoryAcross: "Wilayah lintas negara",
    regions: {
        "africa": "Afrika",
        "asia": "Asia",
        "europe": "Eropa",
        "north-america": "Amerika Utara dan Tengah",
        "south-america": "Amerika Selatan",
        "oceania": "Oseania",
        "polar-and-oceans": "Wilayah kutub dan samudra"
    },

    faqTitle: "Pertanyaan tentang peta",
    faq: [
        {
            question: "Dari mana daftarnya berasal?",
            answer: "Dari GBIF, Global Biodiversity Information Facility. Museum, universitas, dan proyek pengamatan alam di seluruh dunia membagikan catatan pengamatan mereka di sana. Kami memakai pengamatan sejak tahun 2000 yang dibagikan dengan lisensi CC0 atau CC BY 4.0. Daftar di halaman ini dibuat pada {date}. Sebanyak {byHand} entri di {byHandPlaces} tempat kami tambahkan sendiri: hewannya hidup di sana, tetapi tidak ada catatan terbuka yang menunjukkannya. Pengamatan hewan terancam sering dirahasiakan."
        },
        {
            question: "Bagaimana hewan untuk setiap tempat dipilih?",
            answer: "Kami memilihnya satu per satu dari daftar tempat itu sendiri: hewan yang membuat tempat itu dikenal, atau yang hidup di sedikit tempat lain. Hewan itu tidak selalu yang paling umum di sana. Tempat yang sangat luas, seperti Rusia atau Brasil, punya beberapa hewan, masing-masing digambar di bagian yang menjadi tempat hidupnya. Kebun binatang tidak punya daftar hewan liar, jadi hewannya diambil dari panduannya. Buka tempatnya untuk melihat semua hewan lainnya."
        },
        {
            question: "Apakah hewan di daftar benar-benar hidup liar di sana?",
            answer: "Ya. Hampir semua hewan di daftar pernah dilihat di tempat itu oleh seseorang yang membagikan pengamatannya, dan tempatnya berada di bagian dunia yang memang dihuni spesiesnya. Sisanya yang sedikit kami tambahkan sendiri. Sebagian hewan hanya lewat atau tinggal satu musim, seperti burung dan paus yang bermigrasi. Hewan yang dibawa manusia dan kini hidup liar juga masuk daftar."
        },
        {
            question: "Mengapa ada hewan yang tidak ada di daftar suatu tempat?",
            answer: "Kami memasukkan hewan yang punya halaman di AnimalDex dan cukup sering tercatat di tempat itu, atau yang kami ketahui hidup di sana meski tidak ada catatan terbuka yang menunjukkannya. Hewan kecil, pemalu, atau aktif di malam hari lebih jarang tercatat daripada hewan besar atau umum, jadi nama yang tidak ada bukan berarti hewannya tidak ada di sana. Kami tidak memasukkan hewan kebun binatang, peliharaan yang lepas, burung yang tersesat, dan catatan yang tampak keliru."
        },
        {
            question: "Seberapa sering peta diperbarui?",
            answer: "Tidak ada jadwal tetap. Dari waktu ke waktu kami membaca lagi catatannya dan membuat ulang semua daftar. Yang kamu lihat sekarang berasal dari {date}."
        },
        {
            question: "Apa yang ditunjukkan tombol foto?",
            answer: "Berapa banyak hewan berbeda yang dipotret pemain AnimalDex di setiap tempat, hanya sebagai angka. Peta tidak menampilkan nama, foto, atau lokasi persis."
        },
        {
            question: "Bisakah datanya dibaca tanpa peta?",
            answer: "Bisa. Semua isi peta juga tertulis di halaman ini dan di panduan lokasi. Program dapat membaca dua berkas: {placesFile} berisi tempat dan hewan, {listsFile} menyebutkan hewan apa ada di daftar tempat mana, dan mana yang kami tambahkan sendiri. Catatannya berasal dari GBIF, jadi cantumkan GBIF sebagai sumber saat memakainya."
        }
    ],

    datasetName: "Hewan apa yang hidup di {listed} tempat di dunia",
    datasetDescription: "Untuk setiap dari {listed} negara, wilayah, pulau, kota, dan taman: yang mana dari {animals} hewan di AnimalDex hidup di sana, yang paling sering tercatat lebih dulu. Dibuat dari catatan pengamatan terbuka di GBIF, Global Biodiversity Information Facility. {byHand} entri ditambahkan sendiri, karena hewannya hidup di tempat itu tetapi tidak ada catatan terbuka yang menunjukkannya; berkas daftar menandainya."
};

export function animalMapPageWords(locale: string): AnimalMapPageWords {
    return locale === "id" ? id : en;
}
