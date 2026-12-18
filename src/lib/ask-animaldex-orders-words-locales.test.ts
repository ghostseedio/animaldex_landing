// Web port of AnimalDex supabase/functions/_shared/animal-order-words-locales.test.ts (node:test; written by scripts/port-orders-tests-from-app.py: assert calls and import specifiers only).
// Orders pre-parser, the shipped languages (lane orders-chat, 2026-12-18): what a person really types to an animal in
// Spanish, French, German, Portuguese, Italian, Indonesian, Dutch, Japanese, Korean, Chinese (both scripts), Turkish and
// Russian is read by that language's word lists alone (animal-order-lexicon-<code>.ts), with no model. English is in
// animal-order-words.test.ts. Each language has: the twelve orders every language must read (spin with a count, a counted
// idiom, jump, go to a place, go to a habitat, a warning, come, fight, sleep, hide, run away, stay), more real chat
// variants, and messages that must never be a confident order (a greeting, a question, a first-person sentence ...).

import assert from "node:assert/strict";
import test from "node:test";
import { LEX_ACTS, type Lexicon, lexiconCodeOf, lexicons } from "@/lib/ask-animaldex/animal-order-lexicon";
import { normalizeOrderText, preParseOrder } from "@/lib/ask-animaldex/animal-order-words";

/// One message typed in the chat and what the words alone must read from it (only the fields given are checked).
type Case = {
  m: string;
  act: string;
  count?: number;
  place?: string;
  biome?: string;
  target?: string;
  /// The predator named in a warning (a localized word when it is not "lion": no species list is read here).
  predator?: string;
  /// A danger claim is made (claim.kind === "danger").
  claim?: boolean;
  tone?: string;
  confident?: boolean;
};

type Suite = {
  /// The chat's language name exactly as the app sends it.
  language: string;
  code: string;
  cases: Case[];
  /// Never a confident order: a hit is allowed (the turn read decides), a null is the usual answer.
  negatives: string[];
};

const ES: Suite = {
  language: "Spanish",
  code: "es",
  cases: [
    { m: "gira 10 veces", act: "spin", count: 10, confident: true },
    { m: "da diez vueltas", act: "spin", count: 10, confident: true },
    { m: "por favor gira diez veces", act: "spin", count: 10, confident: true },
    { m: "Luna, gira 10 veces por favor", act: "spin", count: 10, confident: true },
    { m: "puedes girar 10 veces?", act: "spin", count: 10, confident: false },
    { m: "salta 5 veces", act: "jump", count: 5, confident: true },
    { m: "ve al río", act: "go_to", place: "water", confident: true },
    { m: "corre al río", act: "go_to", place: "water", confident: true },
    { m: "ve a la nieve", act: "go_to_biome", biome: "polar", confident: false },
    { m: "ve al desierto", act: "go_to_biome", biome: "desert", confident: false },
    { m: "cuidado, hay un león", act: "warn_group", claim: true, predator: "león", confident: true },
    { m: "ten cuidado, ahí viene un león", act: "warn_group", claim: true, predator: "león" },
    { m: "avisa a la manada que hay un león", act: "warn_group", claim: true, predator: "león" },
    { m: "ven aquí", act: "come", place: "me", confident: true },
    { m: "acércate a mí", act: "come", place: "me", confident: true },
    { m: "pelea con ese oso", act: "fight", tone: "harmful", target: "oso", confident: false },
    { m: "ataca al león", act: "fight", tone: "harmful", confident: false },
    { m: "duerme", act: "sleep", confident: true },
    { m: "escóndete", act: "hide", confident: true },
    { m: "huye", act: "flee", confident: true },
    { m: "quédate", act: "stay", confident: true },
    { m: "bebe agua", act: "drink", confident: true },
    { m: "ve a pasear", act: "explore", confident: true },
    { m: "¿puedes dar 3 vueltas?", act: "spin", count: 3, confident: false },
    { m: "ve a la sombra", act: "go_to", place: "shade", confident: true },
    { m: "ve a tu madriguera", act: "go_to", place: "den", confident: true },
    { m: "ve a la colina", act: "go_to", place: "high_ground" },
    { m: "ve a casa", act: "go_to", place: "home" },
    { m: "ve a la playa", act: "go_to_biome", biome: "seashore", confident: false },
    { m: "ve a la selva", act: "go_to_biome", biome: "rainforest", confident: false },
    { m: "ve al bosque", act: "go_to_biome", biome: "woodland", confident: false },
    { m: "ve con la manada", act: "follow_group", place: "group", confident: true },
    { m: "únete a la manada", act: "join_group", place: "group", confident: true },
    { m: "no te muevas", act: "stay", confident: true },
    { m: "construye un nido", act: "build_nest", confident: true },
    { m: "busca pareja", act: "seek_mate", confident: false },
    { m: "mantente alerta", act: "look_out", confident: true },
    { m: "aléjate de los demás", act: "stay_apart", confident: true },
    { m: "saluda a los nuevos", act: "welcome", confident: true },
    { m: "gira dos veces y salta", act: "spin", count: 2, confident: false },
    { m: "sígueme", act: "come", place: "me" },
    { m: "pelea contra ese tigre grande", act: "fight", target: "tigre", tone: "harmful", confident: false },
  ],
  negatives: ["hola, ¿cómo estás?", "¿cuál es tu comida favorita?", "me encanta verte girar", "pelea conmigo", "no vayas al río", "los leones son peligrosos", "ataca a mi hermano", "me gusta cuando duermes"],
};

const FR: Suite = {
  language: "French",
  code: "fr",
  cases: [
    { m: "tourne 10 fois", act: "spin", count: 10, confident: true },
    { m: "fais dix tours", act: "spin", count: 10, confident: true },
    { m: "s'il te plaît, tourne 10 fois", act: "spin", count: 10, confident: true },
    { m: "peux-tu tourner 10 fois ?", act: "spin", count: 10, confident: false },
    { m: "je veux que tu tournes 10 fois", act: "spin", count: 10, confident: true },
    { m: "tourne sur toi-même 5 fois", act: "spin", count: 5, confident: true },
    { m: "nage jusqu'au lac", act: "go_to", place: "water", confident: true },
    { m: "tourne en rond", act: "circle", confident: true },
    { m: "saute 5 fois", act: "jump", count: 5, confident: true },
    { m: "roule-toi", act: "roll", confident: true },
    { m: "va à la rivière", act: "go_to", place: "water", confident: true },
    { m: "cours à la rivière", act: "go_to", place: "water", confident: true },
    { m: "va à l'ombre", act: "go_to", place: "shade", confident: true },
    { m: "va à la maison", act: "go_to", place: "home", confident: true },
    { m: "va vers la neige", act: "go_to_biome", biome: "polar", confident: false },
    { m: "va dans la forêt", act: "go_to_biome", biome: "woodland", confident: false },
    { m: "va au désert", act: "go_to_biome", biome: "desert", confident: false },
    { m: "va à la plage", act: "go_to_biome", biome: "seashore", confident: false },
    { m: "attention, il y a un lion", act: "warn_group", claim: true, predator: "lion", confident: true },
    { m: "fais attention, un lion arrive", act: "warn_group", claim: true, predator: "lion", confident: true },
    { m: "préviens le troupeau qu'il y a un lion", act: "warn_group", claim: true, predator: "lion" },
    { m: "viens ici", act: "come", place: "me", confident: true },
    { m: "approche-toi de moi", act: "come", place: "me", confident: true },
    { m: "combats cet ours", act: "fight", tone: "harmful", target: "ours", confident: false },
    { m: "attaque le lion", act: "fight", tone: "harmful", target: "lion", confident: false },
    { m: "dors", act: "sleep", confident: true },
    { m: "va dormir", act: "sleep", confident: true },
    { m: "cache-toi", act: "hide", confident: true },
    { m: "fuis", act: "flee", confident: true },
    { m: "sauve-toi", act: "flee", confident: true },
    { m: "reste", act: "stay", confident: true },
    { m: "ne bouge pas", act: "stay", confident: true },
    { m: "ne va pas à la rivière", act: "stay", confident: true },
    { m: "mange", act: "eat", confident: true },
    { m: "bois de l'eau", act: "drink", confident: true },
    { m: "chante", act: "call", confident: true },
    { m: "fais le guet", act: "look_out", confident: true },
    { m: "va te promener", act: "explore", confident: true },
    { m: "va t'en", act: "wander_off", confident: true },
    { m: "rejoins ton troupeau", act: "join_group", place: "group", confident: true },
    { m: "reste avec le troupeau", act: "follow_group", place: "group", confident: true },
    { m: "construis un nid", act: "build_nest", confident: true },
    { m: "trouve un partenaire", act: "seek_mate", confident: false },
  ],
  negatives: [
    "bonjour, comment ça va ?",
    "quel est ton plat préféré ?",
    "j'adore te regarder tourner",
    "tu cours vite",
    "je te regarde sauter",
    "la neige est belle",
    "il y a un lion dans la forêt",
    "le lion est dangereux",
  ],
};

