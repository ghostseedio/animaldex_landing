/**
 * ORDERS (lane orders-chat, 2026-12-18): the act catalog the chat server reads (src/ark-control/order-acts.json) is what
 * behaviours.ts says now, and the copies in the web chat and in AnimalDex are byte for byte the same.
 */
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import test from "node:test";
import {buildOrderActs} from "@/lib/ark-order-acts-build";

const FILE = "src/ark-control/order-acts.json";
const sha = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");

test("pin: order-acts.json is the pinned one, and the web chat's and AnimalDex's copies are the same bytes", () => {
    const pin = JSON.parse(readFileSync("src/ark-control/ORDER-ACTS-PIN.json", "utf8")) as {sha256: Record<string, string>};
    const bytes = readFileSync(FILE);
    assert.equal(sha(bytes), pin.sha256["order-acts.json"], "order-acts.json changed: re-pin it here and in AnimalDex (supabase/functions/_shared/ark-orders/order-acts.pin.test.ts)");
    assert.equal(sha(readFileSync("src/lib/ask-animaldex/ark-orders/order-acts.json")), pin.sha256["order-acts.json"], "the web chat's copy differs: run scripts/sync-orders-from-app.sh");
});

test("the file is what the generator writes now: a change in behaviours.ts or its data fails until it is regenerated", () => {
    const written = JSON.stringify(buildOrderActs()) + "\n";
    assert.equal(readFileSync(FILE, "utf8") === written, true, "regenerate: npx tsx scripts/ark-order-acts.mts, then copy it to AnimalDex and re-pin both");
});

test("a few kinds: a lion hunts, courts and challenges and plays only young; an otter keeps its stone tool; a hedgehog curls", () => {
    const species = (JSON.parse(readFileSync(FILE, "utf8")) as {species: Record<string, string>}).species;
    assert.equal(species["african-lion"], "call_bout:s,groom_self:s,stretch_yawn:s,play:p!,hunt:h,court:c,challenge:x");
    assert.equal(species["sea-otter"], "shell_tool:s,groom_self:s,stretch_yawn:s,play:p");
    assert.equal(species["european-hedgehog"], "groom_self:s,stretch_yawn:s,defence.curl:d");
    assert.ok(Object.keys(species).length > 2000);
});

