/**
 * Player control's page-side reads (lane PC-WEB-UI; contract §3.1, §5): `/api/ark/live-config` and
 * `/api/ark/control-ticket` share these, and the page decides its Control button with `offersControl` alone.
 *
 * - `voyage_player_status_v1()` (anon): `{on, presence, hunting, pvp, signatures, mating}`, the public read. `on` needs
 *   `player_control` AND `player_control_public` (decision 541), so it reads off for everyone in stage 1.
 * - `voyage_control_allowed_v1()` (the signed-in reader's own token): `{allowed, reason, hunting, pvp, signatures,
 *   mating}`. It never says whether a list exists: an unlisted reader's answer is everyone's with control off.
 * - ark-control's `/health`: `reachable` while it is ok and `available` (the pooler and engine-live answered).
 *
 * Control is offered by the rule book's one rule (§6.4): `reachable`, and an own answer that is `allowed` or has the
 * reason `age_needed`. Signed out (no own answer): never.
 */

/** The live-config answer (contract §5). `allowed` and `reason` only for a signed-in reader. */
export type ArkLiveConfig = {
    reachable: boolean;
    on: boolean;
    url: string;
    presence: "named" | "anonymous";
    hunting: boolean;
    pvp: boolean;
    signatures: boolean;
    mating: boolean;
    allowed?: boolean;
    reason?: string | null;
};

/** The room's path on the site's own origin (nginx `location = /live/v1/live`). */
export const LIVE_PATH = "/live/v1/live";

/** Everything off: signed out, any error, or control switched off (the same for listed and unlisted readers). */
export const LIVE_OFF: ArkLiveConfig = {reachable: false, on: false, url: LIVE_PATH, presence: "named", hunting: false, pvp: false, signatures: false, mating: false};

const flag = (value: unknown) => value === true;

/** The public status read's fields as the answer carries them (anything malformed reads as off). */
export function statusFields(read: unknown): Pick<ArkLiveConfig, "on" | "presence" | "hunting" | "pvp" | "signatures" | "mating"> {
    const r = (read && typeof read === "object" ? read : {}) as Record<string, unknown>;
    return {on: flag(r.on), presence: r.presence === "anonymous" ? "anonymous" : "named", hunting: flag(r.hunting), pvp: flag(r.pvp), signatures: flag(r.signatures), mating: flag(r.mating)};
}

/** The own answer (`voyage_control_allowed_v1`) as the answer carries it; malformed reads as not allowed, `off`. */
export function ownFields(read: unknown): {allowed: boolean; reason: string | null; hunting: boolean; pvp: boolean; signatures: boolean; mating: boolean} {
    const r = (read && typeof read === "object" ? read : {}) as Record<string, unknown>;
    const allowed = flag(r.allowed);
    return {allowed, reason: allowed ? null : typeof r.reason === "string" ? r.reason : "off", hunting: flag(r.hunting), pvp: flag(r.pvp), signatures: flag(r.signatures), mating: flag(r.mating)};
}

/**
 * The whole answer: the status read's, with an allowed reader's act flags from their own answer, never from the status
 * read (contract §5; decision 546).
 */
export function liveConfigOf(reachable: boolean, status: unknown, own: unknown | undefined): ArkLiveConfig {
    const base = {...LIVE_OFF, reachable, ...statusFields(status)};
    if (own === undefined) return base;
    const mine = ownFields(own);
    const flags = mine.allowed ? {hunting: mine.hunting, pvp: mine.pvp, signatures: mine.signatures, mating: mine.mating} : {};
    return {...base, ...flags, allowed: mine.allowed, reason: mine.reason};
}

/** The rule book's one rule (§6.4): offer Control while reachable and the own answer allows it (or asks the age first). */
export function offersControl(config: Pick<ArkLiveConfig, "reachable" | "allowed" | "reason"> | null | undefined): boolean {
    return Boolean(config?.reachable && (config.allowed === true || config.reason === "age_needed"));
}

/** ark-control's `/health` body: reachable while `ok` and `available`. */
export function healthReachable(body: unknown): boolean {
    const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
    return b.ok === true && b.available === true;
}

/** The ticket RPC's answer in the route's camelCase (contract §5): `{ok, ticket, expiresAt, island, animalId}` or `{ok: false, reason}`. */
export function ticketAnswer(read: unknown): {ok: true; ticket: string; expiresAt: string; island: string; animalId: string} | {ok: false; reason: string} {
    const r = (read && typeof read === "object" ? read : {}) as Record<string, unknown>;
    if (r.ok === true && typeof r.ticket === "string" && typeof r.island === "string" && typeof r.animal_id === "string") {
        return {ok: true, ticket: r.ticket, expiresAt: String(r.expires_at ?? ""), island: r.island, animalId: r.animal_id};
    }
    return {ok: false, reason: typeof r.reason === "string" ? r.reason : "off"};
}

/**
 * Development only (`ARK_LIVE_DEV=1` on a `next dev` server, never a production build): the routes answer from a local
 * ark-control started with `ARK_CONTROL_DEV=1` (its memory store and `/dev/ticket`) instead of the M1 RPCs, so a signed-in
 * owner can steer on localhost while production's `player_control` stays off.
 */