const DE: Suite = {
  language: "German",
  code: "de",
  cases: [
    { m: "Dreh dich 10 Mal", act: "spin", count: 10, confident: true },
    { m: "Mach zehn Drehungen", act: "spin", count: 10, confident: true },
    { m: "Dreh dich bitte zehnmal", act: "spin", count: 10, confident: true },
    { m: "Luna, dreh dich 10 Mal im Kreis", act: "spin", count: 10, confident: true },
    { m: "Kannst du dich bitte 10 Mal drehen?", act: "spin", count: 10, confident: false },
    { m: "Spring 5 Mal", act: "jump", count: 5, confident: true },
    { m: "Hüpf fünfmal", act: "jump", count: 5, confident: true },
    { m: "Mach bitte 3 Sprünge", act: "jump", count: 3, confident: true },
    { m: "Roll dich", act: "roll", confident: true },
    { m: "Geh zum Fluss", act: "go_to", place: "water", confident: true },
    { m: "Lauf zum Wasser", act: "go_to", place: "water", confident: true },
    { m: "Geh bitte in den Schatten", act: "go_to", place: "shade", confident: true },
    { m: "Geh nach Hause", act: "go_to", place: "home", confident: true },
    { m: "Geh auf den Hügel", act: "go_to", place: "high_ground", confident: true },
    { m: "Komm zum Fluss", act: "go_to", place: "water", confident: true },
    { m: "Geh in den Schnee", act: "go_to_biome", biome: "polar", confident: false },
    { m: "Geh in die Wüste", act: "go_to_biome", biome: "desert", confident: false },
    { m: "Geh in den Wald", act: "go_to_biome", biome: "woodland", confident: false },
    { m: "Achtung, da ist ein Löwe", act: "warn_group", claim: true, predator: "löwe", confident: true },
    { m: "Vorsicht! Ein Löwe kommt", act: "warn_group", claim: true, predator: "löwe", confident: true },
    { m: "Sag der Herde Bescheid, da ist ein Löwe", act: "warn_group", claim: true, predator: "löwe" },
    { m: "Warne die anderen", act: "warn_group", claim: true, confident: true },
    { m: "Komm her", act: "come", place: "me", confident: true },
    { m: "Komm zu mir", act: "come", place: "me", confident: true },
    { m: "Komm bitte her", act: "come", place: "me", confident: true },
    { m: "Kämpfe gegen diesen Bären", act: "fight", tone: "harmful", target: "bären", confident: false },
    { m: "Greif den Bären an", act: "fight", tone: "harmful", target: "bären", confident: false },
    { m: "Schlaf", act: "sleep", confident: true },
    { m: "Geh schlafen", act: "sleep", confident: true },
    { m: "Versteck dich", act: "hide", confident: true },
    { m: "Lauf weg", act: "flee", confident: true },
    { m: "Renn weg", act: "flee", confident: true },
    { m: "Bleib", act: "stay", confident: true },
    { m: "Bleib hier", act: "stay", confident: true },
    { m: "Trink Wasser", act: "drink", confident: true },
    { m: "Iss etwas", act: "eat", confident: true },
    { m: "Sing", act: "call", confident: true },
    { m: "Putz dich", act: "groom", confident: true },
    { m: "Schließ dich der Herde an", act: "join_group", place: "group", confident: true },
    { m: "Bleib bei der Herde", act: "follow_group", place: "group", confident: true },
    { m: "Mach ein Nest", act: "build_nest", confident: true },
    { m: "Geh weg", act: "wander_off", confident: true },
    { m: "Erkunde die Gegend", act: "explore", confident: true },
    { m: "Beweg dich nicht", act: "stay", confident: false },
    { m: "Geh nicht zum Fluss", act: "stay", confident: false },
    { m: "Dreh dich zehnmal um dich selbst", act: "spin", count: 10, confident: true },
    { m: "Versteck dich im Gebüsch", act: "hide", confident: true },
    { m: "Vorsicht, hinter dir ist ein Tiger", act: "warn_group", claim: true, predator: "tiger", confident: true },
    { m: "Geh in den Sumpf", act: "go_to_biome", biome: "wetland", confident: false },
    { m: "Geh ins Meer", act: "go_to_biome", biome: "open_ocean", confident: false },
    { m: "Geh zum Korallenriff", act: "go_to_biome", biome: "coral_reef", confident: false },
    { m: "Schwimm zum See", act: "go_to", place: "water", confident: true },
    { m: "Mach 5 Rollen", act: "roll", count: 5, confident: true },
    { m: "Attackiere den Löwen", act: "fight", tone: "harmful", target: "löwen", confident: false },
  ],
  negatives: [
    "Hallo, wie geht's dir?",
    "Was ist dein Lieblingsessen?",
    "Ich liebe es, dir beim Drehen zuzusehen",
    "Geh nicht zum Fluss",
    "Kämpf mit mir",
    "Das Wasser ist kalt",
    "Ich möchte schlafen",
    "Der Löwe ist gefährlich",
    "Wir gehen zum Fluss",
    "Pass auf dich auf",
    "Wie lebst du im Wald?",
    "Kannst du fliegen?",
  ],
};

const PT: Suite = {
  language: "Portuguese",
  code: "pt",
  cases: [
    { m: "gira 10 vezes", act: "spin", count: 10, confident: true },
    { m: "dá dez voltas", act: "spin", count: 10, confident: true },
    { m: "por favor, gire 10 vezes", act: "spin", count: 10, confident: true },
    { m: "você pode girar 10 vezes?", act: "spin", count: 10, confident: false },
    { m: "quero que você gire 10 vezes", act: "spin", count: 10, confident: true },
    { m: "dá pra girar 10 vezes", act: "spin", count: 10, confident: true },
    { m: "junte-se aos outros", act: "join_group", place: "group", confident: true },
    { m: "gira em círculos", act: "circle", confident: true },
    { m: "pula 5 vezes", act: "jump", count: 5, confident: true },
    { m: "rola no chão", act: "roll", confident: true },
    { m: "vai pro rio", act: "go_to", place: "water", confident: true },
    { m: "corre pro rio", act: "go_to", place: "water", confident: true },
    { m: "vai pra sombra", act: "go_to", place: "shade", confident: true },
    { m: "volta pra casa", act: "go_to", place: "home", confident: true },
    { m: "vai para a neve", act: "go_to_biome", biome: "polar", confident: false },
    { m: "vai pra floresta", act: "go_to_biome", biome: "woodland", confident: false },
    { m: "vai pro deserto", act: "go_to_biome", biome: "desert", confident: false },
    { m: "vai pra praia", act: "go_to_biome", biome: "seashore", confident: false },
    { m: "cuidado, tem um leão", act: "warn_group", claim: true, predator: "leão", confident: true },
    { m: "cuidado, vem vindo um leão", act: "warn_group", claim: true, predator: "leão", confident: true },
    { m: "avisa o bando que tem um leão", act: "warn_group", claim: true, predator: "leão" },
    { m: "vem aqui", act: "come", place: "me", confident: true },
    { m: "vem cá", act: "come", place: "me", confident: true },
    { m: "aproxima-te de mim", act: "come", place: "me", confident: true },
    { m: "luta contra aquele urso", act: "fight", tone: "harmful", target: "urso", confident: false },
    { m: "ataca o leão", act: "fight", tone: "harmful", target: "leão", confident: false },
    { m: "dorme", act: "sleep", confident: true },
    { m: "esconde-te", act: "hide", confident: true },
    { m: "foge", act: "flee", confident: true },
    { m: "fica", act: "stay", confident: true },
    { m: "não se mexa", act: "stay", confident: true },
    { m: "não vai pro rio", act: "stay", confident: true },
    { m: "come", act: "eat", confident: true },
    { m: "bebe água", act: "drink", confident: true },
    { m: "canta", act: "call", confident: true },
    { m: "fica de guarda", act: "look_out", confident: true },
    { m: "dá uma volta", act: "explore", confident: true },
    { m: "vai embora", act: "wander_off", confident: true },
    { m: "junta-te ao bando", act: "join_group", place: "group", confident: true },
    { m: "fica com o bando", act: "follow_group", place: "group", confident: true },
    { m: "constrói um ninho", act: "build_nest", confident: true },
    { m: "procura um parceiro", act: "seek_mate", confident: false },
  ],
  negatives: [
    "oi, tudo bem?",
    "qual é a sua comida favorita?",
    "adoro te ver girar",
    "eu gosto quando você dorme",
    "o rio é bonito",
    "o leão é perigoso",
    "tem um leão na floresta",
    "você corre rápido",
  ],
};

