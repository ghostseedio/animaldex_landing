/**
 * The Ark's environment events, for /admin/ark-events (lane EVENTS).
 *
 * Pure and dependency-injected: the route hands in the database calls, so the rules below (who may do what, what a switch-on
 * is allowed to send, what the calendar may show) are tested without a network. Nothing here is imported by the Ark page.
 *
 * THE RULES
 *   - Every call needs an operator (the same session check as the rest of /admin). A visitor gets 401 before any database call.
 *   - Turning a switch OFF is always allowed: one call, no confirm.
 *   - Turning a switch ON is ONE call to ark_event_switch_v1, which does DECISIONS 507's window inside the database (anti_staging
 *     false, the key on, anti_staging back, one transaction). This module never writes voyage_config or anti_staging itself, and an
 *     ON never falls back to a direct write: if the function is missing the answer is "apply the migration", nothing else.
 *     ON also needs the switch's name typed back as the confirm and, for the two harsh ones (drought, wildfire), an acknowledgement.
 *   - The calendar shows what has happened and what is going on, never what is coming (owner decision 389: no look-ahead). The
 *     database never returns a planned end for an episode that has not ended; dropFutureEpisodes() is the second lock.
 */

export const ENV_SWITCH_KEYS = ["drought", "wildfire", "mast", "emergence"] as const;
export type EnvSwitchKey = (typeof ENV_SWITCH_KEYS)[number];

export type EnvSwitchInfo = {
    key: EnvSwitchKey;
    label: string;
    /** What it does once on, in a sentence an operator can read to the owner. */
    blurb: string;
    /** Harsh switches can starve or burn animals: ON needs an extra acknowledgement. */
    harsh: boolean;
};

export const ENV_SWITCHES: Record<EnvSwitchKey, EnvSwitchInfo> = {
    drought: {
        key: "drought",
        label: "Drought",
        blurb: "The rains fail in a zone for months, at real rates by zone. Grass thins, grazers move or go hungry, then the rains return and the grass flushes green.",
        harsh: true,
    },
    wildfire: {
        key: "wildfire",
        label: "Wildfire",
        blurb: "Lightning fires in the dry season spread over the real map. Animals flee or shelter; wild animals the front catches can die. Green flush afterwards.",
        harsh: true,
    },
    mast: {
        key: "mast",
        label: "Mast years and blooms",
        blurb: "Oak and beech mast, rainforest general flowering, desert superblooms: a season of seed, fruit and nectar. Seed eaters breed.",
        harsh: false,
    },
    emergence: {
        key: "emergence",
        label: "Insect emergence",
        blurb: "Mayflies at the lake in early summer, termite alates after the first rains: a few nights of feast for insect eaters.",
        harsh: false,
    },
};

export function isEnvSwitchKey(value: unknown): value is EnvSwitchKey {
    return typeof value === "string" && (ENV_SWITCH_KEYS as readonly string[]).includes(value);
}

// ------------------------------------------------------------------------------------------------ shapes the database returns

export type SwitchState = {
    key: EnvSwitchKey;
    installed: boolean;
    on: boolean;
    fromDay: number | null;
    updatedAt: string | null;
};

export type AuditRow = {at: string; op: string; key: string; old: unknown; new: unknown; by: string | null; txid: number | null};
export type LogRow = {at: string; key: string; action: "on" | "off"; actor: string; outcome: string; fromDay: number | null; usedWindow: boolean};

export type AdminState = {
    voyage: string;
    day: number;
    tickedTo: number | null;
    clockDay: number | null;
    antiStaging: boolean;
    crisisOpen: boolean;
    crisesOpen: number;
    cooldownUntil: string | null;
    publicRead: boolean;
    prerequisites: {vegetation: boolean; food_supply: boolean};
    switches: SwitchState[];
    recent: AuditRow[];
    log: LogRow[];
};

export type EpisodeFamily = "drought" | "fire" | "mast" | "emergence";

export type Episode = {
    id: number;
    family: EpisodeFamily;
    zone: string | null;
    variant: string | null;
    phase: string | null;
    status: "current" | "past";
    beganDay: number;
    beganAt: string | null;
    endedDay: number | null;
    endedAt: string | null;
    detail: Record<string, unknown>;
};

export type Calendar = {voyage: string; day: number; events: Episode[]};

// ------------------------------------------------------------------------------------------------ no look-ahead

/**
 * The second lock behind the database's. Drops any episode that began after the voyage's current Ark day or whose end is after it,
 * and makes sure a current episode carries no end and no figure. Returns the episodes and how many it had to drop (the database
 * should make that 0; a non-zero count is worth a log line).
 */
