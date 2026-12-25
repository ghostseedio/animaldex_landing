/**
 * The Ark's public routes: one shared answer instead of one read per visitor, and a signed-in answer for its reader alone.
 * The routes and the Supabase client are the real ones; only the network and the request's cookies are stood in for.
 */
import test, {beforeEach} from "node:test";
import assert from "node:assert/strict";
import cards from "@/data/ark-species-cards.json";
import {clearPublicReads, PUBLIC_READ_FAIL_MS} from "@/lib/public-read-cache";

process.env.SUPABASE_URL = "https://testref.supabase.co";
process.env.SUPABASE_ANON_KEY = "anon-key";

const stub = (name: string, exports: unknown) => {
    const id = require.resolve(name);
    require.cache[id] = {id, filename: id, loaded: true, exports} as unknown as NodeModule;
};
let jar: Array<{name: string; value: string}> = [];
stub("server-only", {});
// (As Next does it: each request holds the cookies it came with.)
stub("next/headers", {cookies: () => {
    const own = jar;
    return {getAll: () => own, get: (name: string) => own.find((one) => one.name === name), set() {}};
}});

type Call = {rpc: string; args: Record<string, unknown>; token: string | null};
let calls: Call[] = [];
let answer: (call: Call) => unknown = () => ({});
let failing = false;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {status, headers: {"Content-Type": "application/json"}});
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    const rpc = /\/rest\/v1\/rpc\/(\w+)/.exec(url)?.[1];
    assert.ok(rpc, `an unexpected request: ${url}`);
    const call = {rpc, args: init?.body ? JSON.parse(String(init.body)) : {}, token: new Headers(init?.headers).get("authorization")};
    calls.push(call);
    await new Promise((resolve) => setImmediate(resolve));
    if (failing) return json({code: "57014", message: "canceling statement due to statement timeout"}, 500);
    return json(answer(call));
}) as typeof fetch;

const realNow = Date.now;
let later = 0;
Date.now = () => realNow() + later;
console.warn = () => {};

beforeEach(() => {
    clearPublicReads();
    calls = [];
    jar = [];
    failing = false;
    later = 0;
    answer = () => ({});
});

const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve)); };

const {NextRequest} = require("next/server") as typeof import("next/server");
async function get(route: string, query = ""): Promise<{status: number; cache: string; body: any}> {
    const request = new NextRequest(`https://animaldex.app/api/ark/${route}${query}`, {headers: {cookie: jar.map((one) => `${one.name}=${one.value}`).join("; ")}});
    const response = await require(`@/app/api/ark/${route}/route`).GET(request, {params: {}});
    return {status: response.status, cache: response.headers.get("cache-control") ?? "", body: await response.json()};
}
/** The cookie a signed-in reader's browser sends (`@supabase/ssr`). */
const signIn = (who: string) => {
    const session = {access_token: `token-of-${who}`, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(realNow() / 1000) + 3600, user: {id: who}};
    jar = [{name: "sb-testref-auth-token", value: `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`}];
};

const KIND = Object.keys((cards as unknown as {byId: Record<string, string>}).byId)[0];
const OTHER = Object.keys((cards as unknown as {byId: Record<string, string>}).byId)[1];
const ID = "11111111-1111-4111-8111-111111111111";

