import assert from "node:assert/strict";
import {beforeEach, test} from "node:test";
import type {GuideCard} from "@/lib/virtual-wildlife-guides";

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
let viewer = "ana";
shim("next/headers", {cookies: () => ({getAll: () => [{name: "who", value: viewer}], set() {}})});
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

type Args = Record<string, unknown>;
type Call = {name: string; args: Args; query: URLSearchParams; init: RequestInit & {next?: {revalidate?: number}}};
type LogRow = {id: number; at: string; kind: string; [key: string]: unknown};

/** What the stand-in holds. `down`: names that answer as the database's own time limit does. `absent`: functions it does not have. */
const db = {
    guides: [] as Array<GuideCard & {species: string[]}>,
    aliases: {} as Record<string, string>,
    sightings: {} as Record<string, {sightingCount: number; places: unknown[]; monthCounts: number[]}>,
    log: [] as LogRow[],
    feed: [] as Array<{capture_id: string; feed_activity_at: string}>,
    /** Card purchases by the buyer page's key, and what each payment page was made for. */
    purchases: {} as Record<string, {id: string; status: string; buyer_email: string; charge_amount_minor: number; paddle_transaction_id: string | null}>,
    payments: [] as number[],
    down: new Set<string>(),
    absent: new Set<string>(["voyage_population_events_v1", "get_public_species_sightings_all"])
};
let calls: Call[] = [];
/** The most questions the database had at one moment. */
let inFlight = 0, peak = 0;
/** Runs before an answer is given: a test's way to change the database, or cut a read off, part way. */
let onCall: (call: Call, index: number) => void = () => undefined;
const asked = (name: string) => calls.filter((call) => call.name === name);

const NONE = {threatened: false, sightingCount: 0, explorerCount: 0, monthCounts: Array.from({length: 12}, () => 0), places: []};
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), {status, headers: {"Content-Type": "application/json"}});
const subjectOf = (id: string) => db.aliases[id] ?? id;
/** The database's order: newest first, and by id within one moment. */
const newestFirst = () => [...db.guides].sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? "") || b.id.localeCompare(a.id));
const cardOf = ({species: _species, ...card}: GuideCard & {species: string[]}) => card;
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
    if (db.down.has(name)) return json({code: "57014", message: "canceling statement due to statement timeout"}, 500);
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
            return json(guide ? {...cardOf(guide), species: guide.species.map((speciesProfileId) => ({speciesProfileId}))} : null);
        }
        case "species_profiles": {
            const wanted = (query.get("canonical_species_profile_id") ?? "").replace(/^in\.\(|\)$/g, "").split(",");
            return json(Object.entries(db.aliases).filter(([, parent]) => wanted.includes(parent)).map(([id, parent]) => ({id, canonical_species_profile_id: parent, identity_kind: "breed"})));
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
            return json([...db.feed].sort((a, b) => b.feed_activity_at.localeCompare(a.feed_activity_at)).filter((row) => !from || row.feed_activity_at >= from).slice(0, Number(query.get("limit") ?? 1000)));
        }
        case "create_wildlife_guide_web_purchase":
            return json(db.purchases[String(args.p_idempotency_key)] ??= {id: uuid(900), status: "pending", buyer_email: String(args.p_buyer_email), charge_amount_minor: Number(args.p_charge_amount_minor), paddle_transaction_id: null});
        case "transactions":
            db.payments.push(Number((args.items as Array<{price: {unit_price: {amount: string}}}>)[0].price.unit_price.amount));
            return json({data: {id: `txn_${db.payments.length}`}});
        case "guide_purchases":
            for (const row of Object.values(db.purchases)) Object.assign(row, args);
            return new Response(null, {status: 204});
        case "get_my_wildlife_guide":
            return json({id: args.p_listing_id, title: `${viewer}'s draft`});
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
    const call = {name: url.pathname.split("/").pop() ?? "", args, query: url.searchParams, init};
    calls.push(call);
    onCall(call, calls.length - 1);
    peak = Math.max(peak, ++inFlight);
    await new Promise((done) => setImmediate(done));
    inFlight--;
    return answer(call);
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
const guide = (n: number, species: string[], publishedAt: number, extra: Partial<GuideCard> = {}) => ({
    id: uuid(n), title: `Guide ${n}`, areaLabel: "Ubud, Bali", countryCode: "ID", currencyCode: "USD", amountMinor: 900, speciesCount: species.length, publishedAt: iso(publishedAt), species, ...extra
} as GuideCard & {species: string[]});