export function dropFutureEpisodes(events: readonly Episode[], day: number): {events: Episode[]; dropped: number} {
    const kept: Episode[] = [];
    let dropped = 0;
    for (const e of events) {
        const began = Number(e.beganDay);
        const ended = e.endedDay == null ? null : Number(e.endedDay);
        if (!Number.isFinite(began) || began > day || (ended != null && (!Number.isFinite(ended) || ended > day))) {
            dropped++;
            continue;
        }
        kept.push(e.status === "current" ? {...e, endedDay: null, endedAt: null, detail: {}} : e);
    }
    return {events: kept, dropped};
}

// ------------------------------------------------------------------------------------------------ words

/** 1 Ark year = 14 real days = 365 Ark days. */
export const ARK_DAY_MINUTES = (14 * 24 * 60) / 365;

export function arkDaysToRealText(arkDays: number): string {
    const minutes = Math.round(arkDays * ARK_DAY_MINUTES);
    if (minutes < 1) return "under a minute";
    if (minutes < 90) return `${minutes} min`;
    const hours = minutes / 60;
    if (hours < 48) return `${hours < 10 ? hours.toFixed(1).replace(/\.0$/, "") : Math.round(hours)} h`;
    const days = hours / 24;
    return `${days < 10 ? days.toFixed(1).replace(/\.0$/, "") : Math.round(days)} days`;
}

export function zoneLabel(zone: string | null | undefined): string {
    return zone ? zone.replace(/_/g, " ") : "the island";
}

const MAST_TYPES: Record<string, string> = {mast: "Mast year", general_flowering: "General flowering", superbloom: "Superbloom"};
const EMERGENCE_TYPES: Record<string, string> = {mayflies: "Mayfly hatch", alates: "Termite alates"};

export function episodeTitle(e: Pick<Episode, "family" | "variant" | "zone">): string {
    const where = zoneLabel(e.zone);
    switch (e.family) {
        case "drought":
            return `${e.variant ? e.variant.charAt(0).toUpperCase() + e.variant.slice(1) + " drought" : "Drought"} · ${where}`;
        case "fire":
            return `Wildfire · ${where}`;
        case "mast":
            return `${(e.variant && MAST_TYPES[e.variant]) || "Mast year"} · ${where}`;
        case "emergence":
            return `${(e.variant && EMERGENCE_TYPES[e.variant]) || "Insect emergence"} · ${where}`;
    }
}

/** One line on how an episode went (past) or where it is (current). Only facts the rows already hold. */
export function episodeSummary(e: Episode, day: number): string {
    if (e.status === "current") {
        const days = Math.max(0, Math.floor(day - e.beganDay));
        const phase = e.phase ? ` · ${e.phase}` : "";
        return `day ${days} so far${phase}`;
    }
    const d = e.detail ?? {};
    const parts: string[] = [];
    if (e.endedDay != null) {
        const span = Math.max(0, e.endedDay - e.beganDay);
        parts.push(`lasted ${arkDaysToRealText(span)} (${Math.round(span)} Ark day${Math.round(span) === 1 ? "" : "s"})`);
    }
    if (e.family === "fire") {
        const share = Number(d.share);
        if (Number.isFinite(share)) parts.push(`${Math.round(share * 100)}% of the zone burnt`);
        const counts = (["died", "fled", "sheltered"] as const).filter((k) => Number.isFinite(Number(d[k]))).map((k) => `${Number(d[k])} ${k}`);
        if (counts.length) parts.push(counts.join(", "));
    } else if (e.family === "drought") {
        const severity = Number(d.severity);
        if (Number.isFinite(severity)) parts.push(`severity ${Math.round(severity * 100)}%`);
    } else if (e.family === "mast") {
        const strength = Number(d.strength);
        if (Number.isFinite(strength)) parts.push(`crop x${strength.toFixed(1)}`);
    }
    return parts.join(" · ") || "over";
}

// ------------------------------------------------------------------------------------------------ requests

export type SwitchRequest = {key: EnvSwitchKey; on: boolean; confirm: string | null; acknowledge: boolean};

export function parseSwitchRequest(body: unknown): {ok: true; request: SwitchRequest} | {ok: false; code: string; error: string} {
    if (!body || typeof body !== "object" || Array.isArray(body)) return {ok: false, code: "bad_request", error: "Send a JSON object"};
    const b = body as Record<string, unknown>;
    if (!isEnvSwitchKey(b.key)) return {ok: false, code: "unknown_key", error: "Only drought, wildfire, mast and emergence can be switched here"};
    if (typeof b.on !== "boolean") return {ok: false, code: "bad_request", error: "on must be true or false"};
    const confirm = typeof b.confirm === "string" ? b.confirm.trim().slice(0, 40) : null;
    return {ok: true, request: {key: b.key, on: b.on, confirm, acknowledge: b.acknowledge === true}};
}

export type Actor = {authorized: boolean; kind: "named_email" | "shared_password" | "none"; email: string | null};

export function actorLabel(actor: Actor): string {
    return actor.kind === "named_email" && actor.email ? actor.email : "admin (shared password)";
}

export type RpcResult = {ok: boolean; status: number; data: unknown; message?: string};

