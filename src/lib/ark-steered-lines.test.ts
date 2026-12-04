/**
 * The live log's named lines for other players' steered acts (coordinator 70, 2026-12-04, after decision 547: "named
 * live-log lines for steered acts ... with the same naming rule and 'a player' fallback"): `live/steered-lines.ts`.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {ARK_LIVE_ENGLISH} from "@/lib/ark-live-words";
import {steeredItems, steeredLineText, type SteeredRecord} from "@/ark-scene/live/steered-lines";
import {steererName} from "@/ark-scene/control/scene-watch";

const text = {live: ARK_LIVE_ENGLISH, replay: {a: "a {animal}", an: "an {animal}"}} as unknown as Parameters<typeof steeredLineText>[1];
const focus = {animalId: "fox-1", speciesId: "sp-fox", zone: "grassland" as const};

test("steered lines: the steerer's name where named, else 'A player's'; each act its own words", () => {
    const named = steererName({label: "@sam", named: true});
    const hidden = steererName({label: "Voyager 12", named: false});
    const line = (by: string | null, act: SteeredRecord["act"], other: string | null = "European Rabbit") => steeredLineText({by, animal: "Red Fox", other, act}, text);
    assert.equal(line(named, {kind: "hunt", ate: true}), "@sam's Red Fox caught a European Rabbit");
    assert.equal(line(hidden, {kind: "hunt", ate: true}), "A player's Red Fox caught a European Rabbit", "not named: a player");
    assert.equal(line(named, {kind: "hunt", ate: false}, "Arctic Hare"), "@sam's Red Fox killed an Arctic Hare", "a sated kill: killed, not caught");
    assert.equal(line(named, {kind: "hunt", ate: true}, null), "@sam's Red Fox caught its prey");
    assert.equal(line(named, {kind: "challenge", won: true}, "Red Fox"), "@sam's Red Fox won a challenge against a Red Fox");
    assert.equal(line(named, {kind: "challenge", won: false}, "Red Fox"), "@sam's Red Fox lost a challenge to a Red Fox");
    assert.equal(line(named, {kind: "bond"}, "Red Fox"), "@sam's Red Fox courted a Red Fox and they paired");
    assert.equal(line(hidden, {kind: "court"}, null), "A player's Red Fox is courting");
    assert.equal(line(named, {kind: "play"}, null), "@sam's Red Fox is playing");
});

test("steered lines: log items (its line, its focus, one per act), in every language", () => {
    const r: SteeredRecord = {id: "act-1", by: "@sam", animal: "Red Fox", other: "European Rabbit", act: {kind: "hunt", ate: true}, focus};
    const [item, ...rest] = steeredItems([r], text, true);
    assert.equal(rest.length, 0);
    assert.equal(item.line, "@sam's Red Fox caught a European Rabbit");
    assert.equal(item.kind, "doing");
    assert.equal(item.source, "now");
    assert.equal(item.id, "steered:act-1");
    assert.deepEqual(item.focus, focus, "its tap goes to the steered animal");
    // Another language: its own words (`ark.live.steered`), English key by key where it lacks one (12-04).
    const de = {...text, live: {...text.live, steered: {whoNamed: "{animal} von {name}", whoPlayer: "{animal} eines Spielers", caught: "{who} hat {aOther} gefangen"}}};
    assert.equal(steeredItems([r], de as typeof text, false)[0].line, "Red Fox von @sam hat a European Rabbit gefangen");
    assert.equal(steeredItems([{...r, by: null, act: {kind: "play"}}], de as typeof text, false)[0].line, "Red Fox eines Spielers is playing");
    assert.equal(steeredItems([{...r, by: null}], text, true)[0].line, "A player's Red Fox caught a European Rabbit");
});
