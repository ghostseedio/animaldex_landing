import assert from "node:assert/strict";
import test from "node:test";
import {arkLiveDeclineText, arkLiveEtaMinutes, arkLiveLineAt, arkLiveNames, arkLiveSaid, decodeArkLiveGathering, decodeArkLiveStart} from "@/lib/ark-gathering-live";
import {allArrived, gatherInput, newGatherRun, readGatherClaims, ringRadius, slotPoint} from "@/ark-control/gathering-live";

const ID = "f0000000-0000-4000-8000-000000000001";
const A = "a0000000-0000-4000-8000-000000000001";
const B = "a0000000-0000-4000-8000-000000000002";

const timeline = {
    id: ID, status: "talking", circle_from: 10_000, circle_to: 20_000, now: 12_000,
    members: [{animal_id: A, species: "Red Fox", host: true}, {animal_id: B, species: "Barn Owl"}],
    declined: [{species: "Field Mouse", reason: "hunter_in_circle", other_species: "Barn Owl"}, {species: "Tawny Owl", reason: "asleep", wakes_at: 12_000 + 3 * 3_600_000}],
    lines: [
        {n: 1, animal_id: A, text: "Hello there.", at_ms: 600, ms: 1000, words: [{text: "Hello", start: 0, end: 0.4}, {text: "there.", start: 0.5, end: 0.9}]},
        {n: 2, animal_id: B, text: "Hoo.", at_ms: 2300, ms: 700, audio_url: "https://x.test/a.mp3"}
    ]
};

test("a timeline decodes, species only, its clock against the reader's", () => {
    const g = decodeArkLiveGathering(timeline, 11_000)!;
    assert.equal(g.status, "talking");
    assert.equal(g.skew, 1_000);
    assert.equal(g.members[0].host, true);
    assert.equal(g.lines.length, 2);
    assert.equal(g.lines[1].audioUrl, "https://x.test/a.mp3");
    assert.equal(arkLiveNames(g, "and"), "Red Fox and Barn Owl");
});

test("every viewer works out the same line and word from the clock, never ahead", () => {
    const g = decodeArkLiveGathering(timeline, 12_000)!; // skew 0
    assert.equal(arkLiveLineAt(g, 10_000 + 500), null);
    assert.deepEqual(arkLiveLineAt(g, 10_000 + 600 + 600), {index: 0, word: 1, into: 600});
    assert.equal(arkLiveLineAt(g, 10_000 + 2_000), null);
    assert.equal(arkLiveLineAt(g, 10_000 + 2_400)?.index, 1);
    assert.equal(arkLiveSaid(g, 10_000 + 1_000), 1);
    assert.equal(arkLiveSaid(g, 10_000 + 3_000), 2);
});

test("declines in the reader's words, with the waking time", () => {
    const g = decodeArkLiveGathering(timeline, 12_000)!;
    const words = {decline_hunter_in_circle: "The {species} won't come: a {other} is in the circle.", decline_asleep: "The {species} is asleep (wakes in {wake}).", wakeMin: "about {n} min", wakeHours: "about {n} h"};
    assert.equal(arkLiveDeclineText(g.declined[0], words, 12_000), "The Field Mouse won't come: a Barn Owl is in the circle.");
    assert.equal(arkLiveDeclineText(g.declined[1], words, 12_000), "The Tawny Owl is asleep (wakes in about 3 h).");
});

test("the start's answer is a gathering on its way, with its time", () => {
    const g = decodeArkLiveStart({ok: true, live: true, gathering: {id: ID, you: {animal_id: A, species_name: "Red Fox"}, companions: [{animal_id: B, species_name: "Barn Owl"}], declined: [], all_there_at: 200_000, credit_cost: 1}})!;
    assert.equal(g.members.length, 2);
    assert.equal(g.members[0].host, true);
    assert.equal(arkLiveEtaMinutes(g, 100_000), 2);
    assert.equal(arkLiveEtaMinutes(g, 195_000), null);
});

test("the live room's ring and runs: walk, face, wait, talk, home", () => {
    const claims = readGatherClaims([{gathering_id: ID, island: "wild", meet: {x: 0, z: 0}, all_there_at: 0, members: [{animal_id: A, angle: 0, is_you: true}, {animal_id: B, angle: Math.PI}]}]);
    assert.equal(claims.length, 1);
    assert.ok(ringRadius([0.5, 1.2], 2) >= 1.2);
    const slot = slotPoint({x: 0, z: 0}, Math.PI / 2, 2);
    assert.ok(Math.abs(slot.x - 2) < 1e-9);
    let run = newGatherRun(ID, A, {x: 10, z: 0}, {x: 2, z: 0}, {x: 0, z: 0}, 1.5);
    let pose = {x: 10, z: 0, yaw: 0};
    const word = {circleTo: null as number | null, off: false};
    for (let i = 0; i < 400 && run.phase === "walk"; i++) {
        const r = gatherInput(run, pose, false, 0, word);
        run = r.run;
        pose = {x: pose.x + r.input.dirX * r.input.amount * 0.2, z: pose.z + r.input.dirZ * r.input.amount * 0.2, yaw: Math.atan2(r.input.dirX, r.input.dirZ)};
    }
    assert.notEqual(run.phase, "walk");
    assert.ok(allArrived([run]));
    for (let i = 0; i < 40 && run.phase === "face"; i++) run = gatherInput(run, {...pose, yaw: -Math.PI / 2}, false, 0, word).run;
    assert.equal(run.phase, "wait");
    run = gatherInput(run, pose, false, 1_000, {circleTo: 5_000, off: false}).run;
    assert.equal(run.phase, "talk");
    run = gatherInput(run, pose, false, 6_000, {circleTo: 5_000, off: false}).run;
    assert.equal(run.phase, "back");
});

test("called off before the talk: home at once", () => {
    let run = newGatherRun(ID, A, {x: 10, z: 0}, {x: 2, z: 0}, {x: 0, z: 0}, 1.5);
    run = gatherInput(run, {x: 10, z: 0, yaw: 0}, false, 0, {circleTo: null, off: true}).run;
    assert.equal(run.phase, "back");
});
