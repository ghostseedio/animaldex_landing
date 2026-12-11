/**
 * The landing page's photo wall: which public captures are good enough, how a place is said without giving one away,
 * and how the day's pick is made (landing photos lane, owner 2026-12-11).
 *
 * Pure rules, no network (`data/home-photo-wall.ts` reads the rows and applies them):
 * - only the top grades (8 to 10), clear photos of a wild animal, a real username to credit, a place the person let
 *   everyone see (`location_lat` is null in the public feed when they did not, or when the spot is a home);
 * - no people, no known under-19s, no second photo by the same person or of the same species on one wall;
 * - the pick rotates by the UTC day (a seeded shuffle, weighted to the higher grades), so a page rendered anywhere on
 *   the same day shows the same wall, and tomorrow's is different.
 */

export const HOME_WALL_MIN_GRADE = 8;
/** Tiles on the wall: 2 x 4 on a phone, 4 x 3 on a tablet, 6 x 2 on a desktop. */
export const HOME_WALL_SIZE = 12;
/** Someone born this many years ago or fewer may be under 18 (their birthday is not stored): never shown. */
export const HOME_WALL_ADULT_YEARS = 19;

/** One row of the public feed, only the columns the wall reads. */
export type HomeWallRow = {
    capture_id: string;
    user_id: string;
    animal_name: string | null;
    scientific_name: string | null;
    normalized_identity_key: string | null;
    identity_kind: string | null;
    profile_username: string | null;
    capture_grade: number | null;
    zoo_or_wild: string | null;
    human_context: string | null;
    location_display_label: string | null;
    location_lat: number | null;
    confidence: number | null;
    image_bucket: string | null;
    image_path: string | null;
    image_mime_type: string | null;
    image_media_kind: string | null;
    image_quality: string | null;
    authenticity: string | null;
    validity: string | null;
    /** The identity model's "can't tell this is an original photo" (`photo_originality_unknown`), as text: "true" | "false" | null. */
    originality?: string | null;
    /** The identity model's authenticity signals (`authenticity_signals`), e.g. ["screen_capture_likely"]. */
    authenticity_signals?: string[] | null;
    /** What the person and the model wrote about the photo: read only for words that give a screen or a print away. */
    capture_title?: string | null;
    capture_notes?: string | null;
    identity_explanation?: string | null;
};

const PEOPLE = /(^|[-_ ])(human|homo[-_ ]sapiens|person|people)($|[-_ ])/i;

/** A photo of a person is a normal capture in the app, but the wall is the animals. */
export function isPersonRow(row: Pick<HomeWallRow, "normalized_identity_key" | "animal_name" | "scientific_name">): boolean {
    return [row.normalized_identity_key, row.animal_name, row.scientific_name].some((value) => Boolean(value) && PEOPLE.test(value as string));
}

/** Born in `birthYear`: could be under 18 this year (the stored year has no month), so the wall never shows them. */
export function isPossibleMinor(birthYear: number | null | undefined, nowYear: number): boolean {
    if (typeof birthYear !== "number" || !Number.isFinite(birthYear)) return false;
    return nowYear - birthYear < HOME_WALL_ADULT_YEARS;
}

/** Any of these from the identity model is a reason to keep a photo off the landing page, whatever its grade. */
const NON_LIVE_SIGNALS = new Set(["poster_or_print_likely", "screen_capture_likely", "artwork_or_mural_likely", "non_live_subject_likely"]);
/** Words that give away a photo of a screen, a print or another photo. ("display" is left out: a courtship display.) */
const REPHOTOGRAPHED_WORDS = /\b(screens?|monitors?|moir[eé]|television|tv|screenshots?|printed|posters?|laptop|computer|photo of a photo|re-?photograph\w*)\b/i;

/**
 * A photo of a screen, a print or another photo (owner 2026-12-11: a Barn Swallow photographed off a monitor, moiré and
 * all, was on the landing page). The landing page shows only photos the identity model called authentic AND original:
 * the model passed that swallow as `likely_authentic` but said it could not tell the photo was an original
 * (`photo_originality_unknown`), so that flag keeps a photo off too. Then the model's signals, then the words.
 */