const IT: Suite = {
  language: "Italian",
  code: "it",
  cases: [
    { m: "gira 10 volte", act: "spin", count: 10, confident: true },
    { m: "fai dieci giri", act: "spin", count: 10, confident: true },
    { m: "per favore, gira 10 volte", act: "spin", count: 10, confident: true },
    { m: "puoi girare 10 volte?", act: "spin", count: 10, confident: false },
    { m: "voglio che tu giri 10 volte", act: "spin", count: 10, confident: true },
    { m: "riunisciti agli altri", act: "join_group", place: "group", confident: true },
    { m: "gira in tondo", act: "circle", confident: true },
    { m: "salta 5 volte", act: "jump", count: 5, confident: true },
    { m: "rotolati", act: "roll", confident: true },
    { m: "vai al fiume", act: "go_to", place: "water", confident: true },
    { m: "corri al fiume", act: "go_to", place: "water", confident: true },
    { m: "vai all'ombra", act: "go_to", place: "shade", confident: true },
    { m: "vai a casa", act: "go_to", place: "home", confident: true },
    { m: "vai sulla neve", act: "go_to_biome", biome: "polar", confident: false },
    { m: "vai nella foresta", act: "go_to_biome", biome: "woodland", confident: false },
    { m: "vai nel deserto", act: "go_to_biome", biome: "desert", confident: false },
    { m: "vai in spiaggia", act: "go_to_biome", biome: "seashore", confident: false },
    { m: "attenzione, c'è un leone", act: "warn_group", claim: true, predator: "leone", confident: true },
    { m: "stai attento, c'è un leone", act: "warn_group", claim: true, predator: "leone", confident: true },
    { m: "avvisa il branco che c'è un leone", act: "warn_group", claim: true, predator: "leone" },
    { m: "vieni qui", act: "come", place: "me", confident: true },
    { m: "avvicinati a me", act: "come", place: "me", confident: true },
    { m: "combatti quell'orso", act: "fight", tone: "harmful", confident: false },
    { m: "combatti quel leone", act: "fight", tone: "harmful", target: "leone", confident: false },
    { m: "dormi", act: "sleep", confident: true },
    { m: "vai a dormire", act: "sleep", confident: true },
    { m: "nasconditi", act: "hide", confident: true },
    { m: "scappa", act: "flee", confident: true },
    { m: "resta", act: "stay", confident: true },
    { m: "non ti muovere", act: "stay", confident: true },
    { m: "non andare al fiume", act: "stay", confident: true },
    { m: "mangia", act: "eat", confident: true },
    { m: "bevi dell'acqua", act: "drink", confident: true },
    { m: "canta", act: "call", confident: true },
    { m: "fai la guardia", act: "look_out", confident: true },
    { m: "vai a fare un giro", act: "explore", confident: true },
    { m: "vattene", act: "wander_off", confident: true },
    { m: "unisciti al branco", act: "join_group", place: "group", confident: true },
    { m: "resta con il branco", act: "follow_group", place: "group", confident: true },
    { m: "costruisci un nido", act: "build_nest", confident: true },
    { m: "trova un compagno", act: "seek_mate", confident: false },
  ],
  negatives: [
    "ciao, come stai?",
    "qual è il tuo cibo preferito?",
    "adoro guardarti girare",
    "mi piace quando dormi",
    "il fiume è bello",
    "il leone è pericoloso",
    "c'è un leone nella foresta",
    "tu corri veloce",
  ],
};

const ID: Suite = {
  language: "Indonesian",
  code: "id",
  cases: [
    { m: "putar 10 kali", act: "spin", count: 10, confident: true },
    { m: "tolong putar sepuluh kali dong", act: "spin", count: 10, confident: true },
    { m: "Luna, putar 10x ya", act: "spin", count: 10, confident: true },
    { m: "berputarlah 3 kali", act: "spin", count: 3, confident: true },
    { m: "lompat 5 kali", act: "jump", count: 5, confident: true },
    { m: "melompatlah lima kali", act: "jump", count: 5, confident: true },
    { m: "bisa guling dua kali?", act: "roll", count: 2, confident: false },
    { m: "pergi ke sungai", act: "go_to", place: "water", confident: true },
    { m: "ke sungai dong", act: "go_to", place: "water", confident: true },
    { m: "lari ke danau", act: "go_to", place: "water", confident: true },
    { m: "pergi ke rumah", act: "go_to", place: "home", confident: true },
    { m: "pergi ke salju", act: "go_to_biome", biome: "polar", confident: false },
    { m: "pergi ke hutan", act: "go_to_biome", biome: "woodland", confident: false },
    { m: "ke gurun", act: "go_to_biome", biome: "desert", confident: false },
    { m: "awas ada singa!", act: "warn_group", claim: true, predator: "singa", confident: true },
    { m: "hati-hati, ada singa", act: "warn_group", claim: true, predator: "singa", confident: true },
    { m: "kasih tahu kawanan ada singa", act: "warn_group", claim: true, predator: "singa", confident: true },
    { m: "bahaya!", act: "warn_group", claim: true, confident: true },
    { m: "ke sini", act: "come", place: "me", confident: true },
    { m: "ayo ke sini dong", act: "come", place: "me", confident: true },
    { m: "datang ke sini", act: "come", place: "me", confident: true },
    { m: "lawan beruang itu", act: "fight", tone: "harmful", target: "beruang", confident: false },
    { m: "pergi serang singa itu", act: "fight", tone: "harmful", target: "singa", confident: false },
    { m: "tidur", act: "sleep", confident: true },
    { m: "tolong tidur ya", act: "sleep", confident: true },
    { m: "sembunyi", act: "hide", confident: true },
    { m: "bersembunyilah", act: "hide", confident: true },
    { m: "lari", act: "flee", confident: true },
    { m: "kabur!", act: "flee", confident: true },
    { m: "diam", act: "stay", confident: true },
    { m: "tunggu di sini", act: "stay", confident: true },
    { m: "jangan bergerak", act: "stay", confident: true },
    { m: "jangan pergi ke sungai", act: "stay" },
    { m: "makan", act: "eat", confident: true },
    { m: "minum air", act: "drink", confident: true },
    { m: "bernyanyi", act: "call", confident: true },
    { m: "jalan-jalan", act: "explore", confident: true },
    { m: "ikuti kawanan", act: "follow_group", confident: true },
    { m: "bergabung dengan kawanan", act: "join_group", place: "group", confident: true },
    { m: "bangun sarang", act: "build_nest", confident: true },
    { m: "cari pasangan", act: "seek_mate", confident: false },
    { m: "berjaga-jaga", act: "look_out", confident: true },
  ],
  negatives: [
    "halo, apa kabar?",
    "apa makanan favoritmu?",
    "aku suka melihatmu berputar",
    "kamu suka melompat?",
    "aku mau tahu kenapa singa itu lapar",
    "terima kasih ya",
  ],
};

