/**
 * Discover as its readers get it: a shared post (/p/...), the signed-in feed, the ranking strip under a post, and the
 * owner's own card. The real functions run, and only the network is stood in for.
 */
import test, {beforeEach} from "node:test";
import assert from "node:assert/strict";
import React from "react";
import type {DiscoverTimelineItem} from "@/data/discover-timeline";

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
shim("next/headers", {cookies: () => (sessionsRead++, {getAll: () => viewer ? [{name: "sb-database-auth-token", value: "session"}] : [], get() {}, set() {}}), headers: () => new Headers()});
shim("@/lib/viewer", {getViewerUserId: async () => viewer, hasAuthCookie: () => Boolean(viewer)});

const HOUR = 3_600_000;
let now = Date.UTC(2026, 11, 25, 12);
Date.now = () => now;
const iso = (ms: number) => new Date(ms).toISOString();
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

type Row = Record<string, unknown>;
type Call = {name: string; query: URLSearchParams; args: Row; key: string | null; init: RequestInit & {next?: {revalidate?: number}}};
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
        if (IDS[name]?.includes(column) && values.some((value) => !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value))) {
            return json({code: "22P02", message: `invalid input syntax for type uuid: "${wanted}"`}, 400);
        }
        rows = rows.filter((row) => values.some((value) => String(row[column]).toLowerCase() === value.toLowerCase()));
    }
    const order = /^([a-z_]+)\.desc/.exec(query.get("order") ?? "")?.[1];
    if (order) rows.sort((a, b) => String(b[order] ?? "").localeCompare(String(a[order] ?? ""), "en", {numeric: true}));
    const from = Number(query.get("offset") ?? 0);
    return json(only(rows.slice(from, from + Number(query.get("limit") ?? 1000)), query.get("select")));
}

globalThis.fetch = (async (input: string | URL | Request, init: Call["init"] = {}) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    const call: Call = {name: url.pathname.split("/").pop() ?? "", query: url.searchParams, args: init.body ? JSON.parse(String(init.body)) as Row : {}, key: new Headers(init.headers).get("apikey"), init};
    calls.push(call);
    const other = await instead(call);
    if (other) return other;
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
    normalized_identity_key: "red_fox", species_profile_id: uuid(7000), confidence: 0.97, raw_json: {model: {capture_validity: "valid_live_capture"}}, zoo_or_wild: "Wild", score: n, capture_grade: 8, battle_tier: "A",
    game_stats: {dominance: 40, speed: 70, size: 30, intelligence: 60, rarity: 20}, speed_boost: 2, comparison_speed_boost: 1, speed_endorsements: 3, ark_stat_gains: {speed: 4}, total_progression_xp: 500,
    learned_sub_principles: [{receiver_principle_name: "Patience", scenario_tags: ["Wait"]}], media_assets: [photo(0)], ...extra
});
/** What a card says of its animal: every value here comes from columns of its own. */
const said = (item: DiscoverTimelineItem | null | undefined) => {
    assert.ok(item?.kind === "capture");
    return [item.animalName, item.captureGrade, item.battleTier, item.effectiveGameStats.speed, item.arkStatGains?.speed ?? 0, item.bestForTags.join(), item.contextLabel, item.isChallengeAnalysisEligible, item.collector.name, item.imageSrc.includes("ana%2F0.jpg")];
};
const EVERYTHING = ["Red Fox", 8, "A", 80, 4, "Wait", "Wild", true, "Ana", true];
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

// MARK: The feed

