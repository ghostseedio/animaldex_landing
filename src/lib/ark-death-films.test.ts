import assert from "node:assert/strict";
import test from "node:test";
import {fit, liftOf, momentsOf, pathOf, SEEN_LEAST, seenShare, shotsOf} from "../../scripts/ark-death-films/plan.mjs";
import {planArkEventReplay} from "@/ark-scene/replay/event-replay";
import {arkReplayText} from "@/ark-scene/replay/text";
import {survivalReplayRows} from "@/lib/survival-replay";
import {battleMomentEvents, deathEventKind, inOrder, lastEventOf, newestEach} from "../../scripts/ark-death-films/queue.mjs";
import {castVoyage, filmPlay} from "../../scripts/ark-death-films/record.mjs";

const at = "2026-12-23T06:00:00Z", hen = {id: "hen", name: "Hen"}, fox = {id: "fox", name: "Red Fox"};
const body = (x: number, act: string) => ({x, y: 0, z: 0, yaw: 0, length: 0.4, height: 0.3, act, shown: true});

test("an event is filmed by its own cause and its own two; one with no act has no film", () => {
    const rows = [{id: 1, kind: "meal", at, animal: fox, other: hen}, {id: 2, kind: "eaten", at, animal: hen}];
    assert.deepEqual([filmPlay(rows, 2)!].map((p) => [p.kind, p.victim, p.by])[0], ["eaten", "hen", "fox"]);
    assert.equal(filmPlay([{id: 3, kind: "death_old", at, animal: hen}], 3)!.kind, "old");
    assert.equal(filmPlay([{id: 3, kind: "death_old", at, animal: hen, unknown: true}], 3)!.kind, "unknown", "never given a cause");
    const lost = filmPlay([{id: 4, kind: "eaten", at, animal: hen, other: fox, payload: {fight: {winner: "fox"}}}], 4)!;
    assert.deepEqual([lost.kind, lost.victim, lost.by], ["fight", "hen", "fox"]);
    const swat = filmPlay([{id: 6, kind: "swatted", at, animal: {id: "gnat"}, other: hen}], 6)!;
    assert.deepEqual([swat.kind, swat.victim, swat.by], ["swatted", "gnat", "hen"], "who did it is in it");
    assert.equal(filmPlay([{id: 5, kind: "mated", at, animal: hen, other: fox}], 5), null);
    assert.equal(filmPlay(rows, 9), null);
});

test("the read for a film holds its cast only, and nobody's name", () => {
    const voyage = {snapshot: {animals: [{id: "hen", brought_by: {label: "Someone", named: true}}, {id: "cow"}]}};
    const cut = castVoyage(voyage, {victim: "hen", by: "fox"});
    assert.deepEqual(cut.snapshot.animals.map((a: {id: string}) => a.id), ["hen"]);
    assert.ok(!JSON.stringify(cut).includes("Someone"));
});

test("a hunt's film runs 6 to 10 seconds, in order, and ends on the catch", () => {
    const scout = Array.from({length: 700}, (_, i) => ({t: i / 30, cast: {hen: body(0, i < 315 ? "run" : "lie"), fox: body(Math.max(8 - i / 40, 0.3), "run")}}));
    const play = {kind: "eaten", victim: "hen", by: "fox"};
    const shots = shotsOf(play, momentsOf(play, scout)) as Array<{name: string; from: number; to: number; slow?: number}>;
    assert.deepEqual(shots.map((s) => s.name), ["both", "approach", "snatch", "catch", "end"]);
    const seconds = shots.reduce((sum, s) => sum + (s.to - s.from) / (s.slow ?? 1), 0);
    assert.ok(seconds >= 6 && seconds <= 10, String(seconds));
    assert.ok(shots.every((s, i) => i === 0 || s.from >= shots[i - 1].to - 1e-6));
});

test("the camera comes as near as the animal is small", () => {
    const near = fit([{...body(0, "x"), length: 0.02, height: 0.01}], 1.3, 0, 0.8).height;
    assert.ok(near < 0.08, String(near));
    const path = pathOf({who: ["hen"], fill: 0.8}, Array.from({length: 30}, () => ({cast: {hen: body(5, "stand")}})), 0, 1.3);
    assert.ok(Math.abs(path[10].target.x - 5) < 0.05);
});

