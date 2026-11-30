import assert from "node:assert/strict";
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import test from "node:test";
import {CAP_USD, EgressMeter, monthOf, USD_PER_GIB} from "../../ark-control/meter";
import {readConfig} from "../../ark-control/config";

const GIB = 1024 ** 3;
const KEY = Buffer.alloc(32, 9).toString("base64");

test("meter: $25 at $0.19/GiB is about 131.6 GiB; past it the meter says so (new watchers are refused)", () => {
    assert.equal(CAP_USD, 25);
    assert.equal(USD_PER_GIB, 0.19);
    const meter = new EgressMeter({file: null, now: () => Date.UTC(2026, 10, 30)});
    assert.ok(Math.abs(meter.capBytes() / GIB - 131.578) < 0.01);
    meter.add(meter.capBytes() - 1);
    assert.equal(meter.over(), false);
    assert.ok(Math.abs(meter.usd() - 25) < 1e-6);
    meter.add(1);
    assert.equal(meter.over(), true);
    assert.deepEqual(meter.state().capUsd, 25);
    meter.add(-5);
    meter.add(Number.NaN);
    assert.equal(meter.bytes(), meter.capBytes(), "nothing but a positive count is added");
});

test("meter: the count starts again on the 1st (UTC), and survives a restart within the month", () => {
    const dir = mkdtempSync(join(tmpdir(), "ark-meter-"));
    try {
        const file = join(dir, "state", "meter.json");
        let now = Date.UTC(2026, 10, 30, 23, 59);
        const a = new EgressMeter({file, now: () => now, capUsd: 1});
        a.add(4 * GIB);
        assert.equal(a.over(), false);
        a.add(2 * GIB);
        assert.equal(a.over(), true, "6 GiB at $0.19 is over a $1 cap");
        assert.equal(a.canKeep(), true);
        assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), {month: "2026-11", bytes: 6 * GIB});
        const b = new EgressMeter({file, now: () => now, capUsd: 1});
        assert.equal(b.bytes(), 6 * GIB, "a restart keeps the month's count");
        assert.equal(b.over(), true);
        now = Date.UTC(2026, 11, 1, 0, 0, 1);
        assert.equal(b.over(), false, "December starts at 0");
        assert.equal(b.bytes(), 0);
        b.save();
        const c = new EgressMeter({file, now: () => now});
        assert.equal(c.state().month, "2026-12");
        writeFileSync(file, JSON.stringify({month: "2026-11", bytes: 9 * GIB}));
        assert.equal(new EgressMeter({file, now: () => now}).bytes(), 0, "last month's count is not this month's");
        writeFileSync(file, "{not json");
        assert.equal(new EgressMeter({file, now: () => now}).bytes(), 0);
        assert.equal(monthOf(Date.UTC(2027, 0, 5)), "2027-01");
        const lines: string[] = [];
        const stuck = new EgressMeter({file: join(file, "cannot", "be", "a", "dir"), now: () => now, log: (l) => lines.push(l)});
        stuck.add(5);
        assert.equal(stuck.canKeep(), false, "a meter that cannot keep its count says so (production refuses to start)");
        assert.equal(lines.length, 1);
    } finally {
        rmSync(dir, {recursive: true, force: true});
    }
});

const production = {
    ARK_LIVE_TICKET_KEY: KEY,
    ARK_CONTROL_DATABASE_URL: "postgres://ark_live.abcdefghijklmnop:secret@aws-0-ap-northeast-2.pooler.supabase.com:6543/postgres",
    ARK_ENGINE_LIVE_URL: "http://10.178.0.7:8790",
    ARK_ENGINE_LIVE_KEY: Buffer.alloc(32, 3).toString("base64"),
    ARK_CONTROL_STATS_TOKEN: "a-long-enough-stats-token-123"
};

const fails = (env: Record<string, string>, pattern: RegExp) => {
    const r = readConfig(env, "/srv");
    assert.equal(r.ok, false, JSON.stringify(env));
    if (!r.ok) assert.match(r.error, pattern);
    if (!r.ok) assert.ok(!r.error.includes("secret") && !r.error.includes(KEY), "no secret in the error");
};

