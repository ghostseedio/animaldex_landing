import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";
import {
    ARK_DAY_MINUTES,
    type Actor,
    type AdminState,
    type ArkEventsDeps,
    type Calendar,
    ENV_SWITCH_KEYS,
    type Episode,
    type RpcResult,
    actorLabel,
    arkDaysToRealText,
    dropFutureEpisodes,
    episodeSummary,
    episodeTitle,
    handleArkEventsGet,
    handleArkEventsSwitch,
    parseSwitchRequest,
} from "./ark-events-admin";
import {makeArkEventsDeps} from "./ark-events-admin-db";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const read = (relativePath: string) => readFileSync(join(root, relativePath), "utf8");

const NONE: Actor = {authorized: false, kind: "none", email: null};
const SHARED: Actor = {authorized: true, kind: "shared_password", email: null};
const NAMED: Actor = {authorized: true, kind: "named_email", email: "owner@example.test"};

/**
 * A fake database: voyage_config as a map with the anti-staging freeze (an engine key cannot be turned on while anti_staging is on and
 * a crisis is open), an audit list, and `ark_event_switch_v1` written the way the SQL function is (the 507 window in one call). It records
 * every call and every config write, so a test can see exactly what the route did.
 */
class FakeDb {
    config = new Map<string, unknown>([
        ["anti_staging", true],
        ["vegetation", true],
        ["food_supply", true],
        ["drought", false],
        ["wildfire", false],
        ["mast", false],
        ["emergence", false],
    ]);
    crisisOpen = true;
    audit: Array<{key: string; value: unknown; txn: number}> = [];
    calls: Array<{fn: string; args: Record<string, unknown>}> = [];
    directWrites: Array<{key: string; value: unknown}> = [];
    installed = true;
    private txn = 0;
    day = 1023.75;
    calendar: Calendar = {voyage: "first", day: 1023.75, events: []};

    /** A write the way voyage_config_freeze_guard sees it. */
    private write(key: string, value: unknown) {
        const frozen = this.config.get("anti_staging") === true && this.crisisOpen;
        if (frozen && value === true && key !== "anti_staging") throw new Error("voyage_config_frozen");
        this.config.set(key, value);
        this.audit.push({key, value, txn: this.txn});
    }

    deps(options: {named?: boolean} = {}): ArkEventsDeps {
        return {
            onNamedOperatorOnly: options.named ?? false,
            rpc: async (fn, args): Promise<RpcResult> => {
                this.calls.push({fn, args});
                if (!this.installed) return {ok: false, status: 404, data: {code: "PGRST202", message: `Could not find the function public.${fn}`}, message: `Could not find the function public.${fn}`};
                if (fn === "ark_events_admin_state_v1") return {ok: true, status: 200, data: this.state()};
                if (fn === "ark_events_admin_calendar_v1") return {ok: true, status: 200, data: this.calendar};
                if (fn === "ark_event_switch_v1") return {ok: true, status: 200, data: this.switchFn(args)};
                return {ok: false, status: 404, data: null, message: "unknown function"};
            },
            killFallback: async (key) => {
                this.directWrites.push({key, value: false});
                this.config.set(key, false);
                return {ok: true, status: 204};
            },
        };
    }

    state(): AdminState {
        return {
            voyage: "first",
            day: this.day,
            tickedTo: this.day,
            clockDay: this.day,
            antiStaging: this.config.get("anti_staging") === true,
            crisisOpen: this.crisisOpen,
            crisesOpen: this.crisisOpen ? 5 : 0,
            cooldownUntil: null,
            publicRead: false,
            prerequisites: {vegetation: true, food_supply: true},
            switches: ENV_SWITCH_KEYS.map((key) => ({key, installed: true, on: this.config.get(key) === true, fromDay: null, updatedAt: null})),
            recent: [],
            log: [],
        };
    }

    /** ark_event_switch_v1 as the SQL does it (the probe in supabase/tests/ark_events.sql runs the real one). */
    switchFn(args: Record<string, unknown>): Record<string, unknown> {
        const key = String(args.p_key);
        this.txn++;
        if (!args.p_on) {
            this.write(key, false);
            return {ok: true, key, on: false, changed: true};
        }
        if (args.p_confirm !== key) return {ok: false, code: "confirm_required", message: "type the switch name"};
        const anti = this.config.get("anti_staging");
        if (anti === true) this.write("anti_staging", false);
        this.write(`${key}_from_day`, Math.floor(this.day) + 1);
        this.write(key, true);
        if (anti === true) this.write("anti_staging", anti);
        return {ok: true, key, on: true, changed: true, fromDay: Math.floor(this.day) + 1, usedWindow: anti === true, crisisOpen: this.crisisOpen};
    }
}