export function liveDev(): boolean {
    return process.env.NODE_ENV === "development" && process.env.ARK_LIVE_DEV === "1";
}

/**
 * Development only (with `liveDev`): a stand-in reader's uuid (`ARK_LIVE_DEV_USER`) for a localhost with no signed-in
 * session (local sign-in lands on production: the auth allow-list has no localhost). Never read in a production build.
 */
export function liveDevUser(): string | null {
    const id = liveDev() ? process.env.ARK_LIVE_DEV_USER ?? "" : "";
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? id.toLowerCase() : null;
}

/**
 * Development only (with `liveDev`): `ARK_LIVE_DEV_ACTS=1` answers the act flags on (Hunt, the kind's buttons, Court,
 * PvP), so the act buttons can be tried on localhost against a local ark-control. Never read in a production build.
 */
export function liveDevActs(): {hunting?: boolean; pvp?: boolean; signatures?: boolean; mating?: boolean} {
    return liveDev() && process.env.ARK_LIVE_DEV_ACTS === "1" ? {hunting: true, pvp: true, signatures: true, mating: true} : {};
}

/** Where the server reads ark-control's health: `ARK_CONTROL_HEALTH_URL`, else the site's own `/live/health` (dev: the local server). */
export function healthUrl(): string {
    const given = process.env.ARK_CONTROL_HEALTH_URL;
    if (given) return given;
    if (liveDev()) return "http://127.0.0.1:8787/health";
    return `${(process.env.NEXT_PUBLIC_SITE_URL || "https://animaldex.app").replace(/\/+$/, "")}/live/health`;
}

let healthMemo: {at: number; reachable: boolean} | null = null;
/** How long one health read is kept (ms). */
export const HEALTH_MEMO_MS = 15_000;

/** Whether ark-control answers healthy now (kept `HEALTH_MEMO_MS`; any error or a 1.5 s silence reads false). */
export async function readReachable(fetcher: typeof fetch = fetch, now = Date.now()): Promise<boolean> {
    if (healthMemo && now - healthMemo.at < HEALTH_MEMO_MS) return healthMemo.reachable;
    let reachable = false;
    try {
        const response = await fetcher(healthUrl(), {cache: "no-store", signal: AbortSignal.timeout(1500)});
        reachable = response.ok && healthReachable(await response.json());
    } catch {
        reachable = false;
    }
    healthMemo = {at: now, reachable};
    return reachable;
}

/** The page's line for a refused ticket or start, or an ended session (English first; stage 1 is the owner only). */
export function controlLine(kind: "refused" | "ended", reason: string | null | undefined): string {
    if (kind === "ended") {
        const why: Record<string, string> = {
            player: "Control ended.",
            session_limit: "Session time is up.",
            daily_limit: "That's today's time used.",
            silence: "Control ended: no input for a while.",
            disconnect: "Control ended: the connection dropped.",
            cover: "Control ended: the page was hidden.",
            sign_out: "Control ended: signed out.",
            off: "Control is switched off just now.",
            shutdown: "Control ended: the Ark's live room restarted.",
            left: "Control ended: it left the island's edge.",
            // (PC-FEEL item 5: every end a player can meet says why.)
            island: "Control ended: it crossed to the other island.",
            rejections: "Control ended: too many moves the Ark couldn't accept.",
            slow: "Control ended: the connection was too slow.",
            replaced: "Control ended: you took control on another screen.",
            lost: "Control ended: the connection was lost."
        };
        return why[reason ?? "player"] ?? "Control ended.";
    }
    const why: Record<string, string> = {
        off: "Control isn't available just now.",
        signed_out: "Sign in to control your animal.",
        not_yours: "Only its owner can control it.",
        age: "Control isn't available on this account.",
        age_needed: "Answer the age question first, then press Control again.",
        egg: "It hasn't hatched yet.",
        lying_up: "It's lying up just now.",
        gone: "It isn't aboard now.",
        carried: "It's being carried just now.",
        sessile: "It stays put: it can't be steered.",
        dormant: "It's dormant just now.",
        cooldown: "Give it a few minutes' rest first.",
        daily_limit: "That's today's time used.",
        busy: "It's busy in a scene: try again soon.",
        other_animal: "You're already controlling another animal.",
        rate: "Too many tries: wait a minute.",
        used: "That ticket was used: press Control again.",
        not_here: "Move closer so it's on screen, then press Control.",
        not_now: "Not just now: try again in a moment.",
        full: "The live room is full: try again soon.",
        start_pose: "It can't start from where it stands: try again in a moment.",
        bad_ticket: "Control couldn't start: press Control again.",
        expired: "That took too long: press Control again.",
        wrong_island: "Control couldn't start on this island.",
        moved: "It moved island: press Control again.",
        store: "The Ark's live room is busy: try again soon.",
        slow: "The connection is too slow just now.",
        network: "Couldn't reach the Ark: try again.",
        // (PC-FEEL item 5: every refusal a player can meet says why.)
        human: "This one can't be steered: only animals can.",
        no_key: "Control can't start just now: try again later.",
        bad_request: "Control couldn't start: reload the page and try again.",
        cross_site: "Control couldn't start from this page: reload the Ark and try again."
    };
    return why[reason ?? "off"] ?? "Control isn't available just now.";
}
