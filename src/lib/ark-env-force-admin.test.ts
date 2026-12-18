import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import {dirname, join, relative, sep} from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";
import {
    ENV_FORCE_KINDS,
    ENV_FORCE_KIND_INFO,
    ENV_FORCE_NOT_INSTALLED_MESSAGE,
    ENV_FORCE_ZONES,
    type EnvForceActor,
    type EnvForceDeps,
    type EnvForceRpcResult,
    cleanEnvForceState,
    envForceConfirmText,
    handleEnvForceGet,
    handleEnvForcePost,
} from "./ark-env-force-admin";
import {makeEnvForceDeps} from "./ark-env-force-admin-db";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const read = (relativePath: string) => readFileSync(join(root, relativePath), "utf8");

const NONE: EnvForceActor = {authorized: false, kind: "none", email: null, userId: null};
const SHARED: EnvForceActor = {authorized: true, kind: "shared_password", email: null, userId: null};
const NAMED: EnvForceActor = {authorized: true, kind: "named_email", email: "owner@example.test", userId: "11111111-2222-3333-4444-555555555555"};

type Call = {fn: string; args: Record<string, unknown>};

/**
 * A fake database: the four ark_env_force_* functions written the way the contract describes them (caps of one live event per kind
 * and three a day, the tester list, the switch). It records every call and every direct write, so a test can see exactly what the
 * route did.
 */
class FakeDb {
    on = true;
    testers = new Set<string>([NAMED.userId as string]);
    installed = true;
    /** What the switch function does when asked to turn OFF, every time (to test a refusal that does not go away). */
    switchOffRefusal: string | null = null;
    /** The same refusal on the FIRST OFF only (the retry as the fixed shared label then goes through). */
    switchOffRefusalOnce: string | null = null;
    calls: Call[] = [];
    directWrites: Array<{key: string; value: unknown}> = [];
    nextId = 1;
    triggers: Array<{id: number; kind: string; zone: string; variant: string | null; actor: string; createdAt: string; status: string; day: number}> = [];
    usedToday = 0;
    day = 1023.75;

    deps(): EnvForceDeps {
        return {
            rpc: async (fn, args): Promise<EnvForceRpcResult> => {
                this.calls.push({fn, args});
                if (!this.installed) return {ok: false, status: 404, data: {code: "PGRST202", message: `Could not find the function public.${fn}`}, message: `Could not find the function public.${fn}`};
                if (fn === "ark_env_force_state_v1") return {ok: true, status: 200, data: this.state(args)};
                if (fn === "ark_env_force_v1") return {ok: true, status: 200, data: this.force(args)};
                if (fn === "ark_env_force_end_v1") return {ok: true, status: 200, data: this.endFn(args)};
                if (fn === "ark_env_force_switch_v1") return {ok: true, status: 200, data: this.switchFn(args)};
                return {ok: false, status: 404, data: null, message: "unknown function"};
            },
            killFallback: async () => {
                this.directWrites.push({key: "env_force", value: false});
                this.on = false;
                return {ok: true, status: 204};
            },
        };
    }

    live(kind: string) {
        return this.triggers.find((t) => t.kind === kind && t.status === "live");
    }

    state(args: Record<string, unknown>) {
        return {
            installed: true,
            on: this.on,
            day: this.day,
            tester: typeof args.p_user === "string" && this.testers.has(args.p_user),
            webFlag: true,
            prerequisites: {vegetation: true, food_supply: true},
            kinds: ENV_FORCE_KINDS.map((kind) => ({
                kind,
                zones: [...ENV_FORCE_ZONES[kind]],
                variants: kind === "drought" ? ["moderate", "severe", "extreme"] : null,
                endable: kind === "drought" || kind === "mast",
                live: !!this.live(kind),
                liveId: this.live(kind)?.id ?? null,
            })),
            caps: {perKindLive: 1, perDay: 3, usedToday: this.usedToday, left: Math.max(0, 3 - this.usedToday)},
            // the database must not send a start day, but a buggy one might: cleanEnvForceState drops it
            triggers: this.triggers.map(({day, ...t}) => ({...t, at: day + 1, plannedEnd: day + 60})),
            log: [],
        };
    }