const feedOf = async (limit: number, cursor: import("@/data/discover-timeline").DiscoverTimelineCursor | null = null) => discover.getDiscoverTimelineBundle(limit, cursor);
const ids = (items: Array<{id: string}>) => items.map((item) => item.id.replace(/0{8}-0000-4000-8000-0*/, ""));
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
        discover_trade_history_v1: [trade(105, 6.5)], discover_animal_trial_timeline_v1: [trial(106, 2.5)]
    };
    newestFeed();
    const first = await feedOf(8);
    assert.deepEqual(ids(first.timeline), ["alignment-101", "capture-2", "animal-trial-106", "fusion-103", "capture-4", "capture-5", "capture-6", "trade-105"]);
    assert.deepEqual(first.nextCursor, {date: iso(now - 6.5 * HOUR), sortRank: 4, id: `trade-${uuid(105)}`, afterCaptureId: uuid(6)});
    assert.deepEqual(said(first.timeline[1]), EVERYTHING);
    const seen = [...first.timeline];
    for (let cursor = first.nextCursor; cursor;) {
        const next = await feedOf(8, cursor);
        seen.push(...next.timeline);
        cursor = next.nextCursor;
    }
    assert.equal(new Set(ids(seen)).size, seen.length);
    // (Posts 1 and 3 are shown by the alignment and the fusion.)
    assert.deepEqual(ids(seen).filter((id) => id.startsWith("capture")), Array.from({length: 40}, (_, i) => `capture-${i + 1}`).filter((id) => id !== "capture-1" && id !== "capture-3"));
    assert.deepEqual(ids(seen).filter((id) => !id.startsWith("capture")).sort(), ["alignment-101", "alignment-102", "animal-trial-106", "fusion-103", "fusion-104", "trade-105"]);
    assert.equal(asked("discover_challenge_history_v2").length, 0, "an old battle has its link, and no place in the feed");
});

