import assert from "node:assert/strict";
import {beforeEach, test} from "node:test";
import React, {createElement, type ReactElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {AppRouterContext} from "next/dist/shared/lib/app-router-context.shared-runtime";
import type {GuideCard, GuideDetail} from "@/lib/virtual-wildlife-guides";

/*
 * What the site's public database reads do, checked by calling them: the real modules, a stand-in database behind
 * `fetch`, and a clock that moves. Nothing here reads source code, so a rename or a tidy-up passes and a wrong answer
 * does not (Dec 2026: 17 of 19 bugs planted in these files passed every test there was).
 */

// MARK: The stand-ins

const shim = (name: string, exports: unknown) => {
    const id = require.resolve(name);
    require.cache[id] = {id, filename: id, loaded: true, exports} as unknown as NodeModule;
};
shim("server-only", {});
/** What a save has thrown out: Next lets go of every kept page that has one of these tags. */
const thrownOut = new Set<string>();
shim("next/cache", {revalidateTag: (tag: string) => thrownOut.add(tag), revalidatePath() {}});
// (Pictures are drawn plain: next.config.js, which names the image hosts, is not loaded here.)
shim("next/image", {__esModule: true, default: ({src, alt}: {src: string; alt: string}) => createElement("img", {src, alt})});
(globalThis as {React?: typeof React}).React = React;
/** Who is looking, and whether with a session the database would accept. */
let viewer = "ana", signedIn = false;
const session = () => `base64-${Buffer.from(JSON.stringify({access_token: "ana-token", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(now / 1000) + 3600, user: {id: "u9"}})).toString("base64url")}`;
shim("next/headers", {cookies: () => ({getAll: () => signedIn ? [{name: "sb-database-auth-token", value: session()}] : [], set() {}})});
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://database.invalid";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "public-key";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_ANON_KEY;
Object.assign(process.env, {PADDLE_ENVIRONMENT: "production", PADDLE_API_KEY: "pdl_live_test", PADDLE_WEBHOOK_SECRET: "pdl_ntfset_test", NEXT_PUBLIC_PADDLE_CLIENT_TOKEN: "live_test"});

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
let now = Date.UTC(2026, 11, 24, 8);
Date.now = () => now;
const iso = (ms: number) => new Date(ms).toISOString();
/** What a reader did, in order: the names it asked for, and how long it waited in between (ms: noted, not waited out). A limit on a whole read is no such wait. */
const journal: Array<string | number> = [];
const later = globalThis.setTimeout;
globalThis.setTimeout = ((run: () => void, ms = 0) => ms < 100 || ms >= 30_000 ? later(run, ms) : later(() => (journal.push(ms), run()), 0)) as typeof setTimeout;
/** The time limit each question was given (ms). */
const limits: number[] = [];
const limit = AbortSignal.timeout.bind(AbortSignal);
AbortSignal.timeout = (ms) => (limits.push(ms), limit(ms));

type Args = Record<string, unknown>;
type Call = {name: string; args: Args; query: URLSearchParams; key: string | null; init: RequestInit & {next?: {revalidate?: number; tags?: string[]}}};
type LogRow = {id: number; at: string; kind: string; [key: string]: unknown};
/** A guide as the stand-in holds it: with every animal it covers, and its price in Credits (which only the guide itself says). */
type Guide = GuideCard & {species: string[]; creditsPrice?: number};

/** What the stand-in holds. `down`: names that answer as the database's own time limit does. `absent`: functions it does not have. */
const db = {
    guides: [] as Guide[],
    /** An animal's page and the species it stands for (a breed's), and what kind of page it is where that is not a breed's. */
    aliases: {} as Record<string, string>,
    kinds: {} as Record<string, string>,
    sightings: {} as Record<string, {sightingCount: number; places: unknown[]; monthCounts: number[]}>,
    log: [] as LogRow[],
    feed: [] as Array<{capture_id: string; feed_activity_at: string; media_assets?: unknown}>,
    /** What the admin writes: blog posts and pages, and the videos. Only the server's own key reads these. */
    written: [] as Args[],
    videos: [] as Args[],
    /** The catalog's lessons (the site has some of its own). */
    lessons: [] as Args[],
    /** Card purchases by the buyer page's key, and what each payment page was made for. */
    purchases: {} as Record<string, {id: string; listing_id: unknown; status: string; buyer_email: string; charge_amount_minor: number; paddle_transaction_id: string | null}>,
    payments: [] as number[],
    /** What Paddle says of a payment, where it is not still open. */
    paddle: {} as Record<string, string>,
    /** What the person signed in has bought, by the buyer page's key, the Credits it cost them and what became of it. */
    bought: {} as Record<string, {guide: string; credits: number; status: string}>,
    down: new Set<string>(),
    absent: new Set<string>(["voyage_population_events_v1", "get_public_species_sightings_all"])
};
let calls: Call[] = [];
/** The most questions the database had at one moment. */
let inFlight = 0, peak = 0;
/** Runs before an answer is given: a test's way to change the database part way, or to answer in its place. */
let onCall: (call: Call, index: number) => Response | void = () => undefined;
const asked = (name: string) => calls.filter((call) => call.name === name);

const NONE = {threatened: false, sightingCount: 0, explorerCount: 0, monthCounts: Array.from({length: 12}, () => 0), places: []};
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), {status, headers: {"Content-Type": "application/json"}});
const timedOut = () => json({code: "57014", message: "canceling statement due to statement timeout"}, 500);
/** The species the database answers about for a page (it takes no genus to its species). Its ids are the same in capitals. */
function subjectOf(asked: string) {
    const id = asked.toLowerCase();
    return db.kinds[id] === "genus" ? id : db.aliases[id] ?? id;
}
/** A table as the database's API gives it: the rows its filters let through, and of each only the columns asked for (`name:column->key->>key`). */
function select(rows: Args[], query: URLSearchParams): Args[] {
    const at = (row: unknown, path: string) => {
        const value = path.split(/->>?/).reduce<unknown>((part, key) => (part as Args | null | undefined)?.[key], row) ?? null;
        return path.includes("->>") && value !== null && typeof value !== "string" ? JSON.stringify(value) : value;
    };
    const lets = (value: unknown, rule: string) => {
        const [, not, how, wanted] = /^(not\.)?(eq|neq|is|gte|like)\.(.*)$/s.exec(rule) ?? assert.fail(`not a filter: ${rule}`);
        if (how === "is") return (String(value) === wanted) === !not;
        assert.ok(!not, `a rule the stand-in does not know: ${rule}`);
        if (how === "like") return value !== null && String(value).startsWith(wanted.replace(/\*$/, ""));
        return value !== null && (how === "eq" ? String(value) === wanted : how === "neq" ? String(value) !== wanted : String(value) >= wanted);
    };
    const rules = [...query].filter(([name]) => !["select", "order", "limit", "offset"].includes(name));
    const columns = (query.get("select") ?? "*").split(",").map((column) => /^(?:([^:]+):)?(.+)$/s.exec(column)!);
    const from = Number(query.get("offset") ?? 0);
    return rows.filter((row) => rules.every(([path, rule]) => lets(at(row, path), rule))).slice(from, from + Math.min(1000, Number(query.get("limit") ?? 1000)))
        .map((row) => (query.get("select") ?? "*") !== "*" ? Object.fromEntries(columns.map(([, name, path]) => [name ?? path.split(/->>?/).pop()!, at(row, path)])) : row);
}
/** The database's order: newest first, and by id within one moment. */
const newestFirst = () => [...db.guides].sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? "") || b.id.localeCompare(a.id));
const cardOf = ({species: _species, ...card}: Guide) => card;
const asAna = (call: Call) => new Headers(call.init.headers).get("authorization") === "Bearer ana-token";
const owned = (id: string) => Object.values(db.bought).find((row) => row.guide === id && row.status !== "refunded");
const purchaseOf = (id: string) => {
    const row = owned(id) ?? Object.values(db.bought).find((other) => other.guide === id);
    return row ? {purchase: {status: row.status}} : {};
};
const RISING = new Set(["arrival", "birth", "revived", "meal", "eaten", "death_old", "starved", "swatted"]);

function page(rows: LogRow[], args: Args) {
    const after = rows.filter((row) => row.at > String(args.p_since)), limit = Number(args.p_limit);
    const cut = after[limit - 1]?.at ?? after[after.length - 1]?.at;
    const events = after.filter((row) => cut && row.at <= cut);
    return {events, next_since: cut ?? args.p_since, more: events.length < after.length, as_of: iso(now), hearts_rules: {hearts: true, escape: false, oldAge: "return"}};
}

function answer(call: Call): Response {
    const {name, args, query} = call;
    if (db.absent.has(name)) return json({code: "PGRST202", message: `Could not find the function public.${name} in the schema cache`}, 404);
    if (db.down.has(name)) return timedOut();
    if (name.startsWith("txn_")) return json({data: {id: name, status: db.paddle[name] ?? "ready"}});
    switch (name) {
        case "get_public_wildlife_guides":
            return json(newestFirst()
                .filter((guide) => !args.p_species_profile_id || guide.species.includes(subjectOf(String(args.p_species_profile_id))))
                .filter((guide) => !args.p_user_id || guide.seller?.userId === args.p_user_id)
                .filter((guide) => !args.p_country_code || guide.countryCode === args.p_country_code)
                .filter((guide) => !args.p_cursor || (guide.publishedAt ?? "") < String(args.p_cursor))
                .slice(0, Number(args.p_limit ?? 20)).map(cardOf));
        case "get_public_wildlife_guide": {
            const guide = db.guides.find((row) => row.id === args.p_listing_id);
            // (Only someone signed in is told what they bought.)
            const mine = asAna(call) ? purchaseOf(String(args.p_listing_id)) : {};
            return json(guide ? {...cardOf(guide), ...mine, species: guide.species.map((speciesProfileId) => ({speciesProfileId}))} : null);
        }
        case "species_profiles": {
            const wanted = (query.get("canonical_species_profile_id") ?? "").replace(/^in\.\(|\)$/g, "").split(",");
            return json(Object.entries(db.aliases).filter(([, parent]) => wanted.includes(parent)).map(([id, parent]) => ({id, canonical_species_profile_id: parent, identity_kind: db.kinds[id] ?? "breed"})));
        }
        case "get_public_species_sightings":
            return json(db.sightings[subjectOf(String(args.p_species_profile_id))] ?? NONE);
        case "get_public_species_sightings_all":
            return json({...db.sightings, ...Object.fromEntries(Object.entries(db.aliases).filter(([, parent]) => db.sightings[parent]).map(([id, parent]) => [id, db.sightings[parent]]))});
        case "voyage_events_since_v1":
            return json(page(db.log, args));
        case "voyage_population_events_v1":
            return json(page(db.log.filter((row) => RISING.has(row.kind)), args));
        case "voyage_public_v2":
            return json({
                voyage: {slug: "first", name: "The Ark", started_at: iso(START)}, counts: {animals: 1, species: 1, founders: 0}, zones: [], as_of: iso(now),
                animals: [{id: "a1", species_profile_id: "s1", kind_species_profile_id: "s1", name: "Zebra", model_slug: "zebra", zone: "grassland", arrived_at: iso(START), brought_by: {label: "@ana", named: true}, bringers: [{label: "@ana", named: true}], mine: true}]
            });
        case "discover_feed_v1": {
            const from = query.get("feed_activity_at")?.replace(/^gte\./, "");
            const oldestFirst = query.get("order") === "feed_activity_at.desc" ? -1 : 1, columns = (query.get("select") ?? "").split(",");
            return json([...db.feed].sort((a, b) => oldestFirst * a.feed_activity_at.localeCompare(b.feed_activity_at)).filter((row) => !from || row.feed_activity_at >= from).slice(0, Number(query.get("limit") ?? 1000))
                .map((row) => Object.fromEntries(Object.entries(row).filter(([column]) => columns.includes(column)))));
        }
        case "admin_content_entries":
        case "admin_content_videos":
            if (call.key !== "service-key") return json({code: "42501", message: `permission denied for table ${name}`}, 401);
            if (call.init.method === "POST") return json([{id: uuid(702), ...args}], 201);
            return json(select(name === "admin_content_entries" ? db.written : db.videos, query));
        case "species_catalog_v1":
            return json(select(db.lessons, query));
        case "purchase_wildlife_guide_with_credits": {
            // In the database's own order: this key's purchase, whatever became of it; a guide that is not for sale; one that is theirs
            // already; and only then the Credits it costs at this moment.
            const id = String(args.p_listing_id), key = String(args.p_idempotency_key), guide = db.guides.find((row) => row.id === id);
            if (!asAna(call)) return json({code: "42501", message: "auth_required"}, 403);
            if (!db.bought[key]) {
                if (!guide) return json({code: "P0002", message: "guide_not_for_sale"}, 400);
                if (!owned(id)) db.bought[key] = {guide: id, credits: guide.creditsPrice!, status: "paid"};
            }
            return json({...(guide && cardOf(guide)), ...purchaseOf(id)});
        }
        case "create_wildlife_guide_web_purchase":
            return json(db.purchases[`web:${args.p_idempotency_key}`] ??= {id: uuid(900), listing_id: args.p_listing_id, status: "pending", buyer_email: String(args.p_buyer_email), charge_amount_minor: Number(args.p_charge_amount_minor), paddle_transaction_id: null});
        case "transactions":
            db.payments.push(Number((args.items as Array<{price: {unit_price: {amount: string}}}>)[0].price.unit_price.amount));
            return json({data: {id: `txn_${db.payments.length}`}});
        case "guide_purchases": {
            const rows = Object.entries(db.purchases).filter(([key]) => !query.has("idempotency_key") || query.get("idempotency_key") === `eq.${key}`).map(([, row]) => row);
            if (call.init.method === "GET") return json(rows.filter((row) => !query.has("listing_id") || query.get("listing_id") === `eq.${row.listing_id}`));
            for (const row of rows) Object.assign(row, args);
            return new Response(null, {status: 204});
        }
        case "user":
            return json({id: "u9", aud: "authenticated", role: "authenticated", email: "ana@example.com"});
        case "get_my_wildlife_guide":
        case "get_bought_wildlife_guide":
            return json({id: args.p_listing_id, title: viewer});
        case "get_my_wildlife_guide_purchases":
            return json([{title: viewer}]);
        case "get_my_wildlife_guides":
            return json({guides: [{title: viewer}], earnings: {title: viewer}});
        case "voyage_hunting_v1":
            return json({hunting: "pool", started_at: iso(START), predators: []});
        default:
            return json([]);
    }
}