export type ArkEventsDeps = {
    rpc(fn: string, args: Record<string, unknown>): Promise<RpcResult>;
    /** OFF only: set the key false directly. Used when ark_event_switch_v1 is not installed, so a kill switch works before the migration. */
    killFallback(key: EnvSwitchKey): Promise<{ok: boolean; status: number}>;
    /** ARK_EVENTS_ON_NAMED_ONLY=1: only a signed-in named operator may turn a switch ON (OFF is open to any operator). */
    onNamedOperatorOnly: boolean;
};

export type HandlerResult = {status: number; body: Record<string, unknown>};

function isMissingFunction(r: RpcResult): boolean {
    if (r.status === 404) return true;
    const m = `${r.message ?? ""} ${typeof r.data === "object" && r.data ? JSON.stringify(r.data) : ""}`;
    return /PGRST202|Could not find the function|does not exist/i.test(m);
}

const NOT_INSTALLED = {
    ok: false,
    code: "not_installed",
    error: "The Ark events migrations are not applied yet (20270208100000 calendar, 20270208110000 switch).",
};

export async function handleArkEventsGet(deps: ArkEventsDeps, actor: Actor): Promise<HandlerResult> {
    if (!actor.authorized) return {status: 401, body: {ok: false, error: "Unauthorized"}};
    const [state, calendar] = await Promise.all([
        deps.rpc("ark_events_admin_state_v1", {p_voyage: "first"}),
        deps.rpc("ark_events_admin_calendar_v1", {p_voyage: "first", p_limit: 150}),
    ]);
    if (isMissingFunction(state) || isMissingFunction(calendar)) return {status: 503, body: NOT_INSTALLED};
    if (!state.ok || !calendar.ok || !state.data || typeof state.data !== "object") {
        return {status: 502, body: {ok: false, error: state.message || calendar.message || "The database did not answer"}};
    }
    const adminState = state.data as AdminState;
    const cal = (calendar.data ?? {voyage: "first", day: adminState.day, events: []}) as Calendar;
    const day = Number.isFinite(Number(cal.day)) ? Number(cal.day) : Number(adminState.day);
    const {events, dropped} = dropFutureEpisodes(Array.isArray(cal.events) ? cal.events : [], day);
    return {status: 200, body: {ok: true, state: adminState, calendar: {voyage: cal.voyage, day, events}, droppedFuture: dropped, generatedAt: new Date().toISOString()}};
}

const REFUSAL_STATUS: Record<string, number> = {
    unknown_key: 400,
    bad_request: 400,
    actor_required: 400,
    confirm_required: 400,
    needs_prerequisites: 409,
    cooling_down: 409,
    not_installed: 409,
    no_voyage: 409,
};

export async function handleArkEventsSwitch(deps: ArkEventsDeps, actor: Actor, body: unknown): Promise<HandlerResult> {
    if (!actor.authorized) return {status: 401, body: {ok: false, error: "Unauthorized"}};
    const parsed = parseSwitchRequest(body);
    if (!parsed.ok) return {status: 400, body: {ok: false, code: parsed.code, error: parsed.error}};
    const {key, on, confirm, acknowledge} = parsed.request;

    if (on) {
        if (deps.onNamedOperatorOnly && actor.kind !== "named_email") {
            return {status: 403, body: {ok: false, code: "named_operator_required", error: "Turning a switch on needs a signed-in named operator"}};
        }
        if (confirm !== key) return {status: 400, body: {ok: false, code: "confirm_required", error: `Type "${key}" to confirm turning it on`}};
        if (ENV_SWITCHES[key].harsh && !acknowledge) {
            return {status: 400, body: {ok: false, code: "acknowledge_required", error: `${ENV_SWITCHES[key].label} can starve or burn wild animals: tick the acknowledgement`}};
        }
    }

    // The one call. ON is the database's 507 window in one transaction; this module writes nothing else.
    const result = await deps.rpc("ark_event_switch_v1", {p_key: key, p_on: on, p_actor: actorLabel(actor), p_confirm: on ? key : null});

    if (isMissingFunction(result)) {
        if (!on) {
            const direct = await deps.killFallback(key);
            return direct.ok
                ? {status: 200, body: {ok: true, key, on: false, changed: true, via: "direct"}}
                : {status: 502, body: {ok: false, code: "kill_failed", error: "Could not turn the switch off directly"}};
        }
        return {status: 409, body: NOT_INSTALLED};
    }
    if (!result.ok || !result.data || typeof result.data !== "object") {
        return {status: 502, body: {ok: false, error: result.message || "The database did not answer"}};
    }
    const data = result.data as Record<string, unknown>;
    if (data.ok === true) return {status: 200, body: data};
    const code = typeof data.code === "string" ? data.code : "refused";
    return {status: REFUSAL_STATUS[code] ?? 409, body: {...data, ok: false, code, error: typeof data.message === "string" ? data.message : "Refused"}};
}
