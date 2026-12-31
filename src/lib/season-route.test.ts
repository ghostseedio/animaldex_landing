import assert from "node:assert/strict";
import test from "node:test";
import {askSeason, seasonCardGet, seasonChoosePost, seasonGet, seasonHallGet, seasonHeartPost, seasonPhotoFile, seasonQuietPost, seasonStoryGet, type SeasonDeps} from "./season-route";
import {SEASON_WORDS_EN} from "./season-words";

/** `/api/season/*`: null for everybody who may not see it, nothing asked while the switch is off, and no change made for another site. */

const CAPTURE = "11111111-1111-4111-8111-111111111111";
const words = async () => ({...SEASON_WORDS_EN, title: "Hewan terakhir"});

type Asked = {name: string; args: Record<string, unknown>};

function deps(answer: {data?: unknown; error?: {code?: string; message?: string} | null} | Error, more: Partial<SeasonDeps> = {}) {
    const asked: Asked[] = [];
    const all: SeasonDeps = {
        signedIn: true,
        flags: async () => ({season: true}),
        client: () => ({
            rpc: async (name, args) => {
                asked.push({name, args});
                if (answer instanceof Error) throw answer;
                return {data: answer.data ?? null, error: answer.error ?? null};
            }
        }),
        ...more
    };
    return {asked, all};
}

const post = (body: unknown, site = "same-origin") => new Request("https://example.test/api/season/choose", {method: "POST", headers: {"sec-fetch-site": site}, body: JSON.stringify(body)});
const query = (text: string) => new URLSearchParams(text);

async function quietly<Result>(run: () => Promise<Result>): Promise<Result> {
    const warn = console.warn;
    console.warn = () => undefined;
    try {
        return await run();
    } finally {
        console.warn = warn;
    }
}

test("the answer goes on as the server wrote it, the short one unless the whole page is asked for", async () => {
    const {asked, all} = deps({data: {state: "running"}});
    assert.deepEqual(await seasonGet(query(""), all, words), {status: 200, body: {season: {state: "running"}}});
    assert.deepEqual(await seasonGet(query("full=1"), all, words), {status: 200, body: {season: {state: "running"}}});
    assert.deepEqual(asked, [{name: "season_v1", args: {p_full: false}}, {name: "season_v1", args: {p_full: true}}]);
});

test("the words come only with an answer: without one there is not even the name", async () => {
    assert.equal(((await seasonGet(query("words=id"), deps({data: {state: "running"}}).all, words)).body.words as {title: string}).title, "Hewan terakhir");
    assert.deepEqual(await seasonGet(query("words=id"), deps({data: null}).all, words), {status: 200, body: {season: null}});
});

test("signed out, switched off or without a database nothing is asked, and the answer is null", async () => {
    for (const more of [{signedIn: false}, {flags: async () => ({season: false})}, {flags: async () => ({})}, {client: () => null}]) {
        const {asked, all} = deps({data: {state: "running"}}, more);
        assert.deepEqual(await seasonGet(query("full=1&words=en"), all, words), {status: 200, body: {season: null}});
        assert.deepEqual(await seasonStoryGet(query("season=1&n=2"), all), {status: 200, body: {story: null}});
        assert.deepEqual(await seasonCardGet(query(`capture=${CAPTURE}`), all), {status: 200, body: {card: null}});
        assert.deepEqual(await seasonHallGet(query(""), all), {status: 200, body: {hall: null}});
        assert.deepEqual(asked, []);
    }
});

test("before the function exists, and with a session that has run out, there is nothing; any other error is a failure", async () => {
    for (const code of ["PGRST202", "42883", "42501", "28000"]) assert.deepEqual(await askSeason(deps({error: {code, message: "no"}}).all, "season_v1", {}), {value: null, failed: false}, code);
    await quietly(async () => {
        assert.deepEqual(await seasonGet(query(""), deps({error: {code: "57014", message: "too slow"}}).all, words), {status: 502, body: {season: null}});
        assert.deepEqual(await seasonStoryGet(query("season=1&n=2"), deps(new Error("fetch failed")).all), {status: 502, body: {story: null}});
    });
});

test("a story and a card are asked for by number and by id, nothing else", async () => {
    const {asked, all} = deps({data: {}});
    await seasonStoryGet(query("season=4&n=417"), all);
    await seasonCardGet(query(`capture=${CAPTURE.toUpperCase()}`), all);
    assert.deepEqual(asked, [{name: "season_entry_v1", args: {p_season: 4, p_n: 417}}, {name: "season_card_v1", args: {p_capture: CAPTURE}}]);
    for (const text of ["", "season=4", "season=4&n=-1", "season=4&n=1e3", "season=x&n=1"]) assert.deepEqual(await seasonStoryGet(query(text), all), {status: 200, body: {story: null}});
    assert.deepEqual(await seasonCardGet(query("capture=417"), all), {status: 200, body: {card: null}});
    assert.equal(asked.length, 2);
});