beforeEach(() => {
    now += 3 * DAY;
    clearPublicReads();
    calls = [];
    peak = 0;
    warnings.length = 0;
    onCall = () => undefined;
    viewer = "ana";
    Object.assign(db, {guides: [], aliases: {}, sightings: {}, log: [], feed: [], purchases: {}, payments: []});
    db.down.clear();
    db.absent.add("voyage_population_events_v1").add("get_public_species_sightings_all");
});

// MARK: Wildlife Guides

test("an animal's guides: the newest that cover it, no more than asked, a breed's through its species", async () => {
    db.guides = [guide(1, ["wolf"], now - 5 * DAY), guide(2, ["bear"], now - 4 * DAY), guide(3, ["wolf", "bear"], now - 3 * DAY), guide(4, ["wolf"], now - 2 * DAY), guide(5, ["wolf"], now - DAY)];
    db.aliases = {husky: "wolf"};
    const titles = async (speciesProfileId: string, limit: number) => (await guides.getPublicWildlifeGuides({speciesProfileId, limit, revalidate: 86_400})).map((card) => card.title);
    assert.deepEqual(await titles("wolf", 3), ["Guide 5", "Guide 4", "Guide 3"]);
    assert.deepEqual(await titles("husky", 2), ["Guide 5", "Guide 4"]);
    assert.deepEqual(await titles("bear", 3), ["Guide 3", "Guide 2"]);
    assert.deepEqual(await titles("snail", 3), []);
});

test("a person's guides and a country's are asked for by that person and that country", async () => {
    db.guides = [guide(1, ["wolf"], now - DAY, {countryCode: "NP", seller: {userId: "u1"}} as Partial<GuideCard>), guide(2, ["wolf"], now - 2 * DAY, {seller: {userId: "u2"}} as Partial<GuideCard>)];
    assert.deepEqual((await guides.getPublicWildlifeGuides({userId: "u2"})).map((card) => card.title), ["Guide 2"]);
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
});

test("a build's animal pages share one lookup: a read per guide, not per page, and never many at once", async () => {
    db.guides = Array.from({length: 58}, (_, i) => guide(i, [`s${i % 23}`, `s${i % 7}`], now - (i % 40) * HOUR));
    db.aliases = {breed: "s3"};
    const pages = Array.from({length: 400}, (_, i) => `s${i}`);
    const ask = () => Promise.all(pages.map((speciesProfileId) => guides.getPublicWildlifeGuides({speciesProfileId, limit: 3, revalidate: 86_400})));
    const first = await ask();
    pages.forEach((id, i) => assert.deepEqual(first[i], newestFirst().filter((card) => card.species.includes(id)).slice(0, 3).map(cardOf), id));
    assert.ok(calls.length <= 62 && peak <= 6, `${calls.length} reads, ${peak} at once`);
    calls = [];
    now += 5 * HOUR;
    await ask();
    assert.equal(calls.length, 0);
    // Past its life it is remade behind the pages, a few reads at a time.
    now += 2 * HOUR;
    peak = 0;
    await ask();
    for (let i = 0; i < 5; i++) await settle();
    assert.ok(calls.length <= 62 && peak <= 6, `${calls.length} reads, ${peak} at once`);
});