    force(args: Record<string, unknown>): Record<string, unknown> {
        if (!this.on) return {ok: false, code: "switch_off", message: "env_force is off"};
        if (typeof args.p_user !== "string" || !this.testers.has(args.p_user)) return {ok: false, code: "not_a_tester", message: "you are not on the tester list"};
        if (this.live(String(args.p_kind))) return {ok: false, code: "kind_live", message: `a forced ${args.p_kind} is already live`};
        if (this.usedToday >= 3) return {ok: false, code: "daily_cap", message: "3 forced events a day"};
        const id = this.nextId++;
        this.usedToday++;
        this.triggers.unshift({id, kind: String(args.p_kind), zone: String(args.p_zone), variant: (args.p_variant as string | null) ?? null, actor: String(args.p_actor), createdAt: "2026-12-18T10:00:00Z", status: "live", day: this.day});
        return {ok: true, id, kind: args.p_kind, zone: args.p_zone, variant: args.p_variant ?? null, at: Math.floor(this.day) + 1};
    }

    endFn(args: Record<string, unknown>): Record<string, unknown> {
        if (typeof args.p_user !== "string" || !this.testers.has(args.p_user)) return {ok: false, code: "not_a_tester", message: "you are not on the tester list"};
        const t = this.triggers.find((x) => x.id === args.p_id);
        if (!t) return {ok: false, code: "not_found", message: "no such forced event"};
        if (t.status !== "live") return {ok: false, code: "not_live", message: "already over"};
        if (t.kind === "wildfire" || t.kind === "emergence") return {ok: false, code: "ends_by_itself", message: "this kind ends by itself"};
        t.status = "ended";
        return {ok: true, id: t.id, endDay: Math.floor(this.day)};
    }

    switchFn(args: Record<string, unknown>): Record<string, unknown> {
        if (!args.p_on) {
            if (this.switchOffRefusal) return {ok: false, code: this.switchOffRefusal, message: "refused"};
            if (this.switchOffRefusalOnce) {
                const code = this.switchOffRefusalOnce;
                this.switchOffRefusalOnce = null;
                return {ok: false, code, message: "refused"};
            }
            // The real function's one rule on an OFF: who asked is named (3+ characters).
            if (String(args.p_actor ?? "").trim().length < 3) return {ok: false, code: "actor_required", message: "who is asking must be named (at least 3 characters)"};
            const killed = this.triggers.filter((t) => t.status === "live").length;
            for (const t of this.triggers) if (t.status === "live") t.status = "killed";
            const changed = this.on;
            this.on = false;
            return {ok: true, on: false, changed, killed};
        }
        if (typeof args.p_user !== "string" || !this.testers.has(args.p_user)) return {ok: false, code: "not_a_tester", message: "you are not on the tester list"};
        if (args.p_confirm !== "env_force") return {ok: false, code: "confirm_required", message: "type env_force"};
        const changed = !this.on;
        this.on = true;
        return {ok: true, on: true, changed};
    }
}

const triggerBody = (over: Record<string, unknown> = {}) => ({action: "trigger", kind: "wildfire", zone: "grassland", confirm: "wildfire grassland", ...over});

// ------------------------------------------------------------------------------------------------ auth

test("a visitor is refused before any database call (GET and every POST)", async () => {
    const db = new FakeDb();
    const get = await handleEnvForceGet(db.deps(), NONE);
    assert.equal(get.status, 401);
    for (const body of [triggerBody(), {action: "end", id: 1}, {action: "switch", on: true, confirm: "env_force"}, {action: "switch", on: false}]) {
        const r = await handleEnvForcePost(db.deps(), NONE, body);
        assert.equal(r.status, 401, JSON.stringify(body));
    }
    assert.equal(db.calls.length, 0, "no database call for a visitor");
    assert.equal(db.directWrites.length, 0, "not even the kill fallback");
    assert.equal(db.on, true);
});

test("the shared admin password can never trigger, end or switch on (403, no database call), but can kill", async () => {
    const db = new FakeDb();
    for (const body of [triggerBody(), {action: "end", id: 1}, {action: "switch", on: true, confirm: "env_force"}]) {
        const r = await handleEnvForcePost(db.deps(), SHARED, body);
        assert.equal(r.status, 403, JSON.stringify(body));
        assert.equal(r.body.code, "named_operator_required");
    }
    assert.equal(db.calls.length, 0, "every refusal came before the database");
    assert.equal(db.triggers.length, 0);

    db.triggers.push({id: 9, kind: "drought", zone: "desert", variant: "severe", actor: "x", createdAt: "2026-12-18T09:00:00Z", status: "live", day: 1020});
    const kill = await handleEnvForcePost(db.deps(), SHARED, {action: "switch", on: false});
    assert.equal(kill.status, 200);
    assert.equal(kill.body.killed, 1);
    assert.deepEqual(db.calls, [{fn: "ark_env_force_switch_v1", args: {p_on: false, p_user: null, p_actor: "shared-password-operator", p_confirm: null}}]);
    assert.equal(db.directWrites.length, 0, "the function exists, so no direct write");
    assert.equal(db.on, false);
    assert.equal(db.triggers[0].status, "killed");
});

