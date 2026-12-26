import "server-only";
import type {SupabaseClient} from "@supabase/supabase-js";
import {readArkVoyageAnonymousRaw} from "@/data/ark-voyage";
import {arkWildIslandFor, type ArkWorldLayout} from "@/ark-scene/islands/wild-default";
import type {OrderReplayAnswer, OrderReplayRefusal, ReplayRosterRow} from "@/ark-scene/replay-order/answer";
import {arkDirection, arkLanguage} from "@/lib/ark-languages";
import {replayFacts} from "@/lib/ark-order-replay-ids";
import {createSupabasePublicClient} from "@/lib/supabase/server";
import {getArkMessages} from "@/loaders/ark-words";

/**
 * Order replays, lane R2: the replay page's answer (`/api/ark/order-replay`, the /ark/replay/<token> page). See the route
 * for the contract. Species only for a shared replay: no user id, no order id, no animal name, no owner name.
 */

export const REPLAY_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const REPLAY_ORDER = /^[0-9]{1,19}$/;

type Row = Record<string, unknown>;
const text = (v: unknown) => (typeof v === "string" && v ? v : null);

/**
 * The drawn animals' rows and the world, from the public read (the same shared read /ark uses; nothing about owners). `town`:
 * a replay in the town, whose page also needs the zoo's open plots by name: which plot each stands on follows from them all.
 */
export async function rosterAndWorld(ids: string[], t0: number, town = false): Promise<{roster: ReplayRosterRow[]; world: OrderReplayAnswer["world"]}> {
    const raw = await readArkVoyageAnonymousRaw();
    const data = raw.ok && raw.data && typeof raw.data === "object" ? (raw.data as Row) : {};
    const voyage = (data.voyage && typeof data.voyage === "object" ? data.voyage : {}) as Row;
    const want = new Set(ids);
    const roster: ReplayRosterRow[] = [];
    for (const a of Array.isArray(data.animals) ? (data.animals as Row[]) : []) {
        if (!a || typeof a.id !== "string" || !want.has(a.id)) continue;
        const slug = text(a.model_slug);
        if (!slug) continue;
        roster.push({id: a.id, species_profile_id: text(a.species_profile_id) ?? a.id, name: text(a.name) ?? slug, model_slug: slug, zone: (text(a.zone) ?? "grassland") as ReplayRosterRow["zone"], scientific_name: text(a.scientific_name)});
        if (roster.length === want.size) break;
    }
    // (Keep the drawn order: the subject first.)
    roster.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    const layoutRaw = voyage.world_layout ?? data.world_layout;
    const at = voyage.world_layout_at ?? data.world_layout_at;
    const layout: ArkWorldLayout | null = layoutRaw === "v2" || layoutRaw === "v3" ? {layout: layoutRaw, at: typeof at === "number" ? at : null} : null;
    const zoo = town && Array.isArray(data.animals) ? await openPlots(data.animals as Row[]) : [];
    return {roster, world: {wild: arkWildIslandFor(layout, undefined, "", t0), started_at: text(voyage.started_at), voyage: {slug: text(voyage.slug) ?? "first", name: text(voyage.name) ?? "The Ark"}, ...(zoo.length ? {zoo} : {})}};
}

/** The zoo's open plots by the read's animals, as the Ark opens them; none known (the page then works out its own): []. */
async function openPlots(animals: Row[]): Promise<string[]> {
    try {
        const {enclosuresIn} = await import("@/ark-scene/islands/town/areas");
        return enclosuresIn(animals.filter((a) => a && typeof a === "object") as Parameters<typeof enclosuresIn>[0]);
    } catch {
        return [];
    }
}

async function wordsFor(lang: string | null): Promise<{words: Row | undefined; dir: "ltr" | "rtl"}> {
    const {language, messages} = await getArkMessages(arkLanguage(lang) ?? "en");
    const words = (messages.ark as Row | undefined)?.orderReplay;
    return {words: words && typeof words === "object" ? (words as Row) : undefined, dir: arkDirection(language)};
}

/**
 * A replay by a token (anyone; species only): the card's view token first (`ark_order_replay_by_token_v1`, CARDS-SERVER:
 * the `token` of a card's Replay, its `viewer_url`), then a share token (`ark_order_replay_shared_v1`, R1: the link
 * `/ark/replay/<token>`). `share` only: the share token alone (the public /ark/replay/<token> page).
 */
