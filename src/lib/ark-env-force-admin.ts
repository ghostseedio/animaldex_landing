/**
 * "Trigger now (testers)" for /admin/ark-events (lane ENV-TRIGGER, landing half).
 *
 * A tester forces ONE environment event (drought, wildfire, mast, emergence) in ONE chosen wild zone and watches it on /ark. The
 * database does the work (ark_env_force_v1 and friends, app migration 20270211100000); this module is the rule layer in front of it.
 * Pure and dependency-injected like ark-events-admin.ts: the route hands in the database calls, so who may do what is tested without
 * a network. Nothing here is imported by the Ark page, its practice mode or the live server.
 *
 * THE RULES
 *   - Every call needs an operator (the same session check as the rest of /admin). A visitor gets 401 before any database call.
 *   - TRIGGER, END and switch ON need a NAMED operator (a signed-in admin email with a user id): the shared admin password can never
 *     trigger, end or switch on. They are refused 403 before any database call.
 *   - TRIGGER is validated here first (kind, zone for that kind, variant only for drought, and the typed confirm
 *     "<kind> <zone>"); a bad request is 400 and never reaches the database. Then ONE call to ark_env_force_v1.
 *   - Switch ON also needs the typed confirm "env_force". It is ONE call; there is no direct write for ON, ever.
 *   - The KILL (switch OFF) is always allowed to any operator, named or shared password. It is ALWAYS the database function
 *     (ark_env_force_switch_v1 OFF), because only the function also marks every forced trigger killed (without that mark a later
 *     switch-on would revive them). The actor sent is always a name of 3+ characters, the one thing the function checks on an OFF.
 *     If it still refuses the actor, the call is retried once as the fixed shared-password label; if that is refused too, the kill
 *     is REFUSED with a clear error (502 kill_refused). It never falls back to a bare switch-off that would leave triggers
 *     revivable. Only when the function does not exist at all (the migration is not applied, so there are no triggers to revive) is
 *     there a direct PATCH of voyage_config env_force to false: OFF only, never ON.
 *   - The database's refusal comes straight back with its code and message (caps are 409, not a tester 403, anything else 400).
 *   - The user id and the email go to the database as RPC arguments and nowhere else: they are never echoed in a response.
 *   - No look-ahead (owner rule): what the page may show is live / ended / killed / over, who and when it was asked. This module
 *     keeps only the fields the page may show; a start day or an end day is dropped from every answer.
 */

export const ENV_FORCE_KINDS = ["drought", "wildfire", "mast", "emergence"] as const;
export type EnvForceKind = (typeof ENV_FORCE_KINDS)[number];

/** Wild zones per kind. The database is the authority; these are the same lists, so a typo never costs a round trip. */
export const ENV_FORCE_ZONES: Record<EnvForceKind, readonly string[]> = {
    drought: ["desert", "grassland", "mountains", "rainforest", "river_lake", "seashore", "wetland", "woodland"],
    wildfire: ["desert", "grassland", "mountains", "rainforest", "wetland", "woodland"],
    mast: ["desert", "mountains", "rainforest", "woodland"],
    emergence: ["desert", "grassland", "rainforest", "river_lake", "wetland", "woodland"],
};

export const ENV_FORCE_VARIANTS = ["moderate", "severe", "extreme"] as const;
export type EnvForceVariant = (typeof ENV_FORCE_VARIANTS)[number];
export const ENV_FORCE_DEFAULT_VARIANT: EnvForceVariant = "severe";

/** Which kinds can be ended by hand (the others end by themselves). */
export const ENV_FORCE_ENDABLE: Record<EnvForceKind, boolean> = {drought: true, wildfire: false, mast: true, emergence: false};

/** The switch's own name is the confirm for turning it on. */
export const ENV_FORCE_SWITCH_KEY = "env_force";

export const ENV_FORCE_NOT_INSTALLED_MESSAGE = "The environment trigger is not installed yet: apply migration 20270211100000 (ark_env_force) from the AnimalDex app repo with db-migrate.sh, then refresh.";

export type EnvForceKindInfo = {kind: EnvForceKind; label: string; blurb: string};

