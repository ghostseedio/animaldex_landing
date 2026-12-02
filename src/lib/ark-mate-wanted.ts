/**
 * Mate wanted (AnimalDex DECISIONS 573, migration 20270111180000; docs/ark/mate-wanted.md in the AnimalDex repo): the kinds
 * with only one animal aboard that a mate can still save, as the server reads them (`voyage_mate_wanted_v1`, through
 * `/api/ark/mate-wanted`). A capture of the kind arrives as the missing sex and breeds with it when both are in one place,
 * so the line says where a photo reaches it: in the wild (the wild island, town wildlife) or at a zoo or aquarium. A
 * mate's capture does not move to its partner's place.
 *
 * Truthful only: a kind is listed because the server says so (alone for 24 hours or more, two sexes, life left longer
 * than its gestation); its days left are the server's, from public facts (its kind's wild lifespan and its age), never
 * the engine's draw. No person is in the read. Until the read exists, or while the switch (`mate_wanted`) is off, the
 * route answers `available: false` and every surface hides.
 *
 * Plain functions, no DOM: /ark's overlay and the species page share them.
 */

export type ArkMatePlace = "wild" | "zoo";

export type ArkAlone = {
    speciesProfileId: string;
    name: string;
    scientificName: string | null;
    /** The Ark icon's slug (`animals/<slug>.webp`); null: the generic figure. */
    modelSlug: string | null;
    /** The species page's slug (`/animals/<slug>`); null: no page. */
    pageSlug: string | null;
    place: ArkMatePlace;
    /** Whole real days of life it has left (the server's, 1 or more). */
    daysLeft: number;
    /** Since when it has been the only one (ISO). */
    aloneSince: string | null;
};

export type ArkMateAnswer = {
    available: boolean;
    alone: ArkAlone[];
    counts?: {wild: number; zoo: number};
};

/** The words (`ark.alone` in the locale files). */
export type ArkAloneWords = {
    /** The /ark fold: "Alone ({n})" */
    fold: string;
    /** Under it, what the list is. */
    help: string;
    /** "Last of its kind aboard" */
    line: string;
    /** "About {n} days of life left" */
    lifeLeft: string;
    /** "needs a wild capture" */
    needsWild: string;
    /** "needs a zoo or aquarium capture" */
    needsZoo: string;
    /** The species page's button: "Photograph one in the app" */
    captureInApp: string;
};

export const ARK_ALONE_WORDS_EN: Required<ArkAloneWords> = {
    fold: "Alone ({n})",
    help: "Only one animal of each of these kinds is aboard. A photo of another one, in the right place, brings it a mate.",
    line: "Last of its kind aboard",
    lifeLeft: "About {n} days of life left",
    needsWild: "needs a wild capture",
    needsZoo: "needs a zoo or aquarium capture",
    captureInApp: "Photograph one in the app",
};

