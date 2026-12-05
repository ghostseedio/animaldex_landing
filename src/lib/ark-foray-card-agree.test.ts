import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {arkForayMeal, FORAY_MEAL_BACK_MS} from "@/ark-scene/live/controller";
import {ARK_SEEN_ENGLISH, arkSeenStateNow, arkSeenStateText} from "@/ark-scene/seen/hooks";
import type {ArkEvent} from "@/lib/ark-life";

/**
 * Owner via coordinator 70 (12-05): a live-log line said "a … is hunting" (the hunting read's foray, on the shared
 * clock), its bars card "Looking for a mate" (the engine's released state, the snapshot's slow read). The card now says
 * the state on the scene's clock, and a "now" hunting line tapped once its foray is over replays the meal it came to.
 */

const say = (state: {kind: "mate_seeking" | "searching" | "stalking" | "wounded"} | null, hunting: boolean | null) => {
    const now = arkSeenStateNow(state, hunting);
    return now ? arkSeenStateText(now, null) : null;
};

test("on its foray the card says it is searching for prey, never looking for a mate", () => {
    assert.equal(say({kind: "mate_seeking"}, true), ARK_SEEN_ENGLISH.searching);
    assert.equal(say({kind: "searching"}, true), ARK_SEEN_ENGLISH.searching);
    // (No released state: no mark, as before.)
    assert.equal(say(null, true), null);
});

test("off its foray on the clock a released 'searching' is not said; the rest as released", () => {
    assert.equal(say({kind: "searching"}, false), null);
    assert.equal(say({kind: "mate_seeking"}, false), ARK_SEEN_ENGLISH.mate_seeking);
    assert.equal(say({kind: "stalking"}, true), ARK_SEEN_ENGLISH.stalkingNoTarget);
    assert.equal(say({kind: "wounded"}, true), ARK_SEEN_ENGLISH.wounded);
    // (The scene cannot tell: the state as released.)
    assert.equal(say({kind: "searching"}, null), ARK_SEEN_ENGLISH.searching);
    assert.equal(say({kind: "mate_seeking"}, null), ARK_SEEN_ENGLISH.mate_seeking);
});

test("an ended foray's meal: the hunter's newest meal with prey inside the window", () => {
    const now = Date.parse("2026-12-05T12:00:00Z");
    const row = (id: string, minutesAgo: number, hunter: string, prey: boolean, kind = "meal"): ArkEvent => ({id, kind, at: new Date(now - minutesAgo * 60_000).toISOString(), ark_day: null, animal: {id: hunter, name: "Hunter"}, other: prey ? {id: `p${id}`, name: "Prey"} : null, species: null, phrase: null}) as unknown as ArkEvent;
    const rows = [row("1", 30, "h", true), row("2", 6, "h", true), row("3", 2, "h", true), row("4", 1, "x", true), row("5", 0.5, "h", false), row("6", 0.2, "h", true, "mated")];
    assert.equal(arkForayMeal(rows, "h", now - FORAY_MEAL_BACK_MS)?.id, "3");
    assert.equal(arkForayMeal(rows, "h", now - 60_000), null);
    assert.equal(arkForayMeal(rows, "nobody", 0), null);
});

test("wired: the card's mark is asked on the foray's clock; an ended foray's line is not watched live", () => {
    const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
    const scene = read("src/ark-scene/index.ts");
    assert.match(scene, /cast\?\.label\?\.\(entry\.animal\.id, \{hunting: forayKnown \? selectedStatus\.activity === "hunting" : null\}\)/);
    assert.match(scene, /huntingNow: \(id: string\) => \{/);
    const controller = read("src/ark-scene/live/controller.ts");
    assert.match(controller, /scene\.huntingNow\?\.\(animalId\) === false/);
    assert.match(controller, /if \(!forayOver && \(\(line as Partial<ArkLiveLine>\)\.source === "now"/);
    assert.match(read("src/ark-scene/seen/index.ts"), /arkSeenStateNow\(released, now\?\.hunting \?\? null\)/);
});