/** One line per kind, for the person about to press the button. Says what happens, never when it will end. */
export const ENV_FORCE_KIND_INFO: Record<EnvForceKind, EnvForceKindInfo> = {
    drought: {
        kind: "drought",
        label: "Drought",
        blurb: "Drought: begins at the next Ark day (within an hour); builds over a day of real time; lasts 4-9 real days unless ended.",
    },
    wildfire: {
        kind: "wildfire",
        label: "Wildfire",
        blurb: "Wildfire: lit at the next tick (about 10 minutes) at a fixed point in the zone; burns up to 3 Ark days (~3 real hours).",
    },
    mast: {
        kind: "mast",
        label: "Mast / bloom",
        blurb: "Mast/bloom: begins at the next Ark day; weeks.",
    },
    emergence: {
        kind: "emergence",
        label: "Emergence",
        blurb: "Emergence: next Ark day; three nights.",
    },
};

export function isEnvForceKind(value: unknown): value is EnvForceKind {
    return typeof value === "string" && (ENV_FORCE_KINDS as readonly string[]).includes(value);
}

export function isEnvForceZone(kind: EnvForceKind, value: unknown): value is string {
    return typeof value === "string" && ENV_FORCE_ZONES[kind].includes(value);
}

export function isEnvForceVariant(value: unknown): value is EnvForceVariant {
    return typeof value === "string" && (ENV_FORCE_VARIANTS as readonly string[]).includes(value);
}

/** The text the operator types back before a trigger: the kind and the zone, e.g. "wildfire grassland". */
export function envForceConfirmText(kind: string, zone: string): string {
    return `${kind} ${zone}`;
}

export function envForceZoneLabel(zone: string | null | undefined): string {
    return zone ? zone.replace(/_/g, " ") : "the island";
}

// ------------------------------------------------------------------------------------------------ shapes the database returns

export type EnvForceStatus = "live" | "ended" | "killed" | "over";

export type EnvForceKindState = {
    kind: EnvForceKind;
    zones: string[];
    variants: string[] | null;
    endable: boolean;
    live: boolean;
    liveId: number | null;
};

export type EnvForceTrigger = {
    id: number;
    kind: string;
    zone: string | null;
    variant: string | null;
    createdAt: string | null;
    actor: string;
    status: EnvForceStatus;
};

export type EnvForceLogRow = {
    at: string | null;
    action: string;
    kind: string | null;
    zone: string | null;
    actor: string;
    outcome: string;
};

export type EnvForceState = {
    installed: boolean;
    on: boolean;
    day: number;
    tester: boolean;
    webFlag: boolean;
    prerequisites: {vegetation: boolean; food_supply: boolean};
    kinds: EnvForceKindState[];
    caps: {perKindLive: number; perDay: number; usedToday: number; left: number};
    triggers: EnvForceTrigger[];
    log: EnvForceLogRow[];
};

const STATUSES: readonly string[] = ["live", "ended", "killed", "over"];

function str(value: unknown): string | null {
    return typeof value === "string" && value ? value : null;
}

function num(value: unknown, fallback: number): number {
    const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : Number.NaN;
    return Number.isFinite(n) ? n : fallback;
}

function rows(value: unknown): Record<string, unknown>[] {
    return Array.isArray(value) ? value.filter((r): r is Record<string, unknown> => !!r && typeof r === "object" && !Array.isArray(r)) : [];
}

/**
 * Keeps only what the page may show, whatever the database sends. The database never sends a start day or an end day for a running
 * event; this is the second lock (the same idea as dropFutureEpisodes in ark-events-admin.ts). Missing pieces get safe defaults, so a
 * half-installed database cannot crash the page, and the page never gets more than it can use.
 */