test("a visitor is refused before any database call (GET and POST)", async () => {
    const db = new FakeDb();
    const get = await handleArkEventsGet(db.deps(), NONE);
    const post = await handleArkEventsSwitch(db.deps(), NONE, {key: "drought", on: false});
    const onPost = await handleArkEventsSwitch(db.deps(), NONE, {key: "drought", on: true, confirm: "drought", acknowledge: true});
    assert.equal(get.status, 401);
    assert.equal(post.status, 401);
    assert.equal(onPost.status, 401);
    assert.equal(db.calls.length, 0, "no database call for a visitor");
    assert.equal(db.directWrites.length, 0);
    assert.equal(db.config.get("drought"), false);
});

test("the route, the page and the menu are wired to the operator check", () => {
    const route = read("app/api/admin/ark-events/route.ts");
    assert.match(route, /resolveAdminActor\(request\.cookies\)/);
    assert.match(route, /export async function GET/);
    assert.match(route, /export async function POST/);
    // the actor is resolved before the handler is called, in both verbs
    for (const verb of ["GET", "POST"]) {
        const body = route.slice(route.indexOf(`export async function ${verb}`));
        assert.ok(body.indexOf("resolveAdminActor") < body.indexOf("handleArkEvents"), `${verb}: actor first`);
    }
    assert.match(read("app/admin/ark-events/page.tsx"), /withAdminGate/);
    assert.match(read("app/admin/_components/admin-nav.ts"), /href: "\/admin\/ark-events"/);
    // nothing of this reaches the Ark page: no file of the Ark scene, its practice mode or the live server imports it
    for (const dir of ["ark-scene", "ark-practice"]) {
        for (const file of walk(join(root, dir))) assert.ok(!/ark-events-admin/.test(readFileSync(file, "utf8")), `${file} must not import ark-events-admin`);
    }
    for (const file of walk(join(root, "..", "ark-control"))) assert.ok(!/ark-events-admin/.test(readFileSync(file, "utf8")), `${file} must not import ark-events-admin`);
});

function walk(dir: string): string[] {
    const out: string[] = [];
    for (const entry of readdirSync(dir, {withFileTypes: true})) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) out.push(...walk(path));
        else if (/\.(ts|tsx|mts|js|mjs)$/.test(entry.name)) out.push(path);
    }
    return out;
}

test("switch ON is one call to ark_event_switch_v1, in the 507 order, and nothing else", async () => {
    const db = new FakeDb();
    const result = await handleArkEventsSwitch(db.deps(), NAMED, {key: "drought", on: true, confirm: "drought", acknowledge: true});
    assert.equal(result.status, 200);
    assert.equal(result.body.ok, true);
    assert.equal(result.body.usedWindow, true);
    assert.deepEqual(db.calls.map((c) => c.fn), ["ark_event_switch_v1"], "exactly one database call");
    assert.deepEqual(db.calls[0].args, {p_key: "drought", p_on: true, p_actor: "owner@example.test", p_confirm: "drought"});
    assert.equal(db.directWrites.length, 0, "no direct write to voyage_config from the route");
    // the window: anti_staging false, from_day, the key on, anti_staging back, all in one transaction
    assert.deepEqual(db.audit.map((a) => [a.key, a.value]), [
        ["anti_staging", false],
        ["drought_from_day", 1024],
        ["drought", true],
        ["anti_staging", true],
    ]);
    assert.equal(new Set(db.audit.map((a) => a.txn)).size, 1, "one transaction");
    assert.equal(db.config.get("anti_staging"), true);
});

test("control: without the window the same switch-on is refused by the freeze (this is why ON is one function)", () => {
    const db = new FakeDb();
    assert.throws(() => (db as unknown as {write(k: string, v: unknown): void}).write("drought", true), /voyage_config_frozen/);
});

