/**
 * Discover as its readers get it: a shared post (/p/...), the signed-in feed, the ranking strip under a post, and the
 * owner's own card. The real functions run, and only the network is stood in for.
 */
import test, {beforeEach} from "node:test";
import assert from "node:assert/strict";
import React from "react";
import type {DiscoverTimelineCursor, DiscoverTimelineItem} from "@/data/discover-timeline";

// MARK: The stand-ins

const shim = (name: string, exports: unknown) => {
    const id = require.resolve(name);
    require.cache[id] = {id, filename: id, loaded: true, exports} as unknown as NodeModule;
};
shim("server-only", {});
(globalThis as {React?: typeof React}).React = React;
Object.assign(process.env, {SUPABASE_URL: "https://database.invalid", SUPABASE_ANON_KEY: "public-key", SUPABASE_SERVICE_ROLE_KEY: "service-key"});
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
/** Who is looking (null: somebody without an account), and how often their session was looked at. */
let viewer: string | null = null, sessionsRead = 0;
const session = () => `base64-${Buffer.from(JSON.stringify({access_token: `token of ${viewer}`, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: 9_999_999_999, user: {id: viewer}})).toString("base64url")}`;
shim("next/headers", {cookies: () => (sessionsRead++, {getAll: () => viewer ? [{name: "sb-database-auth-token", value: session()}] : [], get() {}, set() {}}), headers: () => new Headers()});
shim("@/lib/viewer", {getViewerUserId: async () => viewer, hasAuthCookie: () => Boolean(viewer)});

const HOUR = 3_600_000;
let now = Date.UTC(2026, 11, 25, 12);
Date.now = () => now;
// (Nobody waits here between two tries: the clock is put forward instead.)
const later = globalThis.setTimeout;
globalThis.setTimeout = ((run: () => void, ms = 0) => ms < 100 ? later(run, ms) : later(() => (now += ms, run()), 0)) as typeof setTimeout;
const iso = (ms: number) => new Date(ms).toISOString();
const uuid = (n: number) => `abcdef00-0000-4000-8000-${String(n).padStart(12, "0")}`;

type Row = Record<string, unknown>;
type Call = {name: string; query: URLSearchParams; args: Row; key: string | null; as: string | null; init: RequestInit & {next?: {revalidate?: number}}};
const db = {
    /** The rows of each table and view. */
    rows: {} as Record<string, Row[]>,
    /** What each database function answers. One that is not here is not on the server. */
    functions: {} as Record<string, (args: Row) => unknown>,
    /** Columns this database does not know yet. */
    unknown: new Set<string>()
};
let calls: Call[] = [];
/** Answers in the database's place: a test's way to break it. */
let instead: (call: Call) => Response | Promise<Response> | void = () => undefined;
const asked = (name: string) => calls.filter((call) => call.name === name);
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), {status, headers: {"Content-Type": "application/json"}});
const timedOut = () => json({code: "57014", message: "canceling statement due to statement timeout"}, 500);

/** The columns by which each view knows its posts: all of them are uuids. (Two of the views have no `id`.) */
const IDS: Record<string, string[]> = {
    discover_feed_v1: ["capture_id", "species_profile_id"], discover_alignment_timeline_v1: ["proof_id"], discover_principle_fusion_timeline_v1: ["fusion_id"],
    discover_challenge_history_v2: ["id"], discover_trade_history_v1: ["id"], discover_animal_trial_timeline_v1: ["post_id", "species_profile_id"]
};
/** Of each row the columns that were asked for, and no others. */
const only = (rows: Row[], select: string | null) => !select || select === "*" ? rows : rows.map((row) => Object.fromEntries(select.split(",").map((column) => [column, row[column] ?? null])));
/** A table as the database's API answers for it. */
function answer({name, query}: Call): Response {
    const unknown = [...(query.get("select") ?? "").split(","), ...query.keys()].find((column) => db.unknown.has(column) || (column === "id" && IDS[name] && !IDS[name].includes("id")));
    if (unknown) return json({code: "42703", message: `column ${name}.${unknown} does not exist`}, 400);
    // (An `_unseen_` view is its source without what this reader has seen.)
    let rows = [...(db.rows[name] ?? db.rows[name.replace("_unseen_", "_")] ?? [])];
    for (const [column, rule] of query) {
        if (["select", "order", "limit", "offset", "or"].includes(column)) continue;
        const [, how, wanted] = /^([a-z]+)\.(.*)$/s.exec(rule) ?? assert.fail(`not a filter: ${column}=${rule}`);
        if (how === "gte" || how === "not") continue;
        const values = how === "in" ? wanted.slice(1, -1).split(",").map((value) => value.replace(/"/g, "")) : [wanted];
        const isId = IDS[name]?.includes(column);
        if (isId && values.some((value) => !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value))) {
            return json({code: "22P02", message: `invalid input syntax for type uuid: "${wanted}"`}, 400);
        }
        // (Capitals make no difference in an id. In a text they do.)
        const plain = (value: unknown) => isId ? String(value).toLowerCase() : String(value);
        rows = rows.filter((row) => values.some((value) => plain(row[column]) === plain(value)));
    }
    const order = /^([a-z_]+)\.desc/.exec(query.get("order") ?? "")?.[1];
    if (order) rows.sort((a, b) => String(b[order] ?? "").localeCompare(String(a[order] ?? ""), "en", {numeric: true}));
    const from = Number(query.get("offset") ?? 0);
    return json(only(rows.slice(from, from + Number(query.get("limit") ?? 1000)), query.get("select")));
}

globalThis.fetch = (async (input: string | URL | Request, init: Call["init"] = {}) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    const call: Call = {name: url.pathname.split("/").pop() ?? "", query: url.searchParams, args: init.body ? JSON.parse(String(init.body)) as Row : {}, key: new Headers(init.headers).get("apikey"), as: new Headers(init.headers).get("authorization"), init};
    calls.push(call);
    const other = await instead(call);
    if (other) return other;
    if (call.name === "user") return viewer && call.as?.endsWith(viewer) ? json({id: viewer, aud: "authenticated", role: "authenticated"}) : json({message: "no session"}, 401);
    if (!url.pathname.includes("/rpc/")) return answer(call);
    const run = db.functions[call.name];
    return run ? json(only(run(call.args) as Row[], call.query.get("select"))) : json({code: "PGRST202", message: `Could not find the function public.${call.name} in the schema cache`}, 404);
}) as typeof fetch;
const warnings: string[] = [];
console.warn = (...line: unknown[]) => warnings.push(line.map(String).join(" "));

const discover = require("@/data/discover-timeline") as typeof import("@/data/discover-timeline");

beforeEach(() => {
    // (An hour on: what a test has read is not remembered in the next.)
    now += HOUR;
    Object.assign(db, {rows: {}, functions: {}, unknown: new Set()});
    calls = [];
    instead = () => undefined;
    viewer = null;
    sessionsRead = warnings.length = 0;
});

