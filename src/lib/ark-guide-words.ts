/**
 * GUIDE-MERGE: the one button's words ("Guide {name}") and guide mode's, in the reader's language (`ark.guide` in the 45 locale
 * bundles), English key by key where a bundle lacks one. The danger colour is the steering prompt's own (`hud.ts` PROMPT_COLOUR.danger,
 * the relation lines' predator): one colour for danger on the Ark.
 */

export type ArkGuideWords = {
    button: string;
    short: string;
    practice: string;
    danger: string;
    stop: string;
    order: string;
    back: string;
    talk: string;
    othersOnly: string;
    guiding: string;
};

export const ARK_GUIDE_ENGLISH: ArkGuideWords = {
    button: "Guide {name}",
    short: "Guide",
    practice: "Practice · doesn't count",
    danger: "Danger near: guide it to safety",
    stop: "Stop guiding",
    order: "Doing your order",
    back: "Back to you",
    talk: "Talk or give an order",
    othersOnly: "Practice only: it isn't yours",
    guiding: "Guiding {name}"
};

export const ARK_GUIDE_DANGER = "#ff7a45";

/** The reader's words: each key the bundle has (a non-empty string; `button` and `guiding` must keep `{name}`), English otherwise. */
export function arkGuideWords(local: Partial<ArkGuideWords> | null | undefined): ArkGuideWords {
    const out: ArkGuideWords = {...ARK_GUIDE_ENGLISH};
    if (!local) return out;
    for (const key of Object.keys(ARK_GUIDE_ENGLISH) as (keyof ArkGuideWords)[]) {
        const value = local[key];
        if (typeof value !== "string" || !value.trim()) continue;
        if ((key === "button" || key === "guiding") && !value.includes("{name}")) continue;
        out[key] = value;
    }
    return out;
}

/** "Guide Luna" in the reader's words. */
export function arkGuideLabel(words: Partial<ArkGuideWords> | null | undefined, name: string): string {
    return arkGuideWords(words).button.replace("{name}", () => name);
}

/**
 * "Guide {name}" in each of the 45 languages, for the chat's peril card (the chat does not carry the Ark's bundles): the same words as
 * `ark.guide.button`. A locale is matched whole, then by its language ("pt-BR" -> "pt"); English otherwise.
 */
const ARK_GUIDE_BUTTON: Readonly<Record<string, string>> = {
    "ar": "وجّه {name}",
    "bn": "{name}-কে পথ দেখাও",
    "ca": "Guia {name}",
    "cs": "Vést: {name}",
    "da": "Guid {name}",
    "de": "{name} führen",
    "el": "Οδήγησε: {name}",
    "en": "Guide {name}",
    "es": "Guiar a {name}",
    "fa": "هدایت {name}",
    "fi": "Ohjaa: {name}",
    "fil": "Gabayan si {name}",
    "fr": "Guider {name}",
    "gu": "{name}ને માર્ગ બતાવો",
    "he": "להדריך את {name}",
    "hi": "{name} को राह दिखाएँ",
    "hr": "Vodi: {name}",
    "hu": "Vezetés: {name}",
    "id": "Pandu {name}",
    "it": "Guida {name}",
    "ja": "{name}を導く",
    "kn": "{name}ಗೆ ದಾರಿ ತೋರಿಸಿ",
    "ko": "{name} 안내하기",
    "ml": "{name}-നെ വഴി കാട്ടുക",
    "mr": "{name}ला मार्ग दाखवा",
    "ms": "Bimbing {name}",
    "nb": "Led {name}",
    "nl": "{name} leiden",
    "pa": "{name} ਨੂੰ ਰਾਹ ਦਿਖਾਓ",
    "pl": "Prowadź: {name}",
    "pt": "Guiar {name}",
    "ro": "Ghidează: {name}",
    "ru": "Вести: {name}",
    "sk": "Viesť: {name}",
    "sv": "Led {name}",
    "sw": "Mwongoze {name}",
    "ta": "{name}-ஐ வழிநடத்து",
    "te": "{name}కి దారి చూపు",
    "th": "นำทาง {name}",
    "tr": "Yönlendir: {name}",
    "uk": "Вести: {name}",
    "ur": "{name} کی رہنمائی کریں",
    "vi": "Dẫn {name}",
    "zh-Hans": "引导{name}",
    "zh-Hant": "引導{name}"
};

/** "Guide Luna" in the reader's language, for a surface without the Ark's bundles (the chat's peril card). */
export function arkGuideButtonFor(locale: string | null | undefined, name: string): string {
    const tag = (locale || "en").replace("_", "-");
    const template = ARK_GUIDE_BUTTON[tag] ?? ARK_GUIDE_BUTTON[tag.split("-")[0]] ?? (tag.toLowerCase().startsWith("zh") ? ARK_GUIDE_BUTTON[/hant|tw|hk|mo/i.test(tag) ? "zh-Hant" : "zh-Hans"] : null) ?? ARK_GUIDE_ENGLISH.button;
    return template.replace("{name}", () => name);
}
