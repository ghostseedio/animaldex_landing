/**
 * Real plural forms for count words (3.4 Phase 2 P1). The 45 web bundles may write a count as an ICU plural:
 *
 *     "Upkeep: {credits, plural, one {# Credit} other {# Credits}} every 30 days"
 *     ru: "{credits, plural, one {# кредит} few {# кредита} many {# кредитов} other {# кредита}}"
 *
 * The category comes from Intl.PluralRules for the reader's language (zero / one / two / few / many / other, as that
 * language has them); an exact `=N {…}` wins over the category; `other` is the fallback. `#` is the number in the
 * reader's digits (Intl.NumberFormat). Plain `{name}` placeholders are filled as before, inside a branch too.
 * Strings without a plural are returned exactly as fillArkWords always did.
 */

type Values = Record<string, string | number>;

const rulesCache = new Map<string, Intl.PluralRules>();
const numberCache = new Map<string, Intl.NumberFormat>();

function rulesFor(locale: string): Intl.PluralRules {
    let rules = rulesCache.get(locale);
    if (!rules) {
        try {
            rules = new Intl.PluralRules(locale || "en");
        } catch {
            rules = new Intl.PluralRules("en");
        }
        rulesCache.set(locale, rules);
    }
    return rules;
}

function numberFor(locale: string): Intl.NumberFormat {
    let format = numberCache.get(locale);
    if (!format) {
        try {
            format = new Intl.NumberFormat(locale || "en");
        } catch {
            format = new Intl.NumberFormat("en");
        }
        numberCache.set(locale, format);
    }
    return format;
}

/** The number behind a value: numbers as they are; strings with any digits read loosely ("1,234" -> 1234). */
function countOf(value: string | number | undefined): number | null {
    if (typeof value === "number") return Number.isFinite(value) ? value : null;
    if (typeof value !== "string") return null;
    const direct = Number(value);
    if (value.trim() !== "" && Number.isFinite(direct)) return direct;
    const digits = value.replace(/[^\d.-]/g, "");
    if (!digits) return null;
    const loose = Number(digits);
    return Number.isFinite(loose) ? loose : null;
}

/** The index of the brace closing the one opened at `open`, or -1. */
function closing(text: string, open: number): number {
    let depth = 0;
    for (let i = open; i < text.length; i++) {
        if (text[i] === "{") depth++;
        else if (text[i] === "}") {
            depth--;
            if (depth === 0) return i;
        }
    }
    return -1;
}

/** The branches of a plural body: "one {# day} other {# days}" -> {one: "# day", other: "# days"}. */
function branches(body: string): Map<string, string> {
    const out = new Map<string, string>();
    let i = 0;
    while (i < body.length) {
        while (i < body.length && /\s/.test(body[i])) i++;
        const start = i;
        while (i < body.length && body[i] !== "{" && !/\s/.test(body[i])) i++;
        const key = body.slice(start, i);
        while (i < body.length && /\s/.test(body[i])) i++;
        if (!key || body[i] !== "{") break;
        const end = closing(body, i);
        if (end < 0) break;
        out.set(key, body.slice(i + 1, end));
        i = end + 1;
    }
    return out;
}

function pluralBranch(name: string, body: string, values: Values, locale: string): string | null {
    const n = countOf(values[name]);
    if (n === null) return null;
    const map = branches(body);
    const text = map.get(`=${n}`) ?? map.get(rulesFor(locale).select(n)) ?? map.get("other");
    if (text === undefined) return null;
    const shown = typeof values[name] === "number" ? numberFor(locale).format(n) : String(values[name]);
    return fillPluralWords(text.replace(/#/g, shown), values, locale);
}

/** fillArkWords (ark-words.ts) with real plurals, kept out of /ark's static bundle: ICU `{x, plural, …}` blocks resolved for `locale`, then `{name}` placeholders. */
export function fillPluralWords(template: string, values: Values, locale = "en"): string {
    if (!template.includes(", plural,") && !template.includes(",plural,")) {
        return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
    }
    let out = "";
    let i = 0;
    while (i < template.length) {
        const open = template.indexOf("{", i);
        if (open < 0) {
            out += template.slice(i);
            break;
        }
        out += template.slice(i, open);
        const end = closing(template, open);
        if (end < 0) {
            out += template.slice(open);
            break;
        }
        const inner = template.slice(open + 1, end);
        const plural = /^\s*(\w+)\s*,\s*plural\s*,([\s\S]*)$/.exec(inner);
        if (plural) {
            const picked = pluralBranch(plural[1], plural[2], values, locale);
            out += picked ?? template.slice(open, end + 1);
        } else if (/^\w+$/.test(inner)) {
            out += inner in values ? String(values[inner]) : template.slice(open, end + 1);
        } else {
            out += template.slice(open, end + 1);
        }
        i = end + 1;
    }
    return out;
}

/** True when a bundle string uses an ICU plural (for tests and checks). */
export function hasPlural(template: string): boolean {
    return /\{\s*\w+\s*,\s*plural\s*,/.test(template);
}