export function cleanEnvForceState(raw: unknown): EnvForceState {
    const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
    const day = num(r.day, 0);
    const prerequisites = r.prerequisites && typeof r.prerequisites === "object" ? (r.prerequisites as Record<string, unknown>) : {};
    const caps = r.caps && typeof r.caps === "object" ? (r.caps as Record<string, unknown>) : {};
    const perDay = num(caps.perDay, 3);
    const usedToday = num(caps.usedToday, 0);

    const kinds: EnvForceKindState[] = [];
    for (const k of rows(r.kinds)) {
        if (!isEnvForceKind(k.kind)) continue;
        kinds.push({
            kind: k.kind,
            zones: Array.isArray(k.zones) ? k.zones.filter((z): z is string => typeof z === "string") : [...ENV_FORCE_ZONES[k.kind]],
            variants: Array.isArray(k.variants) ? k.variants.filter((v): v is string => typeof v === "string") : null,
            endable: k.endable === true,
            live: k.live === true,
            liveId: k.liveId == null ? null : num(k.liveId, 0) || null,
        });
    }

    const triggers: EnvForceTrigger[] = rows(r.triggers).map((t) => ({
        id: num(t.id, 0),
        kind: str(t.kind) ?? "",
        zone: str(t.zone),
        variant: str(t.variant),
        createdAt: str(t.createdAt),
        actor: str(t.actor) ?? "",
        status: (STATUSES.includes(String(t.status)) ? t.status : "over") as EnvForceStatus,
    }));

    const log: EnvForceLogRow[] = rows(r.log).map((l) => ({
        // a log row is a past moment: a timestamp, or an Ark day that has already come
        at: typeof l.at === "string" ? l.at : typeof l.at === "number" && Number.isFinite(l.at) && l.at <= day ? String(l.at) : null,
        action: str(l.action) ?? "",
        kind: str(l.kind),
        zone: str(l.zone),
        actor: str(l.actor) ?? "",
        outcome: str(l.outcome) ?? "",
    }));

    return {
        installed: r.installed !== false,
        on: r.on === true,
        day,
        tester: r.tester === true,
        webFlag: r.webFlag === true,
        prerequisites: {vegetation: prerequisites.vegetation === true, food_supply: prerequisites.food_supply === true},
        kinds,
        caps: {
            perKindLive: num(caps.perKindLive, 1),
            perDay,
            usedToday,
            left: Math.max(0, num(caps.left, perDay - usedToday)),
        },
        triggers,
        log,
    };
}

// ------------------------------------------------------------------------------------------------ plumbing

export type EnvForceActor = {
    authorized: boolean;
    kind: "named_email" | "shared_password" | "none";
    email: string | null;
    userId: string | null;
};

export type EnvForceRpcResult = {ok: boolean; status: number; data: unknown; message?: string};

export type EnvForceDeps = {
    rpc(fn: string, args: Record<string, unknown>): Promise<EnvForceRpcResult>;
    /** OFF only, and only when the database function does not exist (no migration, so no triggers to mark killed): set voyage_config env_force to false directly (no key argument: this can only ever touch env_force). */
    killFallback(): Promise<{ok: boolean; status: number}>;
};

export type EnvForceHandlerResult = {status: number; body: Record<string, unknown>};

function isMissingFunction(r: EnvForceRpcResult): boolean {
    if (r.status === 404) return true;
    const m = `${r.message ?? ""} ${typeof r.data === "object" && r.data ? JSON.stringify(r.data) : ""}`;
    return /PGRST202|Could not find the function|does not exist/i.test(m);
}

/** The label a kill names when nobody usable is named: the function wants 3+ characters on an OFF and nothing else. */
const KILL_FALLBACK_ACTOR = "shared-password-operator";

/** Who a kill is asked as: the named operator when their email is 3+ characters, else the shared-password label (never shorter than the function accepts). */
function killActor(actor: EnvForceActor): {label: string; userId: string | null} {
    const email = typeof actor.email === "string" ? actor.email.trim() : "";
    return email.length >= 3 ? {label: email, userId: actor.userId ?? null} : {label: KILL_FALLBACK_ACTOR, userId: null};
}

/** The function refused the asker (no usable name, or not a tester); on an OFF that is only ever about the name. */
function refusedForActor(result: EnvForceRpcResult): boolean {
    const answer = result.data && typeof result.data === "object" && !Array.isArray(result.data) ? (result.data as Record<string, unknown>) : null;
    return answer?.ok === false && (answer.code === "actor_required" || answer.code === "not_a_tester");
}