// MARK: Made-up posts

const ANA = {user_id: uuid(900), profile_username: "ana", profile_display_name: "Ana", profile_avatar_url: null};
const photo = (n: number, extra: Row = {}): Row => ({id: uuid(5000 + n), storage_bucket: "captures", storage_path: `ana/${n}.jpg`, mime_type: "image/jpeg", media_kind: "photo", sort_order: n, created_at: iso(now - n * HOUR), ...extra});
/** A post as the feed's view gives it, `hours` old. */
const capture = (n: number, hours: number, extra: Row = {}): Row => ({
    ...ANA, capture_id: uuid(n), feed_activity_at: iso(now - hours * HOUR), capture_created_at: iso(now - hours * HOUR), animal_name: "Red Fox", scientific_name: "Vulpes vulpes",
    normalized_identity_key: "red_fox", species_profile_id: uuid(7000), confidence: 0.97, raw_json: {model: {capture_validity: "valid_live_capture"}}, zoo_or_wild: "Wild", score: n, capture_grade: 8, battle_tier: "S",
    game_stats: {dominance: 40, speed: 70, size: 30, intelligence: 60, rarity: 20}, speed_boost: 2, comparison_speed_boost: 1, speed_endorsements: 3, ark_stat_gains: {speed: 4}, total_progression_xp: 500,
    learned_sub_principles: [{receiver_principle_name: "Patience", scenario_tags: ["Wait"]}], media_assets: [photo(0)], ...extra
});
/** What a card says of its animal: every value here comes from columns of its own. */
const said = (item: DiscoverTimelineItem | null | undefined) => {
    assert.ok(item?.kind === "capture");
    return [item.animalName, item.captureGrade, item.battleTier, item.effectiveGameStats.speed, item.arkStatGains?.speed ?? 0, item.bestForTags.join(), item.contextLabel, item.isChallengeAnalysisEligible, item.collector.name, item.imageSrc.includes("ana%2F0.jpg")];
};
const EVERYTHING = ["Red Fox", 8, "S", 80, 4, "Wait", "Wild", true, "Ana", true];
const alignment = (n: number, hours: number, extra: Row = {}): Row => ({...ANA, proof_id: uuid(n), completed_at: iso(now - hours * HOUR), rewarded_capture_id: uuid(1), rewarded_animal_name: "Red Fox", normalized_identity_key: "red_fox", timeline_summary: "Patience", ...extra});
const fusion = (n: number, hours: number, extra: Row = {}): Row => ({...ANA, fusion_id: uuid(n), created_at: iso(now - hours * HOUR), receiver_capture_id: uuid(1), receiver_animal_name: "Red Fox", donor_animal_name: "Gray Wolf", learned_sub_principle_name: "Patience", ...extra});
const trade = (n: number, hours: number): Row => ({
    id: uuid(n), completed_at: iso(now - hours * HOUR), offerer_user_id: uuid(900), offerer_capture_id: uuid(1), offerer_profile_username: "ana", offerer_animal_name: "Red Fox",
    receiver_user_id: uuid(901), receiver_capture_id: uuid(2), receiver_profile_display_name: "Ben", receiver_animal_name: "Gray Wolf", receiver_image_bucket: "captures", receiver_image_path: "ben/2.jpg"
});
const trial = (n: number, hours: number, extra: Row = {}): Row => ({...ANA, post_id: uuid(n), completed_at: iso(now - hours * HOUR), species_profile_id: uuid(7000), title: "Stand still", species_display_name: "Red Fox", principle_name: "Patience", frequency: "low", proof_type: "photo", outcome: "completed", evidence_storage_bucket: "journal-proofs", evidence_storage_path: "ana/still.jpg", ...extra});
const battle = (n: number): Row => ({
    id: uuid(n), created_at: iso(now - 900 * HOUR), attacker_user_id: uuid(900), attacker_capture_id: uuid(1), attacker_animal_name: "Red Fox", attacker_confidence: 0.9, attacker_profile_username: "ana",
    defender_user_id: uuid(901), defender_capture_id: uuid(2), defender_animal_name: "Gray Wolf", defender_confidence: 0.9, defender_profile_display_name: "Ben",
    winner_capture_id: uuid(2), winner_user_id: uuid(901), chosen_stat: "speed", payout_amount: 2, attacker_context_score: 60, defender_context_score: 90
});
/** Every kind of post: its view, and one row of it. */
const KINDS: Record<string, [view: string, row: Row]> = {
    "capture": ["discover_feed_v1", capture(11, 5)], "alignment": ["discover_alignment_timeline_v1", alignment(12, 6)], "fusion": ["discover_principle_fusion_timeline_v1", fusion(13, 7)],
    "challenge": ["discover_challenge_history_v2", battle(14)], "trade": ["discover_trade_history_v1", trade(15, 8)], "animal-trial": ["discover_animal_trial_timeline_v1", trial(16, 9)]
};
const addresses = Object.keys(KINDS).map((kind, i) => `${kind}-${uuid(11 + i)}`);
const everyKind = () => {
    for (const [view, row] of Object.values(KINDS)) db.rows[view] = [row];
};

// MARK: A shared post

test("a shared post of every kind opens as its own card", async () => {
    everyKind();
    // (One card needs its own animal. The whole catalogue is thousands of rows.)
    assert.deepEqual(said(await discover.getDiscoverCaptureById(uuid(11))), EVERYTHING);
    assert.ok(asked("species_catalog_v1").length > 0 && asked("species_catalog_v1").every(({query}) => ["or", "species_profile_id", "scientific_name"].some((filter) => query.has(filter))));
    const cards = await Promise.all(addresses.map((address) => discover.getDiscoverPostById(address)));
    assert.deepEqual(cards.map((card) => card?.id), addresses);
    const [shared, aligned, fused, fought, traded, tried] = cards as DiscoverTimelineItem[];
    assert.ok(shared.kind === "capture" && shared.animalName === "Red Fox" && shared.collector.name === "Ana" && shared.collector.href === "/u/ana" && shared.href === "/animals/red-fox");
    assert.ok(aligned.kind === "alignment" && aligned.rewardedAnimalName === "Red Fox" && aligned.summary === "Patience");
    assert.ok(fused.kind === "fusion" && fused.donorAnimalName === "Gray Wolf" && fused.donorImageSrc === null);
    assert.ok(fought.kind === "challenge" && fought.outcomeLine === "Ben had the edge on Speed" && fought.winningsLine === "Ben won 2 credits" && fought.activitySummary.includes("+15 XP"));
    assert.ok(traded.kind === "trade" && traded.offerer.name === "@ana" && traded.receiver.name === "Ben" && traded.receiver.href === null && traded.receiver.imageSrc.includes("ben%2F2.jpg"));
    assert.ok(tried.kind === "animal-trial" && tried.frequency === "LOW" && tried.evidenceSrc?.includes(uuid(16)));
    assert.deepEqual(said(shared), EVERYTHING);
    assert.ok(calls.filter((call) => call.name.startsWith("discover_")).every((call) => call.key === "public-key"), "asked as any visitor would");
});