test("the hall is asked for from its newest winner on, or from a time on", async () => {
    const {asked, all} = deps({data: {winners: [], more: false}});
    assert.deepEqual(await seasonHallGet(query(""), all), {status: 200, body: {hall: {winners: [], more: false}}});
    await seasonHallGet(query("before=2027-02-28T18:00:00.500Z"), all);
    assert.deepEqual(await seasonHallGet(query("before=yesterday"), all), {status: 200, body: {hall: null}});
    assert.deepEqual(asked, [{name: "season_hall_v1", args: {p_before: null}}, {name: "season_hall_v1", args: {p_before: "2027-02-28T18:00:00.500Z"}}]);
    await quietly(async () => assert.equal((await seasonHallGet(query(""), deps(new Error("offline")).all)).status, 502));
});

test("a photo's key opens one of the two copies the server made, and no other file", () => {
    const folder = `${CAPTURE}/${CAPTURE}/derived/${CAPTURE}`, answer = {bucket: "captures", large: `${folder}/card_640.jpg`, small: `${folder}/thumb_320.jpg`};
    assert.deepEqual(seasonPhotoFile(answer, "small"), {bucket: "captures", path: answer.small});
    assert.deepEqual(seasonPhotoFile(answer, "large"), {bucket: "captures", path: answer.large});
    for (const size of ["", "bucket", "original", "constructor"]) assert.equal(seasonPhotoFile(answer, size), null, size);
    const others: unknown[] = [null, "captures", {}, {...answer, bucket: "avatars"}, {...answer, large: `${CAPTURE}/${CAPTURE}/1.jpg`}, {...answer, large: `${folder}/feed_1200.jpg`}, {...answer, large: `${folder}/../card_640.jpg`}, {...answer, large: 4}];
    for (const other of others) assert.equal(seasonPhotoFile(other, "large"), null, JSON.stringify(other));
});

test("another site cannot choose or switch anything, nor can nobody", async () => {
    const {asked, all} = deps({data: {ok: true, chosen: "share"}});
    assert.equal((await seasonChoosePost(post({season: 1, choice: "share"}, "cross-site"), all)).status, 403);
    assert.equal((await seasonQuietPost(post({quiet: true}, "cross-site"), all)).status, 403);
    assert.equal((await seasonChoosePost(post({season: 1, choice: "share"}), {...all, signedIn: false})).status, 401);
    assert.equal((await seasonQuietPost(post({quiet: true}), {...all, signedIn: false})).status, 401);
    for (const body of [null, {}, {season: 1}, {season: "1", choice: "share"}, {season: 1, choice: "both"}]) assert.equal((await seasonChoosePost(post(body), all)).status, 400);
    for (const body of [null, {}, {quiet: "yes"}]) assert.equal((await seasonQuietPost(post(body), all)).status, 400);
    assert.deepEqual(asked, []);
});

test("a choice answers with what counts now, or says that its time is over", async () => {
    const {asked, all} = deps({data: {ok: true, chosen: "take"}});
    assert.deepEqual(await seasonChoosePost(post({season: 4, choice: "take"}), all), {status: 200, body: {ok: true, chosen: "take"}});
    assert.deepEqual(asked, [{name: "season_choose_v1", args: {p_season: 4, p_choice: "take"}}]);
    assert.deepEqual(await seasonChoosePost(post({season: 4, choice: "take"}), deps({data: {ok: false, reason: "closed"}}).all), {status: 200, body: {ok: false}});
    await quietly(async () => assert.equal((await seasonChoosePost(post({season: 4, choice: "take"}), deps({error: {code: "57014"}}).all)).status, 502));
});

test("the switch for its notifications", async () => {
    const {asked, all} = deps({data: true});
    assert.deepEqual(await seasonQuietPost(post({quiet: true}), all), {status: 200, body: {ok: true, quiet: true}});
    assert.deepEqual(await seasonQuietPost(post({quiet: false}), deps({data: false}).all), {status: 200, body: {ok: true, quiet: false}});
    assert.deepEqual(asked, [{name: "season_quiet_v1", args: {p_quiet: true}}]);
    await quietly(async () => assert.equal((await seasonQuietPost(post({quiet: true}), deps(new Error("offline")).all)).status, 502));
});

test("a heart: the reader's own session, a whole request, and a key that is kept until there is a definite answer", async () => {
    const key = "0f0f0f0f-0000-4000-8000-000000000001", whole = {season: 4, n: 7, key, price: 5};
    const {all} = deps({data: {ok: true, price: 5, credits: 12}});
    assert.equal((await seasonHeartPost(post(whole, "cross-site"), all)).status, 403);
    assert.equal((await seasonHeartPost(post(whole), {...all, signedIn: false})).status, 401);
    for (const body of [null, {}, {...whole, key: "x"}, {...whole, n: "7"}, {...whole, price: undefined}]) assert.equal((await seasonHeartPost(post(body), all)).status, 400);
    assert.deepEqual(await seasonHeartPost(post(whole), all), {status: 200, body: {ok: true, answer: {ok: true, price: 5, credits: 12}}});
    assert.deepEqual(await seasonHeartPost(post(whole), deps({error: {code: "PGRST202"}}).all), {status: 200, body: {ok: true, answer: {ok: false, reason: "off"}}});
    await quietly(async () => assert.equal((await seasonHeartPost(post(whole), deps({error: {code: "57014"}}).all)).status, 502));
});