test("switch ON never falls back to a direct write: a missing function answers 'apply the migration'", async () => {
    const db = new FakeDb();
    db.installed = false;
    const result = await handleArkEventsSwitch(db.deps(), NAMED, {key: "wildfire", on: true, confirm: "wildfire", acknowledge: true});
    assert.equal(result.status, 409);
    assert.equal(result.body.code, "not_installed");
    assert.equal(db.directWrites.length, 0);
    assert.equal(db.config.get("wildfire"), false);
    assert.deepEqual(db.calls.map((c) => c.fn), ["ark_event_switch_v1"]);
});

test("switch ON needs the typed confirm (and the acknowledgement for the harsh two) before any database call", async () => {
    const db = new FakeDb();
    for (const body of [
        {key: "mast", on: true},
        {key: "mast", on: true, confirm: ""},
        {key: "mast", on: true, confirm: "drought"},
        {key: "mast", on: true, confirm: "MAST"},
    ]) {
        const r = await handleArkEventsSwitch(db.deps(), NAMED, body);
        assert.equal(r.status, 400, JSON.stringify(body));
        assert.equal(r.body.code, "confirm_required");
    }
    for (const key of ["drought", "wildfire"]) {
        const r = await handleArkEventsSwitch(db.deps(), NAMED, {key, on: true, confirm: key});
        assert.equal(r.status, 400);
        assert.equal(r.body.code, "acknowledge_required");
    }
    assert.equal(db.calls.length, 0, "every refusal came before the database");
    // mast and emergence do not need the acknowledgement
    const ok = await handleArkEventsSwitch(db.deps(), NAMED, {key: "mast", on: true, confirm: "mast"});
    assert.equal(ok.status, 200);
});

test("only the four environment keys can be switched (not anti_staging, not another engine key)", async () => {
    const db = new FakeDb();
    for (const key of ["anti_staging", "orders", "flood", "tick_enabled", "__proto__", "drought_from_day", ""]) {
        const r = await handleArkEventsSwitch(db.deps(), NAMED, {key, on: false});
        assert.equal(r.status, 400, key);
        assert.equal(r.body.code, "unknown_key");
    }
    assert.equal(parseSwitchRequest(null).ok, false);
    assert.equal(parseSwitchRequest([]).ok, false);
    assert.equal(parseSwitchRequest({key: "mast", on: "yes"}).ok, false);
    assert.equal(db.calls.length, 0);
});

test("named-operator-only mode: a shared-password operator can turn off but not on", async () => {
    const db = new FakeDb();
    db.config.set("mast", true);
    const on = await handleArkEventsSwitch(db.deps({named: true}), SHARED, {key: "emergence", on: true, confirm: "emergence"});
    assert.equal(on.status, 403);
    assert.equal(on.body.code, "named_operator_required");
    assert.equal(db.calls.length, 0);
    const off = await handleArkEventsSwitch(db.deps({named: true}), SHARED, {key: "mast", on: false});
    assert.equal(off.status, 200);
    assert.equal(db.config.get("mast"), false);
    // by default a shared-password operator may turn on (the typed confirm is the gate)
    const defaultOn = await handleArkEventsSwitch(db.deps(), SHARED, {key: "emergence", on: true, confirm: "emergence"});
    assert.equal(defaultOn.status, 200);
    assert.equal(db.calls.at(-1)?.args.p_actor, "admin (shared password)");
});

test("switch OFF is one call, no confirm, the actor logged; a missing function falls back to a direct off", async () => {
    const db = new FakeDb();
    db.config.set("drought", true);
    const off = await handleArkEventsSwitch(db.deps(), NAMED, {key: "drought", on: false});
    assert.equal(off.status, 200);
    assert.deepEqual(db.calls, [{fn: "ark_event_switch_v1", args: {p_key: "drought", p_on: false, p_actor: "owner@example.test", p_confirm: null}}]);
    assert.equal(db.config.get("drought"), false);
    assert.equal(db.directWrites.length, 0);

    const db2 = new FakeDb();
    db2.installed = false;
    db2.config.set("wildfire", true);
    const kill = await handleArkEventsSwitch(db2.deps(), SHARED, {key: "wildfire", on: false});
    assert.equal(kill.status, 200);
    assert.equal(kill.body.via, "direct");
    assert.deepEqual(db2.directWrites, [{key: "wildfire", value: false}]);
    assert.equal(db2.config.get("wildfire"), false);
});