/** Every way in which the database can fail to answer. */
const FAILURES: Record<string, () => Response> = {
    "its own time limit": timedOut, "it is restarting": () => json({code: "PGRST001", message: "Database connection error"}, 503), "a gateway's page": () => new Response("<html>".padEnd(7000, "x"), {status: 522}),
    "an answer cut off on its way": () => new Response("[{\"capture_id\": \"0000", {status: 200}), "an error that says a number": () => json({code: 500, message: "unexpected"}, 500),
    "nobody there": () => {
        throw new TypeError("fetch failed");
    }
};
type At = {params: {locale: string; postId: string}};
const page = () => require("@/app/[locale]/p/[postId]/page") as {default(at: At): Promise<unknown>; generateMetadata(at: At): Promise<{title?: unknown}>};
/** What becomes of a post's page, and of what search engines are told of it. */
async function visit(postId: string) {
    const [shown, told] = await Promise.allSettled([page().default({params: {locale: "en", postId}}), page().generateMetadata({params: {locale: "en", postId}})]);
    if (shown.status === "fulfilled") return told.status === "fulfilled" && told.value.title ? "up" : "up, without a title";
    return (shown.reason as {digest?: string}).digest === "NEXT_NOT_FOUND" ? "gone" : told.status === "rejected" ? "error" : "error, with a title";
}
const all = <T>(values: T[]) => [...new Set(values)];

test("a shared post is gone only when the database says so: one that cannot be read is an error, which leaves its page up", async () => {
    everyKind();
    assert.deepEqual(all(await Promise.all(addresses.map(visit))), ["up"]);
    for (const [how, fail] of Object.entries(FAILURES)) {
        now += HOUR;
        instead = ({name}) => name.startsWith("discover_") ? fail() : undefined;
        for (const address of addresses) {
            assert.equal(await visit(address), "error", `${how}: ${address}`);
            // (Nor is it a reason to ask for less: a poorer card would be kept as long as a whole one.)
            assert.ok(asked("discover_feed_v1").every(({query}) => query.get("select")?.includes("ark_stat_gains")));
            // (Next makes its error page from the same post, and a browser may ask once more. Neither is a reason to ask the database all over again.)
            calls = [];
            await assert.rejects(discover.getDiscoverPostById(address), (error: Error) => error.message.length < 400, "the log gets it at every try");
            assert.equal(calls.length, 0, how);
        }
    }
    instead = () => undefined;
    now += 3_000;
    assert.deepEqual(all(await Promise.all(addresses.map(visit))), ["up"], "and a moment later it is asked for again");
    now += HOUR;
    db.rows = {};
    calls = [];
    assert.deepEqual(all(await Promise.all(addresses.map(visit))), ["gone"]);
    assert.equal(calls.filter((call) => call.name.startsWith("discover_")).length, addresses.length, "asked for once each, though the page and its title both want it");
    // (A page that looks at the visitor's session cannot be kept for the next one.)
    assert.equal(sessionsRead, 0);
});

test("a hiccup of the database costs nobody the post: it is asked again, for all of it", async () => {
    everyKind();
    for (const [how, fail] of Object.entries(FAILURES)) {
        now += HOUR;
        const failedOnce = new Set<string>();
        instead = ({name}) => name.startsWith("discover_") && !failedOnce.has(name) ? (failedOnce.add(name), fail()) : undefined;
        assert.deepEqual(all(await Promise.all(addresses.map(visit))), ["up"], how);
        // (The older columns would show less of it, and the page is kept.)
        assert.deepEqual(said(await discover.getDiscoverCaptureById(uuid(11))), EVERYTHING, how);
    }
    // The page says how long it is kept. A read with a time of its own would show the card behind sign-in as it was yesterday.
    assert.ok(calls.filter((call) => call.name.startsWith("discover_")).every(({init}) => !init.next && !init.cache));
    // And one that Next may not keep (signing a photo's link is such a one) would have the page made for every visitor.
    assert.ok(calls.every(({init}) => init.cache !== "no-store"));
});

test("a post's page is not kept without its animal's lesson and number. A Trial is shown without the way to its animal's page", async () => {
    everyKind();
    instead = ({name}) => name === "species_catalog_v1" || name === "species_profiles" ? timedOut() : undefined;
    assert.deepEqual([await visit(addresses[0]), await visit(addresses[5])], ["error", "up"]);
    const tried = await discover.getDiscoverPostById(addresses[5]);
    assert.equal(tried?.kind === "animal-trial" && tried.href, "/animals");
});

test("how long somebody waits for a post: a restart of the database is waited for, one that is down is not for long", async () => {
    everyKind();
    /** What comes of it after how many seconds and questions, while the database `fails`. (A battle: nothing but its own row is read for it.) */
    const wait = async (fails: (since: number) => Response | void) => {
        now += HOUR;
        const begun = now;
        calls = [];
        instead = () => fails(now - begun);
        const came = await discover.getDiscoverPostById(addresses[3]).then((post) => post ? "the post" : "gone", () => "an error");
        return `${came} after ${(now - begun) / 1000} s and ${calls.length} questions`;
    };
    const restarting = () => json({code: "PGRST001", message: "Database connection error"}, 503), takes = (ms: number) => (now += ms, timedOut());
    assert.deepEqual([await wait((since) => since < 1_000 ? restarting() : undefined), await wait((since) => since < 5_000 ? restarting() : undefined)], ["the post after 1.5 s and 3 questions", "the post after 5 s and 5 questions"]);
    assert.deepEqual([await wait(restarting), await wait(() => takes(3_000)), await wait(() => takes(8_000))], ["an error after 7.5 s and 6 questions", "an error after 6.5 s and 2 questions", "an error after 8 s and 1 questions"]);
});

test("no single answer is waited for without end", async () => {
    everyKind();
    const limits: number[] = [], limit = AbortSignal.timeout.bind(AbortSignal);
    AbortSignal.timeout = (ms) => (limits.push(ms), limit(ms));
    try {
        for (const address of addresses) await discover.getDiscoverPostById(address);
    } finally {
        AbortSignal.timeout = limit;
    }
    assert.ok(limits.length === addresses.length && limits.every((ms) => ms > 3000 && ms <= 10_000), limits.join());
});