export function looksRephotographed(row: HomeWallRow): boolean {
    if (row.authenticity !== "likely_authentic") return true;
    if (row.validity !== "valid_live_capture") return true;
    if (String(row.originality ?? "").trim().toLowerCase() !== "false") return true;
    if ((row.authenticity_signals ?? []).some((signal) => NON_LIVE_SIGNALS.has(signal))) return true;
    return [row.capture_title, row.capture_notes, row.identity_explanation].some((value) => Boolean(value) && REPHOTOGRAPHED_WORDS.test(value as string));
}

/** A photo that may stand on the wall (before the person-level rules: one per person and per species). */
export function isWallRow(row: HomeWallRow): boolean {
    if ((row.capture_grade ?? 0) < HOME_WALL_MIN_GRADE) return false;
    if (!row.capture_id || !row.user_id || !row.image_bucket || !row.image_path) return false;
    if ((row.image_media_kind ?? "photo") !== "photo") return false;
    if ((row.zoo_or_wild ?? "").trim().toLowerCase() !== "wild") return false;
    if (row.image_quality !== "clear") return false;
    if (looksRephotographed(row)) return false;
    if ((row.confidence ?? 1) < 0.8) return false;
    if (!row.profile_username?.trim()) return false;
    if (row.location_lat == null) return false;
    if (isPersonRow(row)) return false;
    return true;
}

/* ---- Places: region and country only, never the spot ---------------------------------------------------------- */

const LOCAL_COUNTRY: Record<string, string> = {
    "brasil": "Brazil", "việt nam": "Vietnam", "deutschland": "Germany", "españa": "Spain", "polska": "Poland", "nederland": "Netherlands",
    "belgië": "Belgium", "belgique": "Belgium", "magyarország": "Hungary", "italia": "Italy", "itália": "Italy", "la réunion": "Réunion",
    "algérie": "Algeria", "perú": "Peru", "méxico": "Mexico", "mexiko": "Mexico", "österreich": "Austria", "schweiz": "Switzerland",
    "suisse": "Switzerland", "česko": "Czechia", "ελλάδα": "Greece", "türkiye": "Türkiye", "românia": "Romania", "eesti": "Estonia",
    "lietuva": "Lithuania", "danmark": "Denmark", "sverige": "Sweden", "suomi": "Finland", "norge": "Norway", "ísland": "Iceland",
    "hrvatska": "Croatia", "българия": "Bulgaria", "slovensko": "Slovakia", "éire": "Ireland", "ประเทศไทย": "Thailand", "日本": "Japan",
    "대한민국": "South Korea", "中国": "China", "cejlon": "Sri Lanka", "velká británie": "United Kingdom", "usa": "United States",
    "u.s.a.": "United States", "reino unido": "United Kingdom", "royaume-uni": "United Kingdom", "frankrijk": "France", "indonesia": "Indonesia"
};