globalThis.fetch = (async (input: string | URL | Request, init: Call["init"] = {}) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    let args: Args = {};
    try {
        args = JSON.parse(String(init.body)) as Args;
    } catch {
        // A GET has no body.
    }
    const call = {name: url.pathname.split("/").pop() ?? "", args, query: url.searchParams, key: new Headers(init.headers).get("apikey"), init};
    calls.push(call);
    journal.push(call.name);
    const instead = onCall(call, calls.length - 1);
    peak = Math.max(peak, ++inFlight);
    await new Promise((done) => setImmediate(done));
    inFlight--;
    return instead ?? answer(call);
}) as typeof fetch;

const warnings: string[] = [];
for (const level of ["warn", "error"] as const) console[level] = (...parts: unknown[]) => void warnings.push(parts.map(String).join(" "));

const START = now - 40 * DAY;
const {clearPublicReads, cachedPublicRead} = require("@/lib/public-read-cache") as typeof import("@/lib/public-read-cache");
const guides = require("@/data/virtual-wildlife-guides") as typeof import("@/data/virtual-wildlife-guides");
const settle = async () => {
    for (let i = 0; i < 40; i++) await new Promise((done) => setImmediate(done));
};
/** A module as a server that has just started has it. */
const fresh = <T>(name: string): T => {
    delete require.cache[require.resolve(name)];
    return require(name) as T;
};
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const guide = (n: number, species: string[], publishedAt: number, extra: Partial<Guide> = {}) => ({
    id: uuid(n), title: `Guide ${n}`, areaLabel: "Ubud, Bali", countryCode: "ID", currencyCode: "USD", amountMinor: 900, speciesCount: species.length, publishedAt: iso(publishedAt), species, ...extra
} as Guide);

beforeEach(() => {
    // Three days on, at eight in the morning, wherever the last test left the clock.
    now = (Math.floor(now / DAY) + 3) * DAY + 8 * HOUR;
    clearPublicReads();
    calls = [];
    peak = 0;
    warnings.length = journal.length = limits.length = 0;
    onCall = () => undefined;
    viewer = "ana";
    signedIn = false;
    Object.assign(db, {guides: [], aliases: {}, kinds: {}, sightings: {}, log: [], feed: [], purchases: {}, payments: [], paddle: {}, bought: {}, written: [], videos: [], lessons: []});
    db.down.clear();
    db.absent = new Set(["voyage_population_events_v1", "get_public_species_sightings_all"]);
});

const onServer = <T>(run: () => Promise<T>) => run();
/** Runs `run` as a release's build does. */
async function inBuild<T>(run: () => Promise<T>): Promise<T> {
    process.env.NEXT_PHASE = "phase-production-build";
    try {
        return await run();
    } finally {
        delete process.env.NEXT_PHASE;
    }
}

// MARK: Every read

type Landing = typeof import("@/data/ark-landing");
type Week = typeof import("@/data/ark-events-window");
type Feed = typeof import("@/data/discover-timeline");
const readEvents = async (since: number) => {
    const {GET} = require("@/app/api/ark/events/route") as typeof import("@/app/api/ark/events/route");
    const response = await GET(new Request(`https://x.test/api/ark/events?since=${iso(since)}`));
    return {kept: response.headers.get("cache-control"), ...await response.json() as {events: LogRow[]; more?: boolean; available: boolean; heartsRules?: unknown}};
};

test("each public read: with the public key, a time limit of its own, and kept no longer than what it shows may be old", async () => {
    db.guides = [guide(1, ["wolf"], now - DAY)];
    const read = async (what: () => Promise<unknown>) => {
        calls = [];
        await what();
        // (The public Ark itself is another module's read.)
        const made = calls.filter((call) => call.name !== "voyage_public_v2");
        assert.ok(made.length > 0);
        for (const call of made) assert.deepEqual([call.key, Boolean(call.init.signal)], ["public-key", true], `${call.name}: as a visitor, and not for ever`);
        return [...new Set(made.map((call) => call.init.cache ?? call.init.next?.revalidate))];
    };
    const {readArkEventsWindow} = require("@/data/ark-events-window") as Week;
    const {getDiscoverCapturePostsForSitemap} = require("@/data/discover-timeline") as Feed;
    // What a buyer pays, and what happens on the Ark: always now.
    assert.deepEqual(await read(() => guides.getLivePublicWildlifeGuide(uuid(1))), ["no-store"]);
    assert.deepEqual(await read(() => readEvents(now - HOUR)), ["no-store"]);
    for (const absent of [["voyage_population_events_v1"], []]) {
        db.absent = new Set(absent);
        assert.deepEqual(await read(() => fresh<Landing>("@/data/ark-landing").readArkLandingSummary()), ["no-store"]);
    }
    // The pages of the guides are drawn for every visitor, from what was read in the last five minutes.
    assert.deepEqual(await read(() => guides.getPublicWildlifeGuide(uuid(1))), ["no-store"], "kept by the process alone: a guide taken down is gone a round sooner");
    assert.deepEqual(await read(() => guides.getAllPublicWildlifeGuides()), [300]);
    // The animal pages are made again once a day, and no read of theirs makes them again every few minutes.
    for (const where of [onServer, inBuild]) {
        clearPublicReads();
        assert.deepEqual(await read(() => where(() => titles("wolf"))), [86_400]);
        assert.deepEqual(await read(() => where(() => guides.getPublicSpeciesSightings("wolf"))), [86_400]);
    }
    assert.deepEqual(await read(() => readArkEventsWindow()), [86_400]);
    assert.deepEqual(await read(() => getDiscoverCapturePostsForSitemap(50)), [86_400]);
    assert.ok(limits.length > 0 && limits.every((ms) => ms > 3000 && ms <= 10_000), "longer than the database's own limit, and no page waits a minute");
});

// MARK: Wildlife Guides

const titles = async (speciesProfileId: string, limit = 3) => (await guides.getPublicWildlifeGuides({speciesProfileId, limit, revalidate: 86_400})).map((card) => card.title);

test("an animal's guides: the newest that cover it, no more than asked, a breed's through its species", async () => {
    db.guides = [guide(1, ["wolf"], now - 5 * DAY), guide(2, ["bear"], now - 4 * DAY), guide(3, ["wolf", "bear"], now - 3 * DAY), guide(4, ["wolf"], now - 2 * DAY), guide(5, ["wolf"], now - DAY)];
    db.aliases = {husky: "wolf", canis: "wolf"};
    db.kinds = {canis: "genus"};
    for (const where of [onServer, inBuild]) {
        const shown = (speciesProfileId: string, limit?: number) => where(() => titles(speciesProfileId, limit));
        assert.deepEqual(await shown("wolf"), ["Guide 5", "Guide 4", "Guide 3"]);
        assert.deepEqual(await shown("WOLF", 1), ["Guide 5"], "an id is the same in capitals");
        assert.deepEqual(await shown("husky", 2), ["Guide 5", "Guide 4"]);
        assert.deepEqual(await shown("bear"), ["Guide 3", "Guide 2"]);
        assert.deepEqual(await shown("canis"), [], "the database takes no genus to its species");
        assert.deepEqual(await shown("snail"), []);
    }
});

test("a person's guides and a country's are asked for by that person and that country", async () => {
    db.guides = [guide(1, ["wolf"], now - DAY, {countryCode: "NP", seller: {userId: "u1"}} as Partial<GuideCard>), guide(2, ["wolf"], now - 2 * DAY, {seller: {userId: "u2"}} as Partial<GuideCard>)];
    assert.deepEqual((await guides.getPublicWildlifeGuides({userId: "u2"})).map((card) => card.title), ["Guide 2"]);
    assert.deepEqual((await inBuild(() => guides.getPublicWildlifeGuides({userId: "u1", speciesProfileId: "wolf"}))).map((card) => card.title), ["Guide 1"]);
    assert.deepEqual((await guides.getPublicWildlifeGuides({countryCode: "np"})).map((card) => card.title), ["Guide 1"]);
});

test("every public guide is listed, past the first page", async () => {
    db.guides = Array.from({length: 120}, (_, i) => guide(i, ["wolf"], now - i * MINUTE));
    const all = await guides.getAllPublicWildlifeGuides();
    assert.equal(all.length, 120);
    assert.equal(new Set(all.map((card) => card.id)).size, 120);
    assert.equal(all[0].title, "Guide 0");
});

test("guides published at the same moment are all listed, though the database pages by that moment", async () => {
    // As on 2026-12-24: 19 newer guides, then 39 published together on launch day.
    db.guides = Array.from({length: 58}, (_, i) => guide(i, ["wolf"], i < 19 ? now - i * DAY : now - 60 * DAY));
    const all = await guides.getAllPublicWildlifeGuides();
    assert.equal(all.length, 58);
    assert.deepEqual(all.map((card) => card.id), newestFirst().map((card) => card.id), "newest first");
    // More of them than a page holds: the rest cannot be reached. It says so, and does not ask for that page for ever.
    db.guides = Array.from({length: 60}, (_, i) => guide(i, ["wolf"], now - DAY));
    clearPublicReads();
    calls = [];
    assert.equal((await guides.getAllPublicWildlifeGuides()).length, 50);
    assert.ok(calls.length <= 3 && warnings.some((line) => line.includes("more than 50 guides share the moment")));
});

test("a build's animal pages share one lookup: a read per guide, not per page, and never many at once", async () => {
    db.guides = Array.from({length: 58}, (_, i) => guide(i, [`s${i % 23}`, `s${i % 7}`], now - (i % 40) * HOUR));
    db.aliases = {breed: "s3"};
    const pages = Array.from({length: 400}, (_, i) => `s${i}`);
    const first = await inBuild(() => Promise.all(pages.map((id) => titles(id))));
    pages.forEach((id, i) => assert.deepEqual(first[i], newestFirst().filter((card) => card.species.includes(id)).slice(0, 3).map((card) => card.title), id));
    assert.ok(calls.length <= 62 && peak <= 6, `${calls.length} reads, ${peak} at once`);
    calls = [];
    now += 10 * MINUTE;
    await inBuild(() => titles("s5"));
    assert.equal(calls.length, 0);
    // A server makes a page again now and then: one read, for that animal, however often it is asked within the hour.
    clearPublicReads();
    for (let i = 0; i < 5; i++) await titles("s3");
    assert.deepEqual(calls.map((call) => call.args.p_species_profile_id), ["s3"]);
});