test("what cannot be the id of a post is gone, and not asked for", async () => {
    for (const address of ["foo", "capture-foo", `capture-${uuid(1)}0`, "challenge-1", "trade-%00", `alignment-${uuid(2)},x`]) assert.equal(await visit(address), "gone", address);
    assert.deepEqual([await discover.getDiscoverPostById("foo"), await discover.getDiscoverCaptureById(""), calls.length], [null, null, 0]);
    everyKind();
    assert.deepEqual([(await discover.getDiscoverPostById(`capture-${uuid(11).toUpperCase()}`))?.id, (await discover.getDiscoverCaptureById(uuid(11).toUpperCase()))?.id], [addresses[0], addresses[0]], "an id in capitals is the same id");
});

test("a database that does not know the newest columns yet still shows the post", async () => {
    everyKind();
    db.unknown = new Set(["ark_stat_gains", "battle_tier"]);
    assert.equal(await visit(addresses[0]), "up");
    assert.equal(asked("discover_feed_v1").length, 2, "what the database refuses is not asked again");
    assert.deepEqual(said(await discover.getDiscoverCaptureById(uuid(11))).slice(0, 2), ["Red Fox", 8]);
    db.unknown = new Set(["ark_stat_gains", "animal_name", "overall_draw", "receiver_animal_name"]);
    now += HOUR;
    assert.deepEqual(await Promise.all([0, 3, 4].map((kind) => visit(addresses[kind]))), ["error", "error", "error"], "but it does not say that there is none");
    now += HOUR;
    [db.unknown, db.rows] = [new Set(["ark_stat_gains"]), {}];
    assert.equal(await visit(addresses[0]), "gone");
});

test("a site without a database cannot say that a post is gone either", async () => {
    const {SUPABASE_URL} = process.env;
    delete process.env.SUPABASE_URL;
    try {
        assert.deepEqual(all(await Promise.all(addresses.map(visit))), ["error"]);
    } finally {
        process.env.SUPABASE_URL = SUPABASE_URL;
    }
});

test("a read that fails late does not throw out the newer one that somebody else is using", async () => {
    everyKind();
    let fail = () => {};
    instead = ({name}) => name === "discover_feed_v1" ? new Promise<Response>((_, reject) => (fail = () => reject(new Error("late")))) : undefined;
    const slow = assert.rejects(discover.getDiscoverPostById(addresses[0]));
    await new Promise((done) => setImmediate(done));
    now += 20_000;
    const failLate = fail;
    instead = () => undefined;
    const good = discover.getDiscoverPostById(addresses[0]);
    instead = ({name}) => name === "discover_feed_v1" ? timedOut() : undefined;
    failLate();
    await slow;
    assert.equal(await discover.getDiscoverPostById(addresses[0]), await good);
});

test("whoever can go on without the post does: the feed that opens on it, and a chat about its animal. A page that shows it does not", async () => {
    everyKind();
    const {GET} = require("@/app/api/app/discover/route") as typeof import("@/app/api/app/discover/route");
    const {NextRequest} = require("next/server") as typeof import("next/server");
    const {getPublicCaptureDetail} = require("@/data/authenticated-app") as typeof import("@/data/authenticated-app");
    const {buildAskCaptureGrounding} = require("@/data/ask-grounding") as typeof import("@/data/ask-grounding");
    const opened = async (on = addresses[3]) => (await (await GET(new NextRequest(`https://x.test/api/app/discover?hydrate=1&focusPostId=${on}`))).json() as {timeline: Array<{id: string}>}).timeline.map((item) => item.id);
    assert.deepEqual((await opened())[0], addresses[3]);
    assert.equal((await opened(addresses[0])).filter((id) => id === addresses[0]).length, 1, "it stands in the feed once, though the feed has it too");
    assert.deepEqual([(await getPublicCaptureDetail(uuid(11)))?.capture.animalName, (await buildAskCaptureGrounding(uuid(11)))?.name], ["Red Fox", "Red Fox"]);
    now += HOUR;
    instead = ({name, query}) => name === "discover_challenge_history_v2" || (name === "discover_feed_v1" && query.has("capture_id")) ? timedOut() : undefined;
    const without = await opened();
    assert.ok(without.length > 0 && !without.includes(addresses[3]));
    assert.equal(await buildAskCaptureGrounding(uuid(11)), null);
    await assert.rejects(getPublicCaptureDetail(uuid(11)));
});

test("a post shows the photos that the feed lists, in the order of the phone, and asks for no others", async () => {
    // (The photo table holds the originals. The feed's view may name another version, or leave one out.)
    db.rows.discover_feed_v1 = [
        capture(1, 5, {media_assets: [photo(0), photo(1), photo(2, {media_kind: "loop", mime_type: "video/mp4", poster_storage_bucket: "captures", poster_storage_path: "ana/2-poster.jpg"})], feed_activity_at: iso(now), capture_created_at: iso(now - 90 * HOUR)}),
        capture(2, 5, {media_assets: null, image_bucket: "captures", image_path: "ana/only.jpg", image_mime_type: "image/jpeg"}), capture(3, 5, {media_assets: []})
    ];
    db.rows.capture_images = [1, 2, 3].flatMap((n) => [0, 1, 2, 3, 4].map((k) => ({...photo(k), capture_id: uuid(n), storage_path: `original/${k}.jpg`})));
    const [many, one, none] = await Promise.all([1, 2, 3].map((n) => discover.getDiscoverCaptureById(uuid(n))));
    assert.deepEqual(many?.mediaAssets.map((asset) => [/^\/api\/([a-z-]+)\/.*ana%2F(\d)/.exec(asset.url)?.slice(1).join(), asset.kind, Boolean(asset.posterUrl)]), [["capture-media,2", "loop", true], ["capture-images,1", "photo", false]]);
    assert.deepEqual([many?.coverFirstMediaAssets?.[0].id, many?.activityBadge, many?.activityLine, many?.mediaCount], [uuid(5000), "Added media", "Ana added media to Red Fox", 3]);
    assert.ok(many?.imageSrc.includes("2-poster.jpg") && one?.imageSrc.includes("only.jpg") && one.mediaAssets.length === 1);
    assert.deepEqual(none?.mediaAssets.map((asset) => asset.id), [`${uuid(3)}:fallback`]);
    assert.equal(asked("capture_images").length, 0);
});

test("a card shows the name that was guessed, however sure the guess; Uncertain is a card without a name. Trades and grades still ask how sure", async () => {
    const nameless = {normalized_identity_key: null, species_profile_id: null, scientific_name: null};
    db.rows.discover_feed_v1 = [capture(1, 1, {confidence: 0.2, capture_grade: 1}), capture(2, 1, {...nameless, animal_name: "Unknown animal", confidence: 0.9, capture_grade: null}), capture(3, 1, {...nameless, animal_name: "Wing pattern"}), capture(4, 1, {zoo_or_wild: "Zoo"})];
    const cards = await Promise.all([1, 2, 3, 4].map((n) => discover.getDiscoverCaptureById(uuid(n))));
    assert.deepEqual(cards.map((card) => [card?.animalName, card?.isUncertain, card?.hasUncertaintyFallback, card?.isChallengeAnalysisEligible, card?.captureGrade]), [
        ["Red Fox", false, true, false, 1], ["Uncertain animal", true, true, false, null], ["Uncertain animal", true, false, true, 8], ["Red Fox", false, false, false, 8]
    ]);
    assert.deepEqual([cards[1]?.gradeBreakdown, Boolean(cards[0]?.gradeBreakdown)], [null, true], "no grade, no word on how it came about");
});