test("the database's refusals come back with their reason and a sensible status", async () => {
    const answer = (data: Record<string, unknown>): ArkEventsDeps => ({
        onNamedOperatorOnly: false,
        rpc: async () => ({ok: true, status: 200, data}),
        killFallback: async () => ({ok: false, status: 500}),
    });
    const cool = await handleArkEventsSwitch(answer({ok: false, code: "cooling_down", minutes: 12, message: "wait about 12 minute(s)"}), NAMED, {key: "mast", on: true, confirm: "mast"});
    assert.equal(cool.status, 409);
    assert.equal(cool.body.code, "cooling_down");
    assert.equal(cool.body.minutes, 12);
    assert.match(String(cool.body.error), /wait about 12/);
    const prereq = await handleArkEventsSwitch(answer({ok: false, code: "needs_prerequisites", message: "mast does nothing without vegetation on"}), NAMED, {key: "mast", on: true, confirm: "mast"});
    assert.equal(prereq.status, 409);
    const down = await handleArkEventsSwitch({...answer({}), rpc: async () => ({ok: false, status: 500, data: null, message: "boom"})}, NAMED, {key: "mast", on: false});
    assert.equal(down.status, 502);
});

test("no look-ahead: the calendar never returns a future episode, and a current one carries no end", async () => {
    const episode = (over: Partial<Episode>): Episode => ({
        id: 1, family: "drought", zone: "grassland", variant: "severe", phase: null, status: "past",
        beganDay: 100, beganAt: null, endedDay: 150, endedAt: null, detail: {}, ...over,
    });
    const events: Episode[] = [
        episode({id: 1}),
        episode({id: 2, beganDay: 1030, endedDay: null, status: "current"}), // began after day 1023.75
        episode({id: 3, beganDay: 1000, endedDay: 1100}), // ends after today
        episode({id: 4, beganDay: 1000, endedDay: null, status: "current", detail: {severity: 0.9, planned: 1200}, endedAt: "2026-12-18T00:00:00Z"}),
        episode({id: 5, beganDay: Number.NaN}),
    ];
    const {events: kept, dropped} = dropFutureEpisodes(events, 1023.75);
    assert.deepEqual(kept.map((e) => e.id), [1, 4]);
    assert.equal(dropped, 3);
    const current = kept.find((e) => e.id === 4)!;
    assert.equal(current.endedDay, null);
    assert.equal(current.endedAt, null);
    assert.deepEqual(current.detail, {}, "a current episode carries no figure it has not reached");
    for (const e of kept) assert.ok(e.beganDay <= 1023.75 && (e.endedDay ?? 0) <= 1023.75);

    // through the handler: a future row the database should never send is dropped and counted
    const db = new FakeDb();
    db.calendar = {voyage: "first", day: 1023.75, events};
    const result = await handleArkEventsGet(db.deps(), NAMED);
    assert.equal(result.status, 200);
    const body = result.body as {calendar: Calendar; droppedFuture: number};
    assert.deepEqual(body.calendar.events.map((e) => e.id), [1, 4]);
    assert.equal(body.droppedFuture, 3);
});

test("GET returns the state and the calendar; with the migrations missing it says so", async () => {
    const db = new FakeDb();
    const ok = await handleArkEventsGet(db.deps(), SHARED);
    assert.equal(ok.status, 200);
    assert.deepEqual(db.calls.map((c) => c.fn).sort(), ["ark_events_admin_calendar_v1", "ark_events_admin_state_v1"]);
    assert.equal((ok.body.state as AdminState).switches.length, 4);
    db.installed = false;
    const missing = await handleArkEventsGet(db.deps(), SHARED);
    assert.equal(missing.status, 503);
    assert.equal(missing.body.code, "not_installed");
});

