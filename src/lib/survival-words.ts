/**
 * The Survival panel's and the explainer's words, in the site's languages (en, id) and, loaded
 * on the Ark's pages, its other ones (`survival-words-loaded.ts`). Wording led by the iOS lane
 * (SURVIVAL-IOS), so the apps and the web say the same. Few, simple words; "Lesson", never "Power".
 */
import {loadedSurvivalWords} from "@/lib/survival-words-loaded";

const EN = {
    place: {wild: "Wild", home: "Home", farm: "Farm", zoo: "Zoo", boarding: "Boarding", gone: "Gone"},
    asleep: "Asleep",
    asleepUntil: "Asleep until {time}",
    hearts: "Hearts",
    /** Beside a half heart, and in Help while the rule runs (`wound_half`). */
    wound: "A serious wound costs half a heart.",
    credits: "Credits",
    today: "Today",
    total: "Total",
    reason: {
        zoo: "Zoo animals don't earn",
        home: "Safe at home. It doesn't earn",
        not_live: "Only animals photographed live earn",
        cap: "You've earned the most for now",
        trial_needed: "Do a Trial today to earn",
        too_new: "Earning starts after your first week"
    },
    chance: {safe: "Safe", at_risk: "At risk", in_danger: "In danger"},
    daysLeft: "About {n} days left",
    daysLived: "{n} days on the Ark",
    near: "{animal} is near",
    far: "{animal} is far off",
    upkeep: "{n} Credits every {days} days",
    stats: {size: "Size", speed: "Speed", dominance: "Dominance", intelligence: "Intelligence", rarity: "Rarity"},
    level: "Level {n}",
    helps: "What helps",
    help: {trial: "Trial", heart: "Heart", order: "Order", move: "Move"},
    free: "Free",
    talk: "Talk",
    releaseIn: "Goes wild in {n} days",
    blocked: {soon: "It can't go wild right now", lives_with_people: "It lives with people"},
    goWild: "Go wild",
    goWildConfirm: "In the wild it earns, but it can die.",
    goHome: "Stay home",
    cancel: "Cancel",
    failed: "That didn't work. Try again.",
    noCredits: "Not enough Credits",
    events: {escaped: "Escaped {a} {animal}", bitten: "Hurt by {a} {animal}, but alive", caught: "Caught {a} {animal}", missed: "{A} {animal} got away", bit: "Hurt {a} {animal}", won: "Beat {a} {animal}", lost: "Lost to {a} {animal}"},
    savedBy: {trials: "Your Trials saved it", trialsHelped: "Your Trials helped", order: "Your order saved it", orderHelped: "Your order helped"},
    wouldHave: "At level {n} it would have got away",
    wouldHaveWon: "At level {n} it would have won",
    death: {eaten: "Eaten", eatenBy: "Eaten by {animal}", hunger: "Died of hunger", old_age: "Died of old age", fight: "Lost a fight", fightBy: "Lost a fight to {animal}", other: "It died"},
    watch: "Watch what happened",
    watchAgain: "Watch again",
    beat: "The {winner} beat the {loser}",
    filming: "The replay is being filmed",
    momentGone: "This moment can't be shown any more.",
    soundOn: "Sound on",
    soundOff: "Sound off",
    useHeart: "Use a heart",
    comesBack: "Comes back by itself tomorrow",
    comesBackSoon: "Comes back by itself today",
    price: "{n} Credits",
    catchAnother: "Catch another",
    boarding: {
        found: "Found",
        boarding: "Boarding",
        aboard: "On the Ark",
        minutes: "About {n} minutes",
        slow: "We'll show it when it arrives",
        waiting_model: "We're building its body",
        cannot: "It can't board yet",
        close: "Close",
        show: "Show in Ark"
    },
    explainer: {
        title: "The Ark",
        all: "Every animal you catch goes to the Ark.",
        earn: "Wild ones earn Credits while they stay alive.",
        die: "They can die. Talk to keep them safe.",
        ok: "Got it"
    }
};

export type SurvivalWords = typeof EN;