test("every breed is taken to its species, past the first hundred species the guides cover", async () => {
    db.guides = [guide(1, Array.from({length: 150}, (_, i) => `s${i}`), now - DAY)];
    db.aliases = {husky: "s140"};
    assert.deepEqual(await inBuild(() => titles("husky")), ["Guide 1"]);
    assert.equal(asked("species_profiles").length, 2);
});

test("a read that fails while a build's lookup is made takes no guide off a page", async () => {
    db.guides = [...Array.from({length: 60}, (_, i) => guide(i, ["wolf"], now - i * HOUR)), guide(99, ["bear"], now - 9 * DAY)];
    // One slip of the list and one of a guide: each is asked again, and the lookup is made.
    const slipped = new Set<string>();
    onCall = (call) => !slipped.has(call.name) && slipped.add(call.name) ? timedOut() : undefined;
    assert.deepEqual(await inBuild(() => titles("bear")), ["Guide 99"]);
    assert.equal(slipped.size, 3);
    assert.ok(calls.every((call) => !call.args.p_species_profile_id), "no page had to ask for its own animal");
    // The list's second page down for good, then every guide's own read: each page asks for its own animal, as it used to.
    for (const down of [(call: Call) => Boolean(call.args.p_cursor), (call: Call) => call.name === "get_public_wildlife_guide"]) {
        clearPublicReads();
        onCall = (call) => down(call) ? timedOut() : undefined;
        assert.deepEqual(await inBuild(() => titles("bear")), ["Guide 99"]);
        assert.equal((await inBuild(() => titles("wolf", 50))).length, 50);
    }
});

test("guides that cannot be read are an error, which keeps the page that shows them; a build has no page to keep and goes on", async () => {
    db.guides = Array.from({length: 120}, (_, i) => guide(i, ["wolf"], now - i * MINUTE, {seller: {userId: "u1"}} as Partial<GuideCard>));
    // Part of the list is not the list.
    onCall = (call) => call.args.p_cursor ? timedOut() : undefined;
    const list = "get_public_wildlife_guides";
    await assert.rejects(guides.getAllPublicWildlifeGuides());
    assert.deepEqual(journal, [list, list], "asked once: a visitor may be waiting");
    journal.length = 0;
    clearPublicReads();
    await assert.rejects(inBuild(() => guides.getAllPublicWildlifeGuides()));
    assert.deepEqual(journal, [list, list, 500, list, 1000, list], "in a build the page that failed is asked three times, a little further apart");
    db.down.add(list);
    await assert.rejects(titles("wolf"));
    await assert.rejects(guides.getPublicWildlifeGuides({countryCode: "ID"}));
    assert.deepEqual(await inBuild(() => titles("wolf")), []);
    // Someone's profile opens without them, for this visit.
    assert.deepEqual(await guides.getVirtualGuideProfile("u1", false), {kind: "public", guides: []});
    // A minute on the database answers, and so do they.
    db.down.clear();
    now += MINUTE;
    assert.equal((await guides.getPublicWildlifeGuides({countryCode: "ID"})).length, 50);
    // A database that has no guides at all is not a failure: nothing to list, and nothing to ask again.
    db.absent.add(list);
    clearPublicReads();
    calls = [];
    assert.deepEqual([await inBuild(() => guides.getAllPublicWildlifeGuides()), calls.length], [[], 1]);
});

test("what a signed-in person has is read for them every time, never kept for the next person", async () => {
    for (const read of [guides.getMyWildlifeGuides, () => guides.getMyWildlifeGuide(uuid(1)), guides.getMyWildlifeGuidePurchases, () => guides.getBoughtWildlifeGuide(uuid(1)), () => guides.getVirtualGuideProfile("u1", true)]) {
        for (viewer of ["ana", "ben"]) assert.match(JSON.stringify(await read()), new RegExp(`"title":"${viewer}"`), read.toString());
    }
});

test("the pages of the guides, drawn for every visitor: one read in five minutes for all of them, and no more while it fails", async () => {
    db.guides = [guide(1, ["wolf"], now - DAY)];
    const pages: Array<[string, () => Promise<unknown>]> = [
        ["get_public_wildlife_guide", () => guides.getPublicWildlifeGuide(uuid(1))],
        ["get_public_wildlife_guides", () => guides.getAllPublicWildlifeGuides()],
        ["get_public_wildlife_guides", () => guides.getPublicWildlifeGuides({countryCode: "ID"})]
    ];
    for (const [name, page] of pages) {
        const crowd = async () => {
            calls = [];
            const seen = await Promise.allSettled(Array.from({length: 20}, page));
            await settle();
            return [calls.length, new Set(seen.map((one) => one.status)).size === 1 && seen[0].status];
        };
        clearPublicReads();
        assert.deepEqual(await crowd(), [1, "fulfilled"], "the first of the day");
        now += 4 * MINUTE;
        assert.deepEqual(await crowd(), [0, "fulfilled"]);
        now += 2 * MINUTE;
        assert.deepEqual(await crowd(), [1, "fulfilled"], "past the five minutes");
        // The database fails: what was read before is still shown; to a server that has just started it is an error.
        db.down.add(name);
        now += 6 * MINUTE;
        assert.deepEqual([await crowd(), await crowd()], [[1, "fulfilled"], [0, "fulfilled"]]);
        clearPublicReads();
        assert.deepEqual([await crowd(), await crowd()], [[1, "rejected"], [0, "rejected"]]);
        db.down.clear();
    }
});

test("a guide taken down is gone at its next refresh; one that could not be read is not", async () => {
    db.guides = [guide(1, ["wolf"], now - DAY), guide(2, ["bear"], now - DAY)];
    assert.equal((await guides.getPublicWildlifeGuide(uuid(2)))?.title, "Guide 2");
    // (The first reader past the five minutes sets off the refresh, the next one has it.)
    const read = async () => {
        await guides.getPublicWildlifeGuide(uuid(1));
        await settle();
        return guides.getPublicWildlifeGuide(uuid(1));
    };
    assert.equal((await read())?.title, "Guide 1");
    // The database cannot answer, for longer than the copy is meant to live: the guide stays up.
    db.down.add("get_public_wildlife_guide");
    now += 12 * HOUR;
    assert.equal((await read())?.title, "Guide 1");
    // It answers again, and the author has taken the guide down.
    db.down.clear();
    db.guides = [];
    now += 6 * MINUTE;
    assert.equal(await read(), null);
});

test("a guide never read yet that cannot be read is an error, which keeps its page up: never a guide that does not exist", async () => {
    db.guides = [guide(1, ["wolf"], now - DAY)];
    db.down.add("get_public_wildlife_guide");
    await assert.rejects(guides.getPublicWildlifeGuide(uuid(1)));
    assert.ok(warnings.some((line) => line.includes("get_public_wildlife_guide") && line.includes("statement timeout")), "and the log says why");
    db.down.clear();
    now += MINUTE;
    onCall = () => new Response("{\"id\": \"0000", {status: 200});
    await assert.rejects(guides.getPublicWildlifeGuide(uuid(1)), "nor when the answer is cut off on its way");
});

type Checkout = {ok: boolean; code?: string; error?: string; transactionId?: string; alreadyPaid?: boolean; alreadyBought?: boolean; purchaseId?: string; price?: {amountMinor: number}};
/** The guide as a page shows it that was made when it had this price (none: a page from before prices were sent). */
const shownAt = (price: Record<string, unknown>) => ({...guide(1, ["wolf"], now), buyerTermsVersion: "1", amountMinor: undefined, ...price}) as unknown as GuideDetail;
const {cardPurchase, creditsPurchase} = require("@/components/wildlife-guides/guide-buyer-sections") as typeof import("@/components/wildlife-guides/guide-buyer-sections");
async function pay(key: string, shownAmountMinor?: number): Promise<Checkout & {status: number}> {
    const {POST} = require("@/app/api/wildlife-guides/[id]/checkout/route") as typeof import("@/app/api/wildlife-guides/[id]/checkout/route");
    const body = JSON.stringify(cardPurchase(shownAt({amountMinor: shownAmountMinor}), `key-${key}`, "ana@example.com"));
    const response = await POST(new Request("https://x.test/checkout", {method: "POST", body}), {params: {id: uuid(1)}});
    return {status: response.status, ...await response.json() as Checkout};
}

test("a card buyer pays the price the guide has now, and only if it is the one they were shown", async () => {
    db.guides = [guide(1, ["wolf"], now - DAY, {amountMinor: 1500, creditsPrice: 77})];
    // The page (kept from before the change) says 9 dollars, or 20: nothing is charged, and the reply says what it costs now.
    for (const shown of [900, 2000]) {
        const old = await pay(`page-${shown}`, shown);
        assert.deepEqual([old.status, old.code, old.price, db.payments.length], [409, "price_changed", {amountMinor: 1500, currencyCode: "USD", creditsPrice: 77}, 0]);
        assert.match(old.error ?? "", /\$15/);
    }
    const agreed = await pay("page-two", 1500);
    assert.deepEqual([agreed.ok, agreed.transactionId, db.payments], [true, "txn_1", [1500]]);
    assert.ok(asked("get_public_wildlife_guide").every((call) => call.init.cache === "no-store"), "read this moment, never the copy a page was made from");
    // A page that cannot say what it showed is asked to reload.
    assert.deepEqual([(await pay("old-page")).code, db.payments.length], ["price_changed", 1]);
});

test("a payment page opened at an old price is not opened again at that price; a retry at the same price is", async () => {
    db.guides = [guide(1, ["wolf"], now - DAY, {amountMinor: 900})];
    assert.equal((await pay("same-key", 900)).transactionId, "txn_1");
    assert.equal((await pay("same-key", 900)).transactionId, "txn_1", "the retry reopens the same payment");
    db.guides[0].amountMinor = 1500;
    const reopened = await pay("same-key", 1500);
    assert.deepEqual([reopened.status, reopened.code, db.payments], [409, "checkout_closed", [900]]);
});

test("someone who has paid, or has the guide, is told so and pays nothing more, whatever the price does", async () => {
    // A guest closed the payment window before the page heard of it, and the author raised the price since.
    db.guides = [guide(1, ["wolf"], now - DAY, {amountMinor: 900})];
    await pay("paid", 900);
    db.purchases["web:key-paid"].status = "paid";
    assert.deepEqual([(await pay("paid", 900)).alreadyPaid, db.payments], [true, [900]]);
    db.guides[0].amountMinor = 1500;
    for (const shown of [900, 1500, undefined]) assert.deepEqual([(await pay("paid", shown)).alreadyPaid, db.payments], [true, [900]], String(shown));
    // (A key that paid for another guide has not paid for this one.)
    db.purchases["web:key-paid"].listing_id = uuid(2);
    assert.equal((await pay("paid", 900)).code, "price_changed");
    db.purchases["web:key-paid"].listing_id = uuid(1);
    // Paddle knows before we do.
    Object.assign(db.purchases["web:key-paid"], {status: "pending", paddle_transaction_id: "txn_1"});
    for (const status of ["paid", "completed"]) {
        db.paddle.txn_1 = status;
        for (const shown of [900, 1500, undefined]) assert.deepEqual([(await pay("paid", shown)).alreadyPaid, db.payments], [true, [900]], `${status} ${shown}`);
    }
    // Whether they have cannot be found out: they are not offered it again, nor told that nothing was charged.
    for (const down of ["txn_1", "guide_purchases"]) {
        db.down.add(down);
        const unsure = await pay("paid", 900);
        assert.deepEqual([unsure.status, unsure.code, db.payments.length], [503, undefined, 1], down);
        db.down.clear();
    }
    // The payment is still open: it was for the old price, and the buyer is told the new one.
    db.paddle.txn_1 = "ready";
    assert.deepEqual([(await pay("paid", 900)).code, (await pay("paid", 1500)).code, db.payments.length], ["price_changed", "checkout_closed", 1]);
    // Or it was never opened.
    db.purchases["web:key-paid"].paddle_transaction_id = null;
    assert.equal((await pay("paid", 900)).code, "price_changed");
    signedIn = true;
    db.bought.app = {guide: uuid(1), credits: 77, status: "paid"};
    assert.deepEqual([(await pay("their-own", 1500)).alreadyBought, db.payments.length], [true, 1]);
});

test("a checkout that cannot read the guide charges nothing and says to try again", async () => {
    db.guides = [guide(1, ["wolf"], now - DAY)];
    db.down.add("get_public_wildlife_guide");
    assert.deepEqual([(await pay("down", 900)).status, db.payments.length], [503, 0]);
    db.down.clear();
    db.guides = [];
    assert.deepEqual([(await pay("gone", 900)).code, db.payments.length], ["not_for_sale", 0]);
});