test("a named operator is passed to the database as p_user and p_actor: that is the log of who did it", async () => {
    const db = new FakeDb();
    const t = await handleEnvForcePost(db.deps(), NAMED, triggerBody({kind: "drought", zone: "river_lake", confirm: "drought river_lake", variant: "extreme"}));
    assert.equal(t.status, 200);
    assert.equal(t.body.ok, true);
    assert.equal(t.body.id, 1);
    assert.equal("at" in t.body, false, "a start day is not passed on to the page");
    const e = await handleEnvForcePost(db.deps(), NAMED, {action: "end", id: 1});
    assert.equal(e.status, 200);
    const s = await handleEnvForcePost(db.deps(), NAMED, {action: "switch", on: true, confirm: "env_force"});
    assert.equal(s.status, 200);
    const k = await handleEnvForcePost(db.deps(), NAMED, {action: "switch", on: false});
    assert.equal(k.status, 200);
    assert.deepEqual(db.calls, [
        {
            fn: "ark_env_force_v1",
            args: {p_kind: "drought", p_zone: "river_lake", p_user: NAMED.userId, p_actor: NAMED.email, p_confirm: "drought river_lake", p_variant: "extreme", p_voyage: "first"},
        },
        {fn: "ark_env_force_end_v1", args: {p_id: 1, p_user: NAMED.userId, p_actor: NAMED.email}},
        {fn: "ark_env_force_switch_v1", args: {p_on: true, p_user: NAMED.userId, p_actor: NAMED.email, p_confirm: "env_force"}},
        {fn: "ark_env_force_switch_v1", args: {p_on: false, p_user: NAMED.userId, p_actor: NAMED.email, p_confirm: null}},
    ]);
    assert.equal(db.directWrites.length, 0);
});

test("a named operator with no user id (or no email) is treated like the shared password: no trigger", async () => {
    const db = new FakeDb();
    for (const actor of [{...NAMED, userId: null}, {...NAMED, email: null}]) {
        const r = await handleEnvForcePost(db.deps(), actor, triggerBody());
        assert.equal(r.status, 403);
    }
    assert.equal(db.calls.length, 0);
});

// ------------------------------------------------------------------------------------------------ validation before the database

test("a wrong confirm is 400 confirm_required with no database call", async () => {
    const db = new FakeDb();
    for (const confirm of [undefined, null, "", "wildfire", "wildfire woodland", "Wildfire grassland", " wildfire grassland", "wildfire grassland ", "drought grassland", 7]) {
        const r = await handleEnvForcePost(db.deps(), NAMED, triggerBody({confirm}));
        assert.equal(r.status, 400, String(confirm));
        assert.equal(r.body.code, "confirm_required");
    }
    for (const confirm of [undefined, "", "env_force ", "ENV_FORCE", "switch", true]) {
        const r = await handleEnvForcePost(db.deps(), NAMED, {action: "switch", on: true, confirm});
        assert.equal(r.status, 400, String(confirm));
        assert.equal(r.body.code, "confirm_required");
    }
    assert.equal(db.calls.length, 0, "every refusal came before the database");
});

