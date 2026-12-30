import {perspectiveLocale, type PerspectiveLocale} from "@/data/animal-perspective";
import {formatAnimalCount} from "@/lib/animal-count";

/**
 * /how-it-works: every animal is different, and how the animals work
 * (docs/rich-chat/SPEC.md §3.2 and §5.2). The six points themselves live in
 * `animal-perspective.ts`, shared with the Help page; this is the page around
 * them. Every line is true of the app today.
 */

export const HOW_IT_WORKS_PATH = "/how-it-works";
export const HOW_IT_WORKS_UPDATED = "2026-12-29";

export type HowItWorksDetail = {
    id: "your-step" | "trials" | "ark";
    eyebrow: string;
    title: string;
    paragraphs: string[];
};

export type HowItWorksStep = {title: string; body: string; pictureAlt: string};

export type HowItWorksContent = {
    metaTitle: string;
    metaDescription: string;
    eyebrow: string;
    /** `**…**` marks the accent word. */
    title: string;
    intro: string;
    primaryCta: string;
    articleCta: string;
    /** The app's loop, in its order: photograph it, learn its lesson, watch it live on the Ark. */
    steps: [HowItWorksStep, HowItWorksStep, HowItWorksStep];
    /** The fold under a step that holds the rest of it. */
    stepMore: string;
    pointsEyebrow: string;
    pointsTitle: string;
    pointsDescription: string;
    powerExample: string;
    loopEyebrow: string;
    loopTitle: string;
    loopDescription: string;
    details: HowItWorksDetail[];
    trialsLink: string;
    /** Your step's links to the Ark and how it works (SEO lane S3). */
    arkLink: string;
    arkHowLink: string;
    arkModes: Array<{title: string; body: string}>;
    safetyTitle: string;
    safetyBody: string;
    collectionEyebrow: string;
    collectionTitle: string;
    collectionBody: string;
    ctaTitle: string;
    ctaBody: string;
};

const en: HowItWorksContent = {
    metaTitle: "How AnimalDex works: every animal has a lesson",
    metaDescription: "Every animal in AnimalDex answers from its own lesson, takes a side and keeps it. How the animals work, and how a Trial turns a conversation into action.",
    eyebrow: "How it works",
    title: "Every animal has a **lesson**.",
    intro: "Know your animals. Steer yourself. Every animal's instinct is a little bit in us too: learn its lesson, and you steer, not the instinct.",
    primaryCta: "Talk to an animal",
    articleCta: "Why it matters: advice fatigue",
    steps: [
        {title: "Photograph it", body: "Use the app's camera, or pick a photo or video you took yourself. AnimalDex tells you which animal it is, and it becomes yours to talk to.", pictureAlt: "A Komodo dragon's head, close up, photographed by an AnimalDex player"},
        {title: "Learn its lesson", body: "Bring it something real: a decision, a habit, a conversation you keep putting off. It takes a side, from its own life, and gives you one Trial to try.", pictureAlt: ""},
        {title: "Watch it live on the Ark", body: "One of its kind joins the Ark, a shared animal world. It lives, eats and raises young there by its field guide, and each Trial that works keeps it thriving.", pictureAlt: "A Komodo dragon in the Ark, ringed, in the wild island's grassland"}
    ],
    stepMore: "More about this step",
    pointsEyebrow: "How the animals work",
    pointsTitle: "Six things every animal does",
    pointsDescription: `The same six hold for all ${formatAnimalCount("en")} animals, from a garden snail to a snow leopard.`,
    powerExample: "Common Octopus · Flexible Intelligence: change the method when the environment changes.",
    loopEyebrow: "The loop",
    loopTitle: "From a photo to a lesson",
    loopDescription: "Capture an animal, bring it something real, hear its side, do one Trial. On the Ark, tell it what to do and watch it.",
    details: [
        {
            id: "your-step",
            eyebrow: "Your Trial",
            title: "Advice you do, not advice you read",
            paragraphs: [
                "Bring an animal you've caught something real: a decision, a habit, a conversation you keep putting off. It says which way it would go and why, from its own life, then gives you one Trial to try in your own world.",
                "Do it, tap I did it and tell it how it went. The first Trial you finish together makes its lesson yours, and its card shows how you learned it. Where the stakes are real, like a job or money, the Trial is one you can take back.",
                "When you capture an animal, one of its kind joins the Ark: one shared animal world, open to everyone at animaldex.app/ark, where it lives, eats and raises young by rules based on its field guide. Each Trial with it that works keeps your animals of that kind thriving."
            ]
        },
        {
            id: "trials",
            eyebrow: "Trials",
            title: "Each animal's own challenges",
            paragraphs: [
                "Every animal has Trials: challenges built on how its kind survives. When you have nothing to bring, pick one, and it becomes your Trial."
            ]
        },
        {
            id: "ark",
            eyebrow: "On the Ark",
            title: "Tell it what to do",
            paragraphs: [
                "Your animal lives on the Ark, among everyone else's. Write to it in the chat, and if it can, it sets off. Then open the Ark and watch."
            ]
        }
    ],
    trialsLink: "Browse Animal Trials",
    arkLink: "See the Ark",
    arkHowLink: "How the Ark works",
    arkModes: [
        {title: "Give it an order", body: "Follow another animal, make a friend or run away: say it in your own words."},
        {title: "Send it into battle", body: "Choose an animal within its reach. It can win, miss or get hurt."}
    ],
    safetyTitle: "Safety comes first",
    safetyBody: "Whatever an animal's nature, when someone is controlling, threatening or hurting you, it puts your safety first. On health, money or the law it tells you to ask a person who knows. If you're in danger, contact local emergency services or a crisis line.",
    collectionEyebrow: "The collection is the engine",
    collectionTitle: "Every animal you meet adds a new way of seeing.",
    collectionBody: `Photograph a real animal with the app's camera, or pick a photo or video you took yourself. AnimalDex identifies it, and it becomes yours to talk to. ${formatAnimalCount("en")} animals, each with its own lesson.`,
    ctaTitle: "Bring an animal a real problem.",
    ctaBody: "Anyone can talk to an animal on the web, with no account. Your Trial and your orders on the Ark need an animal you've caught in the app."
};