type Bought = {guide?: {purchase?: unknown}; code?: string; error?: string; price?: Args; kept: string | null};
async function spend(shownCreditsPrice?: unknown, key = "credits-key"): Promise<Bought & {status: number}> {
    const {POST} = require("@/app/api/app/wildlife-guides/[id]/purchase/route") as typeof import("@/app/api/app/wildlife-guides/[id]/purchase/route");
    const body = JSON.stringify(creditsPurchase(shownAt({amountMinor: 7, creditsPrice: shownCreditsPrice}), key));
    const response = await POST(new Request("https://x.test/purchase", {method: "POST", body}), {params: {id: uuid(1)}});
    return {...await response.json() as Bought, status: response.status, kept: response.headers.get("cache-control")};
}

test("a buyer with Credits pays the price the guide has now, and only if it is the one they were shown", async () => {
    signedIn = true;
    db.guides = [guide(1, ["wolf"], now - DAY, {amountMinor: 1500, creditsPrice: 60})];
    // The page says 42 Credits, or 61, or cannot say: nothing is charged, and the reply says what it costs now.
    for (const shown of [42, 59, 61, undefined, null, "60"]) {
        const old = await spend(shown);
        assert.deepEqual([old.status, old.code, old.price, db.bought, old.kept], [409, "price_changed", {amountMinor: 1500, currencyCode: "USD", creditsPrice: 60}, {}, "private, no-store"], String(shown));
        assert.match(old.error ?? "", typeof shown === "number" ? /now costs 60 Credits\. Nothing was charged/ : /Reload the page/);
    }
    assert.ok(asked("get_public_wildlife_guide").every(asAna), "asked as the buyer, never from what other visitors were shown");
    const agreed = await spend(60), first = db.bought["credits-key"], taken = () => Object.values(db.bought).map((row) => row.credits);
    assert.deepEqual([agreed.status, Boolean(agreed.guide?.purchase), taken()], [200, true, [60]]);
    // The reply got lost, or they tap in another tab, and the author has changed the price since: it is theirs, and costs nothing more
    // (also once the author has been paid out).
    db.guides[0].creditsPrice = 90;
    for (first.status of ["paid", "released"]) {
        for (const key of ["credits-key", "another-tab"]) assert.deepEqual([(await spend(60, key)).status, taken()], [200, [60]], `${first.status} ${key}`);
    }
    // Refunded, it is not theirs any more: buying it again is a purchase like any other.
    first.status = "refunded";
    assert.deepEqual([(await spend(60, "bought-again")).code, taken()], ["price_changed", [60]]);
    assert.deepEqual([(await spend(90, "bought-again")).status, taken()], [200, [60, 90]]);
    // No price on either side is not an agreement.
    db.bought = {};
    db.guides[0].creditsPrice = undefined;
    assert.deepEqual([(await spend()).code, db.bought], ["price_changed", {}]);
});

test("a purchase with Credits that cannot see the price charges nothing; nor does one of a guide that is gone, or by nobody", async () => {
    signedIn = true;
    db.guides = [guide(1, ["wolf"], now - DAY, {creditsPrice: 60})];
    db.down.add("get_public_wildlife_guide");
    assert.deepEqual([(await spend(60)).status, asked("purchase_wildlife_guide_with_credits").length], [503, 0]);
    db.down.clear();
    db.guides = [];
    assert.deepEqual([(await spend(60)).code, db.bought], ["not_for_sale", {}]);
    signedIn = false;
    calls = [];
    assert.deepEqual([(await spend(60)).status, asked("purchase_wildlife_guide_with_credits").length], [401, 0]);
});

// MARK: Sightings

test("an animal's sightings are its own, a breed's are its species', and none is none", async () => {
    db.sightings = {wolf: {...NONE, sightingCount: 4, places: [{place: "Ubud, Bali", sightings: 4}]}};
    db.aliases = {husky: "wolf"};
    assert.equal((await guides.getPublicSpeciesSightings("wolf"))?.sightingCount, 4);
    assert.equal((await guides.getPublicSpeciesSightings("husky"))?.sightingCount, 4);
    assert.deepEqual(await guides.getPublicSpeciesSightings("bear"), NONE);
    db.down.add("get_public_species_sightings").add("get_public_species_sightings_all");
    now += 2 * DAY;
    clearPublicReads();
    assert.equal(await guides.getPublicSpeciesSightings("bear"), null, "a read that failed says nothing, not \"no sightings\"");
});

test("a build's animal pages share one sightings read once the database has it, with the same answers", async () => {
    db.sightings = Object.fromEntries(Array.from({length: 40}, (_, i) => [`s${i}`, {...NONE, sightingCount: i + 1, places: [{place: `Place ${i}`, sightings: i + 1}]}]));
    db.aliases = {breed: "s3"};
    const pages = [...Array.from({length: 300}, (_, i) => `s${i}`), "breed"];
    const ask = () => inBuild(() => Promise.all(pages.map((id) => guides.getPublicSpeciesSightings(id))));
    const before = await ask();
    assert.equal(asked("get_public_species_sightings_all").length, 1, "looked for once, not on every page");
    assert.equal(asked("get_public_species_sightings").length, 301);
    db.absent.clear();
    now += 2 * HOUR;
    clearPublicReads();
    calls = [];
    assert.deepEqual(await ask(), before);
    assert.deepEqual(calls.map((call) => call.name), ["get_public_species_sightings_all"]);
    assert.deepEqual(await inBuild(() => guides.getPublicSpeciesSightings("S3")), before[3], "an id is the same in capitals");
    // A server asks for the animal whose page it makes again.
    calls = [];
    assert.deepEqual(await guides.getPublicSpeciesSightings("breed"), before[300]);
    assert.deepEqual(calls.map((call) => call.name), ["get_public_species_sightings"]);
    // It fails, or says nothing: the pages ask for their own animals, and nobody's sightings go missing.
    for (const nothing of [timedOut, () => json(null)]) {
        clearPublicReads();
        onCall = (call) => call.name === "get_public_species_sightings_all" ? nothing() : undefined;
        assert.deepEqual(await ask(), before);
    }
});

test("a function the database does not have yet is looked for once in a build, not for every page", async () => {
    for (let i = 0; i < 40; i++) {
        await inBuild(() => guides.getPublicSpeciesSightings(`s${i}`));
        now += MINUTE / 2;
    }
    assert.equal(asked("get_public_species_sightings_all").length, 1);
    assert.deepEqual([journal.length, warnings], [41, []], "with no second try, and no complaint in the log");
});

// MARK: The Ark's event log

const born = (id: number, at: number, extra: Args = {}): LogRow => ({id, at: iso(at), kind: "birth", species_profile_id: "s1", animal: {id: `b${id}`, species_profile_id: "s1", model_slug: "zebra", status: "present", island: "wild"}, ...extra});

test("the public event log: no further back than 30 days, and what did not come is not \"nothing happened\"", async () => {
    db.log = [born(1, now - 60 * DAY), born(2, now - HOUR)];
    const whole = await readEvents(now - 90 * DAY);
    assert.deepEqual(whole.events.map((row) => row.id), [2]);
    assert.equal(whole.more, false);
    assert.ok(whole.heartsRules, "the server's rule for a heart is passed on");
    const quiet = await readEvents(now - MINUTE);
    assert.deepEqual([quiet.events, quiet.more, quiet.available], [[], false, true], "a quiet minute is an answer");
    db.log = Array.from({length: 1200}, (_, i) => born(i, now - HOUR + i));
    // (The database may say the rule on the first page only.)
    onCall = ({args}, index) => index ? json({...page(db.log, args), hearts_rules: undefined}) : undefined;
    calls = [];
    const long = await readEvents(now - 2 * HOUR);
    assert.equal(long.events.length, 1000, "five pages of 200");
    assert.deepEqual([long.more, Boolean(long.heartsRules)], [true, true]);
    // A failure is nobody's to keep; that there is no such function is, for a minute.
    onCall = () => json(null);
    assert.deepEqual(await readEvents(now - DAY), {kept: "no-store", events: [], available: false});
    onCall = () => undefined;
    db.down.add("voyage_events_since_v1");
    assert.deepEqual(await readEvents(now - DAY), {kept: "no-store", events: [], available: false});
    db.absent.add("voyage_events_since_v1");
    assert.deepEqual(await readEvents(now - DAY), {kept: "public, s-maxage=60", events: [], available: false});
});

test("the public event log: a later page that failed gives what was read, and says there is more", async () => {
    db.log = Array.from({length: 500}, (_, i) => born(i, now - HOUR + i));
    onCall = (_call, index) => index === 1 ? timedOut() : undefined;
    const body = await readEvents(now - 2 * HOUR);
    assert.deepEqual([body.events.length, body.more, body.available], [200, true, true]);
    // An answer that does not move on is not followed round and round.
    calls = [];
    onCall = ({args}) => json({...page(db.log, args), next_since: args.p_since});
    assert.deepEqual([(await readEvents(now - 2 * HOUR)).events.length, calls.length], [200, 1]);
});

test("the home page's Ark: nobody's name leaves it, and a birth is counted once", async () => {
    const landing = fresh<Landing>("@/data/ark-landing");
    db.log = [born(1, now - 5 * HOUR), born(2, now - 4 * HOUR), {...born(3, now - 3 * HOUR), kind: "courting"}, born(4, now - 30 * HOUR)].sort((a, b) => a.at.localeCompare(b.at));
    assert.doesNotMatch(await landing.readArkLandingSnapshotBody() ?? "", /@ana|"mine":true/);
    const summary = await landing.readArkLandingSummary();
    assert.equal(summary.today?.births, 2);
    assert.equal(summary.yesterday?.births, 1);
    assert.deepEqual(summary.hunt, {state: "counting"});
    // Two minutes on: only what is new is read, and a row that comes again is not counted again.
    now += 2 * MINUTE;
    db.log.push(born(5, now - MINUTE));
    calls = [];
    onCall = ({name}) => name === "voyage_events_since_v1" ? json({events: db.log.slice(-3), next_since: db.log.at(-1)!.at, more: false}) : undefined;
    assert.equal((await landing.readArkLandingSummary()).today?.births, 3);
    assert.deepEqual(asked("voyage_events_since_v1").map((call) => call.args.p_since), [db.log[3].at], "from the last row it had");
});

/** A log as mixed as the real one: every tenth row changes who is aboard, the rest are courting and the like. */
const mixedLog = (rows: number, from: number, to: number): LogRow[] => Array.from({length: rows}, (_, i) => {
    const kind = i % 10 ? "courting" : ["birth", "arrival", "death_old", "eaten", "meal"][(i / 10) % 5];
    const animal = {id: `m${i}`, species_profile_id: "s1", model_slug: "zebra", status: kind === "death_old" ? "died_old" : kind === "eaten" ? "eaten" : "present", island: "wild"};
    return {id: 10_000 + i, at: iso(from + Math.floor(((to - from) * i) / rows)), kind, species_profile_id: "s1", animal, ...(kind === "meal" ? {other: {id: `prey${i}`, species_profile_id: "s2"}} : {})};
});

test("the last week of the Ark: only the rows that count, a page after a page, and the same figures as the whole log", async () => {
    const {readArkEventsWindow} = require("@/data/ark-events-window") as Week;
    const {arkSpeciesTrends} = require("@/lib/ark-species-trend") as typeof import("@/lib/ark-species-trend");
    const {arkReadEvents} = require("@/lib/ark-rankings") as typeof import("@/lib/ark-rankings");
    db.absent.clear();
    db.log = mixedLog(120_000, now - 6 * DAY, now);
    const week = await readArkEventsWindow();
    assert.equal(week?.complete, true);
    assert.equal(week?.events.length, 12_000, "past what one page holds");
    assert.equal(asked("voyage_population_events_v1")[0].args.p_since, iso(Math.floor(now / DAY) * DAY - 7 * DAY), "from the midnight seven days back");
    assert.equal(asked("voyage_events_since_v1").length, 0, "the whole log is not read for it");
    assert.deepEqual(arkSpeciesTrends(week?.events, () => null), arkSpeciesTrends(db.log, () => null));
    assert.deepEqual(arkReadEvents(week?.events), arkReadEvents(db.log));

    // An hour and a half on, forty pages ask at once: they get the kept week, behind it one read goes page by page.
    now += 90 * MINUTE;
    calls = [];
    peak = 0;
    const answers = await Promise.all(Array.from({length: 40}, () => readArkEventsWindow()));
    assert.ok(answers.every((answer) => answer === week));
    await settle();
    assert.deepEqual([asked("voyage_population_events_v1").length, peak], [3, 1]);
    assert.notEqual(await readArkEventsWindow(), week, "and then the new one");
});