test("a card's columns are asked for: all that it reads, and no others", () => {
    const cards = require("@/data/discover-cards") as typeof import("@/data/discover-cards");
    // (Not in the view: a capture's validity stands in `raw_json`. The poster's count comes with one of the feed's functions alone.)
    const elsewhere = ["capture_validity", "captureValidity", "authenticity_status", "authenticityStatus", "profile_indexed_species_count"];
    const readBy = (card: (row: Row) => unknown, rows: Row[]) => {
        const read = new Set<string>();
        for (const row of rows) card(new Proxy(row, {get: (of, column) => (typeof column === "string" && read.add(column), Reflect.get(of, column))}));
        return [...read].filter((column) => !elsewhere.includes(column)).sort();
    };
    const nothing = {byProfileId: new Map(), byIdentityKey: new Map(), byScientificSpeciesKey: new Map()} as unknown as Parameters<typeof cards.mapCaptureRow>[2];
    assert.deepEqual(readBy((row) => cards.mapCaptureRow(row, new Map(), nothing), [{}, capture(1, 1), capture(1, 1, {media_assets: null, image_bucket: "captures", image_path: "ana/only.jpg"})]), cards.captureColumns.split(",").sort());
    assert.deepEqual(readBy(cards.mapChallengeRow, [{}, battle(1), {...battle(1), challenge_format: "best_of_3_v2", battle_status: "completed"}]), cards.battleColumns.split(",").sort());
    assert.deepEqual(readBy(cards.mapTradeRow, [{}, trade(1, 1)]), cards.tradeColumns.split(",").sort());
    const [older, newer] = [cards.olderCaptureColumns.split(","), cards.captureColumns.split(",")];
    assert.deepEqual([older.filter((column) => !newer.includes(column)), older.length], [[], 35]);
});

test("an animal that only the catalogue knows brings its number, its lesson and its page", async () => {
    const animal = {
        species_profile_id: uuid(7100), normalized_identity_key: "quokka_test", scientific_name: "Setonix testus", animaldex_number: 4321, display_name: "Quokka Test", animal_name: "Quokka Test", landing_page_slug: "quokka-test",
        catalog_status: "indexed", identity_kind: "species", principle_name: "Cheer", core_lesson: "Smile first.", best_use_cases: ["First meetings"], created_at: iso(now), updated_at: iso(now)
    };
    db.rows = {
        species_catalog_v1: [animal], species_profiles: [{id: uuid(7100), animaldex_number: 4321, catalog_status: "indexed"}], discover_animal_trial_timeline_v1: [trial(2, 1, {species_profile_id: uuid(7100)})],
        discover_feed_v1: [capture(1, 1, {species_profile_id: uuid(7100), normalized_identity_key: "quokka_test", scientific_name: "Setonix testus", animal_name: "Quokka Test"})]
    };
    const [shared, tried] = await Promise.all([`capture-${uuid(1)}`, `animal-trial-${uuid(2)}`].map((address) => discover.getDiscoverPostById(address)));
    assert.ok(shared?.kind === "capture" && tried?.kind === "animal-trial");
    assert.deepEqual([shared.animalDexNumber, shared.coreLesson, shared.learnedPrinciple, shared.bestForTags, tried.href], [4321, "Smile first.", "Cheer", ["First meetings"], "/animals/quokka-test"]);
    const wanted = asked("species_catalog_v1").map(({query}) => query.toString()).join();
    assert.ok(wanted.includes(uuid(7100)) && wanted.includes("quokka_test"), "asked for by what the post says of its animal");
    newestFeed();
    const {timeline} = await feedOf(5);
    assert.deepEqual(timeline.map((item) => item.kind === "capture" ? [item.animalDexNumber, item.coreLesson] : item.kind === "animal-trial" ? item.href : null), [[4321, "Smile first."], "/animals/quokka-test"]);
    assert.deepEqual((await discover.getDiscoverAnimalTrialCohort([uuid(7100)], 5)).map((attempt) => attempt.href), ["/animals/quokka-test"]);
});

test("an animal with two pages is opened by its original one from a photo and from a Trial, under the name it was given", async () => {
    const cat = {species_profile_id: uuid(7200), normalized_identity_key: "cat", scientific_name: "Felis catus", animaldex_number: 4322, display_name: "Domestic Cat", animal_name: "Domestic Cat", landing_page_slug: "cat", catalog_status: "indexed", identity_kind: "species", created_at: iso(now), updated_at: iso(now)};
    db.rows = {
        species_catalog_v1: [cat], species_profiles: [{id: uuid(7200), animaldex_number: 4322, catalog_status: "indexed"}], discover_animal_trial_timeline_v1: [trial(2, 1, {species_profile_id: uuid(7200)})],
        discover_feed_v1: [capture(1, 1, {species_profile_id: uuid(7200), normalized_identity_key: "cat", scientific_name: "Felis catus", animal_name: "House Cat"})]
    };
    const [shared, tried] = await Promise.all([`capture-${uuid(1)}`, `animal-trial-${uuid(2)}`].map((address) => discover.getDiscoverPostById(address)));
    assert.ok(shared?.kind === "capture" && tried?.kind === "animal-trial");
    assert.deepEqual([shared.href, tried.href], ["/animals/domestic-cat", "/animals/domestic-cat"]);
    assert.match(shared.animalName, /Cat/);
});

// MARK: The feed

const feedOf = async (limit: number, cursor: DiscoverTimelineCursor | null = null) => discover.getDiscoverTimelineBundle(limit, cursor);
const ids = (items: Array<{id: string}>) => items.map((item) => item.id.replace(/abcdef00-0000-4000-8000-0*/, ""));
/** The feed's functions as the server has them: `rows` in its order, a page after the last item that the reader holds. */
const pageOf = <T>(rows: T[], idOf: (row: T) => unknown, after: unknown, limit: unknown) => {
    const start = after ? rows.findIndex((row) => idOf(row) === after) + 1 : 0;
    return rows.slice(start, start + Number(limit));
};
const newestFeed = () => {
    db.functions.discover_feed_shuffled_v1 = (args) => pageOf(db.rows.discover_feed_v1, (row) => row.capture_id, args.p_after_capture_id, args.p_limit);
};