/** Each changed route: its function, an answer of the server's, what the visitor must see of it, and how long it is fresh. */
const ROUTES: Array<{route: string; query?: string; rpc: string; data: unknown; seen: (body: any) => unknown; expect: unknown; freshS: number; staleS: number}> = [
    {route: "ripple", rpc: "voyage_ripple_v1", data: {notable: [[KIND, 3]]}, seen: (b) => b.notable, expect: [[KIND, 3]], freshS: 300, staleS: 600},
    {route: "ripple", query: `?kind=${KIND}`, rpc: "voyage_ripple_v1", data: {kind: KIND, helped: 2}, seen: (b) => b.helped, expect: 2, freshS: 300, staleS: 600},
    {route: "broods", rpc: "voyage_broods_v1", data: {on: true, broods: [{id: "b"}], ended: []}, seen: (b) => b.broods, expect: [{id: "b"}], freshS: 30, staleS: 60},
    {route: "carcasses", rpc: "voyage_carcasses_v1", data: [{id: "c"}], seen: (b) => b.carcasses, expect: [{id: "c"}], freshS: 60, staleS: 120},
    {route: "carers", rpc: "voyage_carers_v1", data: {v: 1, keepers: 4, farmers: 2, homes: 3}, seen: (b) => b.carers.keepers, expect: 4, freshS: 300, staleS: 600},
    {route: "crises", rpc: "voyage_crises_v1", data: {available: true, crises: []}, seen: (b) => b.available, expect: true, freshS: 30, staleS: 60},
    {route: "dormant", rpc: "voyage_dormant_v1", data: [KIND], seen: (b) => b.dormant, expect: [KIND], freshS: 300, staleS: 600},
    {route: "extinct", rpc: "voyage_extinctions_v1", data: {extinctions: []}, seen: (b) => b.available, expect: true, freshS: 60, staleS: 300},
    {route: "forestry", rpc: "voyage_forestry_v1", data: {fromDay: 7, v: 1}, seen: (b) => b.forestry.fromDay, expect: 7, freshS: 300, staleS: 600},
    {route: "human-bonds", rpc: "voyage_human_bonds_v1", data: {bonds: [{a: 1}], children: []}, seen: (b) => b.bonds, expect: [{a: 1}], freshS: 300, staleS: 600},
    {route: "hunting", rpc: "voyage_hunting_v1", data: {on: true}, seen: (b) => b.hunting, expect: {on: true}, freshS: 30, staleS: 60},
    {route: "injured", rpc: "voyage_injured_v1", data: [], seen: (b) => b.injured, expect: [], freshS: 300, staleS: 600},
    {route: "kept", rpc: "voyage_kept_populations_v1", data: {captive_breeding: true, human_use: false}, seen: (b) => b.kept, expect: {captive_breeding: true, human_use: false}, freshS: 300, staleS: 600},
    {route: "mate-wanted", rpc: "voyage_mate_wanted_v1", data: {on: true, kinds: []}, seen: (b) => b.available, expect: true, freshS: 300, staleS: 900},
    {route: "population", query: "?span=month", rpc: "voyage_population_history_v1", data: {base: [[KIND, 1]], steps: []}, seen: (b) => b.kinds, expect: [KIND], freshS: 300, staleS: 600},
    {route: "release", rpc: "voyage_releases_public_v1", data: {available: true, released: [{animal_id: ID, released_ark_day: 3, wild_skill: 0.5}]}, seen: (b) => b.released[ID].releasedArkDay, expect: 3, freshS: 30, staleS: 60},
    {route: "seeds", rpc: "voyage_year_seeds_public_v1", data: {available: true, years: []}, seen: (b) => b.voyage, expect: "first", freshS: 300, staleS: 600},
    {route: "vegetation", rpc: "voyage_vegetation_public_v1", data: {day: 5, zones: {a: 1}}, seen: (b) => b.vegetation.day, expect: 5, freshS: 300, staleS: 600}
];

for (const {route, query, rpc, data, seen, expect, freshS, staleS} of ROUTES) {
    const name = `${route}${query ? query.replace(/=.*/, "") : ""}`;

    test(`${name}: visitors at the same moment make one read, and so do the next ones while it is fresh`, async () => {
        answer = () => data;
        const [one, two] = await Promise.all([get(route, query), get(route, query)]);
        assert.deepEqual(calls.map((call) => call.rpc), [rpc]);
        assert.equal(calls[0].token, "Bearer anon-key", "asked signed out");
        assert.deepEqual(one, two);
        assert.deepEqual(seen(one.body), expect);
        assert.match(one.cache, /^public, s-maxage=/);
        later = (freshS - 5) * 1000;
        assert.deepEqual(await get(route, query), one, "the shared answer is not changed by being served");
        assert.equal(calls.length, 1);
    });

    test(`${name}: a failed read keeps the last good answer; an answer too old to show is waited for`, async () => {
        answer = () => data;
        const good = await get(route, query);
        failing = true;
        later = (freshS + staleS + 60) * 1000;
        assert.deepEqual(await get(route, query), good);
        assert.equal(calls.length, 2, "it did ask again");
        assert.deepEqual(await get(route, query), good);
        assert.equal(calls.length, 2, "and leaves the server alone for a while after a failure");
        failing = false;
        later += PUBLIC_READ_FAIL_MS + 1000;
        assert.deepEqual(await get(route, query), good);
        await settle();
        assert.equal(calls.length, 3);
    });

    test(`${name}: with no good answer yet, a failure is said as before and is not cacheable`, async () => {
        failing = true;
        assert.equal((await get(route, query)).cache, "no-store");
    });
}

test("after a quiet time the first visitor gets the new answer, not the old one", async () => {
    let n = 1;
    answer = () => ({n});
    assert.deepEqual((await get("hunting")).body.hunting, {n: 1});
    n = 2;
    later = 45_000;
    assert.deepEqual((await get("hunting")).body.hunting, {n: 1}, "a little old: served at once, refreshed behind");
    await settle();
    assert.deepEqual((await get("hunting")).body.hunting, {n: 2});
    n = 3;
    later = 3_600_000;
    assert.deepEqual((await get("hunting")).body.hunting, {n: 3}, "an hour old: waited for");
});