test("the last week of the Ark where the database cannot give it yet: nothing is said, and the log is left alone", async () => {
    const {readArkEventsWindow} = require("@/data/ark-events-window") as Week;
    db.log = mixedLog(20_000, now - 6 * DAY, now);
    for (let i = 0; i < 30; i++) assert.equal(await readArkEventsWindow(), null);
    assert.deepEqual([calls.length, asked("voyage_events_since_v1").length], [1, 0]);
    assert.deepEqual(warnings, [], "it is expected until the function is there, so the log stays quiet");
});

test("the last week of the Ark, cut off part way: never passed on as the whole week, and asked again soon", async () => {
    const {readArkEventsWindow} = require("@/data/ark-events-window") as Week;
    db.absent.clear();
    db.log = mixedLog(120_000, now - 6 * DAY, now);
    onCall = (_call, index) => index === 1 ? timedOut() : undefined;
    assert.equal(await readArkEventsWindow(), null);
    now += MINUTE;
    onCall = () => undefined;
    assert.equal((await readArkEventsWindow())?.events.length, 12_000);
    assert.notEqual((await readArkEventsWindow(30))?.since, (await readArkEventsWindow())?.since, "another span is another answer");
    // Nor when it is longer than the pages it is read in, or comes without rows.
    clearPublicReads();
    onCall = () => json(null);
    assert.equal(await readArkEventsWindow(), null);
    clearPublicReads();
    onCall = () => undefined;
    db.log = Array.from({length: 40_500}, (_, i) => born(i, now - 2 * DAY + i));
    assert.equal(await readArkEventsWindow(), null);
    assert.ok(warnings.some((line) => line.includes("longer than")));
});

test("the home page's Ark counts the same from the rows that count as from the whole log, in far fewer reads", async () => {
    db.log = mixedLog(15_000, now - 3 * DAY, now);
    const before = await fresh<Landing>("@/data/ark-landing").readArkLandingSummary();
    const whole = asked("voyage_events_since_v1").length;
    calls = [];
    db.absent.clear();
    const after = await fresh<Landing>("@/data/ark-landing").readArkLandingSummary();
    assert.ok((before.today?.births ?? 0) > 50 && (before.series?.total.length ?? 0) > 10);
    assert.deepEqual(after, before);
    assert.deepEqual([whole, asked("voyage_events_since_v1").length, asked("voyage_population_events_v1").length], [30, 0, 1]);
});

test("the home page's Ark: a read that failed part way goes on from there, and no row is counted twice", async () => {
    const landing = fresh<Landing>("@/data/ark-landing");
    db.log = Array.from({length: 1500}, (_, i) => born(20_000 + i, now - 5 * HOUR + i));
    onCall = (call) => call.name === "voyage_events_since_v1" && asked(call.name).length === 2 ? timedOut() : undefined;
    assert.equal((await landing.readArkLandingSummary()).today, null, "half a log is not the day");
    onCall = () => undefined;
    calls = [];
    now += 2 * MINUTE;
    assert.equal((await landing.readArkLandingSummary()).today?.births, 1500);
    assert.equal(asked("voyage_events_since_v1").length, 2, "only the two pages it had not read");
    assert.equal(asked("voyage_population_events_v1").length, 0, "and the function that is not there yet is looked for once an hour");
});

test("the home page's Ark: a slow minute of the counted log is waited out; one that keeps failing gives way to the whole log", async () => {
    const landing = fresh<Landing>("@/data/ark-landing");
    const births = async () => (await landing.readArkLandingSummary()).today?.births ?? null;
    db.absent.clear();
    db.down.add("voyage_population_events_v1");
    db.log = Array.from({length: 700}, (_, i) => born(i, now - 5 * HOUR + i));
    for (let minute = 0; minute < 3; minute++) {
        assert.equal(await births(), null);
        now += 2 * MINUTE;
    }
    assert.equal(asked("voyage_events_since_v1").length, 0, "the whole history is not started on for one slow minute");
    assert.equal(await births(), 700);
    assert.equal(asked("voyage_events_since_v1").length, 2);
    // Within the hour it is the whole log, from where it was; then the counted one is tried again.
    now += HOUR;
    db.down.clear();
    db.log.push(born(900, now - MINUTE));
    calls = [];
    assert.equal(await births(), 701);
    assert.deepEqual([asked("voyage_events_since_v1").length, asked("voyage_population_events_v1").length], [0, 1]);
});

// MARK: The shared cache

test("a burst of readers is one read, and a refresh that fails keeps the good answer", async () => {
    let t = 0, reads = 0;
    const load = async () => {
        reads++;
        return "good";
    };
    await Promise.all([1, 2, 3].map(() => cachedPublicRead("k", 1000, load, undefined, () => t)));
    assert.equal(reads, 1);
    t = 5000;
    const failing = async () => {
        throw new Error("down");
    };
    assert.equal(await cachedPublicRead<string>("k", 1000, failing, undefined, () => t), "good");
    await settle();
    assert.equal(await cachedPublicRead<string>("k", 1000, failing, undefined, () => t), "good");
});

test("a read that keeps failing is asked for less and less often, until it answers", async () => {
    const asks: number[] = [];
    let t = 0, answers = false;
    const load = async () => (asks.push(t / 1000), answers ? "good" : null);
    for (; t <= HOUR / 2; t += 10_000) await cachedPublicRead("slow", HOUR, load, undefined, () => t);
    assert.deepEqual(asks, [0, 30, 90, 210, 450, 750, 1050, 1350, 1650], "and at least every five minutes, so that it is right again soon after an outage");
    answers = true;
    t = 5 * HOUR;
    assert.equal(await cachedPublicRead("slow", HOUR, load, undefined, () => t), "good");
    answers = false;
    asks.length = 0;
    for (t += HOUR; t <= 6 * HOUR + 40_000; t += 10_000) await cachedPublicRead("slow", HOUR, load, undefined, () => t).then(settle);
    assert.deepEqual(asks, [6 * 3600, 6 * 3600 + 30], "and starts from the short wait again");
});

test("a list that changes every half minute is asked for as often while it fails, so it is right again as soon as the database is", async () => {
    const asks: number[] = [];
    let t = 0;
    const load = async () => (asks.push(t / 1000), null);
    for (; t <= 4 * MINUTE; t += 10_000) await cachedPublicRead("crises", 30_000, load, undefined, () => t);
    assert.deepEqual(asks, [0, 30, 60, 90, 120, 150, 180, 210, 240]);
    asks.length = 0;
    for (t = 0; t <= 4 * MINUTE; t += 10_000) await cachedPublicRead("carcasses", MINUTE, load, undefined, () => t);
    assert.deepEqual(asks, [0, 30, 90, 150, 210], "one kept a minute: every minute");
});

// MARK: The sitemap

/** Shared posts, the newest first; every third is a video. */
const posts = (count: number, from: number, step = MINUTE) => Array.from({length: count}, (_, i) => ({
    capture_id: `c${i}`, feed_activity_at: iso(from - i * step), capture_created_at: iso(from - i * step),
    media_assets: [i % 3 ? {media_kind: "photo", storage_path: "a.jpg", mime_type: "image/jpeg"} : {media_kind: "video", storage_path: "a.mp4", mime_type: "video/mp4"}]
}));

test("the sitemap holds the newest shared posts, every guide and the species pages, each once", async () => {
    const {buildSitemapEntries} = require("@/lib/build-sitemap") as typeof import("@/lib/build-sitemap");
    db.feed = posts(450, now - HOUR);
    db.guides = [guide(1, ["wolf"], now - DAY), guide(2, ["bear"], now - 2 * DAY)];
    const urls = (await buildSitemapEntries()).entries.map((entry) => entry.url);
    assert.equal(urls.filter((url) => /\/p\/capture-c\d+$/.test(url)).length, 400);
    assert.ok(urls.some((url) => url.endsWith("/p/capture-c0")), "the newest post");
    assert.ok(!urls.some((url) => url.endsWith("/p/capture-c449")), "not the oldest");
    assert.equal(urls.filter((url) => url.includes("/guides/")).length, 2);
    assert.ok(urls.filter((url) => /\/animals\/[a-z0-9-]+$/.test(url)).length > 1500);
    assert.equal(new Set(urls).size, urls.length);
});

test("the sitemap's posts are the newest there are, however quiet the month, and never the whole feed at once", async () => {
    const {getDiscoverCapturePostsForSitemap} = require("@/data/discover-timeline") as Feed;
    const reads = () => asked("discover_feed_v1").map((call) => call.query.get("feed_activity_at"));
    // A busy month: one read, of that month.
    db.feed = posts(3000, now - HOUR, 2 * HOUR).reverse();
    const busy = await getDiscoverCapturePostsForSitemap(300);
    assert.deepEqual([busy.length, busy[0].postId, busy[299].postId], [300, "capture-c0", "capture-c299"]);
    assert.equal(busy[0].date, iso(now - HOUR));
    assert.deepEqual(busy.slice(0, 4).map((post) => post.hasVideoMedia), [true, false, false, true]);
    assert.deepEqual(reads(), [`gte.${iso(Math.floor(now / DAY) * DAY - 30 * DAY)}`]);
    // The same question all day, so the answer Next keeps for a day is the answer to it.
    now += HOUR;
    await getDiscoverCapturePostsForSitemap(300);
    assert.equal(String(calls[1].query), String(calls[0].query));
    // A quiet year: further back until there are enough, or there is no more.
    calls = [];
    db.feed = posts(60, now - 20 * DAY, 5 * DAY);
    assert.equal((await getDiscoverCapturePostsForSitemap(50)).length, 50);
    assert.equal(reads().length, 3);
    // Going further back fails: the month's posts are fewer than asked for, but they are the newest.
    calls = [];
    onCall = (_call, index) => index ? timedOut() : undefined;
    assert.equal((await getDiscoverCapturePostsForSitemap(50)).length, 3);
});

/** One file of the sitemap as the site answers for it; null where making it fails, and Next goes on with the one it has. */
async function sitemapFile(name: string): Promise<{status: number; xml: string; urls: string[]} | null> {
    type Route = {GET(request: Request, at: {params: {file: string}}): Promise<Response>};
    let route: Route;
    try {
        route = require(name === "index" ? "@/app/sitemap.xml/route" : `@/app/sitemaps/${name}.xml/route`) as Route;
    } catch {
        route = require("@/app/sitemaps/[file]/route") as Route;
    }
    const response = await route.GET(new Request("https://x.test/sitemap"), {params: {file: `${name}.xml`}}).catch(() => null);
    const xml = await response?.text() ?? "";
    return response && {status: response.status, xml, urls: Array.from(xml.matchAll(/<loc>([^<]+)</g), (match) => match[1])};
}
const {SITEMAP_SECTIONS} = require("@/lib/sitemap-sections") as typeof import("@/lib/sitemap-sections");
const sectionsNamed = async () => (await sitemapFile("index"))?.urls.map((url) => url.replace(/.*\/|\.xml/g, ""));
/** The day the sitemap gives for an address: "" where it gives none, null where it does not list it. */
const dayOf = (file: {xml: string} | null, path: string) => new RegExp(`<loc>[^<]*${path}</loc>(?:<lastmod>([^<T]+))?`).exec(file?.xml ?? "")?.slice(1).map((day) => day ?? "")[0] ?? null;