test("without an account the feed is newest first, with the other posts between, nothing twice and nothing left out", async () => {
    db.rows = {
        discover_feed_v1: Array.from({length: 40}, (_, i) => capture(i + 1, i + 1)),
        // The first says the same as post 1, a minute apart. The second is about post 2, but from long before.
        discover_alignment_timeline_v1: [alignment(101, 1, {rewarded_capture_id: uuid(1), completed_at: iso(now - HOUR + 60_000)}), alignment(102, 20.5, {rewarded_capture_id: uuid(2)})],
        discover_principle_fusion_timeline_v1: [fusion(103, 3, {receiver_capture_id: uuid(3)}), fusion(104, 30.5, {receiver_capture_id: uuid(4)})],
        // (The Trial is of the same moment as post 6, where the first page ends: a post comes before a Trial.)
        discover_trade_history_v1: [trade(105, 2.5)], discover_animal_trial_timeline_v1: [trial(106, 6)]
    };
    newestFeed();
    const first = await feedOf(7);
    assert.deepEqual(ids(first.timeline), ["alignment-101", "capture-2", "trade-105", "fusion-103", "capture-4", "capture-5", "capture-6"]);
    assert.deepEqual(first.nextCursor, {date: iso(now - 6 * HOUR), sortRank: 2, id: `capture-${uuid(6)}`, afterCaptureId: uuid(6)});
    assert.deepEqual(said(first.timeline[1]), EVERYTHING);
    // (The ranked lists are for members alone: the server refuses everybody else.)
    assert.deepEqual([calls.filter(({name}) => name.includes("_ranked_")).length, new Set(calls.map(({name}) => name).filter((name) => name.includes("_unseen_"))).size], [0, 4]);
    const seen = [...first.timeline];
    for (let cursor: DiscoverTimelineCursor | null = first.nextCursor; cursor;) {
        const next: Awaited<ReturnType<typeof feedOf>> = await feedOf(7, cursor);
        seen.push(...next.timeline);
        cursor = next.nextCursor;
    }
    assert.equal(new Set(ids(seen)).size, seen.length);
    // (Posts 1 and 3 are shown by the alignment and the fusion.)
    assert.deepEqual(ids(seen).filter((id) => id.startsWith("capture")), Array.from({length: 40}, (_, i) => `capture-${i + 1}`).filter((id) => id !== "capture-1" && id !== "capture-3"));
    assert.deepEqual(ids(seen).filter((id) => !id.startsWith("capture")).sort(), ["alignment-101", "alignment-102", "animal-trial-106", "fusion-103", "fusion-104", "trade-105"]);
    assert.equal(asked("discover_challenge_history_v2").length, 0, "an old battle has its link, and no place in the feed");
    // A page as long as what is read at least; and a page's address from before the posts had a place of their own in it.
    const long = await feedOf(30), {afterCaptureId, ...old} = long.nextCursor ?? assert.fail("a full page has a next one");
    assert.deepEqual([long.timeline.length, afterCaptureId, ids((await feedOf(3, old)).timeline)], [30, uuid(27), ["capture-28", "capture-29", "capture-30"]]);
    assert.equal(asked("capture_images").length, 0);
});

test("a long feed with many other posts between loses none, and does not end early", async () => {
    db.rows.discover_feed_v1 = Array.from({length: 60}, (_, i) => capture(i + 1, i + 1));
    db.rows.discover_alignment_timeline_v1 = Array.from({length: 22}, (_, i) => alignment(101 + i, i + 0.5, {rewarded_capture_id: uuid(900 + i)}));
    newestFeed();
    const seen: string[] = [];
    let page = await feedOf(12);
    for (seen.push(...ids(page.timeline)); page.nextCursor; seen.push(...ids(page.timeline))) page = await feedOf(12, page.nextCursor);
    assert.deepEqual([seen.length, new Set(seen).size], [82, 82]);
});

test("where the feed's function fails, the newest posts are read from the view, with older columns if need be", async () => {
    db.rows.discover_feed_v1 = Array.from({length: 30}, (_, i) => capture(30 - i, 30 - i));
    assert.deepEqual(ids((await feedOf(3)).timeline), ["capture-1", "capture-2", "capture-3"]);
    db.unknown = new Set(["ark_stat_gains"]);
    const {timeline} = await feedOf(3);
    assert.deepEqual(timeline.map((item) => said(item).slice(0, 2)), [1, 2, 3].map(() => ["Red Fox", 8]));
    instead = ({name}) => name.startsWith("discover_") ? timedOut() : undefined;
    assert.deepEqual(await feedOf(3), {timeline: [], featured: [], nextCursor: null});
});

const SESSION = {asOf: ""};
/** What `discover_feed_items_v2` sends for each item: a post, or a moment aboard the Ark. */
const post = (n: number, extra: Row = {}) => ({item_kind: "capture", item_id: uuid(n), capture: {...capture(n, n), profile_indexed_species_count: 12, ...extra}, moment: null});
const moment = (n: number) => ({item_kind: "ark_moment", item_id: uuid(n), capture: null, moment: {moment_id: uuid(n)}});
const rankedFeed = (items: Row[]) => {
    db.functions.discover_feed_items_v2 = (args) => {
        // A new session deals the list anew; here it has nothing that was not in the last one.
        if (SESSION.asOf && args.p_as_of !== SESSION.asOf) return [];
        SESSION.asOf = String(args.p_as_of);
        return pageOf(items, (item) => item.item_id, args.p_after_item_id, args.p_limit);
    };
};

test("somebody signed in gets the server's order, moments and other posts between, and one session to the end", async () => {
    viewer = uuid(900);
    SESSION.asOf = "";
    // (The first says the same as post 6, which is not shown for it.)
    db.rows.discover_alignment_timeline_ranked_v1 = [alignment(101, 6, {rewarded_capture_id: uuid(6), novelty: 1}), alignment(102, 9, {rewarded_capture_id: uuid(78), novelty: 1})];
    rankedFeed([post(5, {user_id: uuid(905), profile_indexed_species_count: null}), post(3), post(9), post(6), moment(201), ...[1, 8, 2, 7, 4].map((n) => post(n)), moment(202)]);
    const first = await feedOf(8);
    assert.deepEqual(ids(first.timeline), ["capture-5", "capture-3", "capture-9", "capture-1", "capture-8", "capture-2", "alignment-101"]);
    assert.deepEqual(first.timeline.flatMap((item) => item.kind === "capture" ? [item.collector.indexedCount] : []), [null, 12, 12, 12, 12, 12]);
    assert.deepEqual(said(first.timeline[0]), EVERYTHING);
    assert.equal(asked("public_user_profile_stats_v1").length, 0, "the posters' counts came with the page");
    assert.equal(new Set(calls.map(({name}) => name).filter((name) => /_ranked_v1$/.test(name))).size, 4, "all four kinds of other posts, in this reader's own order");
    assert.deepEqual(first.arkMoments?.map((entry) => [entry.afterPostId, (entry.row as Row).moment_id]), [[`capture-${uuid(9)}`, uuid(201)]]);
    assert.deepEqual([first.arkMomentsFromFeed, first.nextCursor?.afterCaptureId, first.nextCursor?.asOf], [true, uuid(2), SESSION.asOf]);
    now += 60_000;
    const last = await feedOf(8, first.nextCursor);
    // The list is at its end: the rest of it, then what is left of the other posts.
    assert.deepEqual([ids(last.timeline), last.nextCursor], [["capture-7", "capture-4", "alignment-101", "alignment-102"], null]);
    assert.deepEqual(last.arkMoments?.map((entry) => entry.afterPostId), [`capture-${uuid(4)}`]);
    assert.equal(asked("discover_feed_items_v2").filter((call) => call.args.p_as_of !== SESSION.asOf).length, 1, "a new session is tried once before the feed ends");
    assert.deepEqual([asked("discover_feed_shuffled_v1").length, asked("capture_images").length], [0, 0]);
});