const ID: SurvivalWords = {
    place: {wild: "Liar", home: "Rumah", farm: "Peternakan", zoo: "Kebun binatang", boarding: "Naik kapal", gone: "Tiada"},
    asleep: "Tidur",
    asleepUntil: "Tidur sampai {time}",
    hearts: "Hati",
    wound: "Luka parah mengurangi separuh hati.",
    credits: "Kredit",
    today: "Hari ini",
    total: "Total",
    reason: {
        zoo: "Hewan kebun binatang tidak menghasilkan",
        home: "Aman di rumah. Tidak menghasilkan",
        not_live: "Hanya hewan yang difoto langsung yang menghasilkan",
        cap: "Perolehanmu sudah maksimal untuk saat ini",
        trial_needed: "Kerjakan Trial hari ini untuk menghasilkan",
        too_new: "Mulai menghasilkan setelah minggu pertamamu"
    },
    chance: {safe: "Aman", at_risk: "Berisiko", in_danger: "Dalam bahaya"},
    daysLeft: "Sisa sekitar {n} hari",
    daysLived: "{n} hari di Ark",
    near: "{animal} ada di dekatnya",
    far: "{animal} masih jauh",
    upkeep: "{n} Kredit setiap {days} hari",
    stats: {size: "Ukuran", speed: "Kecepatan", dominance: "Dominasi", intelligence: "Kecerdasan", rarity: "Kelangkaan"},
    level: "Level {n}",
    helps: "Yang membantu",
    help: {trial: "Ujian", heart: "Hati", order: "Perintah", move: "Pindah"},
    free: "Gratis",
    talk: "Bicara",
    releaseIn: "Ke alam liar dalam {n} hari",
    blocked: {soon: "Belum bisa ke alam liar saat ini", lives_with_people: "Hidup bersama manusia"},
    goWild: "Ke alam liar",
    goWildConfirm: "Di alam liar ia menghasilkan, tapi bisa mati.",
    goHome: "Tetap di rumah",
    cancel: "Batal",
    failed: "Tidak berhasil. Coba lagi.",
    noCredits: "Kredit tidak cukup",
    events: {escaped: "Lolos dari {animal}", bitten: "Terluka oleh {animal}, tapi hidup", caught: "Menangkap {animal}", missed: "{animal} lolos", bit: "Melukai {animal}", won: "Mengalahkan {animal}", lost: "Kalah dari {animal}"},
    savedBy: {trials: "Uji coba kamu menyelamatkannya", trialsHelped: "Uji coba kamu membantu", order: "Perintahmu menyelamatkannya", orderHelped: "Perintahmu membantu"},
    wouldHave: "Di level {n}, ia bisa lolos",
    wouldHaveWon: "Di level {n}, ia bisa menang",
    death: {eaten: "Dimangsa", eatenBy: "Dimangsa {animal}", hunger: "Mati kelaparan", old_age: "Mati karena tua", fight: "Kalah bertarung", fightBy: "Kalah bertarung dengan {animal}", other: "Ia mati"},
    watch: "Lihat yang terjadi",
    watchAgain: "Tonton lagi",
    beat: "{winner} mengalahkan {loser}",
    filming: "Tayangan ulangnya sedang direkam",
    momentGone: "Momen ini tidak lagi tersedia.",
    soundOn: "Nyalakan suara",
    soundOff: "Matikan suara",
    useHeart: "Pakai satu hati",
    comesBack: "Kembali sendiri besok",
    comesBackSoon: "Kembali sendiri hari ini",
    price: "{n} Kredit",
    catchAnother: "Tangkap lagi",
    boarding: {
        found: "Ditemukan",
        boarding: "Naik kapal",
        aboard: "Di Ark",
        minutes: "Sekitar {n} menit",
        slow: "Akan kami tampilkan saat ia tiba",
        waiting_model: "Kami sedang membuat tubuhnya",
        cannot: "Ia belum bisa naik",
        close: "Tutup",
        show: "Lihat di Ark"
    },
    explainer: {
        title: "Ark",
        all: "Setiap hewan yang kamu tangkap naik ke Ark.",
        earn: "Yang liar menghasilkan Kredit selama tetap hidup.",
        die: "Mereka bisa mati. Bicaralah agar mereka aman.",
        ok: "Mengerti"
    }
};

export function survivalWords(locale: string | null | undefined): SurvivalWords {
    return /^(id|in)([-_]|$)/i.test(locale ?? "") ? ID : loadedSurvivalWords(locale)?.w ?? EN;
}

/** `{name}` in a line, filled. */
export const fill = (template: string, values: Record<string, string | number>) => template.replace(/\{(\w+)\}/g, (match, key: string) => String(values[key] ?? match));