/** A post or page as the admin saves it. */
const written = (slug: string, extra: Args = {}, payload: Args = {}): Args => ({
    id: uuid(700), content_type: "blog", slug, is_published: true, created_at: iso(now - DAY), updated_at: iso(now - DAY), ...extra,
    payload: {slug, title: `About ${slug}`, description: "A few words.", publishedAt: "2026-12-01", updatedAt: "2026-12-20", readingMinutes: 3, featuredImage: {src: "/a.webp", alt: "a"}, sections: [{title: "One", paragraphs: ["The whole text."]}], ...payload}
});
const video = (type: string, slug: string, extra: Args = {}): Args => ({
    id: uuid(701), source_type: type, source_slug: slug, source_title: slug, video_path: "a.mp4", poster_path: "a.jpg", plan: {title: "The whole plan."}, published_at: "2026-12-19T10:00:00+00:00", archived_at: null, ...extra
});
const {lessons: LESSON_PAGES} = require("@/data/published-seo-slugs.json") as {lessons: string[]};
const lesson = (slug: string): Args => ({landing_page_slug: slug, display_name: slug, normalized_identity_key: slug.replace(/-/g, "_"), principle_name: "Patience", core_lesson: "Wait."});
/** A server that has just started: it has made no sitemap yet, and read no lessons, which it keeps for good. */
const restart = () => {
    for (const id of Object.keys(require.cache)) if (/sitemap|species-behavior-lessons/.test(id)) delete require.cache[id];
};
/** A database with something for every section, each list with one row the others do not have. */
const everything = () => {
    restart();
    Object.assign(db, {
        feed: posts(450, now - HOUR), guides: [guide(1, ["wolf"], now - DAY)], lessons: LESSON_PAGES.map(lesson),
        written: [written("how-wolves-howl"), written("our-story", {content_type: "page"})], videos: [video("ranking", "biggest-animals")]
    });
};
/** The list each section needs, and an address of it that only the list has. The others need none. */
const LISTED: Record<string, {list: string; path: string}> = {
    pages: {list: "admin_content_entries", path: "/our-story"}, blog: {list: "admin_content_entries", path: "/blog/how-wolves-howl"}, videos: {list: "admin_content_videos", path: "/videos/ranking/biggest-animals"},
    powers: {list: "species_catalog_v1", path: "/animal-powers/abyssinian-cat"}, captures: {list: "discover_feed_v1", path: "/p/capture-c399"}, locations: {list: "get_public_wildlife_guides", path: "/guides/[^<]*"}
};
/** The sections that are not made without it. (The site's own pages are: a build makes them without the admin's.) */
const LEFT_OUT = Object.keys(LISTED).filter((section) => section !== "pages");

test("the sitemap lists what the admin has published: every post and page that shows, and every video's own page", async () => {
    const {getIndexedBlogPosts} = require("@/data/blog") as typeof import("@/data/blog");
    const {getManagedBlogPosts, getManagedPages} = require("@/lib/admin-content") as typeof import("@/lib/admin-content");
    const {listPublishedContentVideos} = require("@/lib/content-video/store") as typeof import("@/lib/content-video/store");
    // (One of the site's own that the admin changed since: of two versions the later is listed.)
    const ours = getIndexedBlogPosts().find((post) => (post.updatedAt ?? post.publishedAt) < "2026-12-20")!;
    db.written = [
        written("how-wolves-howl"), written("never-updated", {}, {updatedAt: undefined}), written("no-day", {}, {updatedAt: "soon", publishedAt: "2026-12-01"}), written(ours.slug),
        written("a-draft", {is_published: false}), written("no-picture", {}, {featuredImage: {src: ""}}), written("no-text", {}, {sections: undefined}), written("null-text", {}, {sections: null}), written("no-title", {}, {title: null}),
        written("our-story", {content_type: "page"}), written("a-page-in-the-making", {content_type: "page", is_published: false})
    ];
    db.videos = [
        video("ranking", "biggest-animals"), video("blog", "wolf-symbolism"),
        video("carousel", "no-such-kind"), video("scan", "withdrawn", {archived_at: iso(now)}), video("scan", "not-out-yet", {published_at: null}), video("scan", "no-file", {video_path: null}), video("scan", "no-poster", {poster_path: null})
    ];
    const blog = await sitemapFile("blog"), pages = await sitemapFile("pages"), videos = await sitemapFile("videos");
    assert.deepEqual(["how-wolves-howl", "never-updated", "no-day", ours.slug].map((slug) => dayOf(blog, `/blog/${slug}`)), ["2026-12-20", "2026-12-01", "", "2026-12-20"]);
    assert.deepEqual(["/our-story", "/a-page-in-the-making", "/animals"].map((path) => dayOf(pages, path)), ["2026-12-20", null, ""]);
    assert.deepEqual(["/videos", "/videos/ranking/biggest-animals", "/videos/blog/wolf-symbolism"].map((path) => dayOf(videos, path)), ["", "2026-12-19", "2026-12-19"]);
    // The same as the site's own readers find, which fetch the whole texts and plans.
    const ends = (paths: string[]) => paths.sort();
    const posts = (await getManagedBlogPosts()).map((post) => post.slug), inBlog = blog!.urls.map((url) => url.split("/blog/")[1]);
    assert.deepEqual(ends(inBlog.filter((path) => !path.startsWith("page/"))), ends(posts));
    assert.deepEqual(inBlog.filter((path) => path.startsWith("page/")), Array.from({length: Math.ceil(posts.length / 12) - 1}, (_, n) => `page/${n + 2}`), "and the pages of the list behind its first");
    assert.deepEqual(ends(videos!.urls.flatMap((url) => url.split("/videos/")[1] ?? [])), ends((await listPublishedContentVideos()).filter((row) => row.posterUrl && row.slug !== "no-such-kind").map((row) => `${row.type}/${row.slug}`)));
    assert.deepEqual((await getManagedPages()).map((page) => page.slug), ["our-story"]);
});

test("the sitemap asks for addresses and days, never for the texts and plans", async () => {
    everything();
    const answers: string[] = [];
    onCall = (call) => {
        const response = answer(call);
        void response.clone().text().then((text) => answers.push(text));
        return response;
    };
    for (const section of ["blog", "pages", "videos"]) await sitemapFile(section);
    await settle();
    assert.equal(answers.length, 3);
    assert.doesNotMatch(answers.join(), /The whole (text|plan)/);
    assert.equal(limits.length, 3, "and none is waited for without end");
    // Of the database itself, where the server makes the file every time: Next would hand out the list of the visit before. (The pages'
    // file is one that Next keeps, and a read past its cache would undo that.)
    assert.deepEqual(calls.map((call) => call.init.cache ?? call.init.next?.revalidate), ["no-store", 300, "no-store"]);
});