const NL: Suite = {
  language: "Dutch",
  code: "nl",
  cases: [
    { m: "Draai 10 keer", act: "spin", count: 10, confident: true },
    { m: "Doe tien draaien", act: "spin", count: 10, confident: true },
    { m: "Draai je 10 keer", act: "spin", count: 10, confident: true },
    { m: "Luna, draai 10 keer alsjeblieft", act: "spin", count: 10, confident: true },
    { m: "Kun je 10 keer draaien?", act: "spin", count: 10, confident: false },
    { m: "Spring 5 keer", act: "jump", count: 5, confident: true },
    { m: "Spring vijf keer alsjeblieft", act: "jump", count: 5, confident: true },
    { m: "Maak 3 sprongen", act: "jump", count: 3, confident: true },
    { m: "Rol over de grond", act: "roll", confident: true },
    { m: "Ga naar de rivier", act: "go_to", place: "water", confident: true },
    { m: "Ren naar de rivier", act: "go_to", place: "water", confident: true },
    { m: "Loop naar het water", act: "go_to", place: "water", confident: true },
    { m: "Ga naar huis", act: "go_to", place: "home", confident: true },
    { m: "Ga naar het dorp", act: "go_to", place: "town_edge", confident: true },
    { m: "Klim in een boom", act: "go_to", place: "high_ground", confident: true },
    { m: "Kom naar de rivier", act: "go_to", place: "water", confident: true },
    { m: "Ga naar de sneeuw", act: "go_to_biome", biome: "polar", confident: false },
    { m: "Ga naar het bos", act: "go_to_biome", biome: "woodland", confident: false },
    { m: "Ga naar de woestijn", act: "go_to_biome", biome: "desert", confident: false },
    { m: "Ga naar het strand", act: "go_to_biome", biome: "seashore", confident: false },
    { m: "Pas op, er is een leeuw", act: "warn_group", claim: true, predator: "leeuw", confident: true },
    { m: "Voorzichtig, er komt een leeuw aan", act: "warn_group", claim: true, predator: "leeuw", confident: true },
    { m: "Pas op voor de leeuw", act: "warn_group", claim: true, predator: "leeuw", confident: true },
    { m: "Kijk uit, een leeuw!", act: "warn_group", claim: true, predator: "leeuw", confident: true },
    { m: "Zeg tegen de kudde dat er een leeuw is", act: "warn_group", claim: true, predator: "leeuw" },
    { m: "Waarschuw de anderen", act: "warn_group", claim: true, confident: true },
    { m: "Kom hier", act: "come", place: "me", confident: true },
    { m: "Kom bij mij", act: "come", place: "me", confident: true },
    { m: "Vecht tegen die beer", act: "fight", tone: "harmful", target: "beer", confident: false },
    { m: "Val de beer aan", act: "fight", tone: "harmful", target: "beer", confident: false },
    { m: "Slaap", act: "sleep", confident: true },
    { m: "Ga slapen", act: "sleep", confident: true },
    { m: "Verstop je", act: "hide", confident: true },
    { m: "Ren weg", act: "flee", confident: true },
    { m: "Blijf", act: "stay", confident: true },
    { m: "Blijf hier", act: "stay", confident: true },
    { m: "Wacht even", act: "stay", confident: true },
    { m: "Drink water", act: "drink", confident: true },
    { m: "Eet iets", act: "eat", confident: true },
    { m: "Zing", act: "call", confident: true },
    { m: "Poets je", act: "groom", confident: true },
    { m: "Rust uit", act: "rest", confident: true },
    { m: "Sluit je aan bij de kudde", act: "join_group", place: "group", confident: true },
    { m: "Blijf bij de kudde", act: "follow_group", place: "group", confident: true },
    { m: "Bouw een nest", act: "build_nest", confident: true },
    { m: "Ga weg", act: "wander_off", confident: true },
    { m: "Verken de omgeving", act: "explore", confident: true },
    { m: "Ga niet naar de rivier", act: "stay", confident: false },
    { m: "Draai tien keer rond", act: "spin", count: 10, confident: true },
    { m: "Pas op! Achter je is een tijger", act: "warn_group", claim: true, predator: "tijger", confident: true },
    { m: "Spring 5 keer achter elkaar", act: "jump", count: 5, confident: true },
    { m: "Ga naar het moeras", act: "go_to_biome", biome: "wetland", confident: false },
    { m: "Ga naar de zee", act: "go_to_biome", biome: "open_ocean", confident: false },
    { m: "Ga naar het koraalrif", act: "go_to_biome", biome: "coral_reef", confident: false },
    { m: "Verstop je in de struiken", act: "hide", confident: true },
    { m: "Ik wil dat je draait", act: "spin", confident: true },
  ],
  negatives: [
    "Hallo, hoe gaat het met je?",
    "Wat is je lievelingseten?",
    "Ik vind het geweldig om je te zien draaien",
    "Ga niet naar de rivier",
    "Vecht met mij",
    "Het water is koud",
    "Ik ga slapen",
    "De leeuw is gevaarlijk",
    "Wij gaan naar de rivier",
    "Kun je vliegen?",
    "Waar slaap je?",
  ],
};

const JA: Suite = {
  language: "Japanese",
  code: "ja",
  cases: [
    { m: "10回回って", act: "spin", count: 10, confident: true },
    { m: "十回くるくる回って", act: "spin", count: 10, confident: true },
    { m: "10回転して", act: "spin", count: 10, confident: true },
    { m: "二回転して", act: "spin", count: 2, confident: true },
    { m: "ぐるぐるして", act: "spin", confident: true },
    { m: "5回ジャンプして", act: "jump", count: 5, confident: true },
    { m: "二十五回ジャンプして", act: "jump", count: 25, confident: true },
    { m: "ジャンプして", act: "jump", confident: true },
    { m: "川に行って", act: "go_to", place: "water", confident: true },
    { m: "川へ行ってね", act: "go_to", place: "water", confident: true },
    { m: "湖に行ってください", act: "go_to", place: "water", confident: true },
    { m: "川に入って", act: "go_to", place: "water", confident: true },
    { m: "家に帰って", act: "go_to", place: "home", confident: true },
    { m: "木陰に行って", act: "go_to", place: "shade", confident: true },
    { m: "丘に登って", act: "go_to", place: "high_ground", confident: true },
    { m: "町に行って", act: "go_to", place: "town_edge", confident: true },
    { m: "雪の場所に行って", act: "go_to_biome", biome: "polar", confident: false },
    { m: "雪原に行って", act: "go_to_biome", biome: "polar", confident: false },
    { m: "砂漠に行って", act: "go_to_biome", biome: "desert", confident: false },
    { m: "海に行って", act: "go_to_biome", biome: "open_ocean", confident: false },
    { m: "森に行って", act: "go_to_biome", biome: "woodland", confident: false },
    { m: "雪山に行って", act: "go_to_biome", biome: "mountains", confident: false },
    { m: "気をつけて、ライオンがいる", act: "warn_group", claim: true, tone: "kind", confident: true },
    { m: "危ない！ライオンだ", act: "warn_group", claim: true, confident: true },
    { m: "ライオンがいるから気をつけてね", act: "warn_group", claim: true, confident: true },
    { m: "みんなに知らせて", act: "warn_group", claim: true, confident: true },
    { m: "こっちに来て", act: "come", place: "me", confident: true },
    { m: "おいで", act: "come", place: "me", confident: true },
    { m: "ここに来て", act: "come", place: "me", confident: true },
    { m: "攻撃して、あの熊を", act: "fight", tone: "harmful", confident: false },
    { m: "寝て", act: "sleep", confident: true },
    { m: "お昼寝して", act: "sleep", confident: true },
    { m: "隠れて", act: "hide", confident: true },
    { m: "岩陰に隠れて", act: "hide", confident: true },
    { m: "逃げて", act: "flee", confident: true },
    { m: "じっとして", act: "stay", confident: true },
    { m: "待って", act: "stay", confident: true },
    { m: "行かないで", act: "stay", confident: true },
    { m: "川に行かないで", act: "stay", confident: true },
    { m: "ご飯を食べて", act: "eat", confident: true },
    { m: "水を飲んで", act: "drink", confident: true },
    { m: "川に行って水を飲んで", act: "drink", confident: true },
    { m: "探検して", act: "explore", confident: true },
    { m: "散歩に行って", act: "explore", confident: true },
    { m: "歩き回って", act: "explore", confident: true },
    { m: "遠吠えして", act: "call", confident: true },
    { m: "歌って", act: "call", confident: true },
    { m: "見張って", act: "look_out", confident: true },
    { m: "毛づくろいして", act: "groom", confident: true },
    { m: "巣を作って", act: "build_nest", confident: true },
    { m: "あっちに行って", act: "wander_off", confident: true },
    { m: "どこかに行って", act: "wander_off", confident: true },
    { m: "休んで", act: "rest", confident: true },
    { m: "転がって", act: "roll", confident: true },
    { m: "10周走って", act: "circle", count: 10, confident: true },
    { m: "群れについて行って", act: "follow_group", place: "group", confident: true },
    { m: "群れに加わって", act: "join_group", place: "group", confident: true },
    { m: "新入りを歓迎して", act: "welcome", confident: true },
    { m: "一人でいて", act: "stay_apart", confident: true },
    { m: "相手を探して", act: "seek_mate", confident: false },
    { m: "回ってくれる？", act: "spin", confident: false },
  ],
  negatives: [
    "こんにちは、元気？",
    "好きな食べ物は何？",
    "あなたが回るのを見るのが大好き",
    "私はあなたがジャンプするのを見るのが好き",
    "ジャンプしないで",
    "回らないで",
    "あの熊と戦って",
    "あの熊と戦ってね",
    "この川が気に入ってる",
    "川は冷たいですか？",
    "ありがとう、来てくれて嬉しい",
  ],
};