test("a bad kind, zone or variant is 400 with no database call", async () => {
    const db = new FakeDb();
    const cases: Array<[Record<string, unknown>, string]> = [
        [triggerBody({kind: "flood", confirm: "flood grassland"}), "unknown_kind"],
        [triggerBody({kind: undefined}), "unknown_kind"],
        [triggerBody({kind: "__proto__", confirm: "__proto__ grassland"}), "unknown_kind"],
        [triggerBody({zone: "seashore", confirm: "wildfire seashore"}), "unknown_zone"], // seashore is a drought zone only
        [triggerBody({kind: "mast", zone: "grassland", confirm: "mast grassland"}), "unknown_zone"],
        [triggerBody({kind: "emergence", zone: "seashore", confirm: "emergence seashore"}), "unknown_zone"],
        [triggerBody({zone: "the moon", confirm: "wildfire the moon"}), "unknown_zone"],
        [triggerBody({zone: undefined}), "unknown_zone"],
        [triggerBody({kind: "drought", zone: "desert", confirm: "drought desert", variant: "apocalyptic"}), "bad_variant"],
        [triggerBody({kind: "drought", zone: "desert", confirm: "drought desert", variant: 3}), "bad_variant"],
        [triggerBody({variant: "severe"}), "bad_variant"], // a wildfire has no severity
        [triggerBody({kind: "mast", zone: "desert", confirm: "mast desert", variant: "moderate"}), "bad_variant"],
        [{action: "end", id: 0}, "bad_request"],
        [{action: "end", id: -3}, "bad_request"],
        [{action: "end", id: 1.5}, "bad_request"],
        [{action: "end", id: "1; drop table"}, "bad_request"],
        [{action: "end"}, "bad_request"],
        [{action: "switch", on: "yes"}, "bad_request"],
        [{action: "switch"}, "bad_request"],
        [{action: "reboot"}, "unknown_action"],
        [{}, "unknown_action"],
    ];
    for (const [body, code] of cases) {
        const r = await handleEnvForcePost(db.deps(), NAMED, body);
        assert.equal(r.status, 400, JSON.stringify(body));
        assert.equal(r.body.code, code, JSON.stringify(body));
    }
    for (const body of [null, "trigger", [], 7]) {
        const r = await handleEnvForcePost(db.deps(), NAMED, body);
        assert.equal(r.status, 400);
        assert.equal(r.body.code, "bad_request");
    }
    assert.equal(db.calls.length, 0, "every refusal came before the database");
});

test("every kind and every one of its zones can be triggered; drought defaults to severe and only drought carries a variant", async () => {
    for (const kind of ENV_FORCE_KINDS) {
        for (const zone of ENV_FORCE_ZONES[kind]) {
            const db = new FakeDb();
            const r = await handleEnvForcePost(db.deps(), NAMED, {action: "trigger", kind, zone, confirm: envForceConfirmText(kind, zone)});
            assert.equal(r.status, 200, `${kind} ${zone}`);
            assert.equal(db.calls.length, 1, "exactly one database call");
            assert.equal(db.calls[0].args.p_variant, kind === "drought" ? "severe" : null, `${kind} ${zone}`);
        }
    }
    for (const variant of ["moderate", "severe", "extreme"]) {
        const db = new FakeDb();
        const r = await handleEnvForcePost(db.deps(), NAMED, triggerBody({kind: "drought", zone: "woodland", confirm: "drought woodland", variant}));
        assert.equal(r.status, 200);
        assert.equal(db.calls[0].args.p_variant, variant);
    }
    assert.equal(ENV_FORCE_ZONES.drought.length, 8);
    assert.equal(ENV_FORCE_ZONES.wildfire.length, 6);
    assert.equal(ENV_FORCE_ZONES.mast.length, 4);
    assert.equal(ENV_FORCE_ZONES.emergence.length, 6);
});

// ------------------------------------------------------------------------------------------------ the database's answers

test("cap refusals (kind_live, daily_cap) come back 409 with their code and message", async () => {
    const db = new FakeDb();
    const first = await handleEnvForcePost(db.deps(), NAMED, triggerBody());
    assert.equal(first.status, 200);
    const second = await handleEnvForcePost(db.deps(), NAMED, triggerBody({zone: "woodland", confirm: "wildfire woodland"}));
    assert.equal(second.status, 409);
    assert.equal(second.body.ok, false);
    assert.equal(second.body.code, "kind_live");
    assert.match(String(second.body.message), /already live/);
    assert.match(String(second.body.error), /already live/);

    db.usedToday = 3;
    const capped = await handleEnvForcePost(db.deps(), NAMED, triggerBody({kind: "mast", zone: "desert", confirm: "mast desert"}));
    assert.equal(capped.status, 409);
    assert.equal(capped.body.code, "daily_cap");
});

test("not_a_tester is 403; other refusals are 400 and keep their code", async () => {
    const db = new FakeDb();
    db.testers.clear();
    const stranger = await handleEnvForcePost(db.deps(), NAMED, triggerBody());
    assert.equal(stranger.status, 403);
    assert.equal(stranger.body.code, "not_a_tester");
    const endStranger = await handleEnvForcePost(db.deps(), NAMED, {action: "end", id: 1});
    assert.equal(endStranger.status, 403);
    const onStranger = await handleEnvForcePost(db.deps(), NAMED, {action: "switch", on: true, confirm: "env_force"});
    assert.equal(onStranger.status, 403);

    const db2 = new FakeDb();
    db2.on = false;
    const off = await handleEnvForcePost(db2.deps(), NAMED, triggerBody());
    assert.equal(off.status, 400);
    assert.equal(off.body.code, "switch_off");
    const gone = await handleEnvForcePost(db2.deps(), NAMED, {action: "end", id: 77});
    assert.equal(gone.status, 400);
    assert.equal(gone.body.code, "not_found");

    const db3 = new FakeDb();
    await handleEnvForcePost(db3.deps(), NAMED, triggerBody());
    const byItself = await handleEnvForcePost(db3.deps(), NAMED, {action: "end", id: 1});
    assert.equal(byItself.status, 400);
    assert.equal(byItself.body.code, "ends_by_itself");
});