test("a release's build has no key for what the admin writes: it leaves the blog and the videos to the server, which has them from the first request on", async () => {
    everything();
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    await inBuild(async () => {
        for (const section of SITEMAP_SECTIONS) assert.equal((await sitemapFile(section))?.status, ["blog", "videos"].includes(section) ? 503 : 200, section);
        assert.deepEqual(await sectionsNamed(), [...SITEMAP_SECTIONS]);
        // The build knows the site's own posts and their days, but not the newest: the index makes no day up for them.
        const index = await sitemapFile("index");
        assert.deepEqual(["blog", "videos", "pages", "species", "captures"].map((section) => Boolean(dayOf(index, `/sitemaps/${section}.xml`))), [false, false, true, true, true]);
        // The home page and the like wait for nobody. (The admin's own pages come with the next making of the file, on the server.)
        assert.equal(dayOf(await sitemapFile("pages"), "/our-story"), null);
    }).finally(() => { process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key"; });
    now += 2 * HOUR;
    for (const section of ["blog", "videos", "pages"]) assert.notEqual(dayOf(await sitemapFile(section), LISTED[section].path), null, section);
});

test("a section needs its own list and no other: it is the same made alone as with the rest, and asks for nothing more", async () => {
    everything();
    const {buildSitemapEntries} = require("@/lib/build-sitemap") as typeof import("@/lib/build-sitemap");
    const {partitionSitemap} = require("@/lib/sitemap-sections") as typeof import("@/lib/sitemap-sections");
    // (The index is made of all, but for what the admin writes, which its build cannot read.)
    const {entries, unread} = await buildSitemapEntries(), whole = partitionSitemap(entries);
    assert.deepEqual(unread, ["blog", "videos"]);
    assert.equal(asked("admin_content_videos").length, 0);
    for (const section of SITEMAP_SECTIONS) {
        restart();
        clearPublicReads();
        calls = [];
        const alone = await sitemapFile(section);
        if (!unread.includes(section)) assert.deepEqual(alone?.urls, whole[section].map((entry) => entry.url), section);
        // (With the lessons come their examples, from two more tables.)
        const asks = [...new Set(calls.map((call) => call.name))].filter((name) => section !== "powers" || name === "species_catalog_v1");
        assert.deepEqual(asks, LISTED[section] ? [LISTED[section].list] : [], section);
        if (LISTED[section]) assert.notEqual(dayOf(alone, LISTED[section].path), null, `${section} has its list`);
        if (section === "powers") assert.ok(alone?.urls.some((url) => url.includes("/qualities/")), "and the qualities, which come from the lessons too");
    }
});

test("every section of the sitemap has one route: its own if it needs a list, so that a build without the list leaves out no other", () => {
    const {generateStaticParams} = require("@/app/sitemaps/[file]/route") as typeof import("@/app/sitemaps/[file]/route");
    const shared = generateStaticParams().map(({file}) => file.replace(".xml", ""));
    assert.deepEqual([...shared, ...LEFT_OUT].sort(), [...SITEMAP_SECTIONS].sort());
    // (What the admin writes is not even tried in a build: Next asks a dynamic route only on the server.)
    for (const section of LEFT_OUT) assert.equal((require(`@/app/sitemaps/${section}.xml/route`) as {dynamic?: string}).dynamic, ["blog", "videos"].includes(section) ? "force-dynamic" : undefined, section);
});

test("a file of the sitemap is made once an hour, however often it is asked for", async () => {
    everything();
    assert.deepEqual(await sectionsNamed(), [...SITEMAP_SECTIONS]);
    calls = [];
    await Promise.all(SITEMAP_SECTIONS.flatMap((section) => [section, section]).map(sitemapFile));
    now += 50 * MINUTE;
    assert.equal((await sitemapFile("captures"))?.urls.filter((url) => url.includes("/p/capture-")).length, 400);
    assert.deepEqual([asked("discover_feed_v1").length, asked("admin_content_videos").length, asked("admin_content_entries").length], [1, 1, 2]);
    now += 20 * MINUTE;
    await sitemapFile("species");
    assert.equal(asked("discover_feed_v1").length, 1);
    await sitemapFile("captures");
    assert.equal(asked("discover_feed_v1").length, 2);
});

test("a section short of its list is never published: a build leaves it to the server, a server keeps the file it has, and the others are made", async () => {
    everything();
    const lists = [...new Set(Object.values(LISTED).map(({list}) => list))];
    for (const unreadable of [lists, ...lists.map((list) => [list])]) {
        // (All of them, with everything unreadable; else those that need the list, and one that does not.)
        const without = Object.keys(LISTED).filter((section) => unreadable.includes(LISTED[section].list)), looked = unreadable === lists ? SITEMAP_SECTIONS : [...without, "species"];
        for (const list of unreadable) db.down.add(list);
        restart();
        clearPublicReads();
        await inBuild(async () => {
            for (const section of looked) assert.equal((await sitemapFile(section))?.status, section !== "pages" && without.includes(section) ? 503 : 200, `${section}, without ${unreadable}`);
            // The index names them all, and makes up no day for one it could not read. (The powers never have one.)
            assert.deepEqual(await sectionsNamed(), [...SITEMAP_SECTIONS]);
            const index = await sitemapFile("index");
            for (const section of LEFT_OUT) assert.equal(dayOf(index, `/sitemaps/${section}.xml`) === "", ["powers", "blog", "videos"].includes(section) || without.includes(section), section);
        });
        for (const section of without) assert.ok(section === "pages" || warnings.some((line) => line.includes(section)), `the log says ${section}`);
        restart();
        clearPublicReads();
        for (const section of looked) assert.equal((await sitemapFile(section))?.status, without.includes(section) ? undefined : 200, `${section}, without ${unreadable}, on a server`);
        assert.equal(await sitemapFile("index") === null, unreadable.some((list) => list !== "admin_content_videos"), "nor is a good index replaced by one that knows less");
        // The database answers again, and so does the sitemap: it does not wait the hour that a whole file is kept.
        db.down.clear();
        now += MINUTE;
        for (const section of without) assert.notEqual(dayOf(await sitemapFile(section), LISTED[section].path), null, section);
        assert.deepEqual(await sectionsNamed(), [...SITEMAP_SECTIONS]);
    }
});

test("a list that cannot be read any more: its section goes on with the last one for up to a day, and asks again every minute", async () => {
    everything();
    const {list, path} = LISTED.blog, whole = async () => dayOf(await sitemapFile("blog"), path) !== null;
    assert.ok(await whole());
    const start = now;
    db.down.add(list);
    calls = [];
    // Asked for every 20 seconds, three minutes long, once in every hour of the day.
    for (let hour = 1; hour < 23; hour++) for (let i = 0; i < 9; i++) {
        now = start + hour * HOUR + (hour + 1) * MINUTE + i * 20_000;
        assert.ok(await whole(), iso(now));
    }
    assert.equal(asked(list).length, 22 * 3);
    assert.ok(warnings.some((line) => line.includes("blog goes on with its last list")));
    // After a day it is an error, which a search engine tries again: not an old list for good.
    now = start + 24 * HOUR + MINUTE;
    assert.equal(await sitemapFile("blog"), null);
    // And what was written in the meantime is there as soon as the database is.
    db.written.push(written("written-in-the-meantime"));
    db.down.clear();
    assert.equal(dayOf(await sitemapFile("blog"), "/blog/written-in-the-meantime"), "2026-12-20");
    now += 2 * HOUR;
    db.down.add(list);
    assert.ok(await whole());
    db.written.push(written("written-later"));
    db.down.clear();
    now += MINUTE;
    assert.equal(dayOf(await sitemapFile("blog"), "/blog/written-later"), "2026-12-20", "a minute after a short outage, not an hour");
});

test("the animal powers: a read that failed is not kept, and one that did not is", async () => {
    everything();
    const powers = fresh<typeof import("@/data/species-behavior-lessons")>("@/data/species-behavior-lessons");
    db.down.add("species_catalog_v1");
    await assert.rejects(powers.readBehaviorLessonIndex());
    assert.ok(Number(asked("species_catalog_v1")[0].init.next?.revalidate) <= 300, "and is made again within minutes: Next keeps a page for as long as its shortest read");
    db.down.clear();
    calls = [];
    limits.length = 0;
    const [all, again] = await Promise.all([powers.readBehaviorLessonIndex(), powers.readBehaviorLessonIndex()]);
    assert.ok(all.length > 2000);
    assert.equal(again, all);
    now += 3 * DAY;
    assert.equal(await powers.readBehaviorLessonIndex(), all);
    assert.equal(asked("species_catalog_v1").length, Math.floor(LESSON_PAGES.length / 1000) + 1, "one reading, page after page");
    assert.equal(limits.length, calls.length, "and nothing in it is waited for without end");
});

test("a slip while the sitemap is made is not a failure: it is asked again", async () => {
    db.feed = posts(450, now - HOUR);
    db.guides = [guide(1, ["wolf"], now - DAY)];
    // (The guides, which a visitor may be waiting for elsewhere, are tried again only in a build.)
    const slipped = new Set<string>();
    onCall = (call) => !slipped.has(call.name) && slipped.add(call.name) ? timedOut() : undefined;
    assert.deepEqual(await inBuild(async () => [(await sitemapFile("captures"))?.status, (await sitemapFile("locations"))?.status]), [200, 200]);
    now += 2 * HOUR;
    slipped.delete("discover_feed_v1");
    assert.equal((await sitemapFile("captures"))?.urls.length, 400);
});

// MARK: The blog's front page

/** The page as a visitor gets it: its posts in order, how many it says there are, and its search words. */
async function frontPage(locale = "en") {
    const page = require("@/app/[locale]/(composited)/blog/(list)/page") as {default(at: {params: {locale: string}}): Promise<ReactElement>; generateMetadata(at: {params: {locale: string}}): Promise<{keywords?: string[]}>; generateStaticParams(): unknown[]};
    const [element, {keywords = []}] = await Promise.all([page.default({params: {locale}}), page.generateMetadata({params: {locale}})]);
    const html = renderToStaticMarkup(createElement(AppRouterContext.Provider, {value: {back() {}, forward() {}, refresh() {}, push() {}, replace() {}, prefetch() {}}}, element));
    return {html, keywords, posts: [...new Set(Array.from(html.matchAll(/href="(?:\/id)?\/blog\/([a-z0-9-]+)"/g), (match) => match[1]))], count: Number(/>(\d+)(?:<!-- -->)? stories</.exec(html)?.[1])};
}
/** A day later than every post of the site's own, so that the admin's stay the newest whatever is added to the site. */
const daysAfterOurs = (days: number) => {
    const {blogPosts} = require("@/data/blog") as typeof import("@/data/blog");
    return iso(Math.max(...blogPosts.map((post) => Date.parse(post.publishedAt))) + days * DAY).slice(0, 10);
};
const newestOfAll = async () => (await (require("@/lib/admin-content") as typeof import("@/lib/admin-content")).getManagedBlogPosts()).map((post) => post.slug);

test("the blog's front page shows the newest posts, what the admin wrote among them, from a release's first request on", async () => {
    const {generateStaticParams} = require("@/app/[locale]/(composited)/blog/(list)/page") as {generateStaticParams(): unknown[]};
    assert.deepEqual(generateStaticParams(), [], "a build has no key for the admin's posts: its copy missed them for a day, and Cloudflare kept it as long");
    const own = (await newestOfAll()).length;
    db.written = [
        written("how-wolves-howl", {}, {publishedAt: daysAfterOurs(3), title: "How \"wolves\" howl & why", readingMinutes: 7, searchIntents: ["why do wolves howl", 5], tags: ["wolves"]}),
        written("an-older-one", {}, {publishedAt: "2026-03-01"}), written("the-day-before", {}, {publishedAt: daysAfterOurs(2), tags: undefined, searchIntents: undefined, updatedAt: undefined}),
        written("a-draft", {is_published: false}, {publishedAt: daysAfterOurs(7)}), written("no-picture", {}, {publishedAt: daysAfterOurs(7), featuredImage: {src: ""}})
    ];
    for (const locale of ["en", "id"]) {
        const {html, keywords, posts, count} = await frontPage(locale);
        assert.deepEqual(posts, (await newestOfAll()).slice(0, 12), locale);
        assert.deepEqual(posts.slice(0, 2), ["how-wolves-howl", "the-day-before"]);
        assert.equal(count, own + 3);
        assert.ok(html.includes("How &quot;wolves&quot; howl &amp; why"));
        assert.match(html, /> · 7 \w|>7(<!-- -->)? \w/, "and how long it takes to read");
        assert.ok(keywords.includes("why do wolves howl") && keywords.every((word) => typeof word === "string"));
        assert.deepEqual(html.match(/.{60}(undefined|\bnull\b|NaN).{20}/), null);
    }
});

test("a post saved with something odd in it does not take the blog's front page down, nor the other posts off it", async () => {
    db.written = [
        written("how-wolves-howl", {}, {publishedAt: daysAfterOurs(3)}), written("no-day-at-all", {}, {publishedAt: undefined}), written("a-day-to-come", {}, {publishedAt: "soon"}),
        written("odd-words", {}, {publishedAt: daysAfterOurs(2), tags: null, searchIntents: [null, {}, "howling"], author: null, featuredImage: {src: "https://elsewhere.invalid/a.png"}}),
        written("words-in-one", {}, {publishedAt: daysAfterOurs(1), searchIntents: "why wolves howl"})
    ];
    const {posts, keywords} = await frontPage();
    assert.deepEqual(posts.slice(0, 3), ["how-wolves-howl", "odd-words", "words-in-one"]);
    assert.equal(posts.length, 12);
    assert.ok(keywords.includes("howling") && keywords.includes("why wolves howl") && keywords.every((word) => typeof word === "string"));
    const {getManagedBlogPost} = require("@/lib/admin-content") as typeof import("@/lib/admin-content");
    assert.deepEqual((await getManagedBlogPost("words-in-one"))?.searchIntents, ["why wolves howl"], "and its own page is there too");
});

test("the blog's front page asks for what its cards show, never for the texts, and waits for nothing without end", async () => {
    db.written = [written("how-wolves-howl", {}, {publishedAt: daysAfterOurs(3)}), written("our-story", {content_type: "page"})];
    const answers: string[] = [];
    onCall = (call) => {
        const response = answer(call);
        void response.clone().text().then((text) => answers.push(text));
        return response;
    };
    assert.equal((await frontPage()).posts[0], "how-wolves-howl");
    await settle();
    assert.ok(calls.length >= 2 && calls.length <= 4, `${calls.length} reads`);
    assert.doesNotMatch(answers.join(), /The whole text/);
    assert.equal(limits.length, calls.length);
    assert.ok(calls.every((call) => Number(call.init.next?.revalidate) <= 300), "Next, and so Cloudflare, keeps a page for as long as its shortest read");
});

test("an article or page of the admin's is not taken for gone because the database answers late", async () => {
    // (Cut short, it would be "not found", and Next would keep that in the good one's place.)
    db.written = [written("how-wolves-howl"), written("our-story", {content_type: "page"})];
    const {getManagedBlogPost, getManagedPage, getManagedBlogPosts} = require("@/lib/admin-content") as typeof import("@/lib/admin-content");
    const [article, managed, all] = await Promise.all([getManagedBlogPost("how-wolves-howl"), getManagedPage("our-story"), getManagedBlogPosts()]);
    assert.ok(article && managed && all.some((post) => post.slug === "how-wolves-howl"));
    assert.deepEqual([calls.length, limits.length], [3, 0]);
});

test("an article is gone only when the database says so: one that cannot be read is an error, which leaves its page up", async () => {
    type At = {params: {locale: string; slug: string}};
    const page = require("@/app/[locale]/(composited)/blog/[slug]/page") as {default(at: At): Promise<unknown>; generateMetadata(at: At): Promise<{title?: unknown}>};
    /** Whose article the page shows, if any, and search engines are told of. */
    const ask = async (slug: string, locale: string) => {
        const [shown, told] = await Promise.allSettled([page.default({params: {locale, slug}}), page.generateMetadata({params: {locale, slug}})]);
        const title = told.status === "fulfilled" ? JSON.stringify(told.value.title ?? null) : "error";
        if (shown.status === "rejected") assert.ok(String(shown.reason).length < 500, "the log gets it at every try, every few seconds");
        if (shown.status === "rejected") return `${(shown.reason as {digest?: string}).digest === "NEXT_NOT_FOUND" ? "gone" : "error"}, ${title}`;
        return title.includes(`About ${slug}`) ? "the admin's" : /Axolotl/.test(title) ? "the site's own" : `up, ${title}`;
    };
    const GONE = "gone, null", ERROR = "error, error";
    const all = async () => {
        const [en, id] = await Promise.all(["en", "id"].map((locale) => Promise.all(["only-in-the-admin", "a-draft", "nowhere", "axolotl-symbolism"].map((slug) => ask(slug, locale)))));
        assert.deepEqual(en, id);
        return en;
    };
    db.written = [written("only-in-the-admin"), written("a-draft", {is_published: false}), written("axolotl-symbolism", {}, {updatedAt: "2099-01-01"})];
    assert.deepEqual(await all(), ["the admin's", GONE, GONE, "the admin's"]);
    // (The article's own words for five minutes, the lesson of its animal for a day.)
    const kept = calls.map((call) => Number(call.init.next?.revalidate));
    assert.ok(kept.every((seconds) => seconds > 0) && Math.min(...kept) <= 300, "one read that Next may not keep, and it refuses the page");
    db.down.add("admin_content_entries");
    assert.deepEqual(await all(), [ERROR, ERROR, ERROR, "the site's own"]);
    db.down.clear();
    onCall = () => new Response("[{\"slug\": \"only-in", {status: 200});
    assert.deepEqual(await all(), [ERROR, ERROR, ERROR, "the site's own"], "an answer cut off on its way says nothing either");
    onCall = () => new Response("<html>522".padEnd(7000), {status: 522});
    assert.deepEqual(await all(), [ERROR, ERROR, ERROR, "the site's own"], "nor does the page that a gateway sends in its place");
    onCall = () => {
        throw new TypeError("fetch failed");
    };
    assert.deepEqual(await all(), [ERROR, ERROR, ERROR, "the site's own"], "nor does a database that is not there");
    onCall = () => undefined;
    db.written = [];
    assert.deepEqual(await all(), [GONE, GONE, GONE, "the site's own"], "the admin has taken them down");
    // A copy of the site without the key, such as the image build, has nothing of the admin's to miss.
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    try {
        assert.deepEqual(await all(), [GONE, GONE, GONE, "the site's own"]);
    } finally {
        process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
    }
});

test("of an article that the site has too, the version changed last is shown, on its page and in every list", async () => {
    // (The admin's copy of the petrified giants, from July, hid the article as it was written anew in December.)
    const {getIndexedBlogPosts} = require("@/data/blog") as typeof import("@/data/blog");
    const {getManagedBlogPost, getManagedBlogPosts, getBlogCards} = require("@/lib/admin-content") as typeof import("@/lib/admin-content");
    const {blogCopy} = require("@/lib/machine-copies/blog") as typeof import("@/lib/machine-copies/blog");
    const {listEditablePosts} = require("@/lib/blog-generator/edit") as typeof import("@/lib/blog-generator/edit");
    const feed = require("@/app/[locale]/(composited)/blog/feed.xml/route") as {GET(request: Request, at: {params: {locale: string}}): Promise<Response>};
    const ours = getIndexedBlogPosts().find((post) => post.slug === "petrified-giants-animals-stone")!;
    const own = ours.updatedAt!.slice(0, 10), daysFromOwn = (days: number) => iso(Date.parse(own) + days * DAY).slice(0, 10);
    const saved = (updatedAt: string | undefined, extra: Args = {}) => written(ours.slug, extra, {title: "As the admin saved it", publishedAt: ours.publishedAt, updatedAt});
    /** What each reader finds: the title, and in the sitemap the day. */
    const everywhere = async () => {
        restart();
        const [page, posts, cards, copy, items, addresses, editable] = await Promise.all([
            getManagedBlogPost(ours.slug), getManagedBlogPosts(), getBlogCards(), blogCopy(ours.slug),
            feed.GET(new Request("https://animaldex.app/blog/feed.xml"), {params: {locale: "en"}}).then((response) => response.text()), sitemapFile("blog"), listEditablePosts()
        ]);
        const of = <T extends {slug: string}>(list: T[]) => list.filter((post) => post.slug === ours.slug);
        assert.deepEqual([of(posts).length, of(cards).length, of(editable).length], [1, 1, 1], "once in each list");
        const titles = [page!.title, of(posts)[0].title, of(cards)[0].title, /^title: "(.*)"$/m.exec(copy!)![1], items.includes("As the admin saved it") ? "As the admin saved it" : ours.title, of(editable)[0].title];
        assert.equal(new Set(titles).size, 1, titles.join(" | "));
        return [titles[0], dayOf(addresses, `/blog/${ours.slug}`)];
    };
    assert.deepEqual(await everywhere(), [ours.title, own], "nothing saved");
    db.written = [saved(daysFromOwn(-1))];
    assert.deepEqual(await everywhere(), [ours.title, own], "a copy older than the site's own text");
    db.written = [saved(undefined)];
    assert.deepEqual(await everywhere(), [ours.title, own], "and one never changed since the day it came out");
    db.written = [saved(own)];
    assert.deepEqual(await everywhere(), ["As the admin saved it", own], "on the same day the admin has the last word");
    db.written = [saved(daysFromOwn(1))];
    assert.deepEqual(await everywhere(), ["As the admin saved it", daysFromOwn(1)], "and from then on");
    db.written = [saved(daysFromOwn(1), {is_published: false})];
    assert.equal((await getManagedBlogPost(ours.slug))!.title, ours.title, "a draft is not shown");
});

test("the tiger and cheetah article says the same everywhere: on its page, on its card, in the feed and to a video", async () => {
    const {getManagedBlogPost, getManagedBlogPosts, getBlogCards} = require("@/lib/admin-content") as typeof import("@/lib/admin-content");
    const {MATCHUP_GUIDES} = require("@/data/matchup-guides") as typeof import("@/data/matchup-guides");
    assert.ok(MATCHUP_GUIDES.some((guide) => guide.slug === "tiger-vs-cheetah-speed"));
    const slug = "tiger-vs-cheetah", old = {description: "The cheetah is nearly twice as fast.", updatedAt: "2026-10-07"};
    db.written = [written(slug, {}, old)];
    restart();
    const [page, posts, cards, addresses] = await Promise.all([getManagedBlogPost(slug), getManagedBlogPosts(), getBlogCards(), sitemapFile("blog")]);
    const found = [page, posts.find((post) => post.slug === slug), cards.find((card) => card.slug === slug)];
    assert.deepEqual(new Set(found.map((post) => post!.description)).size, 1);
    assert.doesNotMatch(found[0]!.description, /twice as fast/);
    assert.deepEqual([...found.map((post) => post!.updatedAt), dayOf(addresses, `/blog/${slug}`)], Array(4).fill(found[0]!.updatedAt));
    assert.ok(found[0]!.updatedAt! > old.updatedAt);
    // What the admin changes later has its own day.
    db.written = [written(slug, {}, {...old, updatedAt: "2099-01-01"})];
    restart();
    assert.deepEqual([(await getManagedBlogPost(slug))!.updatedAt, dayOf(await sitemapFile("blog"), `/blog/${slug}`)], ["2099-01-01", "2099-01-01"]);
});

test("a save in the admin throws out its own page and the lists, never another article's: in an outage Next would have none to show", async () => {
    const {getManagedBlogPost, getManagedBlogPosts, getBlogCards, getManagedPage, getManagedPageImages, saveContentEntry} = require("@/lib/admin-content") as typeof import("@/lib/admin-content");
    const {getPublishedContentVideo, listPublishedContentVideos} = require("@/lib/content-video/store") as typeof import("@/lib/content-video/store");
    shim("@/lib/support-admin-auth", {isSupportAdminRequestAuthorized: async () => true});
    const {PATCH} = require("@/app/api/admin/content-videos/[id]/route") as {PATCH(request: Request, at: {params: {id: string}}): Promise<Response>};
    const reads: Record<string, () => Promise<unknown>> = {
        "the article": () => getManagedBlogPost("saved"), "another article": () => getManagedBlogPost("another"), "the blog": getBlogCards, "the feed": getManagedBlogPosts,
        "the page": () => getManagedPage("our-story"), "another page": () => getManagedPage("our-team"), "the pages' pictures": getManagedPageImages,
        "the article's video": () => getPublishedContentVideo("saved"), "another article's video": () => getPublishedContentVideo("another"), "the videos": listPublishedContentVideos
    };
    const tags: Record<string, string[]> = {};
    for (const [name, read] of Object.entries(reads)) {
        calls = [];
        await read();
        tags[name] = calls.flatMap((call) => call.init.next?.tags ?? []);
    }
    const after = async (act: () => Promise<unknown>) => {
        thrownOut.clear();
        await act();
        return Object.keys(tags).filter((name) => tags[name].some((tag) => thrownOut.has(tag)));
    };
    assert.deepEqual(await after(() => saveContentEntry("blog", "saved", {})), ["the article", "the blog", "the feed"]);
    assert.deepEqual(await after(() => saveContentEntry("page", "our-story", {})), ["the page", "the pages' pictures"]);
    db.videos = [video("blog", "saved", {status: "ready"})];
    for (const action of ["publish", "unpublish", "archive"]) {
        const press = async () => assert.equal((await PATCH(new Request("https://x.test", {method: "PATCH", body: JSON.stringify({action})}), {params: {id: uuid(701)}})).status, 200);
        assert.deepEqual(await after(press), ["the article's video", "the videos"], action);
    }
});

test("one article that cannot be read does not stop the run that makes videos: it goes on to another page", async () => {
    let started = "";
    shim("@/lib/content-video/runner", {contentVideoBusy: () => false, resumeStatus: () => "", startContentVideoJob: (id: string) => Boolean(started = id)});
    const {runAutoGenerate} = require("@/lib/content-video/auto-generate") as typeof import("@/lib/content-video/auto-generate");
    const sections = [1, 2].map((n) => ({title: `Part ${n}`, paragraphs: ["The whole text."], media: {type: "image", image: {src: `/images/${n}.webp`, alt: "a"}}}));
    db.written = [written("the-news", {}, {publishedAt: iso(now - HOUR), sections})];
    onCall = ({name, query}) => name === "admin_content_entries" && query.has("slug") ? timedOut() : undefined;
    const {acted, summary} = await runAutoGenerate();
    assert.ok(calls.some((call) => call.query.get("slug") === "eq.the-news"), "the news come first");
    assert.deepEqual([acted, started], [true, uuid(702)], summary);
});

test("the guides on the blog's front page have the picture that the admin gave them, or their own", async () => {
    const {answerPages} = require("@/data/answer-pages") as typeof import("@/data/answer-pages");
    const {html: before} = await frontPage();
    const guide = answerPages.find((page) => before.includes(`href="/${page.slug}"`) && before.includes(page.featuredImage.src.split("/").pop()!)) ?? assert.fail("no guide on the page");
    db.written = [written(guide.slug, {content_type: "page"}, {featuredImage: {src: "/images/from-the-admin.webp", alt: "Ours"}})];
    const {html} = await frontPage();
    assert.ok(!before.includes("from-the-admin.webp") && html.includes("from-the-admin.webp"));
    assert.equal(html.replace(/<img[^>]*>/g, ""), before.replace(/<img[^>]*>/g, ""), "and nothing else on the page is changed by it");
});

test("the blog's front page while the admin's posts cannot be read: as it was last, or the site's own posts; and asked again within minutes", async () => {
    const startAgain = () => {
        for (const id of Object.keys(require.cache)) if (/admin-content|composited\)\/blog\/page/.test(id)) delete require.cache[id];
    };
    startAgain();
    db.written = [written("how-wolves-howl", {}, {publishedAt: daysAfterOurs(3)})];
    db.down.add("admin_content_entries");
    const {posts: own, count} = await frontPage();
    assert.ok(own.length === 12 && !own.includes("how-wolves-howl"), "a server that has just started");
    assert.ok(calls.length && calls.every((call) => Number(call.init.next?.revalidate) <= 300));
    db.down.clear();
    const good = await frontPage();
    assert.deepEqual([good.posts, good.count], [["how-wolves-howl", ...own.slice(0, 11)], count + 1]);
    db.down.add("admin_content_entries");
    now += 3 * HOUR;
    assert.deepEqual((await frontPage()).posts, good.posts, "one that has shown them goes on with them");
    // And no longer than the outage: what has been written, or withdrawn, meanwhile counts at once.
    db.written = [written("the-next-one", {}, {publishedAt: daysAfterOurs(4)})];
    db.down.clear();
    assert.deepEqual((await frontPage()).posts, ["the-next-one", ...own.slice(0, 11)]);
});

test("a page behind the end of the short list, while the admin's posts cannot be read, is an error and not gone", async () => {
    type At = {params: {locale: string; page: string}};
    const older = require("@/app/[locale]/(composited)/blog/page/[page]/page") as {default(at: At): Promise<unknown>};
    const ask = async (page: number) => {
        const [shown] = await Promise.allSettled([older.default({params: {locale: "en", page: String(page)}})]);
        return shown.status === "fulfilled" ? "up" : (shown.reason as {digest?: string}).digest === "NEXT_NOT_FOUND" ? "gone" : "error";
    };
    for (const id of Object.keys(require.cache)) if (/admin-content|blog-index|composited\)\/blog\/page/.test(id)) delete require.cache[id];
    const last = Math.ceil((await newestOfAll()).length / 12);
    // The admin's posts make the blog two pages longer.
    db.written = Array.from({length: 24}, (_, n) => written(`from-the-admin-${n}`, {}, {publishedAt: daysAfterOurs(3)}));
    db.down.add("admin_content_entries");
    assert.deepEqual(await Promise.all([last, last + 2, last + 3].map(ask)), ["up", "error", "error"], "Next keeps the pages it has");
    db.down.clear();
    assert.deepEqual(await Promise.all([last, last + 2, last + 3].map(ask)), ["up", "up", "gone"]);
});

