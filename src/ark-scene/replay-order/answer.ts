/**
 * Order replays, lane R2: the answer `/api/ark/order-replay` gives (and a host may hand the page itself, `replay:load`),
 * read defensively: the page trusts nothing it is handed but the file's own SHA-256 (`readReplayFile`).
 *
 * Privacy: a shared replay (by token) carries species only: no user id, no capture id, no order id, no animal name, no
 * owner name. The owner's own (by order id) adds nothing about anyone else. Labels' `owner` (a public username) only when
 * the server applied the Show my name rule; never from the file.
 */

import type {ArkZone} from "@/ark-scene/types";
import type {ReplayEventIn, ReplayLabel} from "@/ark-scene/replay-order/plan";
import type {OrderReplayWords} from "@/ark-scene/replay-order/words";

/** A drawn animal's row: enough for the scene to load its model (species only; `name` is the species' name). */
export type ReplayRosterRow = {id: string; species_profile_id: string; name: string; model_slug: string; zone: ArkZone; scientific_name?: string | null};

export type OrderReplayAnswer = {
    ok: true;
    /** The order's own words for the card (`act`, `outcome` done | partial | own_way | interrupted | refused | cannot | void, `did`). */
    order: {act: string; outcome: string | null; did: number | null; settle_reason: string | null};
    /** `ready`: the file; `none` (none_reason) or `expired`: no replay (the card shows the account and the beats only). */
    replay: {status: "ready"; body: string; sha256: string; bytes: number; t0: string; t1: string; format: number} | {status: "none"; none_reason?: string | null} | {status: "expired"} | null;
    /** The world the replay happened in: the wild island's layout then (`arkWildIslandFor`), the voyage's start (the island's clock). */
    world: {wild: "v1" | "v2" | "v3"; started_at: string | null; voyage: {slug: string; name: string}; /** (A town replay) the zoo's open plots by name; missing: the page opens its own (`film-plan.ts` townFilmZoo). */ zoo?: string[]};
    roster: ReplayRosterRow[];
    labels?: Record<string, ReplayLabel>;
    events?: ReplayEventIn[];
    /** The reader owns the subject (the owner's read): the subject's label says "you". */
    mine: boolean;
    words?: Partial<OrderReplayWords>;
    /** The text replay's language direction. */
    dir?: "ltr" | "rtl";
};

export type OrderReplayRefusal = {ok: false; code: "off" | "not_here" | "not_yours" | "signed_out" | "bad_request" | "unavailable"};

const ZONE = /^[a-z_]{2,24}$/;
const UUIDISH = /^[0-9a-f-]{36}$/i;
const SLUG = /^[a-z0-9-]{1,80}$/;
const PLOT = /^[a-z0-9_-]{2,40}$/;

/** The answer, checked (null: not one). Unknown fields are dropped. */
export function readOrderReplayAnswer(v: unknown): OrderReplayAnswer | OrderReplayRefusal | null {
    if (!v || typeof v !== "object") return null;
    const a = v as Record<string, unknown>;
    if (a.ok === false) {
        const code = String(a.code ?? "unavailable");
        return {ok: false, code: (["off", "not_here", "not_yours", "signed_out", "bad_request"].includes(code) ? code : "unavailable") as OrderReplayRefusal["code"]};
    }
    if (a.ok !== true) return null;
    const o = (a.order && typeof a.order === "object" ? a.order : {}) as Record<string, unknown>;
    const order = {act: typeof o.act === "string" ? o.act.slice(0, 48) : "", outcome: typeof o.outcome === "string" ? o.outcome : null, did: typeof o.did === "number" && Number.isFinite(o.did) ? o.did : null, settle_reason: typeof o.settle_reason === "string" ? o.settle_reason.slice(0, 40) : null};
    const r = a.replay && typeof a.replay === "object" ? (a.replay as Record<string, unknown>) : null;
    let replay: OrderReplayAnswer["replay"] = null;
    if (r?.status === "ready" && typeof r.body === "string" && typeof r.sha256 === "string") {
        replay = {status: "ready", body: r.body, sha256: r.sha256, bytes: Number(r.bytes) || 0, t0: String(r.t0 ?? ""), t1: String(r.t1 ?? ""), format: Number(r.format) || 1};
    } else if (r?.status === "none") replay = {status: "none", none_reason: typeof r.none_reason === "string" ? r.none_reason : null};
    else if (r?.status === "expired") replay = {status: "expired"};
    const w = (a.world && typeof a.world === "object" ? a.world : {}) as Record<string, unknown>;
    const voyage = (w.voyage && typeof w.voyage === "object" ? w.voyage : {}) as Record<string, unknown>;
    const zoo = (Array.isArray(w.zoo) ? w.zoo.slice(0, 200) : []).filter((id): id is string => typeof id === "string" && PLOT.test(id));
    const world = {wild: (w.wild === "v1" || w.wild === "v3" ? w.wild : "v2") as "v1" | "v2" | "v3", started_at: typeof w.started_at === "string" ? w.started_at : null, voyage: {slug: typeof voyage.slug === "string" ? voyage.slug : "ark", name: typeof voyage.name === "string" ? voyage.name : "The Ark"}, ...(zoo.length ? {zoo} : {})};
    const roster: ReplayRosterRow[] = [];
    for (const row of Array.isArray(a.roster) ? a.roster.slice(0, 16) : []) {
        if (!row || typeof row !== "object") continue;
        const x = row as Record<string, unknown>;
        if (typeof x.id !== "string" || !UUIDISH.test(x.id) || typeof x.model_slug !== "string" || !SLUG.test(x.model_slug)) continue;
        roster.push({id: x.id, species_profile_id: typeof x.species_profile_id === "string" ? x.species_profile_id : x.id, name: typeof x.name === "string" ? x.name.slice(0, 80) : x.model_slug, model_slug: x.model_slug, zone: (typeof x.zone === "string" && ZONE.test(x.zone) ? x.zone : "grassland") as ArkZone, scientific_name: typeof x.scientific_name === "string" ? x.scientific_name : null});
    }
    const labels: Record<string, ReplayLabel> = {};
    if (a.labels && typeof a.labels === "object") {
        for (const [id, l] of Object.entries(a.labels as Record<string, unknown>).slice(0, 16)) {
            if (!l || typeof l !== "object") continue;
            const rel = (l as Record<string, unknown>).rel;
            const owner = (l as Record<string, unknown>).owner;
            if (rel === "friend" || rel === "rival" || rel === "predator" || rel === "other_player") labels[id] = {rel, ...(typeof owner === "string" && owner.trim() ? {owner: owner.trim().slice(0, 40)} : {})};
        }
    }
    const events: ReplayEventIn[] = [];
    for (const e of Array.isArray(a.events) ? a.events.slice(0, 64) : []) {
        if (!e || typeof e !== "object") continue;
        const x = e as Record<string, unknown>;
        const at = typeof x.at === "number" ? x.at : Date.parse(String(x.at ?? ""));
        if (typeof x.kind === "string" && Number.isFinite(at)) events.push({id: String(x.id ?? ""), kind: x.kind, at});
    }
    return {ok: true, order, replay, world, roster, labels, events, mine: a.mine === true, ...(a.words && typeof a.words === "object" ? {words: a.words as Partial<OrderReplayWords>} : {}), dir: a.dir === "rtl" ? "rtl" : "ltr"};
}