test("ending a drought is one call and passes the answer through", async () => {
    const db = new FakeDb();
    await handleEnvForcePost(db.deps(), NAMED, triggerBody({kind: "drought", zone: "desert", confirm: "drought desert"}));
    db.calls.length = 0;
    const r = await handleEnvForcePost(db.deps(), NAMED, {action: "end", id: "1"});
    assert.equal(r.status, 200);
    assert.equal(r.body.ok, true);
    assert.equal(r.body.id, 1);
    assert.deepEqual(db.calls, [{fn: "ark_env_force_end_v1", args: {p_id: 1, p_user: NAMED.userId, p_actor: NAMED.email}}]);
    assert.equal(db.triggers[0].status, "ended");
});

test("a database that is down answers 502, never a success", async () => {
    const down: EnvForceDeps = {rpc: async () => ({ok: false, status: 500, data: null, message: "boom"}), killFallback: async () => ({ok: false, status: 500})};
    assert.equal((await handleEnvForceGet(down, NAMED)).status, 502);
    assert.equal((await handleEnvForcePost(down, NAMED, triggerBody())).status, 502);
    assert.equal((await handleEnvForcePost(down, NAMED, {action: "end", id: 1})).status, 502);
    const killDown = await handleEnvForcePost(down, SHARED, {action: "switch", on: false});
    assert.equal(killDown.status, 502);
    assert.equal(killDown.body.code, "database_unavailable");
    // the function is missing AND the direct off fails: still not a success
    const missingAndStuck: EnvForceDeps = {rpc: async () => ({ok: false, status: 404, data: null, message: "nope"}), killFallback: async () => ({ok: false, status: 500})};
    const stuck = await handleEnvForcePost(missingAndStuck, SHARED, {action: "switch", on: false});
    assert.equal(stuck.status, 502);
    assert.equal(stuck.body.code, "kill_failed");
});

// ------------------------------------------------------------------------------------------------ the kill

test("the kill falls back to a direct PATCH only when the function is missing, and only to false", async () => {
    const db = new FakeDb();
    db.installed = false;
    const kill = await handleEnvForcePost(db.deps(), SHARED, {action: "switch", on: false});
    assert.equal(kill.status, 200);
    assert.equal(kill.body.via, "direct");
    assert.deepEqual(db.directWrites, [{key: "env_force", value: false}]);
    assert.deepEqual(db.calls.map((c) => c.fn), ["ark_env_force_switch_v1"], "one function call, then the fallback");

    // with the function there, a kill never writes directly
    const ok = new FakeDb();
    const normal = await handleEnvForcePost(ok.deps(), NAMED, {action: "switch", on: false});
    assert.equal(normal.status, 200);
    assert.equal(ok.directWrites.length, 0);

    // ON has no fallback: a missing function says "apply the migration" and writes nothing
    const missing = new FakeDb();
    missing.installed = false;
    const on = await handleEnvForcePost(missing.deps(), NAMED, {action: "switch", on: true, confirm: "env_force"});
    assert.equal(on.status, 404);
    assert.equal(on.body.code, "not_installed");
    assert.equal(missing.directWrites.length, 0);
    assert.equal(missing.on, true, "untouched");
    const trig = await handleEnvForcePost(missing.deps(), NAMED, triggerBody());
    assert.equal(trig.status, 404);
    assert.equal(missing.directWrites.length, 0);
});

