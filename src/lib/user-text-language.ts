/**
 * The language a person wrote in, when it is clear (owner 12-09: a post written in another language than the
 * app's gets a small Translate button). Decided in the browser, no network, no paid service: Chrome's built-in
 * `LanguageDetector` when the browser has it ready, otherwise a light heuristic (the script, then common short
 * words for Latin-script languages). Short or unsure text gets no button. Same rules as the apps: iOS
 * `UserTextLanguage` (NLLanguageRecognizer) and Android (TextClassifier), 16+ characters and 60%+ sure.
 */

export const USER_TEXT_MINIMUM_LENGTH = 16;
export const USER_TEXT_MINIMUM_CONFIDENCE = 0.6;

export type LanguageGuess = {code: string; confidence: number};

/** Codes compared by language: "pt-BR" is "pt"; Chinese keeps its script; old and alternate codes folded. */
export function languageBase(code: string): string {
    const lower = code.trim().toLowerCase().replace(/_/g, "-");
    if (lower.startsWith("zh")) {
        if (/hant|-tw$|-hk$|-mo$/.test(lower)) return "zh-hant";
        if (/hans|-cn$|-sg$/.test(lower)) return "zh-hans";
        return "zh";
    }
    const primary = lower.split("-")[0] ?? "";
    switch (primary) {
        case "fil": return "tl";
        case "no":
        case "nn": return "nb";
        case "iw": return "he";
        case "in": return "id";
        case "ji": return "yi";
        default: return primary;
    }
}

export function isSameLanguage(detected: string, app: string): boolean {
    const a = languageBase(detected);
    const b = languageBase(app);
    if (a === b) return true;
    // Plain "zh" without the script matches either Chinese.
    return (a === "zh" && b.startsWith("zh")) || (b === "zh" && a.startsWith("zh"));
}

/** Scripts that belong to one language. */
const SINGLE_LANGUAGE_SCRIPTS: [RegExp, string][] = [
    [/\p{Script=Hangul}/u, "ko"],
    [/\p{Script=Thai}/u, "th"],
    [/\p{Script=Greek}/u, "el"],
    [/\p{Script=Hebrew}/u, "he"],
    [/\p{Script=Georgian}/u, "ka"],
    [/\p{Script=Armenian}/u, "hy"],
    [/\p{Script=Khmer}/u, "km"],
    [/\p{Script=Lao}/u, "lo"],
    [/\p{Script=Myanmar}/u, "my"],
    [/\p{Script=Sinhala}/u, "si"],
    [/\p{Script=Bengali}/u, "bn"],
    [/\p{Script=Tamil}/u, "ta"],
    [/\p{Script=Telugu}/u, "te"],
    [/\p{Script=Gujarati}/u, "gu"],
    [/\p{Script=Kannada}/u, "kn"],
    [/\p{Script=Malayalam}/u, "ml"],
    [/\p{Script=Gurmukhi}/u, "pa"],
    [/\p{Script=Ethiopic}/u, "am"]
];

/**
 * Scripts shared by several languages, named by their most common one. The web app reads in Latin-script languages
 * only (en, id), so text in these scripts is surely foreign there; `source_locale: "auto"` lets the server work out
 * the exact language.
 */
const SHARED_SCRIPTS: [RegExp, string][] = [
    [/\p{Script=Cyrillic}/u, "ru"],
    [/\p{Script=Arabic}/u, "ar"],
    [/\p{Script=Devanagari}/u, "hi"],
    [/\p{Script=Han}/u, "zh"]
];

/**
 * Short words common in one Latin-script language and rare in the others. Shared words (Spanish and Portuguese
 * "que", "de") are left out so a hit points one way.
 */
const LATIN_WORDS: Record<string, string[]> = {
    en: ["the", "and", "is", "are", "was", "were", "of", "to", "with", "that", "this", "it", "for", "you", "my", "i", "have", "not", "but", "they", "what", "when", "every", "time", "one", "at", "be", "from", "just", "so", "all", "into", "about", "how", "learn"],
    es: ["el", "los", "las", "y", "una", "un", "lo", "es", "está", "por", "para", "pero", "como", "cuando", "cada", "vez", "todo", "sino", "otra", "muy", "también", "hago", "tenga", "venga", "estudio", "yo", "mi", "más", "hay", "porque"],
    pt: ["o", "os", "as", "um", "uma", "não", "é", "está", "com", "para", "mas", "como", "quando", "cada", "vez", "tudo", "outra", "muito", "também", "eu", "meu", "minha", "você", "isso", "porque", "são", "foi"],
    fr: ["le", "la", "les", "et", "est", "un", "une", "des", "du", "pour", "pas", "avec", "mais", "quand", "chaque", "fois", "tout", "je", "mon", "ma", "vous", "nous", "très", "aussi", "ce", "cette", "c'est", "j'ai"],
    de: ["der", "die", "das", "und", "ist", "nicht", "ein", "eine", "mit", "für", "aber", "wenn", "jedes", "mal", "alles", "ich", "mein", "sie", "wir", "auch", "sehr", "zu", "auf", "dem", "den"],
    it: ["il", "lo", "gli", "e", "è", "un", "una", "di", "per", "non", "con", "ma", "quando", "ogni", "volta", "tutto", "io", "mio", "sono", "anche", "molto", "che", "della", "nel"],
    nl: ["de", "het", "een", "en", "is", "niet", "met", "voor", "maar", "als", "elke", "keer", "alles", "ik", "mijn", "wij", "ook", "heel", "van", "dat", "op", "zijn"],
    id: ["yang", "dan", "di", "ini", "itu", "dengan", "untuk", "tidak", "ada", "saya", "aku", "kami", "kita", "dari", "ke", "akan", "sudah", "juga", "setiap", "kali", "semua", "bisa", "karena", "sangat", "belajar"],
    tl: ["ang", "ng", "mga", "sa", "na", "at", "ay", "hindi", "ako", "ko", "ito", "siya", "kami", "tayo", "para", "kung", "lahat", "bawat", "talaga"],
    tr: ["ve", "bir", "bu", "için", "ile", "değil", "çok", "ben", "her", "zaman", "ama", "gibi", "daha", "olarak", "var", "yok"],
    pl: ["i", "w", "się", "nie", "na", "jest", "że", "to", "z", "do", "jak", "ale", "każdy", "raz", "wszystko", "bardzo", "mój"],
    sv: ["och", "att", "är", "en", "ett", "inte", "med", "för", "men", "när", "varje", "gång", "allt", "jag", "min", "vi", "också", "mycket"],
    vi: ["và", "của", "là", "không", "có", "được", "tôi", "một", "những", "các", "cho", "với", "khi", "mỗi", "lần", "tất", "cả", "rất"]
};