test("where the feed's function fails, the newest posts are read from the view, with older columns if need be", async () => {
    db.rows.discover_feed_v1 = Array.from({length: 30}, (_, i) => capture(i + 1, i + 1));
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
    db.rows.discover_alignment_timeline_ranked_v1 = [alignment(101, 1, {rewarded_capture_id: uuid(77), novelty: 1}), alignment(102, 9, {rewarded_capture_id: uuid(78), novelty: 1})];
    rankedFeed([5, 3, 9, 1, 8, 2, 7, 4].flatMap((n) => n === 9 ? [post(n), moment(201)] : [post(n)]).concat(moment(202)));
    const first = await feedOf(7);
    assert.deepEqual(ids(first.timeline), ["capture-5", "capture-3", "capture-9", "capture-1", "capture-8", "capture-2", "alignment-101"]);
    assert.ok(first.timeline.every((item) => item.kind !== "capture" || item.collector.indexedCount === 12));
    assert.deepEqual(said(first.timeline[0]), EVERYTHING);
    assert.equal(asked("public_user_profile_stats_v1").length, 0, "the posters' counts came with the page");
    assert.deepEqual(first.arkMoments?.map((entry) => [entry.afterPostId, entry.row.moment_id]), [[`capture-${uuid(9)}`, uuid(201)]]);
    assert.deepEqual([first.arkMomentsFromFeed, first.nextCursor?.afterCaptureId, first.nextCursor?.asOf], [true, uuid(2), SESSION.asOf]);
    now += 60_000;
    const last = await feedOf(7, first.nextCursor);
    // The list is at its end: the rest of it, then what is left of the other posts.
    assert.deepEqual([ids(last.timeline), last.nextCursor], [["capture-7", "capture-4", "alignment-101", "alignment-102"], null]);
    assert.deepEqual(last.arkMoments?.map((entry) => entry.afterPostId), [`capture-${uuid(4)}`]);
    assert.equal(asked("discover_feed_items_v2").filter((call) => call.args.p_as_of !== SESSION.asOf).length, 1, "a new session is tried once before the feed ends");
    assert.equal(asked("discover_feed_shuffled_v1").length, 0);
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

test("above the feed: the most endorsed posts, then the rarest", async () => {
    db.rows.discover_feed_v1 = Array.from({length: 14}, (_, i) => capture(i + 1, i + 1, {endorsement_count: i < 3 ? i : 0, game_stats: {rarity: 100 - i}}));
    const {featured} = await feedOf(14);
    assert.deepEqual(featured.map((item) => `${item.kind} ${Number(item.captureId.slice(-3))}`), ["endorsed 3", "endorsed 2", ...[1, 4, 5, 6, 7, 8].map((n) => `rare ${n}`)]);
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
    const third = await strip(5, {normalizedIdentityKey: "Red_Fox"});
    assert.deepEqual([ids(third.items), third.nextOffset], [["capture-7", "capture-6", "capture-5", "capture-4", "capture-3"], 10], "further down it stays where its score puts it");
    assert.deepEqual(ids((await discover.getDiscoverRankingSiblings({captureId: uuid(3), speciesProfileId: uuid(7000)})).items).slice(0, 2), ["capture-3", "capture-12"], "on the first page it is first");
    assert.deepEqual(await strip(10, {speciesProfileId: uuid(7000)}).then(({hasMore, nextOffset, items}) => [hasMore, nextOffset, items.length]), [false, null, 2]);
    calls = [];
    const none = {items: [], hasMore: false, nextOffset: null};
    assert.deepEqual([await strip(0, {}), calls.length], [none, 0], "without an animal there is nobody to rank with");
    instead = ({name}) => name === "discover_feed_v1" ? timedOut() : undefined;
    assert.deepEqual(await strip(0, {speciesProfileId: uuid(7000)}), none);
});

test("a Trial's other attempts: newest first, a page at a time, of one kind if asked; and the still that a finished one may show", async () => {
    db.rows.discover_animal_trial_timeline_v1 = [trial(1, 5), trial(2, 3, {frequency: "HIGH"}), trial(3, 1), trial(4, 2, {species_profile_id: uuid(7001)})];
    const attempts = async (...rest: [number, number?, (string | null)?]) => ids(await discover.getDiscoverAnimalTrialCohort([uuid(7000).toUpperCase(), "not-an-id"], ...rest));
    assert.deepEqual([await attempts(10), await attempts(1, 1), await attempts(10, 0, "high")], [["animal-trial-3", "animal-trial-2", "animal-trial-1"], ["animal-trial-2"], ["animal-trial-2"]]);
    assert.deepEqual(await discover.getDiscoverAnimalTrialEvidenceReference(uuid(1).toUpperCase()), {bucket: "journal-proofs", path: "ana/still.jpg"});
    calls = [];
    assert.deepEqual([await discover.getDiscoverAnimalTrialCohort(["not-an-id"], 5), await discover.getDiscoverAnimalTrialEvidenceReference("1"), calls.length], [[], null, 0]);
    instead = ({name}) => name.startsWith("discover_") ? timedOut() : undefined;
    assert.deepEqual([await attempts(10), await discover.getDiscoverAnimalTrialEvidenceReference(uuid(1))], [[], null]);
});

test("the owner's own card: every photo with what it takes to manage it, the cover first, read with their session; and whether it is a pet", async () => {
    viewer = uuid(900);
    db.rows.capture_images = [photo(2, {capture_id: uuid(1)}), photo(0, {capture_id: uuid(1), observation_id: uuid(8)}), photo(1, {capture_id: uuid(2)}), photo(3, {capture_id: uuid(1), storage_path: ""})];
    const media = await discover.getOwnedCaptureMediaAssets(uuid(1));
    assert.deepEqual(media.map((asset) => [asset.mediaRowId, asset.hasIndependentAnalysis, asset.createdAt]), [[uuid(5000), true, iso(now)], [uuid(5002), false, iso(now - 2 * HOUR)]]);
    db.rows.profile_pets = [{user_id: uuid(900), capture_id: uuid(1)}];
    instead = ({name}) => name === "user" ? json({id: uuid(900), aud: "authenticated", role: "authenticated"}) : undefined;
    assert.deepEqual([await discover.getOwnedCaptureMediaAssets(" "), await discover.getOwnedCaptureMediaAssets(uuid(9))], [[], []]);
    instead = ({name}) => name === "capture_images" ? timedOut() : undefined;
    assert.deepEqual([await discover.getOwnedCaptureMediaAssets(uuid(1)), await discover.getOwnedCapturePetState(uuid(1))], [[], false]);
});