test("when every post was seen, a new session deals them again and goes on by its own name. A first page that is short is the whole feed", async () => {
    viewer = uuid(900);
    const sessions: unknown[] = [];
    db.functions.discover_feed_items_v2 = (args) => {
        if (!sessions.includes(args.p_as_of)) sessions.push(args.p_as_of);
        return pageOf([4, 3, 2, 1].map((n) => post(n)), (item) => item.item_id, args.p_after_item_id, args.p_limit);
    };
    const first = await feedOf(3);
    now += 60_000;
    const second = await feedOf(3, first.nextCursor);
    now += 60_000;
    const third = await feedOf(3, second.nextCursor);
    assert.deepEqual([first, second, third].map(({timeline}) => ids(timeline)), [["capture-4", "capture-3", "capture-2"], ["capture-1", "capture-4", "capture-3", "capture-2"], ["capture-1", "capture-4", "capture-3", "capture-2"]]);
    assert.deepEqual([first, second, third].map(({nextCursor}) => nextCursor?.asOf), sessions);
    calls = [];
    const whole = await feedOf(10);
    assert.deepEqual([ids(whole.timeline), whole.nextCursor, asked("discover_feed_items_v2").length], [["capture-4", "capture-3", "capture-2", "capture-1"], null, 1]);
});

test("a server without the newest feed function is asked for the one before, and then for the newest posts", async () => {
    viewer = uuid(900);
    db.rows.discover_feed_v1 = [1, 2, 3].map((n) => capture(n, n));
    db.functions.discover_feed_ranked_v1 = () => [3, 1, 2].map((n) => capture(n, n));
    const ranked = await feedOf(3);
    assert.deepEqual([ids(ranked.timeline), ranked.arkMomentsFromFeed, Boolean(ranked.nextCursor?.asOf)], [["capture-3", "capture-1", "capture-2"], undefined, true]);
    assert.deepEqual(said(ranked.timeline[0]), EVERYTHING);
    assert.equal(asked("public_user_profile_stats_v1").length, 1, "the posters' counts are asked for once a page");
    db.functions = {};
    const newest = await feedOf(3);
    assert.deepEqual([ids(newest.timeline), newest.nextCursor], [["capture-1", "capture-2", "capture-3"], null]);
});

test("a ranked feed that fails is empty at first and an error further down, never another feed in its place", async () => {
    viewer = uuid(900);
    db.rows.discover_feed_v1 = [capture(1, 1)];
    instead = ({name}) => name === "discover_feed_items_v2" ? timedOut() : undefined;
    assert.deepEqual(await feedOf(5), {timeline: [], featured: [], nextCursor: null});
    assert.equal(calls.length, 2, "it is asked twice");
    await assert.rejects(feedOf(5, {date: iso(now), sortRank: 2, id: "capture-x", afterCaptureId: uuid(3), asOf: iso(now - HOUR)}), /discover_feed_items_v2/);
});

test("above the feed: the six most endorsed posts, then the rarest, twelve in all and none twice", async () => {
    const above = async (endorsements: Record<number, number>) => {
        db.rows.discover_feed_v1 = Array.from({length: 14}, (_, i) => capture(i + 1, i + 1, {endorsement_count: endorsements[i + 1] ?? 0, game_stats: {rarity: 100 - i}}));
        return (await feedOf(14)).featured.map((item) => `${item.kind} ${Number(item.captureId.slice(-3))}`);
    };
    const of = (kind: string, ...posts: number[]) => posts.map((n) => `${kind} ${n}`);
    assert.deepEqual(await above({2: 1, 3: 2}), [...of("endorsed", 3, 2), ...of("rare", 1, 4, 5, 6, 7, 8)]);
    assert.deepEqual(await above({8: 1, 9: 2, 10: 3, 11: 4, 12: 5, 13: 6, 14: 7}), [...of("endorsed", 14, 13, 12, 11, 10, 9), ...of("rare", 1, 2, 3, 4, 5, 6)]);
    assert.deepEqual(await above({}), of("rare", 1, 2, 3, 4, 5, 6, 7, 8, 9, 10));
});

// MARK: Around a post

test("the ranking strip under a post: its animal's posts by score, the post itself first, and each poster's count", async () => {
    db.rows.discover_feed_v1 = [...Array.from({length: 12}, (_, i) => capture(i + 1, 1)), capture(50, 1, {species_profile_id: uuid(7001), normalized_identity_key: "gray_wolf", score: 99})];
    db.rows.public_user_profile_stats_v1 = [{user_id: uuid(900), indexed_species_count: 31}];
    const strip = async (offset: number, by: object) => discover.getDiscoverRankingSiblings({captureId: uuid(3), offset, limit: 5, ...by});
    const first = await strip(0, {speciesProfileId: uuid(7000), normalizedIdentityKey: "red_fox"});
    assert.deepEqual([ids(first.items), first.hasMore, first.nextOffset], [["capture-12", "capture-11", "capture-10", "capture-9", "capture-8"], true, 5]);
    assert.deepEqual([...new Set(first.items.map((item) => item.collector.indexedCount))], [31]);
    assert.deepEqual(said(first.items[0]), EVERYTHING);
    assert.equal(asked("public_user_profile_stats_v1").length, 1);
    const third = await strip(5, {normalizedIdentityKey: "Red_Fox"});
    assert.deepEqual([ids(third.items), third.nextOffset], [["capture-7", "capture-6", "capture-5", "capture-4", "capture-3"], 10], "further down it stays where its score puts it");
    assert.deepEqual(ids((await discover.getDiscoverRankingSiblings({captureId: uuid(3), speciesProfileId: uuid(7000)})).items).slice(0, 2), ["capture-3", "capture-12"], "on the first page it is first");
    db.rows.discover_feed_v1.push(capture(1, 1));
    assert.deepEqual(await strip(10, {speciesProfileId: uuid(7000)}).then(({hasMore, nextOffset, items}) => [hasMore, nextOffset, ids(items)]), [false, null, ["capture-2", "capture-1"]], "none twice");
    calls = [];
    const none = {items: [], hasMore: false, nextOffset: null};
    assert.deepEqual([await strip(0, {}), calls.length], [none, 0], "without an animal there is nobody to rank with");
    instead = ({name}) => name === "discover_feed_v1" ? timedOut() : undefined;
    assert.deepEqual(await strip(0, {speciesProfileId: uuid(7000)}), none);
});