const NOT_INSTALLED: EnvForceHandlerResult = {
    status: 404,
    body: {ok: false, code: "not_installed", error: ENV_FORCE_NOT_INSTALLED_MESSAGE},
};

const UNAUTHORIZED: EnvForceHandlerResult = {status: 401, body: {ok: false, error: "Unauthorized"}};

const NAMED_REQUIRED: EnvForceHandlerResult = {
    status: 403,
    body: {ok: false, code: "named_operator_required", error: "Triggering, ending and turning on need a signed-in named operator; the shared admin password cannot do these. Only the kill switch works with it."},
};

type NamedActor = EnvForceActor & {email: string; userId: string};

function isNamedOperator(actor: EnvForceActor): actor is NamedActor {
    return actor.kind === "named_email" && !!actor.userId && !!actor.email;
}

function bad(code: string, error: string): EnvForceHandlerResult {
    return {status: 400, body: {ok: false, code, error}};
}

/** What the database's refusal means in HTTP: the caps are conflicts, a non-tester is forbidden, the rest are bad requests. */
const REFUSAL_STATUS: Record<string, number> = {kind_live: 409, daily_cap: 409, not_a_tester: 403};

/** Start and end days of an event: dropped from every answer (no look-ahead). */
const NEVER_SHOWN = ["at", "startDay", "fromDay", "endDay", "plannedEnd", "endsAt"] as const;

function dropLookAhead(data: Record<string, unknown>): Record<string, unknown> {
    const out = {...data};
    for (const key of NEVER_SHOWN) delete out[key];
    return out;
}

/** One database answer, passed through: success 200, a refusal with its own code and message, a missing function "not installed". */
function passThrough(result: EnvForceRpcResult): EnvForceHandlerResult {
    if (isMissingFunction(result)) return NOT_INSTALLED;
    if (!result.ok || !result.data || typeof result.data !== "object" || Array.isArray(result.data)) {
        return {status: 502, body: {ok: false, code: "database_unavailable", error: result.message || "The database did not answer"}};
    }
    const data = result.data as Record<string, unknown>;
    if (data.ok === true) return {status: 200, body: dropLookAhead(data)};
    const code = typeof data.code === "string" ? data.code : "refused";
    const message = typeof data.message === "string" ? data.message : "Refused";
    return {status: REFUSAL_STATUS[code] ?? 400, body: {...dropLookAhead(data), ok: false, code, message, error: message}};
}

// ------------------------------------------------------------------------------------------------ GET

export async function handleEnvForceGet(deps: EnvForceDeps, actor: EnvForceActor): Promise<EnvForceHandlerResult> {
    if (!actor.authorized) return UNAUTHORIZED;
    const result = await deps.rpc("ark_env_force_state_v1", {p_user: actor.userId ?? null, p_voyage: "first"});
    if (isMissingFunction(result)) return NOT_INSTALLED;
    if (!result.ok || !result.data || typeof result.data !== "object" || Array.isArray(result.data)) {
        return {status: 502, body: {ok: false, code: "database_unavailable", error: result.message || "The database did not answer"}};
    }
    return {status: 200, body: {ok: true, ...cleanEnvForceState(result.data), actorKind: actor.kind}};
}

// ------------------------------------------------------------------------------------------------ POST

export async function handleEnvForcePost(deps: EnvForceDeps, actor: EnvForceActor, body: unknown): Promise<EnvForceHandlerResult> {
    if (!actor.authorized) return UNAUTHORIZED;
    if (!body || typeof body !== "object" || Array.isArray(body)) return bad("bad_request", "Send a JSON object");
    const b = body as Record<string, unknown>;

    switch (b.action) {
        case "trigger":
            return trigger(deps, actor, b);
        case "end":
            return end(deps, actor, b);
        case "switch":
            return setSwitch(deps, actor, b);
        default:
            return bad("unknown_action", "action must be trigger, end or switch");
    }
}

