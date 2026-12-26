/**
 * The 3.6 screens' words (~/AnimalDex-work/survival/PLAN-3.6.md, "Final English"), in the site's two languages; the ones an Ark page
 * shows also in the Ark's other ones (`survival-words-loaded.ts`; Credits, Pro and Help stay en and id). Their own
 * module so the replay lane's keys in `survival-words.ts` and these never meet. Shown only while a survival switch is on.
 */

import {loadedSurvivalWords} from "@/lib/survival-words-loaded";

export type Survival36Words = {
    homeOrWild: string;
    home: string;
    wild: string;
    /** `{n}` Credits, what home costs today. */
    homeCosts: string;
    homeFree: string;
    wildLine: string;
    zooLine: string;
    /** The sheet's one line per place (economy on). */
    wildPlace: string;
    homePlace: string;
    farmPlace: string;
    cantMove: string;
    causeUnknown: string;
    causeWounds: string;
    /** The life row's "Gone · cause not known". */
    goneUnknown: string;
    letGoTitle: string;
    letGoBody: string;
    goWild: string;
    stayHome: string;
    howTitle: string;
    how: string;
    howSummary: string;
    credits: string;
    creditsSummary: string;
    /** Pro once upkeep is charged (`survival_pro_upkeep`). `{credits}` a month. */
    proCredits: string;
    proCreditsDetail: string;
    proDetailMonthly: string;
    proDetailYearly: string;
    proIncludes: string;
};

const EN: Survival36Words = {
    homeOrWild: "Home or Wild?",
    home: "Home",
    wild: "Wild",
    homeCosts: "Safe. Costs {n} Credits a month.",
    homeFree: "Safe. Free.",
    wildLine: "Earns while it survives. It can die.",
    zooLine: "Zoo: safe for now. It goes wild later.",
    wildPlace: "Wild: earns while it survives. It can die.",
    homePlace: "Home: safe. It doesn't earn.",
    farmPlace: "Farm: safe. It earns on days you do a Trial.",
    cantMove: "It can't move right now",
    causeUnknown: "The cause is not known.",
    causeWounds: "Died of its wounds",
    goneUnknown: "Gone · cause not known",
    letGoTitle: "Let {name} go wild?",
    letGoBody: "{name} can die there.",
    goWild: "Go wild",
    stayHome: "Stay home",
    howTitle: "How does surviving work?",
    how: "Every animal you catch goes to the Ark. Wild ones earn Credits while they stay alive. Hunters, hunger and fights can take them. Talk to yours, or tap a choice, to keep it safer. Trials raise its level. If one dies, you can watch what happened, use a heart, or catch another.",
    howSummary: "Catch it, keep it alive, and wild ones earn Credits.",
    credits: "Credits identify your captures (2 for a photo, 6 for a video), unlock a card's deeper field guide (1), and pay for a heart that brings an animal back. Re-analysis is free.",
    creditsSummary: "Credits identify captures, unlock field guides and pay for hearts.",
    proCredits: "{credits} Credits every month",
    proCreditsDetail: "Hearts keep your animals alive in the Ark. Added every month, and unused Credits carry over.",
    proDetailMonthly: "Unlimited captures, {credits} Credits every month to keep your animals alive, and 100 messages a day with any animal.",
    proDetailYearly: "Unlimited captures, {credits} Credits every month to keep your animals alive, and 100 messages a day with any animal, billed once a year.",
    proIncludes: "Pro includes unlimited captures, {credits} Credits every month, and 100 messages a day with any animal."
};

const ID: Survival36Words = {
    homeOrWild: "Rumah atau Liar?",
    home: "Rumah",
    wild: "Liar",
    homeCosts: "Aman. Biayanya {n} Kredit sebulan.",
    homeFree: "Aman. Gratis.",
    wildLine: "Menghasilkan selama bertahan hidup. Ia bisa mati.",
    zooLine: "Kebun binatang: aman untuk sekarang. Nanti ia ke alam liar.",
    wildPlace: "Liar: menghasilkan selama bertahan hidup. Ia bisa mati.",
    homePlace: "Rumah: aman. Tidak menghasilkan.",
    farmPlace: "Peternakan: aman. Menghasilkan pada hari kamu melakukan Tantangan.",
    cantMove: "Ia belum bisa pindah sekarang",
    causeUnknown: "Penyebabnya tidak diketahui.",
    causeWounds: "Mati karena luka-lukanya",
    goneUnknown: "Sudah tiada · penyebab tidak diketahui",
    letGoTitle: "Lepaskan {name} ke alam liar?",
    letGoBody: "{name} bisa mati di sana.",
    goWild: "Lepaskan",
    stayHome: "Tetap di rumah",
    howTitle: "Bagaimana cara bertahan hidup?",
    how: "Setiap hewan yang kamu tangkap masuk ke Ark. Yang liar menghasilkan Kredit selama tetap hidup. Pemburu, lapar, dan perkelahian bisa merenggutnya. Ajak bicara hewanmu, atau ketuk pilihan, agar ia lebih aman. Tantangan menaikkan levelnya. Jika mati, kamu bisa melihat kejadiannya, memakai hati, atau menangkap yang lain.",
    howSummary: "Tangkap, jaga tetap hidup, dan hewan liar menghasilkan Kredit.",
    credits: "Kredit mengidentifikasi tangkapanmu (2 untuk foto, 6 untuk video), membuka panduan lapangan kartu yang lebih dalam (1), dan membayar hati yang menghidupkan kembali hewan. Analisis ulang gratis.",
    creditsSummary: "Kredit mengidentifikasi tangkapan, membuka panduan lapangan, dan membayar hati.",
    proCredits: "{credits} Kredit setiap bulan",
    proCreditsDetail: "Hati menjaga hewanmu tetap hidup di Ark. Ditambahkan setiap bulan, dan Kredit yang tidak terpakai terbawa.",
    proDetailMonthly: "Tangkapan tanpa batas, {credits} Kredit setiap bulan untuk menjaga hewanmu tetap hidup, dan 100 pesan sehari dengan hewan mana pun.",
    proDetailYearly: "Tangkapan tanpa batas, {credits} Kredit setiap bulan untuk menjaga hewanmu tetap hidup, dan 100 pesan sehari dengan hewan mana pun, ditagih setahun sekali.",
    proIncludes: "Pro mencakup tangkapan tanpa batas, {credits} Kredit setiap bulan, dan 100 pesan sehari dengan hewan mana pun."
};

export function survival36Words(locale: string | null | undefined): Survival36Words {
    if (locale?.toLowerCase().startsWith("id")) return ID;
    const other = loadedSurvivalWords(locale);
    return other ? {...EN, ...other.m} : EN;
}