/** The locale's words over English: a missing or empty one is said in English. */
export function arkAloneWords(raw: unknown): Required<ArkAloneWords> {
    const given = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
    const out = {...ARK_ALONE_WORDS_EN};
    for (const key of Object.keys(out) as (keyof ArkAloneWords)[]) {
        const value = given[key];
        if (typeof value === "string" && value.trim()) out[key] = value;
    }
    return out;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function text(value: unknown, max = 200): string | null {
    return typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;
}

function slug(value: unknown): string | null {
    const said = text(value, 120);
    return said && SLUG.test(said) ? said : null;
}

function decodeOne(raw: unknown): ArkAlone | null {
    if (!raw || typeof raw !== "object") return null;
    const row = raw as Record<string, unknown>;
    const id = text(row.species_profile_id, 40);
    const name = text(row.name);
    const place = row.place === "wild" || row.place === "zoo" ? row.place : null;
    const days = typeof row.days_left === "number" ? row.days_left : Number(row.days_left);
    if (!id || !UUID.test(id) || !name || !place || !Number.isFinite(days) || days < 1) return null;
    const since = text(row.alone_since, 40);
    return {
        speciesProfileId: id.toLowerCase(),
        name,
        scientificName: text(row.scientific_name),
        modelSlug: slug(row.model_slug),
        pageSlug: slug(row.page_slug),
        place,
        daysLeft: Math.floor(days),
        aloneSince: since && Number.isFinite(Date.parse(since)) ? since : null,
    };
}

/**
 * The server's answer (`{on, kinds: [...]}`) or the route's (`{available, alone: [...]}`) to the list, fewest days left
 * first; null when it is off or not a list.
 */
export function decodeArkAlone(raw: unknown): ArkAlone[] | null {
    if (!raw || typeof raw !== "object") return null;
    const body = raw as Record<string, unknown>;
    if (body.on === false || body.available === false) return null;
    const rows = Array.isArray(body.kinds) ? body.kinds : Array.isArray(body.alone) ? body.alone : null;
    if (!rows) return null;
    const seen = new Set<string>();
    const out: ArkAlone[] = [];
    for (const row of rows.slice(0, 2000)) {
        const one = decodeOne(row);
        if (!one || seen.has(one.speciesProfileId)) continue;
        seen.add(one.speciesProfileId);
        out.push(one);
    }
    return out.sort((a, b) => a.daysLeft - b.daysLeft || a.name.localeCompare(b.name));
}

/** The kind's entry, by id or page slug; null when it is not alone (or not listed). */
export function arkAloneOf(list: readonly ArkAlone[], key: {speciesProfileId?: string | null; slug?: string | null}): ArkAlone | null {
    const id = key.speciesProfileId?.toLowerCase() ?? null;
    return list.find((one) => (id && one.speciesProfileId === id) || (key.slug && one.pageSlug === key.slug)) ?? null;
}

/** "Alone (287)" */
export function arkAloneFold(words: ArkAloneWords, count: number, locale: string): string {
    return words.fold.replaceAll("{n}", count.toLocaleString(locale));
}

/** "About 14 days of life left · needs a zoo or aquarium capture" */
export function arkAloneDetail(words: ArkAloneWords, one: Pick<ArkAlone, "daysLeft" | "place">, locale: string): string {
    const life = words.lifeLeft.replaceAll("{n}", one.daysLeft.toLocaleString(locale));
    return `${life} · ${one.place === "zoo" ? words.needsZoo : words.needsWild}`;
}

/** The route's body for the browser and the apps: the read's own field names. */
export function arkAloneForHost(answer: ArkMateAnswer) {
    return {
        available: answer.available,
        alone: answer.alone.map((one) => ({
            species_profile_id: one.speciesProfileId,
            name: one.name,
            scientific_name: one.scientificName,
            model_slug: one.modelSlug,
            page_slug: one.pageSlug,
            place: one.place,
            days_left: one.daysLeft,
            alone_since: one.aloneSince,
        })),
        ...(answer.counts ? {counts: answer.counts} : {}),
    };
}

let pending: Promise<ArkMateAnswer> | null = null;

/** `/api/ark/mate-wanted`, once per page (the overlay and the species page share it); never throws. */
export function fetchArkAlone(url = "/api/ark/mate-wanted", fetcher: (url: string) => Promise<Response> = (asked) => fetch(asked)): Promise<ArkMateAnswer> {
    if (url === "/api/ark/mate-wanted" && pending) return pending;
    const run = (async (): Promise<ArkMateAnswer> => {
        try {
            const response = await fetcher(url);
            if (!response.ok) return {available: false, alone: []};
            const body = (await response.json()) as unknown;
            const list = decodeArkAlone(body);
            return list ? {available: true, alone: list} : {available: false, alone: []};
        } catch {
            return {available: false, alone: []};
        }
    })();
    if (url === "/api/ark/mate-wanted") {
        pending = run;
        // A failed read is tried again next time.
        void run.then((answer) => {
            if (!answer.available) pending = null;
        });
    }
    return run;
}