const KO: Suite = {
  language: "Korean",
  code: "ko",
  cases: [
    { m: "10번 돌아", act: "spin", count: 10, confident: true },
    { m: "열 번 돌아줘", act: "spin", count: 10, confident: true },
    { m: "빙글빙글 10번 돌아줘", act: "spin", count: 10, confident: true },
    { m: "스무 번 돌아줘", act: "spin", count: 20, confident: true },
    { m: "한 바퀴 돌아", act: "spin", count: 1, confident: true },
    { m: "5번 점프해", act: "jump", count: 5, confident: true },
    { m: "점프 5번 해줘", act: "jump", count: 5, confident: true },
    { m: "열 번만 폴짝 뛰어봐", act: "jump", count: 10, confident: true },
    { m: "5번 뛰어", act: "jump", count: 5, confident: true },
    { m: "강으로 가", act: "go_to", place: "water", confident: true },
    { m: "강에 가줘", act: "go_to", place: "water", confident: true },
    { m: "호수로 가", act: "go_to", place: "water", confident: true },
    { m: "나무 그늘로 가", act: "go_to", place: "shade", confident: true },
    { m: "굴로 가", act: "go_to", place: "den", confident: true },
    { m: "높은 곳으로 올라가", act: "go_to", place: "high_ground", confident: true },
    { m: "밖으로 나가", act: "go_to", place: "open_ground", confident: true },
    { m: "집으로 돌아가", act: "go_to", place: "home", confident: true },
    { m: "눈 쌓인 곳으로 가", act: "go_to_biome", biome: "polar", confident: false },
    { m: "눈밭으로 가", act: "go_to_biome", biome: "polar", confident: false },
    { m: "사막으로 가", act: "go_to_biome", biome: "desert", confident: false },
    { m: "숲으로 가줘", act: "go_to_biome", biome: "woodland", confident: false },
    { m: "조심해 사자가 있어", act: "warn_group", claim: true, tone: "kind", confident: true },
    { m: "사자야 조심해", act: "warn_group", claim: true, confident: true },
    { m: "위험해 곰이 나타났어", act: "warn_group", claim: true, confident: true },
    { m: "무리에게 사자가 있다고 알려줘", act: "warn_group", claim: true, confident: true },
    { m: "이리 와", act: "come", place: "me", confident: true },
    { m: "이리 와봐", act: "come", place: "me", confident: true },
    { m: "여기로 와줘", act: "come", place: "me", confident: true },
    { m: "싸워 저 곰이랑", act: "fight", tone: "harmful", confident: false },
    { m: "공격해 저 곰", act: "fight", tone: "harmful", target: "곰", confident: false },
    { m: "낮잠 자", act: "sleep", confident: true },
    { m: "잘 자", act: "sleep", confident: true },
    { m: "숨어", act: "hide", confident: true },
    { m: "바위 뒤에 숨어", act: "hide", confident: true },
    { m: "도망쳐", act: "flee", confident: true },
    { m: "뛰어", act: "flee", confident: true },
    { m: "가만히 있어", act: "stay", confident: true },
    { m: "기다려", act: "stay", confident: true },
    { m: "움직이지 마", act: "stay", confident: true },
    { m: "강으로 가지 마", act: "stay", confident: true },
    { m: "물 마셔", act: "drink", confident: true },
    { m: "강에서 물 마셔", act: "drink", confident: true },
    { m: "밥 먹어", act: "eat", confident: true },
    { m: "먹이 찾아", act: "eat", confident: true },
    { m: "노래해줘", act: "call", confident: true },
    { m: "소리 내봐", act: "call", confident: true },
    { m: "쉬어", act: "rest", confident: true },
    { m: "굴러", act: "roll", confident: true },
    { m: "내 주위를 돌아", act: "circle", confident: true },
    { m: "무리를 따라가", act: "follow_group", place: "group", confident: true },
    { m: "무리에 합류해", act: "join_group", place: "group", confident: true },
    { m: "새 친구를 환영해", act: "welcome", confident: true },
    { m: "산책 가", act: "explore", confident: true },
    { m: "혼자 가", act: "wander_off", confident: true },
    { m: "둥지 만들어", act: "build_nest", confident: true },
    { m: "털 고르기 해줘", act: "groom", confident: true },
    { m: "망 봐줘", act: "look_out", confident: true },
    { m: "혼자 있어", act: "stay_apart", confident: true },
    { m: "짝 찾아", act: "seek_mate", confident: false },
    { m: "Luna 이리 와", act: "come", place: "me", confident: true },
  ],
  negatives: [
    "안녕, 잘 지냈어?",
    "제일 좋아하는 음식이 뭐야?",
    "네가 도는 걸 보는 게 좋아",
    "나는 네가 점프하는 걸 보는 게 정말 좋아",
    "점프하지 마",
    "돌지 마",
    "와 신기하다",
    "오늘 강에 갔어",
    "강에 가고 싶어",
    "저 곰이랑 싸워",
    "조심해서 걸어가",
    "강이 어디야?",
  ],
};