test("ripple: a signed-in answer is asked as its reader, and never given to anybody else", async () => {
    // As the server does it: `mine` belongs to whoever asks.
    answer = ({token}) => ({kind: KIND, helped: 9, ...(token?.startsWith("Bearer token-of-") ? {mine: token.slice("Bearer token-of-".length)} : {})});

    signIn("ada");
    const ada = await get("ripple", `?kind=${KIND}`);
    assert.equal(ada.body.mine, "ada");
    assert.equal(ada.cache, "private, no-store");

    jar = [];
    const visitor = await get("ripple", `?kind=${KIND}`);
    assert.ok(!("mine" in visitor.body), "a signed-out visitor after her gets nothing of hers");

    signIn("bo");
    const bo = await get("ripple", `?kind=${KIND}`);
    assert.equal(bo.body.mine, "bo", "and he gets neither hers nor the shared answer");
    assert.equal(bo.cache, "private, no-store");
    assert.deepEqual(calls.map((call) => call.token), ["Bearer token-of-ada", "Bearer anon-key", "Bearer token-of-bo"]);

    // Both at the same moment: two reads, each their own.
    signIn("ada");
    const first = get("ripple", `?kind=${KIND}`);
    signIn("bo");
    const second = get("ripple", `?kind=${KIND}`);
    assert.deepEqual([(await first).body.mine, (await second).body.mine], ["ada", "bo"]);

    // Her failed read is not answered with anything kept, and is not cacheable.
    failing = true;
    signIn("ada");
    const failed = await get("ripple", `?kind=${KIND}`);
    assert.deepEqual([failed.body, failed.cache], [{available: false}, "private, no-store"]);
});

test("every other changed route asks signed out, whoever is there", async () => {
    signIn("ada");
    for (const {route, query, rpc, data} of ROUTES) {
        if (route === "ripple" && query) continue;
        clearPublicReads();
        calls = [];
        answer = () => data;
        await get(route, query);
        assert.deepEqual(calls.map((call) => [call.rpc, call.token]), [[rpc, "Bearer anon-key"]], route);
    }
});

test("ripple: something that is no id stays a 400 without a read", async () => {
    for (const kind of ["", "wolf", `${KIND}x`, "1 or 1=1"]) assert.equal((await get("ripple", `?kind=${encodeURIComponent(kind)}`)).status, 400, kind);
    assert.equal(calls.length, 0);
});

test("ripple: each kind has its own answer, whatever the case of its id; a made-up one is not kept", async () => {
    const kept = () => Array.from((globalThis as {__adexPublicReads?: Map<string, unknown>}).__adexPublicReads?.keys() ?? []).filter((key) => key.includes("voyage_ripple_v1"));
    answer = ({rpc, args}) => (rpc === "voyage_ripple_v1" ? {kind: args.p_kind} : null);
    assert.equal((await get("ripple", `?kind=${KIND}`)).body.kind, KIND);
    assert.equal((await get("ripple", `?kind=${KIND.toUpperCase()}`)).body.kind, KIND);
    assert.equal((await get("ripple", `?kind=${OTHER}`)).body.kind, OTHER);
    assert.equal(kept().length, 2);
    for (let i = 0; i < 20; i++) {
        const madeUp = `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
        assert.equal((await get("ripple", `?kind=${madeUp}`)).body.kind, madeUp);
    }
    assert.equal(kept().length, 2);
});

test("ripple: a kind newer than the species list is kept once it is aboard", async () => {
    const {isArkKind} = require("@/data/ark-kinds") as typeof import("@/data/ark-kinds");
    const snapshot = require("@/ark-scene/fixtures/snapshot-v2.json");
    const newer = "22222222-2222-4222-8222-222222222222";
    answer = ({rpc}) => (rpc === "voyage_public_v2" ? {...snapshot, animals: snapshot.animals.map((one: object, i: number) => (i ? one : {...one, species_profile_id: newer}))} : null);
    later = 86_400_000;
    assert.equal(await isArkKind(newer), true);
    assert.equal(await isArkKind(KIND.toUpperCase()), true);
    assert.equal(await isArkKind("constructor"), false);
    assert.equal(await isArkKind(ID), false);
});

test("population: any span asked is one of three answers", async () => {
    answer = () => ({base: [], steps: []});
    for (const span of ["week", "month", "all", "x", "y", ""]) await get("population", `?span=${span}`);
    assert.equal(calls.length, 3);
});

test("crises: a shared link's own crisis is a read of its own, and no key", async () => {
    answer = () => ({available: true, crises: []});
    await get("crises");
    await get("crises", `?crisis=${ID}`);
    await get("crises", `?crisis=${ID}`);
    await get("crises", "?crisis=nonsense");
    assert.deepEqual(calls.map((call) => call.args.p_crisis), [null, ID, ID]);
});