test("a kill the database refuses for who asked is asked again as the shared label, still by the database function (triggers marked killed, no direct write)", async () => {
    for (const refusal of ["actor_required", "not_a_tester"]) {
        const db = new FakeDb();
        db.triggers.push({id: 7, kind: "drought", zone: "desert", variant: "severe", actor: "someone@example.test", createdAt: "2026-12-18T10:00:00Z", status: "live", day: db.day});
        db.switchOffRefusalOnce = refusal;
        const kill = await handleEnvForcePost(db.deps(), NAMED, {action: "switch", on: false});
        assert.equal(kill.status, 200, refusal);
        assert.equal(kill.body.killed, 1, "the function marked the trigger killed");
        assert.equal(kill.body.via, undefined, "not the direct fallback");
        assert.equal(db.directWrites.length, 0, "no bare PATCH, which would leave the trigger revivable");
        assert.equal(db.on, false);
        assert.equal(db.triggers[0].status, "killed");
        assert.deepEqual(db.calls.map((c) => c.fn), ["ark_env_force_switch_v1", "ark_env_force_switch_v1"]);
        assert.equal(db.calls[0].args.p_actor, NAMED.email, "first as who asked");
        assert.equal(db.calls[1].args.p_actor, "shared-password-operator");
        assert.equal(db.calls[1].args.p_user, null);
        assert.equal(db.calls[1].args.p_on, false);
        // and switching on again later does not bring it back
        const back = await handleEnvForcePost(db.deps(), NAMED, {action: "switch", on: true, confirm: "env_force"});
        assert.equal(back.status, 200);
        assert.equal(db.live("drought"), undefined, "a killed trigger is never revived by switching on");
    }
});

test("a kill the database keeps refusing is REFUSED with a clear error: never a silent half-kill by direct PATCH", async () => {
    for (const refusal of ["actor_required", "not_a_tester"]) {
        for (const actor of [SHARED, NAMED]) {
            const db = new FakeDb();
            db.triggers.push({id: 8, kind: "mast", zone: "woodland", variant: null, actor: "someone@example.test", createdAt: "2026-12-18T10:00:00Z", status: "live", day: db.day});
            db.switchOffRefusal = refusal;
            const kill = await handleEnvForcePost(db.deps(), actor, {action: "switch", on: false});
            assert.equal(kill.status, 502, refusal);
            assert.equal(kill.body.ok, false);
            assert.equal(kill.body.code, "kill_refused");
            assert.match(String(kill.body.error), /nothing was changed/);
            assert.equal(db.directWrites.length, 0, "never a direct PATCH after a refusal");
            assert.equal(db.on, true, "untouched");
            assert.equal(db.triggers[0].status, "live", "untouched");
        }
    }
    // The shared operator is refused once: no pointless identical second call.
    const once = new FakeDb();
    once.switchOffRefusal = "actor_required";
    await handleEnvForcePost(once.deps(), SHARED, {action: "switch", on: false});
    assert.equal(once.calls.length, 1);
});

test("a kill always names who asked with 3+ characters: a blank or tiny email is sent as the shared label, so the function never refuses it", async () => {
    for (const email of ["ab", "  ", "x", ""]) {
        const db = new FakeDb();
        db.triggers.push({id: 9, kind: "wildfire", zone: "grassland", variant: null, actor: "someone@example.test", createdAt: "2026-12-18T10:00:00Z", status: "live", day: db.day});
        const odd = {...NAMED, email};
        const kill = await handleEnvForcePost(db.deps(), odd, {action: "switch", on: false});
        assert.equal(kill.status, 200, JSON.stringify(email));
        assert.equal(db.calls.length, 1, "one call, no retry needed");
        assert.equal(db.calls[0].args.p_actor, "shared-password-operator");
        assert.equal(db.calls[0].args.p_user, null);
        assert.equal(db.directWrites.length, 0);
        assert.equal(db.triggers[0].status, "killed");
    }
    // a usable named email is sent as it is
    const named = new FakeDb();
    await handleEnvForcePost(named.deps(), NAMED, {action: "switch", on: false});
    assert.equal(named.calls[0].args.p_actor, NAMED.email);
    assert.equal(named.calls[0].args.p_user, NAMED.userId);
    // any other refusal is passed through untouched (and nothing is written)
    const db = new FakeDb();
    db.switchOffRefusal = "something_else";
    const other = await handleEnvForcePost(db.deps(), SHARED, {action: "switch", on: false});
    assert.equal(other.status, 400);
    assert.equal(other.body.code, "something_else");
    assert.equal(db.directWrites.length, 0);
    assert.equal(db.calls.length, 1);
});

// ------------------------------------------------------------------------------------------------ GET

test("GET returns the state for the caller, with the actor's kind and no user id or email", async () => {
    const db = new FakeDb();
    const named = await handleEnvForceGet(db.deps(), NAMED);
    assert.equal(named.status, 200);
    assert.equal(named.body.ok, true);
    assert.equal(named.body.tester, true);
    assert.equal(named.body.actorKind, "named_email");
    assert.deepEqual(db.calls, [{fn: "ark_env_force_state_v1", args: {p_user: NAMED.userId, p_voyage: "first"}}]);

    const shared = await handleEnvForceGet(db.deps(), SHARED);
    assert.equal(shared.body.tester, false);
    assert.equal(shared.body.actorKind, "shared_password");
    assert.deepEqual(db.calls.at(-1), {fn: "ark_env_force_state_v1", args: {p_user: null, p_voyage: "first"}});

    for (const result of [named, shared]) {
        const text = JSON.stringify(result.body);
        assert.ok(!text.includes(NAMED.userId as string), "the user id is never echoed");
        assert.ok(!text.includes(NAMED.email as string), "the email is never echoed");
    }
});