test("a read that fails while the lookup is made takes no guide off a page", async () => {
    db.guides = Array.from({length: 20}, (_, i) => guide(i, ["wolf"], now - i * HOUR));
    let failed = 0;
    onCall = (call) => void (call.args.p_listing_id === uuid(9) && !failed++ ? db.down.add(call.name) : db.down.delete("get_public_wildlife_guide"));
    assert.equal((await guides.getPublicWildlifeGuides({speciesProfileId: "wolf", limit: 50})).length, 20);
    assert.equal(asked("species_profiles").length, 1, "asked again, the lookup was made");
    // Down for good: each page asks for its own animal, as it used to.
    clearPublicReads();
    onCall = () => undefined;
    db.down.add("get_public_wildlife_guide");
    assert.equal((await guides.getPublicWildlifeGuides({speciesProfileId: "wolf", limit: 50})).length, 20);
});

test("a signed-in person's own guide is read for them every time, never kept for the next person", async () => {
    assert.equal((await guides.getMyWildlifeGuide(uuid(1)))?.title, "ana's draft");
    viewer = "ben";
    assert.equal((await guides.getMyWildlifeGuide(uuid(1)))?.title, "ben's draft");
});

test("a guide taken down is gone at its next refresh; one that could not be read is not", async () => {
    db.guides = [guide(1, ["wolf"], now - DAY)];
    const read = async () => {
        await guides.getPublicWildlifeGuide(uuid(1)).catch(() => undefined);
        await settle();
        return guides.getPublicWildlifeGuide(uuid(1));
    };
    assert.equal((await read())?.title, "Guide 1");
    // The database cannot answer, for longer than the copy is meant to live: the guide stays up.
    db.down.add("get_public_wildlife_guide");
    now += 2 * DAY;
    assert.equal((await read())?.title, "Guide 1");
    // It answers again, and the author has taken the guide down.
    db.down.clear();
    db.guides = [];
    now += 6 * MINUTE;
    assert.equal(await read(), null);
});

test("a guide never read yet that cannot be read is an error, not a guide that does not exist", async () => {
    db.down.add("get_public_wildlife_guide");
    await assert.rejects(guides.getPublicWildlifeGuide(uuid(1)));
    assert.ok(warnings.some((line) => line.includes("get_public_wildlife_guide") && line.includes("statement timeout")), "and the log says why");
});

type Checkout = {ok: boolean; code?: string; error?: string; transactionId?: string; chargeLabel?: string; price?: {amountMinor: number}};
async function pay(key: string, shownAmountMinor?: number): Promise<Checkout & {status: number}> {
    const {POST} = require("@/app/api/wildlife-guides/[id]/checkout/route") as typeof import("@/app/api/wildlife-guides/[id]/checkout/route");
    const body = JSON.stringify({email: "ana@example.com", idempotencyKey: `key-${key}`, buyerTermsVersion: "1", shownAmountMinor});
    const response = await POST(new Request("https://x.test/checkout", {method: "POST", body}), {params: {id: uuid(1)}});
    return {status: response.status, ...await response.json() as Checkout};
}