test("the queue: asked for first, then the newest, each once; a quarrel counts only as a fight, a meal only for the eater", () => {
    const e = (id: number, minute: number) => ({id, at: `2026-12-23T06:${minute}:00Z`});
    assert.deepEqual(inOrder([e(1, 10)], [e(2, 20), e(3, 30), e(1, 10)]).map((x: {id: number}) => x.id), [1, 3, 2]);
    assert.deepEqual(lastEventOf({kind: "scuffle", animal_id: "a", other_animal_id: "b"}), []);
    assert.deepEqual(lastEventOf({kind: "scuffle", fight: {}, animal_id: "a", other_animal_id: "b"}), ["a", "b"]);
    assert.deepEqual(lastEventOf({kind: "meal", encounter: {}, animal_id: "a", other_animal_id: "b"}), ["a"]);
    assert.deepEqual(newestEach([{id: 1, w: "a"}, {id: 7, w: "a"}, {id: 3, w: "b"}], (x: {w: string}) => [x.w]).map((x: {id: number}) => x.id), [7, 3]);
    assert.equal(deathEventKind("died_old", null), "death_old");
    assert.equal(deathEventKind("died_unknown", null), "death_old", "the engine's row of both, told apart by its `unknown`");
    assert.equal(deathEventKind("died_wounds", null), "death_old", "and one by its wounds");
    assert.equal(deathEventKind("recovering", "eaten"), "eaten");
});

test("a film with nobody in the picture is not one", () => {
    assert.ok(seenShare([{cast: [["run", true, 0, 0.1, 0.4]]}, {cast: [["lie", true, 0, 0, 0.4]]}]) >= SEEN_LEAST);
    assert.ok(seenShare([{cast: [["run", true, 0, 0.1, 0.4]]}, {cast: [["glide", true, 0, 3.2, 0.4]]}]) < SEEN_LEAST);
    assert.equal(seenShare([]), 0);
});

test("a death of unknown cause is never told as old age on the moment's page", () => {
    const hen = {id: "a", name: "Hen", model_slug: "chicken", zone: "farm"};
    const words = (unknown: boolean, language: string) => {
        const rows = survivalReplayRows([{id: 3, kind: "death_old", at: "2026-12-23T06:00:00Z", animal: hen, ...(unknown ? {unknown: true} : {})}], "3");
        return JSON.stringify(arkReplayText(planArkEventReplay("3", rows as never, null, {now: Date.parse("2026-12-23T07:00:00Z")}), null, language));
    };
    const old = /old age|usia tua|karena tua/i;
    for (const language of ["en", "id"]) {
        assert.doesNotMatch(words(true, language), old, language);
        assert.notEqual(words(true, language), words(false, language), language);
    }
    assert.match(words(false, "en"), old);
    assert.match(words(true, "en"), /not known|unknown/i);
    const wounds = survivalReplayRows([{id: 3, kind: "death_old", at: "2026-12-23T06:00:00Z", animal: hen, unknown: true, wounds: true}], "3");
    assert.equal(arkReplayText(planArkEventReplay("3", wounds as never, null, {now: Date.parse("2026-12-23T07:00:00Z")}), null, "en").headline, "The Hen died of its wounds");
});

test("a dark film is lifted, a light one left as it is", () => {
    assert.equal(liftOf(120), 1);
    assert.ok(liftOf(40) > 1.2 && liftOf(40) < 1.6);
    assert.equal(liftOf(2), 2);
});

test("ordered battles are filmed first, and a Discover battle's event once", () => {
    const at = (h: number) => `2026-12-24T0${h}:00:00Z`;
    assert.deepEqual(inOrder([{id: 1, at: at(5)}], [{id: 2, at: at(9)}], [{id: 3, at: at(1)}, {id: 2, at: at(9)}]).map((e) => e.id), [2, 3, 1]);
    assert.deepEqual(battleMomentEvents([{id: "a", happened_at: at(2), facts: {event_id: 7}}, {id: "b", happened_at: at(2), facts: {event_id: 7}}, {id: "c", facts: {}}]),
        [{id: 7, at: at(2), momentIds: ["a", "b"]}]);
});