test("a help article that is there while the survival switch is on: gone when the switch is off, an error while it cannot be read", async () => {
    type At = {params: {locale: string; categorySlug: string; articleSlug: string}};
    const article = require("@/app/[locale]/(composited)/support/[categorySlug]/[articleSlug]/page") as {default(at: At): Promise<unknown>};
    const ask = async (categorySlug: string, articleSlug: string) => {
        const [shown] = await Promise.allSettled([article.default({params: {locale: "en", categorySlug, articleSlug}})]);
        return shown.status === "fulfilled" ? "up" : (shown.reason as {digest?: string}).digest === "NEXT_NOT_FOUND" ? "gone" : "error";
    };
    const all = () => Promise.all([ask("getting-started", "how-does-surviving-work"), ask("account-login", "how-do-i-sign-in"), ask("getting-started", "no-such-article")]);
    const switched = (flow: boolean) => (call: Call) => call.name === "survival_config_v1" ? json({flow, wound_half: false}) : undefined;
    onCall = switched(true);
    assert.deepEqual(await all(), ["up", "up", "gone"]);
    onCall = switched(false);
    assert.deepEqual(await all(), ["gone", "up", "gone"]);
    onCall = (call) => call.name === "survival_config_v1" ? timedOut() : undefined;
    assert.deepEqual(await all(), ["error", "up", "gone"], "every other article is up whatever the switch says");
    onCall = () => {
        throw new TypeError("fetch failed");
    };
    assert.deepEqual(await all(), ["error", "up", "gone"]);
    // A database that does not know the switch yet has it off.
    onCall = () => undefined;
    db.absent.add("survival_config_v1");
    assert.deepEqual(await all(), ["gone", "up", "gone"]);
});