const id: HowItWorksContent = {
    metaTitle: "Cara kerja AnimalDex: setiap hewan punya pelajaran",
    metaDescription: "Setiap hewan di AnimalDex menjawab dari pelajarannya sendiri, memilih satu sisi dan bertahan di sana. Cara kerja hewan-hewannya, dan bagaimana Langkahmu dan Uji Coba mengubah percakapan menjadi tindakan.",
    eyebrow: "Cara kerjanya",
    title: "Setiap hewan punya **pelajaran**.",
    intro: "Kenali hewanmu. Arahkan dirimu. Naluri setiap hewan juga sedikit ada di diri kita: petik pelajarannya, dan kamu yang pegang kendali, bukan nalurinya.",
    primaryCta: "Bicara dengan seekor hewan",
    articleCta: "Mengapa ini penting: lelah nasihat",
    steps: [
        {title: "Foto dia", body: "Pakai kamera aplikasinya, atau pilih foto atau video yang kamu ambil sendiri. AnimalDex memberi tahu hewan apa itu, dan ia jadi milikmu untuk diajak bicara.", pictureAlt: "Kepala komodo dari dekat, difoto oleh pemain AnimalDex"},
        {title: "Petik pelajarannya", body: "Bawakan sesuatu yang nyata: keputusan, kebiasaan, percakapan yang terus kamu tunda. Ia memilih satu sisi, dari hidupnya sendiri, lalu memberimu satu langkah untuk dicoba.", pictureAlt: ""},
        {title: "Tonton hidupnya di Bahtera", body: "Satu dari jenisnya bergabung dengan Bahtera, dunia hewan bersama. Di sana ia hidup, makan, dan membesarkan anak menurut panduan lapangannya, dan setiap langkah yang berhasil membuatnya berkembang.", pictureAlt: "Seekor komodo di Bahtera, dilingkari, di padang rumput pulau liar"}
    ],
    stepMore: "Selengkapnya tentang langkah ini",
    pointsEyebrow: "Cara kerja hewan-hewannya",
    pointsTitle: "Enam hal yang dilakukan setiap hewan",
    pointsDescription: `Keenamnya berlaku untuk semua ${formatAnimalCount("id")} hewan, dari siput kebun sampai macan tutul salju.`,
    powerExample: "Gurita Biasa · Kecerdasan Lentur: ganti caranya saat lingkungannya berubah.",
    loopEyebrow: "Alurnya",
    loopTitle: "Dari sebuah foto sampai sebuah pelajaran",
    loopDescription: "Tangkap seekor hewan, bawakan sesuatu yang nyata, dengarkan sisinya, ambil satu langkah. Di Ark, beri tahu apa yang harus ia lakukan dan saksikan.",
    details: [
        {
            id: "your-step",
            eyebrow: "Langkahmu",
            title: "Nasihat yang dilakukan, bukan sekadar dibaca",
            paragraphs: [
                "Bawakan hewan yang sudah kamu tangkap sesuatu yang nyata: keputusan, kebiasaan, percakapan yang terus kamu tunda. Ia mengatakan ke arah mana ia akan pergi dan mengapa, dari hidupnya sendiri, lalu memberimu satu langkah untuk dicoba di duniamu sendiri.",
                "Lakukan, ketuk Sudah saya lakukan, lalu ceritakan hasilnya. Langkah pertama yang kalian selesaikan bersama memberimu pelajarannya, dan kartunya menunjukkan bagaimana kamu mendapatkannya. Saat taruhannya nyata, seperti pekerjaan atau uang, langkahnya adalah langkah yang masih bisa kamu tarik kembali.",
                "Saat kamu menangkap seekor hewan, satu dari jenisnya bergabung dengan Bahtera: satu dunia hewan bersama, terbuka untuk semua orang di animaldex.app/ark, tempat ia hidup, makan, dan membesarkan anak dengan aturan berdasarkan panduan lapangannya. Setiap langkah bersamanya yang berhasil membuat hewan-hewanmu dari jenis itu berkembang."
            ]
        },
        {
            id: "trials",
            eyebrow: "Uji Coba",
            title: "Tantangan milik setiap hewan",
            paragraphs: [
                "Setiap hewan punya Uji Coba: tantangan yang dibangun dari cara jenisnya bertahan hidup. Saat kamu tidak punya sesuatu untuk dibawa, pilih salah satunya, dan itu menjadi satu cara lagi untuk mendapatkan langkah."
            ]
        },
        {
            id: "ark",
            eyebrow: "Di Ark",
            title: "Beri tahu apa yang harus ia lakukan",
            paragraphs: [
                "Hewanmu hidup di Ark, di antara hewan milik semua orang. Tulis pesan kepadanya di obrolan, dan kalau bisa, ia berangkat. Lalu buka Ark dan saksikan."
            ]
        }
    ],
    trialsLink: "Jelajahi Ujian Hewan",
    arkLink: "Lihat Ark",
    arkHowLink: "Cara kerja Ark",
    arkModes: [
        {title: "Beri ia perintah", body: "Mengikuti hewan lain, berteman, atau kabur: katakan dengan kata-katamu sendiri."},
        {title: "Kirim ia bertarung", body: "Pilih hewan yang ada dalam jangkauannya. Ia bisa menang, meleset, atau terluka."}
    ],
    safetyTitle: "Keselamatan lebih dulu",
    safetyBody: "Apa pun sifat seekor hewan, saat seseorang mengendalikan, mengancam, atau menyakitimu, ia mendahulukan keselamatanmu. Untuk kesehatan, uang, atau hukum ia akan memintamu bertanya kepada orang yang paham. Jika kamu dalam bahaya, hubungi layanan darurat setempat atau layanan krisis.",
    collectionEyebrow: "Koleksi adalah mesinnya",
    collectionTitle: "Setiap hewan yang kamu temui menambah satu cara pandang baru.",
    collectionBody: `Foto hewan sungguhan dengan kamera aplikasi, atau pilih foto atau video yang kamu ambil sendiri. AnimalDex mengenalinya, dan ia jadi milikmu untuk diajak bicara. ${formatAnimalCount("id")} hewan, masing-masing dengan pelajarannya sendiri.`,
    ctaTitle: "Bawakan seekor hewan masalah yang nyata.",
    ctaBody: "Siapa pun bisa bicara dengan seekor hewan di web, tanpa akun. Langkahmu dan perintahmu di Ark membutuhkan hewan yang sudah kamu tangkap di aplikasi."
};

const CONTENT: Record<PerspectiveLocale, HowItWorksContent> = {en, id};

export function getHowItWorksContent(locale: string): HowItWorksContent {
    return CONTENT[perspectiveLocale(locale)];
}