async function trigger(deps: EnvForceDeps, actor: EnvForceActor, b: Record<string, unknown>): Promise<EnvForceHandlerResult> {
    if (!isNamedOperator(actor)) return NAMED_REQUIRED;

    if (!isEnvForceKind(b.kind)) return bad("unknown_kind", "kind must be drought, wildfire, mast or emergence");
    const kind = b.kind;
    if (!isEnvForceZone(kind, b.zone)) return bad("unknown_zone", `${kind} cannot be triggered in that zone`);
    const zone = b.zone;

    let variant: EnvForceVariant | null = null;
    if (kind === "drought") {
        if (b.variant === undefined || b.variant === null) variant = ENV_FORCE_DEFAULT_VARIANT;
        else if (isEnvForceVariant(b.variant)) variant = b.variant;
        else return bad("bad_variant", "severity must be moderate, severe or extreme");
    } else if (b.variant !== undefined && b.variant !== null) {
        return bad("bad_variant", `${kind} has no severity`);
    }

    const expected = envForceConfirmText(kind, zone);
    if (b.confirm !== expected) return bad("confirm_required", `Type "${expected}" to confirm`);

    return passThrough(
        await deps.rpc("ark_env_force_v1", {
            p_kind: kind,
            p_zone: zone,
            p_user: actor.userId,
            p_actor: actor.email,
            p_confirm: expected,
            p_variant: variant,
            p_voyage: "first",
        }),
    );
}

async function end(deps: EnvForceDeps, actor: EnvForceActor, b: Record<string, unknown>): Promise<EnvForceHandlerResult> {
    if (!isNamedOperator(actor)) return NAMED_REQUIRED;
    const id = typeof b.id === "number" ? b.id : typeof b.id === "string" && /^\d{1,15}$/.test(b.id) ? Number(b.id) : Number.NaN;
    if (!Number.isSafeInteger(id) || id <= 0) return bad("bad_request", "id must be the number of a forced event");
    return passThrough(await deps.rpc("ark_env_force_end_v1", {p_id: id, p_user: actor.userId, p_actor: actor.email}));
}

async function setSwitch(deps: EnvForceDeps, actor: EnvForceActor, b: Record<string, unknown>): Promise<EnvForceHandlerResult> {
    if (typeof b.on !== "boolean") return bad("bad_request", "on must be true or false");

    if (b.on) {
        if (!isNamedOperator(actor)) return NAMED_REQUIRED;
        if (b.confirm !== ENV_FORCE_SWITCH_KEY) return bad("confirm_required", `Type "${ENV_FORCE_SWITCH_KEY}" to confirm turning it on`);
        return passThrough(
            await deps.rpc("ark_env_force_switch_v1", {p_on: true, p_user: actor.userId, p_actor: actor.email, p_confirm: ENV_FORCE_SWITCH_KEY}),
        );
    }

    // The kill: any operator, named or the shared password, no confirm. One call; the function ends every forced event it can
    // AND marks every trigger killed, so switching on later never revives one.
    const first = killActor(actor);
    let result = await deps.rpc("ark_env_force_switch_v1", {p_on: false, p_user: first.userId, p_actor: first.label, p_confirm: null});
    if (refusedForActor(result) && !(first.userId === null && first.label === KILL_FALLBACK_ACTOR)) {
        // The function only ever checks that an OFF names who asked (3+ characters). Ask once more as the fixed shared label.
        result = await deps.rpc("ark_env_force_switch_v1", {p_on: false, p_user: null, p_actor: KILL_FALLBACK_ACTOR, p_confirm: null});
    }
    if (refusedForActor(result)) {
        // Never a bare PATCH here: it would turn the switch off WITHOUT marking the triggers killed, and a later switch-on would
        // bring them back. Say so, and say what to do.
        return {
            status: 502,
            body: {
                ok: false,
                code: "kill_refused",
                error: "The database refused the kill, so nothing was changed. A direct switch-off is deliberately not used: it would leave forced events that a later switch-on brings back. Try again, and if it keeps refusing tell the developers.",
            },
        };
    }
    if (isMissingFunction(result)) {
        // The migration is not applied: there is no trigger table, so nothing can be revived. OFF only, one key, value false.
        const direct = await deps.killFallback();
        return direct.ok
            ? {status: 200, body: {ok: true, on: false, changed: true, via: "direct"}}
            : {status: 502, body: {ok: false, code: "kill_failed", error: "Could not turn the switch off directly"}};
    }
    return passThrough(result);
}