test("GET with the migration missing says to apply 20270211100000 (404 not_installed)", async () => {
    const db = new FakeDb();
    db.installed = false;
    const r = await handleEnvForceGet(db.deps(), NAMED);
    assert.equal(r.status, 404);
    assert.equal(r.body.code, "not_installed");
    assert.match(String(r.body.error), /20270211100000/);
    assert.equal(r.body.error, ENV_FORCE_NOT_INSTALLED_MESSAGE);
});

test("no look-ahead: a start day or a planned end in the state is dropped; statuses are only live, ended, killed or over", async () => {
    const db = new FakeDb();
    await handleEnvForcePost(db.deps(), NAMED, triggerBody({kind: "drought", zone: "desert", confirm: "drought desert"}));
    const r = await handleEnvForceGet(db.deps(), NAMED);
    const text = JSON.stringify(r.body);
    assert.ok(!/plannedEnd|"at"|fromDay|endDay|startDay/.test(text), "no start or end day reaches the page");
    const triggers = r.body.triggers as Array<Record<string, unknown>>;
    assert.equal(triggers.length, 1);
    assert.deepEqual(Object.keys(triggers[0]).sort(), ["actor", "createdAt", "id", "kind", "status", "variant", "zone"]);

    const cleaned = cleanEnvForceState({
        on: true,
        day: 100,
        triggers: [{id: 1, kind: "mast", zone: "desert", status: "scheduled", actor: "a", createdAt: "2026-12-18T00:00:00Z", at: 500}],
        log: [
            {at: "2026-12-18T00:00:00Z", action: "on", actor: "a", outcome: "ok"},
            {at: 99, action: "off", actor: "a", outcome: "ok"},
            {at: 500, action: "trigger", kind: "mast", zone: "desert", actor: "a", outcome: "ok"}, // an Ark day that has not come
        ],
    });
    assert.equal(cleaned.triggers[0].status, "over", "an unknown status is shown as over, never as something coming");
    assert.deepEqual(cleaned.log.map((l) => l.at), ["2026-12-18T00:00:00Z", "99", null]);
    // a half-answer still gives a page it can draw
    const empty = cleanEnvForceState(null);
    assert.equal(empty.on, false);
    assert.equal(empty.caps.left, 3);
    assert.deepEqual(empty.triggers, []);
    assert.deepEqual(empty.kinds, []);
});

test("the words for each kind say what happens and never promise a countdown", () => {
    assert.deepEqual(Object.keys(ENV_FORCE_KIND_INFO).sort(), [...ENV_FORCE_KINDS].sort());
    assert.match(ENV_FORCE_KIND_INFO.wildfire.blurb, /next tick \(about 10 minutes\)/);
    assert.match(ENV_FORCE_KIND_INFO.drought.blurb, /4-9 real days/);
    assert.equal(envForceConfirmText("wildfire", "grassland"), "wildfire grassland");
});

// ------------------------------------------------------------------------------------------------ wiring and the database layer

test("the route, the page and the panel are wired to the operator check, and nothing of the Ark imports any of it", () => {
    const route = read("app/api/admin/ark-events/force/route.ts");
    assert.match(route, /resolveAdminActor\(request\.cookies\)/);
    assert.match(route, /export const dynamic = "force-dynamic"/);
    assert.match(route, /export async function GET/);
    assert.match(route, /export async function POST/);
    for (const verb of ["GET", "POST"]) {
        const body = route.slice(route.indexOf(`export async function ${verb}`));
        assert.ok(body.indexOf("resolveAdminActor") < body.indexOf("handleEnvForce"), `${verb}: actor first`);
    }
    assert.match(read("app/admin/ark-events/page.tsx"), /withAdminGate/);
    assert.match(read("app/admin/ark-events/admin-ark-events-client.tsx"), /EnvForcePanel/);

    // only the admin side imports the new modules: the Ark scene, its practice mode and the live server never do
    const allowed = new Set([
        "app/api/admin/ark-events/force/route.ts",
        "app/admin/ark-events/env-force-panel.tsx",
        "lib/ark-env-force-admin.ts",
        "lib/ark-env-force-admin-db.ts",
        "lib/ark-env-force-admin.test.ts",
    ]);
    const importers: string[] = [];
    for (const file of walk(root)) {
        if (/ark-env-force-admin/.test(readFileSync(file, "utf8"))) importers.push(relative(root, file).split(sep).join("/"));
    }
    for (const file of importers) assert.ok(allowed.has(file), `${file} must not import ark-env-force-admin`);
    for (const dir of ["ark-scene", "ark-practice"]) {
        for (const file of walk(join(root, dir))) assert.ok(!/ark-env-force/.test(readFileSync(file, "utf8")), `${file} must not mention ark-env-force`);
    }
    for (const file of walk(join(root, "..", "ark-control"))) assert.ok(!/ark-env-force/.test(readFileSync(file, "utf8")), `${file} must not mention ark-env-force`);
});

