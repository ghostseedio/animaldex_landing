/**
 * CLIP-VOICES (owner 2026-12-20): every Ark clip carries the animals' spoken lines, whole natural sentences ("Water.
 * Rising. Go!" is banned), ElevenLabs eleven_v4 first and Google Chirp 3 HD when it cannot, mixed over the place's sound.
 */
import assert from "node:assert/strict";
import {mkdirSync, readFileSync, writeFileSync} from "node:fs";
import path from "node:path";
import {test} from "node:test";
import {fileURLToPath} from "node:url";
import {checkLines, fallbackLines, modelledWords, wordBudget, elevenSpentToday} from "../../scripts/ark-moment-clips/voice.mjs";
import {clearOfSpeech} from "../../scripts/ark-moment-clips/sound.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");
type Line = {speaker: string; text: string; tone?: string | null};

test("broken, telegraph lines are refused; whole natural sentences pass", () => {
    const budget = {roles: ["helped", "helper"], most: 22, least: 8};
    const broken = checkLines([{speaker: "helped", text: "Water. Rising. Go!"}, {speaker: "helper", text: "Run now, little one, before it is too late."}], budget);
    assert.ok(broken.some((p: string) => /fragment/.test(p)), broken.join("; "));
    const good = checkLines([{speaker: "helped", text: "Did you see that coot sneaking up on me?"}, {speaker: "helper", text: "I did, so I took off fast to warn you."}], budget);
    assert.deepEqual(good, []);
});

test("no players, usernames, apps or gore in an animal's mouth; a speaker must be in the scene", () => {
    const budget = {roles: ["subject"], most: 20, least: 4};
    assert.ok(checkLines([{speaker: "subject", text: "My player gave me a lovely new home here."}], budget).length);
    assert.ok(checkLines([{speaker: "subject", text: "There was blood all over the long grass."}], budget).length);
    assert.ok(checkLines([{speaker: "narrator", text: "This rabbit has two new babies today."}], budget).some((p: string) => /unknown speaker/.test(p)));
    assert.ok(checkLines([{speaker: "subject", text: "I just had two sweet babies... right here."}], budget).some((p: string) => /ellipses/.test(p)));
});

test("the word budget fits the clip, and a line set too long or too short is sent back", () => {
    const eight = wordBudget(8, 2);
    const ten = wordBudget(10, 2);
    assert.ok(eight.most >= 16 && eight.most <= 22, JSON.stringify(eight));
    assert.ok(ten.most > eight.most);
    const long = Array.from({length: 3}, (): Line => ({speaker: "subject", text: "I walk slowly through the tall green grass every single morning here."}));
    assert.ok(checkLines(long, {roles: ["subject"], ...eight}).some((p: string) => /at most/.test(p)));
});

test("the fallback lines (when the model fails) are themselves whole sentences that pass the check", () => {
    for (const scene of [
        {kind: "friends_together", seconds: 10, speakers: [{role: "helped", name: "Marbled Locust"}, {role: "helper", name: "Crested Caracara"}, {role: "hunter", name: "Chalk-browed Mockingbird"}]},
        {kind: "extinction", seconds: 8, speakers: [{role: "last", name: "Orange Sulphur"}]},
        {kind: "young", seconds: 8, speakers: [{role: "subject", name: "European Rabbit"}]},
        {kind: "first_aboard", seconds: 8, speakers: [{role: "subject", name: "Crested Caracara"}]},
        {kind: "snap", seconds: 6, speakers: [{role: "subject", name: "Red Fox"}]}
    ]) {
        const lines = fallbackLines(scene);
        const problems = checkLines(lines, {roles: scene.speakers.map((s) => s.role), most: 40, least: 4});
        assert.deepEqual(problems, [], `${scene.kind}: ${problems.join("; ")}`);
    }
});

test("modelled word timings run in order across the line and end inside it", () => {
    const words = modelledWords("I saw you take off, and we are safe now.", 2.5);
    assert.equal(words.length, 10);
    for (let i = 1; i < words.length; i++) assert.ok(words[i].t0 >= words[i - 1].t1 - 1e-9);
    assert.ok(words[words.length - 1].t1 <= 2.5 + 1e-9);
});

test("a call that would land on a line moves to a gap that holds it, else it is softened", () => {
    const bank = {calls: [[0, 1.2]]};
    const moved = clearOfSpeech([{bank, call: 0, at: 0.8, gain: 0, max: 3}], [[0.45, 3.2], [3.6, 5.9]], 8);
    assert.ok(moved[0].at >= 5.9, JSON.stringify(moved[0]));
    const soft = clearOfSpeech([{bank, call: 0, at: 0.8, gain: 0, max: 3}], [[0.45, 4], [4.3, 7.8]], 8);
    assert.equal(soft[0].gain, -6);
    const clear = clearOfSpeech([{bank, call: 0, at: 6.5, gain: -3, max: 3}], [[0.45, 4]], 8);
    assert.equal(clear[0].at, 6.5);
});

test("the daily ElevenLabs allowance counts only today's ElevenLabs characters", () => {
    const file = path.join(root, ".ark-golden", "clip-voices-test-ledger.jsonl");
    mkdirSync(path.dirname(file), {recursive: true});
    const today = new Date().toISOString().slice(0, 10);
    writeFileSync(file, [
        {at: `${today}T01:00:00Z`, provider: "elevenlabs", characters: 120},
        {at: `${today}T02:00:00Z`, provider: "google", characters: 300},
        {at: "2026-01-01T02:00:00Z", provider: "elevenlabs", characters: 999}
    ].map((r) => JSON.stringify(r)).join("\n") + "\n{torn");
    assert.equal(elevenSpentToday(file, today), 120);
});

test("record.mjs voices every moment clip, gates shaky films, and publishes the word timings beside the clip", () => {
    const record = read("scripts/ark-moment-clips/record.mjs");
    assert.match(record, /voiceClip\(/);
    assert.match(record, /speech, log\}\)/);
    assert.match(record, /shake\?\.shaky/);
    assert.match(record, /\.words\.json/);
    assert.match(record, /\.vtt/);
    const voice = read("scripts/ark-moment-clips/voice.mjs");
    assert.match(voice, /eleven_v4/);
    assert.match(voice, /CLIP_VOICES_EL_DAY \?\? "400"/);
    assert.match(voice, /texttospeech\.googleapis\.com/);
});

test("the caption uploads never fail a clip (revoice.mjs, like record.mjs), and backfill-captions.mjs puts the missed ones up", () => {
    const revoice = read("scripts/ark-moment-clips/revoice.mjs");
    assert.match(revoice, /await put\(readFileSync\(speech\.wordsFile\), `\$\{stem\}\.words\.json`, "application\/json"\)\.catch\(/);
    assert.match(revoice, /await put\(readFileSync\(speech\.vttFile\), `\$\{stem\}\.vtt`, "text\/vtt"\)\.catch\(/);
    const backfill = read("scripts/ark-moment-clips/backfill-captions.mjs");
    assert.match(backfill, /"x-upsert": "false"/);
    assert.match(backfill, /application\/json/);
    assert.match(backfill, /text\/vtt/);
});