test("the database layer: service-role RPC with the body as given; the direct off touches one environment key and only sets it false", async () => {
    const seen: Array<{url: string; init: RequestInit}> = [];
    const fetchImpl = async (url: string, init?: RequestInit) => {
        seen.push({url, init: init ?? {}});
        if (url.includes("/rpc/missing_fn")) return new Response(JSON.stringify({code: "PGRST202", message: "Could not find the function public.missing_fn"}), {status: 404});
        return new Response(url.includes("/rpc/") ? JSON.stringify({ok: true}) : null, {status: url.includes("/rpc/") ? 200 : 204});
    };
    const deps = makeArkEventsDeps({fetchImpl, url: "https://db.example.test", key: "service-key", onNamedOperatorOnly: false});

    const ok = await deps.rpc("ark_event_switch_v1", {p_key: "mast", p_on: false, p_actor: "owner@example.test", p_confirm: null});
    assert.equal(ok.ok, true);
    assert.equal(seen[0].url, "https://db.example.test/rest/v1/rpc/ark_event_switch_v1");
    assert.equal(seen[0].init.method, "POST");
    assert.deepEqual(JSON.parse(String(seen[0].init.body)), {p_key: "mast", p_on: false, p_actor: "owner@example.test", p_confirm: null});
    assert.equal((seen[0].init.headers as Record<string, string>).apikey, "service-key");

    const missing = await deps.rpc("missing_fn", {});
    assert.equal(missing.ok, false);
    assert.equal(missing.status, 404);
    const viaHandler = await handleArkEventsGet({...deps, rpc: async () => missing}, NAMED);
    assert.equal(viaHandler.status, 503);

    seen.length = 0;
    const direct = await deps.killFallback("drought");
    assert.equal(direct.ok, true);
    assert.equal(seen.length, 1);
    assert.equal(seen[0].url, "https://db.example.test/rest/v1/voyage_config?key=eq.drought");
    assert.equal(seen[0].init.method, "PATCH");
    assert.deepEqual(JSON.parse(String(seen[0].init.body)), {value: false});

    seen.length = 0;
    // not an environment key: refused before any request (anti_staging can never be written from here)
    const refused = await deps.killFallback("anti_staging" as never);
    assert.equal(refused.ok, false);
    assert.equal(seen.length, 0);

    const unconfigured = makeArkEventsDeps({fetchImpl, url: null, key: null});
    assert.equal((await unconfigured.rpc("x", {})).ok, false);
});

test("the module that talks to the database never mentions writing anti_staging", () => {
    const db = read("lib/ark-events-admin-db.ts");
    const lib = read("lib/ark-events-admin.ts");
    const route = read("app/api/admin/ark-events/route.ts");
    for (const text of [db, route]) assert.ok(!/anti_staging/.test(text.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")), "no anti_staging in code");
    // the only direct voyage_config write is the off fallback
    assert.equal((db.match(/voyage_config/g) ?? []).length, 1); // the one PATCH url
    assert.ok(/value: false/.test(db) && !/value: true/.test(db));
    assert.ok(!/fetch\(/.test(lib), "the rules module makes no request");
});

test("words: titles, summaries and real time", () => {
    assert.equal(episodeTitle({family: "drought", variant: "severe", zone: "river_lake"}), "Severe drought · river lake");
    assert.equal(episodeTitle({family: "fire", variant: null, zone: "grassland"}), "Wildfire · grassland");
    assert.equal(episodeTitle({family: "mast", variant: "general_flowering", zone: "rainforest"}), "General flowering · rainforest");
    assert.equal(episodeTitle({family: "emergence", variant: "alates", zone: "grassland"}), "Termite alates · grassland");
    const base: Episode = {id: 1, family: "fire", zone: "wetland", variant: null, phase: null, status: "past", beganDay: 300, beganAt: null, endedDay: 301.4, endedAt: null, detail: {share: 0.2, died: 3, fled: 5, sheltered: 2}};
    assert.match(episodeSummary(base, 500), /20% of the zone burnt/);
    assert.match(episodeSummary(base, 500), /3 died, 5 fled, 2 sheltered/);
    assert.equal(episodeSummary({...base, status: "current", phase: "burning", endedDay: null, detail: {}}, 305.2), "day 5 so far · burning");
    assert.equal(arkDaysToRealText(1), `${Math.round(ARK_DAY_MINUTES)} min`);
    assert.equal(arkDaysToRealText(0), "under a minute");
    assert.equal(arkDaysToRealText(24), "22 h");
    assert.equal(arkDaysToRealText(120), "4.6 days");
    assert.equal(actorLabel(NAMED), "owner@example.test");
    assert.equal(actorLabel(SHARED), "admin (shared password)");
});