function walk(dir: string): string[] {
    const out: string[] = [];
    for (const entry of readdirSync(dir, {withFileTypes: true})) {
        if (entry.name === "node_modules") continue;
        const path = join(dir, entry.name);
        if (entry.isDirectory()) out.push(...walk(path));
        else if (/\.(ts|tsx|mts|js|mjs)$/.test(entry.name)) out.push(path);
    }
    return out;
}

test("the database layer: service-role RPC with the body as given; the direct off touches only env_force and only sets it false", async () => {
    const seen: Array<{url: string; init: RequestInit}> = [];
    const fetchImpl = async (url: string, init?: RequestInit) => {
        seen.push({url, init: init ?? {}});
        if (url.includes("/rpc/missing_fn")) return new Response(JSON.stringify({code: "PGRST202", message: "Could not find the function public.missing_fn"}), {status: 404});
        return new Response(url.includes("/rpc/") ? JSON.stringify({ok: true}) : null, {status: url.includes("/rpc/") ? 200 : 204});
    };
    const deps = makeEnvForceDeps({fetchImpl, url: "https://db.example.test", key: "service-key"});

    const ok = await deps.rpc("ark_env_force_v1", {p_kind: "mast", p_zone: "desert", p_user: NAMED.userId, p_actor: NAMED.email, p_confirm: "mast desert", p_variant: null, p_voyage: "first"});
    assert.equal(ok.ok, true);
    assert.equal(seen[0].url, "https://db.example.test/rest/v1/rpc/ark_env_force_v1");
    assert.equal(seen[0].init.method, "POST");
    assert.deepEqual(JSON.parse(String(seen[0].init.body)), {p_kind: "mast", p_zone: "desert", p_user: NAMED.userId, p_actor: NAMED.email, p_confirm: "mast desert", p_variant: null, p_voyage: "first"});
    assert.equal((seen[0].init.headers as Record<string, string>).apikey, "service-key");

    const missing = await deps.rpc("missing_fn", {});
    assert.equal(missing.ok, false);
    assert.equal(missing.status, 404);
    const viaHandler = await handleEnvForceGet({...deps, rpc: async () => missing}, NAMED);
    assert.equal(viaHandler.status, 404);
    assert.equal(viaHandler.body.code, "not_installed");

    seen.length = 0;
    const direct = await deps.killFallback();
    assert.equal(direct.ok, true);
    assert.equal(seen.length, 1);
    assert.equal(seen[0].url, "https://db.example.test/rest/v1/voyage_config?key=eq.env_force");
    assert.equal(seen[0].init.method, "PATCH");
    assert.deepEqual(JSON.parse(String(seen[0].init.body)), {value: false});

    const unconfigured = makeEnvForceDeps({fetchImpl, url: null, key: null});
    assert.equal((await unconfigured.rpc("x", {})).ok, false);
    seen.length = 0;
    assert.equal((await unconfigured.killFallback()).ok, false);
    assert.equal(seen.length, 0, "no request without a configured database");
});

test("the modules never write anti_staging or turn anything on directly, and the rules module makes no request", () => {
    const db = read("lib/ark-env-force-admin-db.ts");
    const lib = read("lib/ark-env-force-admin.ts");
    const route = read("app/api/admin/ark-events/force/route.ts");
    const strip = (text: string) => text.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    for (const text of [db, lib, route]) assert.ok(!/anti_staging/.test(strip(text)), "no anti_staging in code");
    assert.equal((strip(db).match(/voyage_config/g) ?? []).length, 1, "the one PATCH url");
    assert.ok(/value: false/.test(db) && !/value: true/.test(db));
    assert.ok(!/fetch\(/.test(lib), "the rules module makes no request");
});
