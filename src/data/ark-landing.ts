import "server-only";
import {decodeArkSnapshot} from "@/ark-scene/snapshot";
import type {ArkSnapshot} from "@/ark-scene/types";
import {countedArkLog, followArkLog, wholeArkLog, type ArkLogRead, type AskArkLog} from "@/data/ark-events-window";
import {readPublicArk} from "@/data/ark-public";
import {arkLandingHunt, decodeArkHunting, decodeArkHuntingResponse, type ArkLandingHunt} from "@/lib/ark-hunting";
import {arkActivity, isAwake, sunElevation} from "@/lib/ark-daylight";
import {arkHappeningsBetween, arkHappeningsSince, arkPopulationSeries, arkSeriesTimes} from "@/lib/ark-population-series";
import {arkSpeciesKey} from "@/lib/ark-population";
import {getSupabasePublicKey, getSupabaseUrl, readSupabaseRpc} from "@/lib/supabase-http";
import type {ArkLandingSummary} from "@/lib/ark-landing";

export type {ArkLandingSummary};

/**
 * The home page's live Ark (landing lane S2): its numbers, the last day's births and meals, who is awake at each hour,
 * and every population since the voyage began, for `/api/ark/landing`. Also the anonymous snapshot the hero's 3D
 * world mounts (`/api/ark/landing/snapshot`).
 *
 * Real data only, and nobody's: the public read (`voyage_public_v2` through `readPublicArk`, shared with /ark's
 * metadata and the species pages, so it costs no extra read) and the public event log (`voyage_events_since_v1`).
 * Counts and species only: a bringer's label, a step, a debate or a chat never reaches the page.
 *
 * The log is read once from the voyage's start and then only what is new, kept per process (the rows cut to what the
 * counts need), so the Ark's whole history costs one full read per server start and a page or so a minute after. That
 * full read was 16 pages on 2026-11-12 and about 400 on 2026-12-24; of only the rows that count, it is 8.
 *
 * In development without Supabase keys (lanes run without them), both reads come from the live site's public routes
 * (`/api/ark/voyage`, `/api/ark/events`), so the local page shows the real Ark too, never a fixture.
 */

const SUMMARY_TTL_MS = 60_000;
const LOG_REFRESH_MS = 60_000;
const LOG_PAGE = 500;
/** Pages per read: the first reads walk the whole log, a minute apart; later ones read a page or two. */
const LOG_MAX_PAGES = 60;
/** How long a database without the counted log is asked for the whole one before it is looked for again. */
const COUNTED_LOG_RETRY_MS = 3_600_000;
/** Moments on the chart, from the voyage's start to now. */
const SERIES_POINTS = 48;
const SERIES_SPECIES = 6;
const DAY_MS = 86_400_000;
/**
 * Where the reads come from without Supabase keys: development reads the live site's public routes, and a local
 * production build measured without keys (Lighthouse) may name an origin in `ARK_LANDING_LIVE_ORIGIN`. Never used
 * where Supabase is configured (production).
 */
const LIVE_SITE = process.env.ARK_LANDING_LIVE_ORIGIN?.trim() || (process.env.NODE_ENV === "development" ? "https://animaldex.app" : "");

type Row = Record<string, unknown>;

function record(value: unknown): Row | null {
    return value && typeof value === "object" && !Array.isArray(value) ? value as Row : null;
}