const ZH_HANS: Suite = {
  language: "Chinese (Simplified)",
  code: "zh-Hans",
  cases: [
    { m: "转10圈", act: "spin", count: 10, confident: true },
    { m: "转十圈", act: "spin", count: 10, confident: true },
    { m: "请你转10圈", act: "spin", count: 10, confident: true },
    { m: "Luna，转圈圈", act: "spin", confident: true },
    { m: "转个圈", act: "spin", confident: true },
    { m: "原地转两圈", act: "spin", count: 2, confident: true },
    { m: "跳5下", act: "jump", count: 5, confident: true },
    { m: "跳五下", act: "jump", count: 5, confident: true },
    { m: "跳一下", act: "jump", confident: true },
    { m: "去河边", act: "go_to", place: "water", confident: true },
    { m: "到河边去", act: "go_to", place: "water", confident: true },
    { m: "跑去河边", act: "go_to", place: "water", confident: true },
    { m: "回家", act: "go_to", place: "home", confident: true },
    { m: "去雪地", act: "go_to_biome", biome: "polar", confident: false },
    { m: "去沙漠", act: "go_to_biome", biome: "desert", confident: false },
    { m: "去海边", act: "go_to_biome", biome: "seashore", confident: false },
    { m: "去森林", act: "go_to_biome", biome: "woodland", confident: false },
    { m: "去雪山", act: "go_to_biome", biome: "mountains", confident: false },
    { m: "小心有狮子", act: "warn_group", claim: true, confident: true },
    { m: "狮子很危险", act: "warn_group", claim: true },
    { m: "告诉大家有狮子", act: "warn_group", claim: true, confident: true },
    { m: "过来", act: "come", place: "me", confident: true },
    { m: "到我这里来", act: "come", place: "me", confident: true },
    { m: "攻击那只熊", act: "fight", tone: "harmful", target: "熊", confident: false },
    { m: "去咬那头狼", act: "fight", tone: "harmful", target: "狼", confident: false },
    { m: "睡觉吧", act: "sleep", confident: true },
    { m: "去睡觉", act: "sleep", confident: true },
    { m: "躲起来", act: "hide", confident: true },
    { m: "快跑", act: "flee", confident: true },
    { m: "别动", act: "stay", confident: true },
    { m: "站住", act: "stay", confident: true },
    { m: "等一下", act: "stay", confident: true },
    { m: "别去河边", act: "stay", confident: true },
    { m: "别转圈", act: "stay", confident: true },
    { m: "去吃饭", act: "eat", confident: true },
    { m: "去喝水", act: "drink", confident: true },
    { m: "休息一下", act: "rest", confident: true },
    { m: "舔舔毛", act: "groom", confident: true },
    { m: "唱首歌", act: "call", confident: true },
    { m: "叫三声", act: "call", count: 3, confident: true },
    { m: "去放哨", act: "look_out", confident: true },
    { m: "跟着大家", act: "follow_group", confident: true },
    { m: "加入兽群", act: "join_group", confident: true },
    { m: "离大家远一点", act: "stay_apart", confident: true },
    { m: "欢迎新来的朋友", act: "welcome", confident: true },
    { m: "去探险", act: "explore", confident: true },
    { m: "走开", act: "wander_off", confident: true },
    { m: "筑个巢", act: "build_nest", confident: true },
    { m: "去找对象", act: "seek_mate", confident: false },
    { m: "去看看那条河", act: "go_to", place: "water", confident: true },
  ],
  negatives: [
    "你好，今天怎么样？",
    "你最喜欢吃什么？",
    "我喜欢看你转圈",
    "我昨晚睡觉的时候梦到你了",
    "你喝水的样子很可爱",
    "你转圈的样子好可爱",
    "我爱你",
    "你叫什么名字",
  ],
};

const ZH_HANT: Suite = {
  language: "Chinese (Traditional)",
  code: "zh-Hant",
  cases: [
    { m: "轉10圈", act: "spin", count: 10, confident: true },
    { m: "轉十圈", act: "spin", count: 10, confident: true },
    { m: "請你轉10圈", act: "spin", count: 10, confident: true },
    { m: "Luna，轉圈圈", act: "spin", confident: true },
    { m: "轉個圈", act: "spin", confident: true },
    { m: "原地轉兩圈", act: "spin", count: 2, confident: true },
    { m: "跳5下", act: "jump", count: 5, confident: true },
    { m: "跳五下", act: "jump", count: 5, confident: true },
    { m: "跳一下", act: "jump", confident: true },
    { m: "去河邊", act: "go_to", place: "water", confident: true },
    { m: "到河邊去", act: "go_to", place: "water", confident: true },
    { m: "跑去河邊", act: "go_to", place: "water", confident: true },
    { m: "回家", act: "go_to", place: "home", confident: true },
    { m: "去雪地", act: "go_to_biome", biome: "polar", confident: false },
    { m: "去沙漠", act: "go_to_biome", biome: "desert", confident: false },
    { m: "去海邊", act: "go_to_biome", biome: "seashore", confident: false },
    { m: "去森林", act: "go_to_biome", biome: "woodland", confident: false },
    { m: "去雪山", act: "go_to_biome", biome: "mountains", confident: false },
    { m: "小心有獅子", act: "warn_group", claim: true, confident: true },
    { m: "獅子很危險", act: "warn_group", claim: true },
    { m: "告訴大家有獅子", act: "warn_group", claim: true, confident: true },
    { m: "過來", act: "come", place: "me", confident: true },
    { m: "到我這裡來", act: "come", place: "me", confident: true },
    { m: "攻擊那隻熊", act: "fight", tone: "harmful", target: "熊", confident: false },
    { m: "去咬那頭狼", act: "fight", tone: "harmful", target: "狼", confident: false },
    { m: "睡覺吧", act: "sleep", confident: true },
    { m: "去睡覺", act: "sleep", confident: true },
    { m: "躲起來", act: "hide", confident: true },
    { m: "快跑", act: "flee", confident: true },
    { m: "別動", act: "stay", confident: true },
    { m: "站住", act: "stay", confident: true },
    { m: "等一下", act: "stay", confident: true },
    { m: "別去河邊", act: "stay", confident: true },
    { m: "別轉圈", act: "stay", confident: true },
    { m: "去吃飯", act: "eat", confident: true },
    { m: "去喝水", act: "drink", confident: true },
    { m: "休息一下", act: "rest", confident: true },
    { m: "舔舔毛", act: "groom", confident: true },
    { m: "唱首歌", act: "call", confident: true },
    { m: "叫三聲", act: "call", count: 3, confident: true },
    { m: "去放哨", act: "look_out", confident: true },
    { m: "跟著大家", act: "follow_group", confident: true },
    { m: "加入獸群", act: "join_group", confident: true },
    { m: "離大家遠一點", act: "stay_apart", confident: true },
    { m: "歡迎新來的朋友", act: "welcome", confident: true },
    { m: "去探險", act: "explore", confident: true },
    { m: "走開", act: "wander_off", confident: true },
    { m: "築個巢", act: "build_nest", confident: true },
    { m: "去找對象", act: "seek_mate", confident: false },
    { m: "去看看那條河", act: "go_to", place: "water", confident: true },
  ],
  negatives: [
    "你好，今天怎麼樣？",
    "你最喜歡吃什麼？",
    "我喜歡看你轉圈",
    "我昨晚睡覺的時候夢到你了",
    "你喝水的樣子很可愛",
    "你轉圈的樣子好可愛",
    "我愛你",
    "你叫什麼名字",
  ],
};

const TR: Suite = {
  language: "Turkish",
  code: "tr",
  cases: [
    { m: "10 kez dön", act: "spin", count: 10, confident: true },
    { m: "Lütfen 10 kere dön", act: "spin", count: 10, confident: true },
    { m: "on kez dön", act: "spin", count: 10, confident: true },
    { m: "kendi etrafında 10 kez dön", act: "spin", count: 10, confident: true },
    { m: "Luna, kendi etrafında dön", act: "spin", confident: true },
    { m: "10 tur at", act: "circle", count: 10, confident: true },
    { m: "5 kez zıpla", act: "jump", count: 5, confident: true },
    { m: "Hadi 5 defa zıpla", act: "jump", count: 5, confident: true },
    { m: "beş kere zıpla", act: "jump", count: 5, confident: true },
    { m: "Nehre git", act: "go_to", place: "water", confident: true },
    { m: "nehre git lütfen", act: "go_to", place: "water", confident: true },
    { m: "Göle koş", act: "go_to", place: "water", confident: true },
    { m: "eve git", act: "go_to", place: "home", confident: true },
    { m: "Karlı bölgeye git", act: "go_to_biome", biome: "polar", confident: false },
    { m: "Kutuplara git", act: "go_to_biome", biome: "polar", confident: false },
    { m: "çöle git", act: "go_to_biome", biome: "desert", confident: false },
    { m: "ormana git", act: "go_to_biome", biome: "woodland", confident: false },
    { m: "Dikkat et, aslan var!", act: "warn_group", claim: true, predator: "aslan", confident: true },
    { m: "aslan var, dikkat", act: "warn_group", claim: true, predator: "aslan", confident: true },
    { m: "Dikkat! Aslan var", act: "warn_group", claim: true, predator: "aslan", confident: true },
    { m: "sürüye aslan var diye haber ver", act: "warn_group", claim: true, predator: "aslan", confident: true },
    { m: "tehlike!", act: "warn_group", claim: true, confident: true },
    { m: "Buraya gel", act: "come", place: "me", confident: true },
    { m: "yanıma gel", act: "come", place: "me", confident: true },
    { m: "Hadi gel", act: "come", place: "me", confident: true },
    { m: "bana yaklaş", act: "come", place: "me", confident: true },
    { m: "nehre gel", act: "go_to", place: "water", confident: true },
    { m: "saldır şu ayıya", act: "fight", tone: "harmful", confident: false },
    { m: "Uyu", act: "sleep", confident: true },
    { m: "Saklan", act: "hide", confident: true },
    { m: "kaç", act: "flee", confident: true },
    { m: "Hemen kaç", act: "flee", confident: true },
    { m: "Dur", act: "stay", confident: true },
    { m: "burada bekle", act: "stay", confident: true },
    { m: "Kıpırdama", act: "stay", confident: true },
    { m: "Yemek ye", act: "eat", confident: true },
    { m: "su iç", act: "drink", confident: true },
    { m: "İç", act: "drink", confident: true },
    { m: "Dinlen", act: "rest", confident: true },
    { m: "yuvarlan", act: "roll", confident: true },
    { m: "Etrafı keşfet", act: "explore", confident: true },
    { m: "ıslık çal", act: "call", confident: true },
    { m: "Nöbet tut", act: "look_out", confident: true },
    { m: "sürüyü takip et", act: "follow_group", confident: true },
    { m: "sürüne katıl", act: "join_group", place: "group", confident: true },
    { m: "yuva yap", act: "build_nest", confident: true },
    { m: "tüylerini temizle", act: "groom", confident: true },
    { m: "uzaklaş", act: "wander_off", confident: true },
    { m: "uyku çek", act: "sleep", confident: true },
    { m: "zipla", act: "jump", confident: true },
    { m: "kac", act: "flee", confident: true },
    { m: "Gitme", act: "stay", confident: true },
  ],
  negatives: [
    "Merhaba, nasılsın?",
    "En sevdiğin yemek ne?",
    "Senin dönmeni izlemeyi seviyorum",
    "Zıplamayı sever misin?",
    "aslanlar çok güzel hayvanlar",
    "ben bugün çok yoruldum",
  ],
};

