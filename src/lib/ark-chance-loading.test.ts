// The drawer behind "Alive in the Ark" (the owner, 2026-12-26): the chance of reaching old age is asked for by itself, shows its title and a bar until it is there, and a failed read is asked again.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import ArkChanceLoading from "@/components/ark/ark-chance-loading";
import {ArkSurvivalSection} from "@/components/ark/ark-survival-card";
import {ARK_AROUND_FRESH_MS, arkAroundAskedFor, arkAroundCard, arkAroundWaits, loadArkAround} from "@/components/ark/use-ark-around";

(globalThis as {React?: typeof React}).React = React;

const CARD = "0b1c2d3e-0000-4000-8000-000000000042";
const section = (waits: boolean) => renderToStaticMarkup(createElement(ArkSurvivalSection, {captureId: CARD, locale: "en", waits}));
const ANSWER = {ok: true, survival: {now: 0.99, text: {title: "t", now: "n", button: "Do a Trial", ask: "Let's do a Trial."}, old_age: {now: 0.82, habit: 0.91, reach_names: []}}};

test("until the answer is in: its title and a bar; for a kept animal nothing, as it has no chance to say", () => {
    const html = renderToStaticMarkup(createElement(ArkChanceLoading));
    assert.match(html, /Chance of reaching old age/);
    assert.match(html, /aria-busy="true"/);
    assert.match(section(true), /data-testid="ark-survival-loading"/);
    assert.equal(section(false), "");
    assert.match(readFileSync("src/components/ark/ark-life-sheet.tsx", "utf8"), /chance=\{place\?\.place === "wild"\}/);
});

test("a failure keeps waiting and is asked again after 3, 6 and 12 seconds; then the chance is there", async () => {
    assert.deepEqual([1, 2, 3, 4, 0].map(arkAroundAskedFor), [3_000, 6_000, 12_000, ARK_AROUND_FRESH_MS, ARK_AROUND_FRESH_MS]);
    assert.deepEqual([undefined, {read: null, failed: 1}, {read: null, failed: 3}, {read: null, failed: 4}, {read: null, failed: 0}].map(arkAroundWaits), [true, true, true, false, false]);
    const real = globalThis.fetch;
    const realNow = Date.now;
    let calls = 0;
    let status = 502;
    let now = realNow();
    globalThis.fetch = (async () => {
        calls += 1;
        return new Response(JSON.stringify(status === 200 ? ANSWER : {ok: false}), {status});
    }) as typeof fetch;
    Date.now = () => now;
    try {
        const ask = () => loadArkAround(arkAroundCard(CARD), "en");
        await ask();
        await ask();
        assert.equal(calls, 1, "not at once");
        assert.match(section(true), /ark-survival-loading/, "still on its way");
        now += 3_100;
        status = 200;
        await ask();
        assert.equal(calls, 2);
        assert.match(section(true), /Around 82%/i);
        // A later failure does not take away what is known.
        now += ARK_AROUND_FRESH_MS + 1;
        status = 502;
        await ask();
        assert.equal(calls, 3);
        assert.match(section(true), /Around 82%/i);
    } finally {
        globalThis.fetch = real;
        Date.now = realNow;
    }
});

test("our route tells a failure (asked again) from a refusal (nothing to say)", () => {
    const route = readFileSync("src/app/api/ark/around-me/route.ts", "utf8");
    assert.match(route, /upstream\.status >= 500 \|\| upstream\.status === 429 \? 502 : 200/);
    assert.match(route, /catch \{\n\s+return NextResponse\.json\(\{ok: false\}, \{status: 502/);
});