function text(value: unknown): string | null {
    return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** Reads from the live site's public routes (no keys here: development, or a local measurement). */
const viaLiveSite = () => Boolean(LIVE_SITE) && !(getSupabaseUrl() && getSupabasePublicKey());

// MARK: The snapshot

async function readSnapshot(): Promise<ArkSnapshot | null> {
    if (getSupabaseUrl() && getSupabasePublicKey()) return readPublicArk(300);
    if (!viaLiveSite()) return null;
    if (devSnapshot && Date.now() - devSnapshot.at < 60_000) return devSnapshot.promise;
    const promise = fetch(`${LIVE_SITE}/api/ark/voyage`, {cache: "no-store"})
        .then(async (response) => {
            const body = response.ok ? record(await response.json()) : null;
            return body ? decodeArkSnapshot(body.snapshot ?? body) : null;
        })
        .catch(() => null);
    devSnapshot = {at: Date.now(), promise};
    return promise;
}

let devSnapshot: {at: number; promise: Promise<ArkSnapshot | null>} | null = null;

/**
 * The snapshot as the home page's hero mounts it: every bringer anonymous and nothing `mine` (the Ark's display rule
 * for a page anyone may land on), so the world is the same for everyone and no name can reach it.
 */
export async function readArkLandingSnapshot(): Promise<ArkSnapshot | null> {
    const snapshot = await readSnapshot();
    if (!snapshot) return null;
    return {
        ...snapshot,
        animals: snapshot.animals.map((animal) => ({...animal, brought_by: {label: "", named: false}, bringers: [], mine: false})),
        nests: snapshot.nests?.map((nest) => ({...nest, mine: false}))
    };
}

/** The anonymous snapshot as the route sends it, made once per public read (the read is shared and kept five minutes). */
const bodyMemo = new WeakMap<ArkSnapshot, string>();

export async function readArkLandingSnapshotBody(): Promise<string | null> {
    const snapshot = await readSnapshot();
    if (!snapshot) return null;
    let body = bodyMemo.get(snapshot);
    if (!body) {
        const anonymous = await readArkLandingSnapshot();
        if (!anonymous) return null;
        body = JSON.stringify({available: true, snapshot: anonymous, founders: {names: false, animals: {}}});
        bodyMemo.set(snapshot, body);
    }
    return body;
}

// MARK: The event log, kept per process

type LogState = {rows: Row[]; ids: Set<string>; cursor: string | null; from: string | null; complete: boolean; readAt: number; gapAt: number | null};

const log: LogState = {rows: [], ids: new Set(), cursor: null, from: null, complete: false, readAt: 0, gapAt: null};
let logReading: Promise<void> | null = null;

/** A row cut to what the counts need: its id, time, kind and the animals' ids and species (never a name or a label). */
function slim(item: unknown): Row | null {
    const row = record(item);
    if (!row) return null;
    const animalOf = (value: unknown) => {
        const animal = record(value);
        return animal ? {id: text(animal.id), species_profile_id: text(animal.species_profile_id), model_slug: text(animal.model_slug)} : null;
    };
    const kind = text(row.kind);
    // (A meal under encounter hunting carries its geometry: kept as a flag, so the page knows hunts have begun.)
    const encounter = kind === "meal" && Boolean(row.encounter ?? record(row.payload)?.encounter);
    return {id: row.id ?? null, at: text(row.at), kind, species_profile_id: text(row.species_profile_id), animal: animalOf(row.animal), other: animalOf(row.other), ...(encounter ? {encounter: true} : {})};
}

/** Development without keys: the live site's public route, which follows a few pages itself and starts at a whole minute. */
const askLiveSite: AskArkLog = async (since) => {
    const response = await fetch(`${LIVE_SITE}/api/ark/events?since=${encodeURIComponent(since)}`, {cache: "no-store"}).catch(() => null);
    const body = response?.ok ? record(await response.json().catch(() => null)) : null;
    if (!body || !Array.isArray(body.events)) return {ok: false, gap: "failed"};
    const minute = Math.floor(Date.parse(since) / 60_000);
    let next = body.events.length ? text(record(body.events[body.events.length - 1])?.at) : null;
    const nothingNew = body.events.every((item) => log.ids.has(String(record(item)?.id)));
    if (next && nothingNew && Math.floor(Date.parse(next) / 60_000) === minute) {
        // (A minute holding more rows than the route pages through is stepped over, and the animals it brought are counted as arriving then.)
        log.gapAt ??= Date.parse(since);
        next = new Date((minute + 1) * 60_000).toISOString();
    }
    return {ok: true, value: {events: body.events, next_since: next, more: body.more}};
};

/** A row not seen before, cut to what the counts need. (Rows at the cursor's moment can come again.) */
function takeNew(item: unknown): Row | null {
    const row = slim(item);
    const id = row && (typeof row.id === "number" || typeof row.id === "string") ? String(row.id) : null;
    if (!row || (id !== null && log.ids.has(id))) return null;
    if (id !== null) log.ids.add(id);
    return row;
}

/** After this many failed reads in a row the counted log is taken for missing: a slow minute is waited out, but the page does not lose its counts for good. */
const COUNTED_LOG_TRIES = 3;
let countedFails = 0;
let wholeLogUntil = 0;

/** What is new in the log since `from`: only the rows that count where the database can give those, else all of them. */
async function readNew(from: string): Promise<ArkLogRead<Row>> {
    if (viaLiveSite()) return followArkLog(askLiveSite, from, LOG_MAX_PAGES, takeNew);
    if (Date.now() >= wholeLogUntil) {
        const counted = await followArkLog(countedArkLog({cache: "no-store"}), from, LOG_MAX_PAGES, takeNew);
        countedFails = counted.stopped === "failed" ? countedFails + 1 : 0;
        if (counted.stopped === "missing" || countedFails >= COUNTED_LOG_TRIES) wholeLogUntil = Date.now() + COUNTED_LOG_RETRY_MS;
        if (counted.stopped !== "missing") return counted;
    }
    return followArkLog(wholeArkLog(LOG_PAGE, {cache: "no-store"}), from, LOG_MAX_PAGES, takeNew);
}

async function refreshLog(startedAt: string): Promise<void> {
    if (log.from !== startedAt) {
        // A new voyage (or the first read): from its start.
        log.rows = [];
        log.ids = new Set();
        log.cursor = startedAt;
        log.from = startedAt;
        log.complete = false;
        log.gapAt = null;
    }
    const read = await readNew(log.cursor ?? startedAt);
    for (const row of read.rows) log.rows.push(row);
    log.cursor = read.cursor;
    if (read.stopped === "end") log.complete = true;
}

async function readLog(startedAt: string): Promise<{rows: Row[]; complete: boolean; gapAt: number | null}> {
    if (Date.now() - log.readAt > LOG_REFRESH_MS || log.from !== startedAt) {
        logReading ??= refreshLog(startedAt).finally(() => {
            log.readAt = Date.now();
            logReading = null;
        });
        await logReading;
    }
    return {rows: log.rows, complete: log.complete, gapAt: log.gapAt};
}

// MARK: Hunting

/** `voyage_hunting_v1` (mode, clock, every living predator's next hunt), or null when it cannot be read. */
async function readHunting(): Promise<ReturnType<typeof decodeArkHunting>> {
    if (viaLiveSite()) {
        const response = await fetch(`${LIVE_SITE}/api/ark/hunting`, {cache: "no-store"}).catch(() => null);
        return response?.ok ? decodeArkHuntingResponse(await response.json().catch(() => null)) : null;
    }
    const read = await readSupabaseRpc<unknown>("voyage_hunting_v1", {p_voyage: "first"}, {cache: "no-store"});
    return read.ok ? decodeArkHunting(read.value) : null;
}

// MARK: The summary

function awakeByHour(snapshot: ArkSnapshot): number[] {
    const hours = Array.from({length: 24}, () => 0);
    for (const animal of snapshot.animals) {
        const activity = arkActivity(animal.activity);
        for (let hour = 0; hour < 24; hour++) if (isAwake(activity, sunElevation(hour))) hours[hour]++;
    }
    return hours;
}

function topSpecies(snapshot: ArkSnapshot, count: number): ArkLandingSummary["top"] {
    const rows = new Map<string, {name: string; slug: string; count: number}>();
    for (const animal of snapshot.animals) {
        const key = arkSpeciesKey(animal);
        const row = rows.get(key) ?? {name: animal.kind_name ?? animal.name, slug: animal.model_slug, count: 0};
        row.count++;
        rows.set(key, row);
    }
    return Array.from(rows.values()).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, count);
}

