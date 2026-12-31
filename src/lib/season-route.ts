/**
 * `/api/season/*` and the season's page, the testable half. Every question goes to the server's own functions under the reader's session;
 * they decide what this reader may know. `null` is an answer: there is nothing to show. The same `null` comes back signed out, while the
 * switch `season` is off, and before the functions exist, so that nothing here tells the difference.
 */

import {isAppFeatureOn, type AppFeatureFlags} from "@/lib/app-feature-flags";
import {isMissingArkFunction} from "@/lib/ark-story";
import {isSmallPhotoCopy} from "@/lib/capture-photo-credit";
import {isServableCaptureMediaReference} from "@/lib/capture-storage-reference";
import {readSeasonChoice, readSeasonTime} from "@/lib/season";
import type {SeasonWords} from "@/lib/season-words";

type RpcError = {code?: string | null; message?: string | null};
export type SeasonClient = {rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{data: unknown; error: RpcError | null}>};
export type SeasonDeps = {
    /** A session cookie came with the request. */
    signedIn: boolean;
    flags: () => Promise<AppFeatureFlags>;
    client: () => SeasonClient | null;
};

/** `failed`: the server could not be asked, so whoever asked keeps what it knew. */
export type SeasonHeard = {value: unknown; failed: boolean};
export type SeasonReply = {status: number; body: Record<string, unknown>};

const NOTHING: SeasonHeard = {value: null, failed: false};
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** (Signed out, the database refuses the function itself.) */
const isNobody = (error: RpcError): boolean => error.code === "42501" || error.code === "28000";

export async function askSeason(deps: SeasonDeps, name: string, args: Record<string, unknown>): Promise<SeasonHeard> {
    if (!deps.signedIn || !isAppFeatureOn(await deps.flags(), "season")) return NOTHING;
    const client = deps.client();
    if (!client) return NOTHING;
    try {
        const {data, error} = await client.rpc(name, args);
        if (!error) return {value: data ?? null, failed: false};
        if (isMissingArkFunction(error) || isNobody(error)) return NOTHING;
        console.warn(`[season] ${name} failed`, error.message?.slice(0, 200));
    } catch (error) {
        console.warn(`[season] ${name} failed`, error instanceof Error ? error.message.slice(0, 200) : "");
    }
    return {value: null, failed: true};
}

const reply = (key: string, heard: SeasonHeard): SeasonReply => ({status: heard.failed ? 502 : 200, body: {[key]: heard.value}});
const number = (value: string | null): number | null => (value !== null && /^\d{1,9}$/.test(value) ? Number(value) : null);

/**
 * `?full=1`: the whole page; otherwise the short answer of the small places. `&words=id`: whoever has none yet gets the words along with
 * an answer, never without one.
 */
export async function seasonGet(query: URLSearchParams, deps: SeasonDeps, words: (locale: string) => Promise<SeasonWords>): Promise<SeasonReply> {
    const answer = reply("season", await askSeason(deps, "season_v1", {p_full: query.get("full") === "1"}));
    const locale = query.get("words");
    return answer.body.season && locale ? {...answer, body: {...answer.body, words: await words(locale)}} : answer;
}

/** `?season=4&n=417`: one animal's story. */
export async function seasonStoryGet(query: URLSearchParams, deps: SeasonDeps): Promise<SeasonReply> {
    const season = number(query.get("season")), n = number(query.get("n"));
    return reply("story", season === null || n === null ? NOTHING : await askSeason(deps, "season_entry_v1", {p_season: season, p_n: n}));
}

/** `?capture=<id>`: the row on one of their own cards. */
export async function seasonCardGet(query: URLSearchParams, deps: SeasonDeps): Promise<SeasonReply> {
    const capture = (query.get("capture") ?? "").trim().toLowerCase();
    return reply("card", UUID.test(capture) ? await askSeason(deps, "season_card_v1", {p_capture: capture}) : NOTHING);
}

/** `?before=<time>`: the Hall of Fame, or the winners that stand behind the one of that time. */
export async function seasonHallGet(query: URLSearchParams, deps: SeasonDeps): Promise<SeasonReply> {
    const before = query.get("before"), at = readSeasonTime(before);
    return reply("hall", before !== null && at === null ? NOTHING : await askSeason(deps, "season_hall_v1", {p_before: at === null ? null : new Date(at).toISOString()}));
}

