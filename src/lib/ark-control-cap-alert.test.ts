import assert from "node:assert/strict";
import {mkdtempSync, readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import test from "node:test";
import {ALERT_SHARE, CapAlert, capAlertConfig, capAlertMessage, type CapAlertConfig, type Send} from "../../ark-control/cap-alert";

/** Owner 12-04 (GROWTH item 6): one warning a month once live watching passes $20 of the $25 cap. */

const config: CapAlertConfig = {supabaseUrl: "https://example.supabase.co", key: "anon", token: "secret-token", userId: "00000000-0000-4000-8000-000000000001"};

function recorder(results: boolean[]) {
    const sent: Array<{title: string; body: string; dryRun: boolean}> = [];
    const send: Send = async (_config, message, dryRun) => {
        sent.push({...message, dryRun});
        const ok = results.length ? results.shift()! : true;
        return {ok, status: ok ? 200 : 500, detail: ok ? "{}" : "boom"};
    };
    return {sent, send};
}

test("settings: all four or off; a wrong one says so", () => {
    assert.deepEqual(capAlertConfig({}), {config: null, problem: null});
    assert.match(capAlertConfig({ARK_CONTROL_ALERT_SUPABASE_URL: "https://x.supabase.co"}).problem ?? "", /needs all/);
    assert.match(capAlertConfig({ARK_CONTROL_ALERT_SUPABASE_URL: "https://x.supabase.co", ARK_CONTROL_ALERT_KEY: "k", ARK_CONTROL_ALERT_TOKEN: "t", ARK_CONTROL_ALERT_USER: "owner"}).problem ?? "", /not an account id/);
    const ok = capAlertConfig({ARK_CONTROL_ALERT_SUPABASE_URL: "https://x.supabase.co/", ARK_CONTROL_ALERT_KEY: "k", ARK_CONTROL_ALERT_TOKEN: "t", ARK_CONTROL_ALERT_USER: config.userId});
    assert.equal(ok.config?.supabaseUrl, "https://x.supabase.co");
});

test("once a month at 80%: not below it, once past it, again next month", async () => {
    const {sent, send} = recorder([]);
    const alert = new CapAlert({config, file: null, send});
    assert.equal(ALERT_SHARE, 0.8);
    assert.equal(await alert.check({month: "2026-12", usd: 19.99, capUsd: 25}), false);
    assert.equal(await alert.check({month: "2026-12", usd: 20.01, capUsd: 25}), true);
    assert.equal(await alert.check({month: "2026-12", usd: 24, capUsd: 25}), false);
    assert.equal(await alert.check({month: "2027-01", usd: 21, capUsd: 25}), true);
    assert.equal(sent.length, 2);
    assert.equal(sent[0].dryRun, false);
    assert.match(sent[0].title, /80%/);
    assert.match(sent[0].body, /\$20\.01 of the \$25/);
});

test("a failed send is tried again; a restart remembers the month sent", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cap-alert-"));
    const file = join(dir, "meter.json.alert.json");
    const first = recorder([false, true]);
    const alert = new CapAlert({config, file, send: first.send});
    assert.equal(await alert.check({month: "2026-12", usd: 22, capUsd: 25}), false);
    assert.equal(await alert.check({month: "2026-12", usd: 22, capUsd: 25}), true);
    assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), {month: "2026-12", tries: 2, sent: true});
    const again = recorder([]);
    const restarted = new CapAlert({config, file, send: again.send});
    assert.equal(await restarted.check({month: "2026-12", usd: 24.5, capUsd: 25}), false);
    assert.equal(again.sent.length, 0);
});

test("off without settings; the words never carry the token", async () => {
    const {sent, send} = recorder([]);
    assert.equal(await new CapAlert({config: null, file: null, send}).check({month: "2026-12", usd: 30, capUsd: 25}), false);
    assert.equal(sent.length, 0);
    assert.ok(!JSON.stringify(capAlertMessage({month: "2026-12", usd: 21, capUsd: 25})).includes("secret-token"));
});
