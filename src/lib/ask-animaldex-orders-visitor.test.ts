// Orders (lane will-tune, 2026-12-18): a visitor in someone else's card thread is never asked the order question (about 350
// tokens a turn). The web chat's gate is asked only when the card is the viewer's own (`ownsCapture`), so a visitor's turn
// read is the plain one and is never skipped for a quick order. The app's twin: ark-orders/gate.ts ownerOrdersGate.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import test from "node:test";
import {ownerOrdersGate} from "@/lib/ask-animaldex/ark-orders/gate";

const route = readFileSync(join(process.cwd(), "src/app/api/ask/stream/route.ts"), "utf8");

test("the web chat asks the Orders gate only on the viewer's own card", () => {
    assert.ok(/const ownsCapture = Boolean\(card && viewer\.userId && card\.ownerId === viewer\.userId\);/.test(route));
    const gate = route.slice(route.indexOf("const ordersGate"), route.indexOf("ordersGate?.catch"));
    assert.ok(gate.includes("ownsCapture"), "the gate needs the card to be theirs");
    assert.ok(gate.includes("ordersAllowed(service, viewer.userId)"));
    // the read's order question and the quick-order skip both hang off that gate
    assert.ok(/const orderVocabularyPending[^;]*ordersGate &&/.test(route));
    // (AWARE-FIX: a chip's order act skips the read the same way, on the same gate.)
    assert.ok(/\(chipAct \|\| quickOrder\?\.confident && !awareSeen\) && ordersGate/.test(route));
    assert.ok(/const chipAct: string \| null = ordersGate \?/.test(route));
});

test("the shared owner gate: true only for the card's owner with Orders on", async () => {
    assert.equal(await ownerOrdersGate(Promise.resolve(true), Promise.resolve("owner"), "owner"), true);
    assert.equal(await ownerOrdersGate(Promise.resolve(true), Promise.resolve("owner"), "visitor"), false);
    assert.equal(await ownerOrdersGate(Promise.resolve(true), Promise.reject(new Error("down")), "owner"), false);
});
