import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {LEVEL_UP_EVENT} from "@/components/card-level/use-card-level-seen";
import {APP_TOAST_EVENT} from "@/lib/app-toast";
import {decodeAdviceDone, noteAdviceDone} from "@/lib/ask-animaldex/advice-done";
import {getCardXp, seedCardXp} from "@/lib/card-level-client";
import {atLeastLevel} from "@/lib/talk-growth";

const CARD = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";

/** A page with events and storage, enough for the note and the moment. */
function page() {
    const target = new EventTarget();
    const kept = new Map<string, string>();
    const seen: {toast: unknown[]; up: Array<{from: number; to: number}>} = {toast: [], up: []};
    target.addEventListener(APP_TOAST_EVENT, (event) => seen.toast.push((event as CustomEvent).detail));
    target.addEventListener(LEVEL_UP_EVENT, (event) => seen.up.push((event as CustomEvent).detail));
    Object.assign(target, {localStorage: {getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value)}});
    (globalThis as {window?: unknown}).window = target;
    return seen;
}

test("advice_done is read only when it paid", () => {
    assert.deepEqual(decodeAdviceDone({xp: 10, level: 40, level_before: 39, ask: "a", kind: "hunger"}), {xp: 10, level: 40, levelBefore: 39});
    for (const nothing of [undefined, null, {}, {xp: 0, level: 3}, {xp: "10"}]) assert.equal(decodeAdviceDone(nothing), null);
});

test("it says so, moves the card's XP at once and raises the moment once when the level rose", () => {
    const seen = page();
    seedCardXp(CARD, 100);
    const words = {lead: "+10 XP", text: "Your advice fits its lesson"};
    noteAdviceDone(CARD, {xp: 10, level: 40, levelBefore: 39}, words);
    assert.deepEqual(seen.toast, [words]);
    assert.equal(getCardXp(CARD), 110);
    assert.deepEqual(seen.up.map((up) => [up.from, up.to]), [[39, 40]]);
    noteAdviceDone(CARD, {xp: 10, level: 40, levelBefore: 40}, words);
    assert.equal(seen.up.length, 1);
    delete (globalThis as {window?: unknown}).window;
});

test("the chat's level line never falls, and none appears where none was", () => {
    assert.equal(atLeastLevel({level: 39, earned: null}, 40).level, 40);
    assert.equal(atLeastLevel({level: 41, earned: null}, 40).level, 41);
    assert.equal(atLeastLevel({level: null, earned: null}, 40).level, null);
    assert.equal(atLeastLevel({level: 39, earned: null}, null).level, 39);
});

test("the chat reads it from the streamed closing frame and from a whole answer", () => {
    const hook = readFileSync("src/components/ask-animaldex/use-ask-thread.ts", "utf8");
    assert.match(hook, /const settleWhole = [\s\S]{0,400}takeAdvice\(whole\.advice_done\);/);
    assert.match(hook, /if \(event\.done\) \{\s+didFinish = true;\s+takeAdvice\(event\.advice_done\);/);
    assert.match(readFileSync("src/components/ask-animaldex/ask-conversation.tsx", "utf8"), /onAdviceDone: \(advice\) => \{[\s\S]{0,200}noteAdviceDone\(/);
});