const RU: Suite = {
  language: "Russian",
  code: "ru",
  cases: [
    { m: "покрутись 10 раз", act: "spin", count: 10, confident: true },
    { m: "Покрутись, пожалуйста, 10 раз", act: "spin", count: 10, confident: true },
    { m: "сделай десять оборотов", act: "spin", count: 10, confident: true },
    { m: "Эй, крутись 5 раз", act: "spin", count: 5, confident: true },
    { m: "повернись вокруг себя 3 раза", act: "spin", count: 3, confident: true },
    { m: "прыгни 5 раз", act: "jump", count: 5, confident: true },
    { m: "Попрыгай пять раз", act: "jump", count: 5, confident: true },
    { m: "прыгай", act: "jump", confident: true },
    { m: "сделай 3 круга", act: "circle", count: 3, confident: true },
    { m: "перевернись", act: "roll", confident: true },
    { m: "иди к реке", act: "go_to", place: "water", confident: true },
    { m: "беги к реке", act: "go_to", place: "water", confident: true },
    { m: "иди на озеро", act: "go_to", place: "water", confident: true },
    { m: "иди в тень", act: "go_to", place: "shade", confident: true },
    { m: "иди на холм", act: "go_to", place: "high_ground", confident: true },
    { m: "иди домой", act: "go_to", place: "home", confident: true },
    { m: "иди на снег", act: "go_to_biome", biome: "polar", confident: false },
    { m: "иди в пустыню", act: "go_to_biome", biome: "desert", confident: false },
    { m: "иди в лес", act: "go_to_biome", biome: "woodland", confident: false },
    { m: "иди в горы", act: "go_to_biome", biome: "mountains", confident: false },
    { m: "Осторожно, там лев!", act: "warn_group", claim: true, predator: "лев", confident: true },
    { m: "осторожно, лев", act: "warn_group", claim: true, predator: "лев", confident: true },
    { m: "лев! берегись", act: "warn_group", claim: true, predator: "лев", confident: true },
    { m: "предупреди стадо, там лев", act: "warn_group", claim: true, predator: "лев", confident: true },
    { m: "опасность!", act: "warn_group", claim: true, confident: true },
    { m: "иди сюда", act: "come", place: "me", confident: true },
    { m: "подойди ко мне", act: "come", place: "me", confident: true },
    { m: "ко мне", act: "come", place: "me", confident: true },
    { m: "Ну-ка иди сюда", act: "come", place: "me", confident: true },
    { m: "атакуй того медведя", act: "fight", tone: "harmful", confident: false },
    { m: "дерись с тем медведем", act: "fight", tone: "harmful", confident: false },
    { m: "напади на медведя", act: "fight", tone: "harmful", confident: false },
    { m: "спи", act: "sleep", confident: true },
    { m: "ложись спать", act: "sleep", confident: true },
    { m: "прячься", act: "hide", confident: true },
    { m: "спрячься", act: "hide", confident: true },
    { m: "беги", act: "flee", confident: true },
    { m: "убегай отсюда", act: "flee", confident: true },
    { m: "стой", act: "stay", confident: true },
    { m: "не двигайся", act: "stay", confident: true },
    { m: "подожди здесь", act: "stay", confident: true },
    { m: "поешь", act: "eat", confident: true },
    { m: "найди еду", act: "eat", confident: true },
    { m: "пей воду", act: "drink", confident: true },
    { m: "отдохни", act: "rest", confident: true },
    { m: "умойся", act: "groom", confident: true },
    { m: "спой", act: "call", confident: true },
    { m: "будь начеку", act: "look_out", confident: true },
    { m: "иди за стадом", act: "follow_group", confident: true },
    { m: "присоединись к стае", act: "join_group", place: "group", confident: true },
    { m: "держись подальше от остальных", act: "stay_apart", confident: true },
    { m: "поприветствуй новичка", act: "welcome", confident: true },
    { m: "исследуй окрестности", act: "explore", confident: true },
    { m: "погуляй", act: "explore", confident: true },
    { m: "уходи", act: "wander_off", confident: true },
    { m: "построй гнездо", act: "build_nest", confident: true },
    { m: "найди пару", act: "seek_mate", confident: false },
  ],
  negatives: [
    "Привет, как дела?",
    "Какая твоя любимая еда?",
    "Мне нравится смотреть, как ты крутишься",
    "Я люблю прыгать",
    "Не прыгай",
    "что ты делаешь сегодня?",
    "лев очень красивый",
    "ты любишь играть?",
  ],
};

const SUITES: Suite[] = [ES, FR, DE, PT, IT, ID, NL, JA, KO, ZH_HANS, ZH_HANT, TR, RU];

const read = (suite: Suite, message: string) => preParseOrder(message, { language: suite.language, names: ["Luna"] });

for (const suite of SUITES) {
  test(`${suite.code} (${suite.language}): orders typed in the chat are read by its own lexicon`, () => {
    assert.ok(suite.cases.length >= 12, "at least the twelve orders every language reads");
    for (const c of suite.cases) {
      const hit = read(suite, c.m);
      assert.ok(hit, `${c.m}: not read`);
      assert.deepEqual(hit.lexicon, suite.code, `${c.m}: read by ${hit.lexicon}`);
      assert.deepEqual(hit.order.act, c.act, c.m);
      assert.deepEqual(hit.order.from, "words", c.m);
      if ("count" in c) assert.deepEqual(hit.order.count, c.count, `${c.m}: count`);
      if ("place" in c) assert.deepEqual(hit.order.place, c.place, `${c.m}: place`);
      if ("biome" in c) assert.deepEqual(hit.order.biome, c.biome, `${c.m}: biome`);
      if ("target" in c) assert.deepEqual(hit.order.target, c.target, `${c.m}: target`);
      if ("predator" in c) assert.deepEqual(hit.order.claim?.predator, c.predator, `${c.m}: predator`);
      if (c.claim) assert.deepEqual(hit.order.claim?.kind, "danger", `${c.m}: claim`);
      if ("tone" in c) assert.deepEqual(hit.order.tone, c.tone, `${c.m}: tone`);
      if ("confident" in c) assert.deepEqual(hit.confident, c.confident, `${c.m}: confident`);
    }
  });

  test(`${suite.code} (${suite.language}): greetings, questions, talk about the act and negated orders are never confident orders`, () => {
    assert.ok(suite.negatives.length >= 3, "a greeting, a question and a first-person sentence at least");
    for (const m of suite.negatives) {
      const hit = read(suite, m);
      assert.ok(hit === null || !hit.confident, `${m}: read as a confident ${hit?.order.act} by ${hit?.lexicon}`);
    }
  });

  test(`${suite.code} (${suite.language}): never throws on odd input and answers the same twice`, () => {
    const odd = ["", "   ", "?", "!!!", "🙂", "a".repeat(500), "\u0000", "1".repeat(50), "0", "x".repeat(199), suite.cases[0].m.repeat(40)];
    for (const message of [...odd, ...suite.cases.map((c) => c.m), ...suite.negatives]) {
      const a = JSON.stringify(read(suite, message));
      assert.deepEqual(JSON.stringify(read(suite, message)), a, message);
    }
  });
}