export async function readSharedOrderReplay(token: string, lang: string | null, o: {shareOnly?: boolean} = {}): Promise<OrderReplayAnswer | OrderReplayRefusal> {
    if (!REPLAY_UUID.test(token)) return {ok: false, code: "bad_request"};
    const client = createSupabasePublicClient();
    if (!client) return {ok: false, code: "unavailable"};
    let r: Row | null = null;
    let off = false;
    if (!o.shareOnly) {
        const view = await client.rpc("ark_order_replay_by_token_v1", {p_token: token.toLowerCase()});
        const v = (view.data ?? null) as Row | null;
        if (!view.error && v?.ok === true) r = v;
        else if (!view.error && v?.code === "off") off = true;
    }
    if (!r) {
        const shared = await client.rpc("ark_order_replay_shared_v1", {p_token: token.toLowerCase()});
        if (shared.error) return {ok: false, code: off ? "off" : "unavailable"};
        const v = (shared.data ?? {}) as Row;
        if (v.ok !== true) return {ok: false, code: v.code === "off" || off ? "off" : "not_here"};
        r = v;
    }
    const body = text(r.body);
    const sha = text(r.sha256);
    if (!body || !sha) return {ok: false, code: "not_here"};
    const t0 = Date.parse(String(r.t0 ?? "")) || Date.now();
    const {ids, town} = replayFacts(body, sha);
    const [{roster, world}, {words, dir}] = await Promise.all([rosterAndWorld(ids, t0, town), wordsFor(lang)]);
    return {
        ok: true,
        order: {act: text(r.act) ?? "", outcome: text(r.outcome), did: typeof r.did === "number" ? r.did : null, settle_reason: null},
        replay: {status: "ready", body, sha256: sha, bytes: Number(r.bytes) || 0, t0: String(r.t0 ?? ""), t1: String(r.t1 ?? ""), format: Number(r.format) || 1},
        world,
        roster,
        mine: false,
        ...(words ? {words: words as OrderReplayAnswer["words"]} : {}),
        dir
    };
}

/** The owner's own replay by its order id, with the reader's client (their session): `ark_order_replay_v1`. */
export async function readOwnOrderReplay(client: SupabaseClient, order: string, lang: string | null): Promise<OrderReplayAnswer | OrderReplayRefusal> {
    if (!REPLAY_ORDER.test(order)) return {ok: false, code: "bad_request"};
    const {data, error} = await client.rpc("ark_order_replay_v1", {p_order: Number(order)});
    if (error) return {ok: false, code: "unavailable"};
    const r = (data ?? {}) as Row;
    if (r.ok !== true) return {ok: false, code: r.code === "off" || r.code === "not_yours" ? r.code : r.code === "not_signed_in" ? "signed_out" : "unavailable"};
    const o = (r.order ?? {}) as Row;
    const rep = r.replay && typeof r.replay === "object" ? (r.replay as Row) : null;
    const body = text(rep?.body);
    const sha = text(rep?.sha256);
    const ready = rep?.status === "ready" && body && sha;
    const t0 = Date.parse(String(rep?.t0 ?? "")) || Date.now();
    const {ids, town} = ready ? replayFacts(body!, sha!) : {ids: [], town: false};
    const [{roster, world}, {words, dir}] = await Promise.all([rosterAndWorld(ids, t0, town), wordsFor(lang)]);
    return {
        ok: true,
        order: {act: text(o.act) ?? "", outcome: text(o.outcome), did: typeof o.did === "number" ? o.did : null, settle_reason: text(o.settle_reason)},
        replay: ready
            ? {status: "ready", body: body!, sha256: sha!, bytes: Number(rep!.bytes) || 0, t0: String(rep!.t0 ?? ""), t1: String(rep!.t1 ?? ""), format: Number(rep!.format) || 1}
            : rep?.status === "expired"
              ? {status: "expired"}
              : rep?.status === "none"
                ? {status: "none", none_reason: text(rep.none_reason)}
                : null,
        world,
        roster,
        mine: true,
        ...(words ? {words: words as OrderReplayAnswer["words"]} : {}),
        dir
    };
}