test("the strip under a post of the feed does not ask again for the counts that came with the feed's page", async () => {
    viewer = uuid(900);
    SESSION.asOf = "";
    rankedFeed([post(3), post(1)]);
    await feedOf(8);
    db.rows.discover_feed_v1 = [capture(3, 3), capture(1, 1)];
    const {items} = await discover.getDiscoverRankingSiblings({captureId: uuid(3), speciesProfileId: uuid(7000)});
    assert.deepEqual([items.map((item) => item.collector.indexedCount), asked("public_user_profile_stats_v1").length], [[12, 12], 0]);
});

test("a Trial's other attempts: newest first, a page at a time, of one kind if asked; and the still that a finished one may show", async () => {
    db.rows.discover_animal_trial_timeline_v1 = [trial(1, 5), trial(2, 3, {frequency: "HIGH"}), trial(3, 1), trial(4, 2, {species_profile_id: uuid(7001)})];
    const attempts = async (...rest: [number, number?, (string | null)?]) => ids(await discover.getDiscoverAnimalTrialCohort([uuid(7000).toUpperCase(), "not-an-id"], ...rest));
    assert.deepEqual([await attempts(10), await attempts(1, 1), await attempts(10, 0, "high")], [["animal-trial-3", "animal-trial-2", "animal-trial-1"], ["animal-trial-2"], ["animal-trial-2"]]);
    // The still is private: it can be had only by its own Trial's id, and only as long as that is shared.
    db.rows.discover_animal_trial_timeline_v1[1].evidence_storage_path = "ana/two.jpg";
    assert.deepEqual(await discover.getDiscoverAnimalTrialEvidenceReference(uuid(2).toUpperCase()), {bucket: "journal-proofs", path: "ana/two.jpg"});
    const [shared] = db.rows.discover_animal_trial_timeline_v1.splice(1, 1);
    assert.equal(await discover.getDiscoverAnimalTrialEvidenceReference(uuid(2)), null);
    assert.ok(asked("discover_animal_trial_timeline_v1").every(({init}) => !init.next && !init.cache));
    db.rows.discover_animal_trial_timeline_v1 = [...Array.from({length: 60}, (_, i) => trial(i + 10, i + 10)), shared];
    assert.equal((await attempts(1_000_000)).length, 40, "however many are asked for");
    calls = [];
    assert.deepEqual([await discover.getDiscoverAnimalTrialCohort(["not-an-id"], 5), await discover.getDiscoverAnimalTrialEvidenceReference("1"), calls.length], [[], null, 0]);
    now += HOUR;
    instead = ({name}) => name === "species_catalog_v1" || name === "species_profiles" ? timedOut() : undefined;
    assert.deepEqual((await discover.getDiscoverAnimalTrialCohort([uuid(7000)], 1)).map((attempt) => attempt.href), ["/animals"], "without the catalogue each leads to the directory");
    instead = ({name}) => name.startsWith("discover_") ? timedOut() : undefined;
    assert.deepEqual([await attempts(10), await discover.getDiscoverAnimalTrialEvidenceReference(uuid(1))], [[], null]);
});

test("the owner's own card: every photo with what it takes to manage it, the cover first, read with their session; and whether it is a pet", async () => {
    viewer = uuid(900);
    db.rows.capture_images = [photo(2, {capture_id: uuid(1)}), photo(0, {capture_id: uuid(1), observation_id: uuid(8)}), photo(1, {capture_id: uuid(2)}), photo(3, {capture_id: uuid(1), storage_path: ""})];
    const media = await discover.getOwnedCaptureMediaAssets(uuid(1));
    assert.deepEqual(media.map((asset) => [asset.mediaRowId, asset.hasIndependentAnalysis, asset.createdAt]), [[uuid(5000), true, iso(now)], [uuid(5002), false, iso(now - 2 * HOUR)]]);
    assert.ok(asked("capture_images").every(({as}) => as === `Bearer token of ${viewer}`));
    assert.deepEqual([await discover.getOwnedCaptureMediaAssets(" "), await discover.getOwnedCaptureMediaAssets(uuid(9))], [[], []]);
    db.rows.profile_pets = [{user_id: uuid(900), capture_id: uuid(1)}, {user_id: uuid(901), capture_id: uuid(2)}];
    assert.deepEqual(await Promise.all([1, 2, 3].map((n) => discover.getOwnedCapturePetState(uuid(n)))), [true, false, false], "somebody else's pet is not mine");
    viewer = null;
    assert.equal(await discover.getOwnedCapturePetState(uuid(1)), false);
    viewer = uuid(900);
    instead = ({name}) => name === "profile_pets" ? timedOut() : undefined;
    assert.equal(await discover.getOwnedCapturePetState(uuid(1)), false);
    instead = ({name}) => name === "capture_images" ? timedOut() : undefined;
    assert.deepEqual(await discover.getOwnedCaptureMediaAssets(uuid(1)), []);
});

test("somebody else's card: what they added comes as the server gives it, with their session, marked; and without that function nothing does", async () => {
    viewer = uuid(900);
    assert.deepEqual([await discover.getAddedCaptureMediaAssets(uuid(1)), await discover.getAddedCaptureMediaAssets(" ")], [[], []]);
    const film = {id: uuid(6002), capture_id: uuid(1), storage_bucket: "capture-media", storage_path: "o/c/extra-2.mp4", mime_type: "video/mp4", media_kind: "video", duration_ms: 4000, sort_order: 1002};
    db.functions.card_added_media_v1 = ({p_capture_id}) => p_capture_id === uuid(1) ? [photo(1, {id: uuid(6001), storage_path: "o/c/extra-1.jpg", sort_order: 1001}), film] : [];
    const added = await discover.getAddedCaptureMediaAssets(uuid(1));
    assert.deepEqual(added.map((asset) => [asset.id, asset.kind, asset.sortOrder, asset.addedByOwner]), [[uuid(6001), "photo", 1001, true], [uuid(6002), "video", 1002, true]]);
    assert.equal(added[1].posterUrl, null, "another file is never its still");
    assert.ok(!added.some((asset) => asset.mediaRowId || asset.hasIndependentAnalysis), "nothing here can be managed");
    assert.equal(asked("card_added_media_v1").at(-1)?.as, `Bearer token of ${viewer}`);
});