test("config: production fails closed without the ticket key, the database (no memory fallback), engine-live or a meter file", () => {
    const r = readConfig(production, "/srv");
    assert.ok(r.ok, r.ok ? "" : r.error);
    if (r.ok) {
        assert.equal(r.config.host, "127.0.0.1", "loopback only, behind nginx");
        assert.equal(r.config.port, 8787);
        assert.deepEqual(r.config.islands, ["wild", "town"]);
        assert.deepEqual(r.config.origins, ["https://animaldex.app", "https://www.animaldex.app"]);
        assert.equal(r.config.allowNoOrigin, false);
        assert.equal(r.config.maxSockets, 300);
        assert.equal(r.config.perAddress, 0, "the per-address cap waits for nginx's real IP");
        assert.equal(r.config.database?.tls, true);
        assert.equal(r.config.meterFile, "/var/lib/ark-control/meter.json");
        assert.equal(r.config.watcherHz, 5);
        assert.equal(r.config.idleMs, 150_000);
        assert.equal(r.config.atlasDir, "/srv/ark-control/atlas");
    }
    const without = (key: keyof typeof production) => Object.fromEntries(Object.entries(production).filter(([k]) => k !== key));
    fails(without("ARK_LIVE_TICKET_KEY"), /ARK_LIVE_TICKET_KEY is required/);
    fails(without("ARK_CONTROL_DATABASE_URL"), /no memory fallback/);
    fails(without("ARK_ENGINE_LIVE_URL"), /ARK_ENGINE_LIVE_URL/);
    fails({...production, ARK_LIVE_TICKET_KEY: "c2hvcnQ="}, /at least 32 bytes/);
    fails({...production, ARK_CONTROL_DATABASE_URL: "postgres://postgres:secret@db.example:5432/postgres"}, /ark_live role/);
    fails({...production, ARK_CONTROL_DATABASE_URL: "https://ark_live:secret@db.example"}, /postgres:\/\//);
    fails({...production, ARK_CONTROL_DATABASE_TLS: "off"}, /development only/);
    fails({...production, ARK_ENGINE_LIVE_KEY: "c2hvcnQ="}, /32 bytes/);
    fails({...production, ARK_CONTROL_METER_FILE: ""}, /METER_FILE is required/);
    fails({...production, ARK_CONTROL_DEV_ENGINE: "accept"}, /development only/);
    fails({...production, ARK_CONTROL_IDLE_MS: "1000"}, /development only/);
    fails({...production, ARK_CONTROL_ORIGINS: "http://animaldex.app"}, /https/);
    fails({...production, ARK_CONTROL_ORIGINS: "https://animaldex.app/ark"}, /not an origin/);
    fails({...production, ARK_CONTROL_ISLANDS: "wild,moon"}, /unknown island/);
    fails({...production, ARK_CONTROL_STATS_TOKEN: "short"}, /24 characters/);
    fails({...production, ARK_CONTROL_MAX_SOCKETS: "lots"}, /MAX_SOCKETS/);
    fails({...production, ARK_CONTROL_WATCHER_HZ: "50"}, /WATCHER_HZ/);
    const real = readConfig({...production, ARK_CONTROL_TRUST_REAL_IP: "1", ARK_CONTROL_WATCHER_HZ: "tier"}, "/srv");
    assert.ok(real.ok && real.config.perAddress === 12 && real.config.watcherHz === undefined);
});

test("config: development may run without a database or engine-live (the memory store; nothing decided)", () => {
    const r = readConfig({ARK_CONTROL_DEV: "1", ARK_CONTROL_METER_FILE: "", ARK_CONTROL_ISLANDS: "wild", ARK_CONTROL_IDLE_MS: "500"}, "/srv");
    assert.ok(r.ok, r.ok ? "" : r.error);
    if (r.ok) {
        assert.equal(r.config.database, null);
        assert.equal(r.config.engine, null);
        assert.equal(r.config.ticketKey, null);
        assert.equal(r.config.allowNoOrigin, true);
        assert.ok(r.config.origins.includes("http://localhost:3000"));
        assert.equal(r.config.meterFile, null);
        assert.equal(r.config.idleMs, 500);
    }
});