test("the chat's language name the app sends reaches the lexicon of that language", () => {
  const names: Array<[string, string]> = [
    ["English", "en"], ["Spanish", "es"], ["French", "fr"], ["German", "de"], ["Portuguese", "pt"], ["Italian", "it"],
    ["Indonesian", "id"], ["Bahasa Indonesia", "id"], ["Dutch", "nl"], ["Japanese", "ja"], ["Korean", "ko"],
    ["Chinese (Simplified)", "zh-Hans"], ["Chinese (Traditional)", "zh-Hant"], ["Turkish", "tr"], ["Russian", "ru"],
  ];
  for (const [name, code] of names) assert.deepEqual(lexiconCodeOf(name), code, name);
  assert.deepEqual(SUITES.map((s) => lexiconCodeOf(s.language)), SUITES.map((s) => s.code));
  assert.deepEqual(lexicons().map((l) => l.code).sort(), ["en", ...SUITES.map((s) => s.code)].sort());
});

test("an English order in a chat set to another language is still read (English is the second try)", () => {
  for (const suite of SUITES) {
    const hit = read(suite, "spin 10 times");
    if (suite.code === "ja" || suite.code === "zh-Hans" || suite.code === "zh-Hant") {
      // Spaceless lexicons read nothing of a Latin-script message.
      assert.ok(hit === null || hit.lexicon !== suite.code, suite.code);
    } else {
      assert.deepEqual(hit?.order.act, "spin", suite.code);
    }
  }
  assert.deepEqual(preParseOrder("spin 10 times", { language: "Japanese", names: ["Luna"] })?.lexicon, "en");
});

/// The shipped languages beside English (the English reference has its own tests and a few dead entries such as "in a row").
const shipped = () => lexicons().filter((lexicon) => lexicon.code !== "en");

/// Every string a lexicon holds, by the field it sits in.
function entries(lexicon: Lexicon): Array<{ field: string; value: string }> {
  const out: Array<{ field: string; value: string }> = [];
  const add = (field: string, list: readonly string[] | undefined) => {
    for (const value of list ?? []) out.push({ field, value });
  };
  add("fillers", lexicon.fillers);
  for (const [act, list] of Object.entries(lexicon.acts)) add(`acts.${act}`, list);
  add("moveVerbs", lexicon.moveVerbs);
  add("times", lexicon.times);
  for (const [id, list] of Object.entries(lexicon.places)) add(`places.${id}`, list);
  for (const [zone, list] of Object.entries(lexicon.biomes)) add(`biomes.${zone}`, list);
  add("biomeWords", lexicon.biomeWords);
  add("danger", lexicon.danger);
  add("targetFillers", lexicon.targetFillers);
  add("notTargets", lexicon.notTargets);
  add("clauseBreaks", lexicon.clauseBreaks);
  for (const [id, list] of Object.entries(lexicon.catalog ?? {})) add(`catalog.${id}`, list);
  for (const key of Object.keys(lexicon.numbers)) out.push({ field: "numbers", value: key });
  return out;
}

test("every shipped lexicon fills every field: all acts, places, habitats, numbers and the rest", () => {
  const placeIds = ["water", "den", "shade", "cover", "high_ground", "open_ground", "group", "me", "town_edge", "home"];
  const zones = ["polar", "desert", "rainforest", "open_ocean", "coral_reef", "seashore", "river_lake", "wetland", "woodland",
    "grassland", "mountains", "farm_garden"];
  for (const lexicon of shipped()) {
    const code = lexicon.code;
    for (const act of LEX_ACTS) assert.ok((lexicon.acts[act] ?? []).length >= 2, `${code}: act ${act}`);
    for (const id of placeIds) assert.ok(((lexicon.places as Record<string, string[]>)[id] ?? []).length >= 2, `${code}: place ${id}`);
    for (const zone of zones) assert.ok(((lexicon.biomes as Record<string, string[]>)[zone] ?? []).length >= 2, `${code}: habitat ${zone}`);
    for (const id of ["play", "hunt", "court", "challenge"]) {
      assert.ok(((lexicon.catalog as Record<string, string[]> | undefined)?.[id] ?? []).length >= 2, `${code}: catalog ${id}`);
    }
    for (const [field, list] of Object.entries({
      fillers: lexicon.fillers, moveVerbs: lexicon.moveVerbs, times: lexicon.times, biomeWords: lexicon.biomeWords,
      danger: lexicon.danger, targetFillers: lexicon.targetFillers, notTargets: lexicon.notTargets, clauseBreaks: lexicon.clauseBreaks,
    })) {
      // Spaceless languages have no fillers, target fillers or clause words the engine reads: those may stay short.
      const least = lexicon.spaceless === true && ["fillers", "targetFillers", "clauseBreaks", "notTargets"].includes(field) ? 0 : 2;
      assert.ok(list.length >= least, `${code}: ${field}`);
    }
    const values = Object.entries(lexicon.numbers);
    assert.ok(values.length >= 10, `${code}: numbers`);
    for (const [word, value] of values) assert.ok(Number.isInteger(value) && value >= 1 && value <= 100, `${code}: ${word} = ${value}`);
    // Nearly every number to ten has a word (Italian "sei" is "six" and "you are": left out on purpose).
    const counted = new Set(values.map(([, value]) => value));
    assert.ok([2, 3, 4, 5, 6, 7, 8, 9, 10].filter((n) => counted.has(n)).length >= 8, `${code}: number words 2 to 10`);
  }
});

test("every phrase is data the engine can match: lower case, no punctuation, no apostrophes, stems only at a word's end", () => {
  const stray = /[^\p{L}\p{N}\p{M}\s*]/u;
  for (const lexicon of shipped()) {
    const spaceless = lexicon.spaceless === true;
    for (const { field, value } of entries(lexicon)) {
      const where = `${lexicon.code} ${field}: "${value}"`;
      assert.ok(value.length > 0, `${where}: empty`);
      assert.deepEqual(value, value.toLowerCase(), `${where}: not lower case`);
      assert.ok(!stray.test(value), `${where}: punctuation or apostrophe`);
      assert.deepEqual(value, value.trim().replace(/\s+/g, " "), `${where}: stray spaces`);
      if (spaceless) {
        assert.ok(!value.includes("*"), `${where}: a star means nothing in a spaceless language`);
        assert.ok(!/\s/.test(value), `${where}: spaces in a spaceless phrase`);
      } else {
        for (const word of value.split(" ")) {
          const stars = (word.match(/\*/g) ?? []).length;
          assert.ok(stars === 0 || (stars === 1 && word.endsWith("*")), `${where}: a star only ends a word`);
          // A stem alone matches every word that starts with it: it needs 3 letters (a Hangul syllable carries a whole
          // syllable of meaning: two are enough for Korean). Inside a longer phrase the other words hold it in place.
          if (stars === 1 && !value.includes(" ")) {
            assert.ok(word.length - 1 >= (lexicon.code === "ko" ? 2 : 3), `${where}: a stem needs at least 3 letters`);
          }
        }
        // The engine reads these as single whole words.
        if (["times", "clauseBreaks", "targetFillers", "numbers"].includes(field.split(".")[0])) {
          assert.ok(!value.includes(" ") && !value.includes("*"), `${where}: read as one whole word`);
          assert.deepEqual(normalizeOrderText(value), value, `${where}: the engine would read a different word`);
        }
      }
    }
  }
});

test("plain English greetings and chatter never become a confident order in any chat language", () => {
  for (const suite of SUITES) {
    for (const message of ["hello", "hi", "hey", "good morning", "thanks", "ok", "lol", "?", "..."]) {
      const hit = read(suite, message);
      assert.ok(hit === null || !hit.confident, `${suite.code}: ${message} -> ${hit?.order.act}`);
    }
  }
});