const STATE_CODES: Record<string, Record<string, string>> = {
    "United States": {AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming", DC: "Washington, D.C."},
    "Canada": {AB: "Alberta", BC: "British Columbia", MB: "Manitoba", NB: "New Brunswick", NL: "Newfoundland and Labrador", NS: "Nova Scotia", NT: "Northwest Territories", NU: "Nunavut", ON: "Ontario", PE: "Prince Edward Island", QC: "Quebec", SK: "Saskatchewan", YT: "Yukon"},
    "Australia": {NSW: "New South Wales", VIC: "Victoria", QLD: "Queensland", WA: "Western Australia", SA: "South Australia", TAS: "Tasmania", NT: "Northern Territory", ACT: "Australian Capital Territory"}
};

const REGION_ENGLISH: Record<string, string> = {
    "Jawa Barat": "West Java", "Jawa Timur": "East Java", "Jawa Tengah": "Central Java", "Daerah Istimewa Yogyakarta": "Yogyakarta",
    "Daerah Khusus Ibukota Jakarta": "Jakarta", "Sumatera Utara": "North Sumatra", "Nusa Tenggara Timur": "East Nusa Tenggara",
    "Nusa Tenggara Barat": "West Nusa Tenggara", "Bayern": "Bavaria", "Niedersachsen": "Lower Saxony", "Zuid-Holland": "South Holland",
    "Noord-Brabant": "North Brabant", "Vlaanderen": "Flanders", "Lombardia": "Lombardy", "Toscana": "Tuscany", "Piemonte": "Piedmont",
    "Sicilia": "Sicily", "Quintana Roo": "Quintana Roo", "Hà Nội": "Hanoi"
};

let countryNames: Set<string> | null = null;
function knownCountry(value: string): string | null {
    const lower = value.trim().toLowerCase();
    if (LOCAL_COUNTRY[lower]) return LOCAL_COUNTRY[lower];
    if (!countryNames) {
        countryNames = new Set();
        try {
            const names = new Intl.DisplayNames(["en"], {type: "region"});
            for (let a = 65; a <= 90; a += 1) {
                for (let b = 65; b <= 90; b += 1) {
                    const name = names.of(String.fromCharCode(a, b));
                    if (name && name.length > 2) countryNames.add(name);
                }
            }
        } catch {
            // (No region names on this runtime: only the local-name table answers.)
        }
    }
    for (const name of Array.from(countryNames)) if (name.toLowerCase() === lower) return name;
    return null;
}

/**
 * "Region, Country" from the feed's place label (`Spot · Town · Region · Country`, or `Town, ST, Country`); never a
 * street, a business or a park. A label with no country in it says nothing (null): an address cannot slip through.
 */
export function wallPlaceLabel(label: string | null | undefined): string | null {
    const parts = (label ?? "").split(/ · |, /).map((part) => part.trim()).filter(Boolean).filter((part) => !/^near /i.test(part));
    if (!parts.length) return null;
    const country = knownCountry(parts[parts.length - 1]);
    if (!country) return null;
    if (parts.length === 1) return country;
    let region = parts[parts.length - 2];
    region = STATE_CODES[country]?.[region] ?? REGION_ENGLISH[region] ?? region;
    // A county before the state ("Pierz, Morrison County, MN"): the state code was already taken as the region.
    if (/county$/i.test(region) && parts.length >= 3) region = STATE_CODES[country]?.[parts[parts.length - 3]] ?? region;
    // An unreadable code ("MA", "SP") or a street-like part says nothing the country does not.
    if (/^[A-Z]{1,3}$/.test(region) || /\d/.test(region) || region.toLowerCase() === country.toLowerCase()) return country;
    return `${region}, ${country}`;
}

/* ---- The day's pick ------------------------------------------------------------------------------------------- */

/** "2026-12-11" in UTC: the rotation key. */
export function wallDayKey(now: Date): string {
    return now.toISOString().slice(0, 10);
}

function hashString(value: string): number {
    let hash = 2166136261;
    for (let index = 0; index < value.length; index += 1) {
        hash ^= value.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
}

/** mulberry32: a small seeded generator, the same sequence for the same seed. */
export function seededRandom(seed: string): () => number {
    let state = hashString(seed) || 1;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * The day's order: a weighted shuffle (Efraimidis-Spirakis), so a grade 10 comes up more often than an 8 but no grade is
 * left out. The same day and the same rows always give the same order.
 */
export function dayOrder<T extends {capture_id: string; capture_grade: number | null}>(rows: T[], day: string): T[] {
    const random = seededRandom(`home-photo-wall:${day}`);
    return rows
        .map((row) => ({row, key: Math.pow(Math.max(random(), 1e-9), 1 / Math.max(1, (row.capture_grade ?? HOME_WALL_MIN_GRADE) - 6))}))
        .sort((a, b) => b.key - a.key || a.row.capture_id.localeCompare(b.row.capture_id))
        .map((entry) => entry.row);
}

/** Walks the day's order and keeps one photo per person and per species, until `count` are kept. */
export function pickDistinct<T extends {user_id: string; normalized_identity_key: string | null; scientific_name: string | null; animal_name: string | null}>(ordered: T[], count: number, taken?: {users?: Set<string>; species?: Set<string>}): T[] {
    const users = taken?.users ?? new Set<string>();
    const species = taken?.species ?? new Set<string>();
    const picked: T[] = [];
    for (const row of ordered) {
        if (picked.length >= count) break;
        const kind = (row.normalized_identity_key ?? row.scientific_name ?? row.animal_name ?? "").trim().toLowerCase();
        if (users.has(row.user_id) || (kind && species.has(kind))) continue;
        users.add(row.user_id);
        if (kind) species.add(kind);
        picked.push(row);
    }
    return picked;
}