const EMPTY: ArkLandingSummary = {available: false, asOf: null, startedAt: null, counts: {animals: 0, species: 0, founders: 0}, today: null, top: [], awake: [], series: null, hunt: null};

async function buildSummary(): Promise<ArkLandingSummary> {
    const snapshot = await readSnapshot();
    if (!snapshot) return EMPTY;
    const startedAt = snapshot.voyage.started_at;
    const now = Date.parse(snapshot.as_of ?? "") || Date.now();
    const [{rows, complete, gapAt}, hunting] = await Promise.all([
        startedAt ? readLog(startedAt) : Promise.resolve({rows: [] as Row[], complete: false, gapAt: null}),
        readHunting()
    ]);
    const hunt: ArkLandingHunt | null = arkLandingHunt(hunting, complete && rows.some((row) => row.encounter === true));
    const since = now - DAY_MS;
    const series = startedAt && rows.length
        ? arkPopulationSeries(snapshot, rows, {times: arkSeriesTimes(Date.parse(startedAt), now, SERIES_POINTS), top: SERIES_SPECIES, complete: complete || gapAt !== null, unloggedCameAt: gapAt})
        : null;
    return {
        available: true,
        asOf: snapshot.as_of,
        startedAt,
        counts: snapshot.counts,
        today: complete || (gapAt !== null && gapAt < since) ? {since: new Date(since).toISOString(), ...arkHappeningsSince(rows, since)} : null,
        yesterday: complete || (gapAt !== null && gapAt < since - DAY_MS) ? arkHappeningsBetween(rows, since - DAY_MS, since) : null,
        top: topSpecies(snapshot, 3),
        awake: awakeByHour(snapshot),
        series,
        hunt
    };
}

let summaryMemo: {at: number; promise: Promise<ArkLandingSummary>} | null = null;

/** The home page's live Ark, computed at most once a minute per process. */
export function readArkLandingSummary(): Promise<ArkLandingSummary> {
    const now = Date.now();
    if (summaryMemo && now - summaryMemo.at < SUMMARY_TTL_MS) return summaryMemo.promise;
    const promise = buildSummary().catch((error) => {
        console.warn("[ark-landing] summary failed", error instanceof Error ? error.message.slice(0, 200) : error);
        return EMPTY;
    });
    summaryMemo = {at: now, promise};
    void promise.then((summary) => {
        if (!summary.available && summaryMemo?.promise === promise) summaryMemo = null;
    });
    return promise;
}