const LATIN_INDEX: Map<string, string[]> = (() => {
    const index = new Map<string, string[]>();
    for (const [code, list] of Object.entries(LATIN_WORDS)) {
        for (const word of list) index.set(word, [...(index.get(word) ?? []), code]);
    }
    return index;
})();

/** The light guess: the script first, then short words for Latin-script text. Null when it cannot tell. */
export function heuristicLanguage(text: string): LanguageGuess | null {
    const letters = Array.from(text).filter((ch) => /\p{L}/u.test(ch));
    if (!letters.length) return null;
    const kana = letters.filter((ch) => /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(ch)).length;
    if (kana > 0) {
        const han = letters.filter((ch) => /\p{Script=Han}/u.test(ch)).length;
        return {code: "ja", confidence: (kana + han) / letters.length};
    }
    for (const [pattern, code] of [...SINGLE_LANGUAGE_SCRIPTS, ...SHARED_SCRIPTS]) {
        const count = letters.filter((ch) => pattern.test(ch)).length;
        if (count / letters.length >= 0.5) return {code, confidence: count / letters.length};
    }
    const latin = letters.filter((ch) => /\p{Script=Latin}/u.test(ch)).length;
    if (latin / letters.length < 0.5) return null;
    const words = text.toLowerCase().split(/[^\p{L}']+/u).filter(Boolean);
    const scores = new Map<string, number>();
    for (const word of words) {
        const owners = LATIN_INDEX.get(word);
        if (!owners) continue;
        for (const code of owners) scores.set(code, (scores.get(code) ?? 0) + 1 / owners.length);
    }
    const total = Array.from(scores.values()).reduce((sum, value) => sum + value, 0);
    const ranked = Array.from(scores.entries()).sort((a, b) => b[1] - a[1]);
    const best = ranked[0];
    // Too few telling words to call it.
    if (!best || best[1] < 3 || best[1] / Math.max(words.length, 1) < 0.15) return null;
    return {code: best[0], confidence: best[1] / total};
}

type BrowserLanguageDetector = {detect(text: string): Promise<{detectedLanguage: string; confidence: number}[]>};
type BrowserLanguageDetectorFactory = {
    availability?: () => Promise<string>;
    create: () => Promise<BrowserLanguageDetector>;
};

let browserDetector: Promise<BrowserLanguageDetector | null> | null = null;

/** Chrome's on-device detector, only when already downloaded (never starts a download). */
function readyBrowserDetector(): Promise<BrowserLanguageDetector | null> {
    if (browserDetector) return browserDetector;
    const factory = (globalThis as {LanguageDetector?: BrowserLanguageDetectorFactory}).LanguageDetector;
    browserDetector = (async () => {
        if (!factory?.create) return null;
        try {
            const availability = factory.availability ? await factory.availability() : "unavailable";
            return availability === "available" ? await factory.create() : null;
        } catch {
            return null;
        }
    })();
    return browserDetector;
}

const memo = new Map<string, string | null>();
const MEMO_LIMIT = 2_000;

/** What detection already decided for this text (undefined: not yet asked). */
export function knownUserTextLanguage(text: string): string | null | undefined {
    return memo.get(text.trim());
}

/** A lowercased code ("es", "zh-hans"); null when short or unsure. */
export async function detectUserTextLanguage(
    text: string,
    detector: () => Promise<BrowserLanguageDetector | null> = readyBrowserDetector
): Promise<string | null> {
    const trimmed = text.trim();
    if (Array.from(trimmed).length < USER_TEXT_MINIMUM_LENGTH) return null;
    const known = memo.get(trimmed);
    if (known !== undefined) return known;
    if (memo.size > MEMO_LIMIT) memo.clear();
    let guess: LanguageGuess | null = null;
    const browser = await detector().catch(() => null);
    if (browser) {
        try {
            const top = (await browser.detect(trimmed))[0];
            if (top && top.detectedLanguage !== "und") guess = {code: top.detectedLanguage, confidence: top.confidence};
        } catch {
            guess = null;
        }
    }
    guess ??= heuristicLanguage(trimmed);
    const code = guess && guess.confidence >= USER_TEXT_MINIMUM_CONFIDENCE ? guess.code.trim().toLowerCase() || null : null;
    memo.set(trimmed, code);
    return code;
}

/** The written language when it is not the app's; null when it is the same or unsure. */
export function foreignLanguage(detected: string | null | undefined, appLocale: string): string | null {
    if (!detected) return null;
    return isSameLanguage(detected, appLocale) ? null : detected;
}

export function clearUserTextLanguageMemoForTests() {
    memo.clear();
    browserDetector = null;
}