test("a card buyer pays the price the guide has now, and only if it is the one they were shown", async () => {
    db.guides = [guide(1, ["wolf"], now - DAY, {amountMinor: 900})];
    await guides.getPublicWildlifeGuide(uuid(1));
    db.guides[0].amountMinor = 1500;
    // The page (kept from before the change) still says 9 dollars: nothing is charged, and the reply says what it costs.
    const old = await pay("page-one", 900);
    assert.deepEqual([old.status, old.code, old.price?.amountMinor, db.payments.length], [409, "price_changed", 1500, 0]);
    assert.match(old.error ?? "", /\$15/);
    const agreed = await pay("page-two", 1500);
    assert.deepEqual([agreed.ok, agreed.transactionId, db.payments], [true, "txn_1", [1500]]);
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

test("a checkout that cannot read the guide charges nothing and says to try again", async () => {
    db.guides = [guide(1, ["wolf"], now - DAY)];
    await guides.getPublicWildlifeGuide(uuid(1));
    db.down.add("get_public_wildlife_guide");
    assert.deepEqual([(await pay("down", 900)).status, db.payments.length], [503, 0]);
    db.down.clear();
    db.guides = [];
    assert.deepEqual([(await pay("gone", 900)).code, db.payments.length], ["not_for_sale", 0]);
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
    const ask = () => Promise.all(pages.map((id) => guides.getPublicSpeciesSightings(id)));
    const before = await ask();
    assert.equal(asked("get_public_species_sightings_all").length, 1, "looked for once, not on every page");
    assert.equal(asked("get_public_species_sightings").length, 301);
    db.absent.clear();
    now += 2 * HOUR;
    clearPublicReads();
    calls = [];
    assert.deepEqual(await ask(), before);
    assert.deepEqual(calls.map((call) => call.name), ["get_public_species_sightings_all"]);
    // It fails: the pages ask for their own animals, and nobody's sightings go missing.
    now += 2 * DAY;
    clearPublicReads();
    db.down.add("get_public_species_sightings_all");
    assert.deepEqual(await ask(), before);
});

// MARK: The Ark's event log

const born = (id: number, at: number, extra: Args = {}): LogRow => ({id, at: iso(at), kind: "birth", species_profile_id: "s1", animal: {id: `b${id}`, species_profile_id: "s1", model_slug: "zebra", status: "present", island: "wild"}, ...extra});

test("the public event log: no further back than 30 days, and a first read that failed is not \"nothing happened\"", async () => {
    const {GET} = require("@/app/api/ark/events/route") as typeof import("@/app/api/ark/events/route");
    const ask = async (since: number) => (await GET(new Request(`https://x.test/api/ark/events?since=${iso(since)}`))).json() as Promise<{events: LogRow[]; more?: boolean; available: boolean; heartsRules?: unknown}>;
    db.log = [born(1, now - 60 * DAY), born(2, now - HOUR)];
    const whole = await ask(now - 90 * DAY);
    assert.deepEqual(whole.events.map((row) => row.id), [2]);
    assert.equal(whole.more, false);
    assert.ok(whole.heartsRules, "the server's rule for a heart is passed on");
    db.log = Array.from({length: 1200}, (_, i) => born(i, now - HOUR + i));
    const long = await ask(now - 2 * HOUR);
    assert.equal(long.events.length, 1000, "five pages of 200");
    assert.equal(long.more, true);
    db.down.add("voyage_events_since_v1");
    assert.deepEqual(await ask(now - DAY), {events: [], available: false});
});

test("the public event log: a later page that failed gives what was read, and says there is more", async () => {
    const {GET} = require("@/app/api/ark/events/route") as typeof import("@/app/api/ark/events/route");
    db.log = Array.from({length: 500}, (_, i) => born(i, now - HOUR + i));
    onCall = (_call, index) => {
        if (index === 1) db.down.add("voyage_events_since_v1");
    };
    const body = await (await GET(new Request(`https://x.test/api/ark/events?since=${iso(now - 2 * HOUR)}`))).json() as {events: LogRow[]; more: boolean; available: boolean};
    assert.deepEqual([body.events.length, body.more, body.available], [200, true, true]);
});

test("the home page's Ark: nobody's name leaves it, and a birth is counted once", async () => {
    const landing = require("@/data/ark-landing") as typeof import("@/data/ark-landing");
    db.log = [born(1, now - 5 * HOUR), born(2, now - 4 * HOUR), {...born(3, now - 3 * HOUR), kind: "courting"}, born(4, now - 30 * HOUR)].sort((a, b) => a.at.localeCompare(b.at));
    assert.doesNotMatch(await landing.readArkLandingSnapshotBody() ?? "", /@ana|"mine":true/);
    const summary = await landing.readArkLandingSummary();
    assert.equal(summary.today?.births, 2);
    assert.equal(summary.yesterday?.births, 1);
    // Two minutes on: only what is new is read, and rows seen before are not counted again.
    now += 2 * MINUTE;
    db.log.push(born(5, now - MINUTE));
    assert.equal((await landing.readArkLandingSummary()).today?.births, 3);
});

/** A log as mixed as the real one: every tenth row changes who is aboard, the rest are courting and the like. */
const mixedLog = (rows: number, from: number, to: number): LogRow[] => Array.from({length: rows}, (_, i) => {
    const kind = i % 10 ? "courting" : ["birth", "arrival", "death_old", "eaten", "meal"][(i / 10) % 5];
    const animal = {id: `m${i}`, species_profile_id: "s1", model_slug: "zebra", status: kind === "death_old" ? "died_old" : kind === "eaten" ? "eaten" : "present", island: "wild"};
    return {id: 10_000 + i, at: iso(from + Math.floor(((to - from) * i) / rows)), kind, species_profile_id: "s1", animal, ...(kind === "meal" ? {other: {id: `prey${i}`, species_profile_id: "s2"}} : {})};
});

test("the last week of the Ark: only the rows that count, a page after a page, and the same figures as the whole log", async () => {
    const {readArkEventsWindow} = require("@/data/ark-events-window") as typeof import("@/data/ark-events-window");
    const {arkSpeciesTrends} = require("@/lib/ark-species-trend") as typeof import("@/lib/ark-species-trend");
    const {arkReadEvents} = require("@/lib/ark-rankings") as typeof import("@/lib/ark-rankings");
    db.absent.clear();
    db.log = mixedLog(120_000, now - 6 * DAY, now);
    const week = await readArkEventsWindow();
    assert.equal(week?.complete, true);
    assert.equal(week?.events.length, 12_000, "past the 5,000 one page holds");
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
    const {readArkEventsWindow} = require("@/data/ark-events-window") as typeof import("@/data/ark-events-window");
    db.log = mixedLog(20_000, now - 6 * DAY, now);
    for (let i = 0; i < 30; i++) assert.equal(await readArkEventsWindow(), null);
    assert.deepEqual([calls.length, asked("voyage_events_since_v1").length], [1, 0]);
    assert.deepEqual(warnings, [], "it is expected until the function is there, so the log stays quiet");
});

test("the last week of the Ark, cut off part way: never passed on as the whole week, and asked again soon", async () => {
    const {readArkEventsWindow} = require("@/data/ark-events-window") as typeof import("@/data/ark-events-window");
    db.absent.clear();
    db.log = mixedLog(120_000, now - 6 * DAY, now);
    onCall = (_call, index) => void (index === 1 ? db.down.add("voyage_population_events_v1") : db.down.clear());
    assert.equal(await readArkEventsWindow(), null);
    now += MINUTE;
    onCall = () => undefined;
    db.down.clear();
    assert.equal((await readArkEventsWindow())?.events.length, 12_000);
});

test("the home page's Ark counts the same from the rows that count as from the whole log, in far fewer reads", async () => {
    type Landing = typeof import("@/data/ark-landing");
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
    type Landing = typeof import("@/data/ark-landing");
    const landing = fresh<Landing>("@/data/ark-landing");
    db.log = Array.from({length: 1500}, (_, i) => born(20_000 + i, now - 5 * HOUR + i));
    onCall = (call) => {
        if (call.name === "voyage_events_since_v1" && asked("voyage_events_since_v1").length === 2) db.down.add("voyage_events_since_v1");
    };
    assert.equal((await landing.readArkLandingSummary()).today, null, "half a log is not the day");
    onCall = () => undefined;
    db.down.clear();
    calls = [];
    now += 2 * MINUTE;
    assert.equal((await landing.readArkLandingSummary()).today?.births, 1500);
    assert.equal(asked("voyage_events_since_v1").length, 2, "only the two pages it had not read");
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

// MARK: The sitemap

const posts = (count: number, from: number, step = MINUTE) => Array.from({length: count}, (_, i) => ({capture_id: `c${i}`, feed_activity_at: iso(from - i * step)}));

test("the sitemap holds the newest shared posts, every guide and the species pages, each once", async () => {
    const {buildSitemapEntries} = require("@/lib/build-sitemap") as typeof import("@/lib/build-sitemap");
    db.feed = posts(450, now - HOUR);
    db.guides = [guide(1, ["wolf"], now - DAY), guide(2, ["bear"], now - 2 * DAY)];
    const urls = (await buildSitemapEntries()).map((entry) => entry.url);
    assert.equal(urls.filter((url) => /\/p\/capture-c\d+$/.test(url)).length, 400);
    assert.ok(urls.some((url) => url.endsWith("/p/capture-c0")), "the newest post");
    assert.ok(!urls.some((url) => url.endsWith("/p/capture-c449")), "not the oldest");
    assert.equal(urls.filter((url) => url.includes("/guides/")).length, 2);
    assert.ok(urls.filter((url) => /\/animals\/[a-z0-9-]+$/.test(url)).length > 1500);
    assert.equal(new Set(urls).size, urls.length);
});

test("the sitemap's posts are the newest there are, however quiet the month, and never the whole feed at once", async () => {
    const {getDiscoverCapturePostsForSitemap} = require("@/data/discover-timeline") as typeof import("@/data/discover-timeline");
    const reads = () => asked("discover_feed_v1").map((call) => call.query.get("feed_activity_at"));
    // A busy month: one read, of that month.
    db.feed = posts(3000, now - HOUR, 2 * HOUR).reverse();
    const busy = await getDiscoverCapturePostsForSitemap(300);
    assert.deepEqual([busy.length, busy[0].postId, busy[299].postId], [300, "capture-c0", "capture-c299"]);
    assert.equal(busy[0].date, iso(now - HOUR));
    assert.equal(reads().length, 1);
    assert.ok(reads().every((from) => from?.startsWith("gte.")), "always from a day on");
    // A quiet year: further back until there are enough, or there is no more.
    calls = [];
    db.feed = posts(60, now - 20 * DAY, 5 * DAY);
    assert.equal((await getDiscoverCapturePostsForSitemap(50)).length, 50);
    assert.equal(reads().length, 3);
});

test("a sitemap refresh that cannot read the posts keeps the last good list; without one it fails, and a build goes on", async () => {
    type Sitemap = typeof import("@/lib/build-sitemap");
    const postUrls = async (sitemap: Sitemap) => (await sitemap.buildSitemapEntries()).filter((entry) => entry.url.includes("/p/capture-")).length;
    db.feed = posts(450, now - HOUR);
    const server = fresh<Sitemap>("@/lib/build-sitemap");
    assert.equal(await postUrls(server), 400);
    db.down.add("discover_feed_v1");
    assert.equal(await postUrls(server), 400, "the last good list");
    assert.ok(warnings.some((line) => line.includes("Unable to load discover posts")), "and the log says so");
    const started = fresh<Sitemap>("@/lib/build-sitemap");
    await assert.rejects(postUrls(started), "Next keeps the sitemap it serves");
    process.env.NEXT_PHASE = "phase-production-build";
    try {
        assert.equal(await postUrls(started), 0, "a release is not stopped by it");
    } finally {
        delete process.env.NEXT_PHASE;
    }
    // One slip is not a failure: it is asked again.
    db.down.clear();
    let failed = 0;
    onCall = (call) => void (call.name === "discover_feed_v1" && !failed++ ? db.down.add(call.name) : db.down.clear());
    assert.equal(await postUrls(fresh<Sitemap>("@/lib/build-sitemap")), 400);
});