/**
 * `/api/season/photo/<key>/small|large`: the file behind an animal's key (`season_photo_v1`), or null. Only the copies the server makes itself:
 * they say nothing about the place or the camera. The key says nothing about the person, and the file's own place must not either way out.
 */
export function seasonPhotoFile(answer: unknown, size: string): {bucket: string; path: string} | null {
    if (!answer || typeof answer !== "object" || (size !== "small" && size !== "large")) return null;
    const {bucket, [size]: path} = answer as Record<string, unknown>;
    if (typeof bucket !== "string" || typeof path !== "string") return null;
    return isServableCaptureMediaReference(bucket, path) && isSmallPhotoCopy(path) ? {bucket, path} : null;
}

/** What a POST carried, or the refusal of one that another site sent or that nobody signed in sent. */
async function posted(request: Request, deps: SeasonDeps): Promise<Record<string, unknown> | SeasonReply> {
    if (request.headers.get("sec-fetch-site") === "cross-site") return {status: 403, body: {ok: false}};
    if (!deps.signedIn) return {status: 401, body: {ok: false}};
    const body: unknown = await request.json().catch(() => null);
    return {given: body && typeof body === "object" ? body : {}};
}

const isReply = (value: Record<string, unknown> | SeasonReply): value is SeasonReply => "status" in value;

/** {season, choice}: what theirs does with the last drink. `chosen`: what counts now; without it the time to choose is over. */
export async function seasonChoosePost(request: Request, deps: SeasonDeps): Promise<SeasonReply> {
    const carried = await posted(request, deps);
    if (isReply(carried)) return carried;
    const {season, choice} = carried.given as {season?: unknown; choice?: unknown};
    const chosen = readSeasonChoice(choice);
    if (!Number.isInteger(season) || !chosen) return {status: 400, body: {ok: false}};
    const heard = await askSeason(deps, "season_choose_v1", {p_season: season, p_choice: chosen});
    if (heard.failed) return {status: 502, body: {ok: false}};
    const answer = heard.value as {ok?: unknown; chosen?: unknown} | null;
    const counts = answer?.ok === true ? readSeasonChoice(answer.chosen) : null;
    return {status: 200, body: counts ? {ok: true, chosen: counts} : {ok: false}};
}

/** {quiet}: their own switch for the season's notifications. */
export async function seasonQuietPost(request: Request, deps: SeasonDeps): Promise<SeasonReply> {
    const carried = await posted(request, deps);
    if (isReply(carried)) return carried;
    const {quiet} = carried.given as {quiet?: unknown};
    if (typeof quiet !== "boolean") return {status: 400, body: {ok: false}};
    const heard = await askSeason(deps, "season_quiet_v1", {p_quiet: quiet});
    if (heard.failed) return {status: 502, body: {ok: false}};
    return {status: 200, body: typeof heard.value === "boolean" ? {ok: true, quiet: heard.value} : {ok: false}};
}

/**
 * {season, n, key, price}: one heart for one of theirs (`season_heart_v1`), under their own session. The server decides everything, also who may;
 * the same key sent twice is the same purchase. 502: no definite answer, so the browser keeps the key and sends it again.
 */
export async function seasonHeartPost(request: Request, deps: SeasonDeps): Promise<SeasonReply> {
    const carried = await posted(request, deps);
    if (isReply(carried)) return carried;
    const {season, n, key, price} = carried.given as {season?: unknown; n?: unknown; key?: unknown; price?: unknown};
    if (!Number.isInteger(season) || !Number.isInteger(n) || !Number.isInteger(price) || typeof key !== "string" || !UUID.test(key)) return {status: 400, body: {ok: false}};
    const heard = await askSeason(deps, "season_heart_v1", {p_season: season, p_n: n, p_key: key, p_price: price});
    if (heard.failed) return {status: 502, body: {ok: false}};
    // (No such function, the switch off, or nobody signed in: nothing was bought.)
    return {status: 200, body: {ok: true, answer: heard.value ?? {ok: false, reason: "off"}}};
}
