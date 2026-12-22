import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {ARK_DIALOGUE_WORD_KEYS, UNKNOWN_WHO, type ArkDialogue, type ArkDialogueWho} from "@/lib/ark-dialogue";
import {
    ARK_OVERHEARD_LOG_ENGLISH,
    arkOverheardAffordance,
    arkOverheardLogWords,
    arkOverheardNames,
    arkOverheardPair,
    arkOverheardRow,
    arkOverheardRowText
} from "@/lib/ark-overheard-log";
import {emitOverheardRow, onOverheardRow} from "@/lib/ark/overheard-log-bus";
import {overheardItem, overheardText} from "@/ark-scene/live/overheard-lines";

// OVERHEARD-LOG (owner 2026-12-21): an ambient conversation over two animals is a row in the live log, in the reader's words, species
// only; a silent one says it is not voiced and can be asked for.

const WORDS = arkOverheardLogWords({
    yours: "Your {kind}",
    yoursOther: "Your other {kind}",
    and: "{a} and {b}",
    liveRow: ARK_OVERHEARD_LOG_ENGLISH.liveRow,
    notVoiced: ARK_OVERHEARD_LOG_ENGLISH.notVoiced,
    hearIt: "Hear it"
});
const MINE: ArkDialogueWho = {mine: true, owned: true, nickname: "Quackers", ownerName: null};
const OTHER: ArkDialogueWho = {mine: false, owned: true, nickname: "Sunny", ownerName: "Sam"};
const WILD: ArkDialogueWho = {mine: false, owned: false, nickname: null, ownerName: null};

function dialogue(a: {species: string; who: ArkDialogueWho}, b: {species: string; who: ArkDialogueWho}): ArkDialogue {
    return {
        id: "d1",
        voiceState: "text_only",
        gapMs: 250,
        lesson: null,
        overheard: true,
        speakers: [{speaker: "a", ...a}, {speaker: "b", ...b}],
        lines: []
    };
}

test("the owner's two ducks: 'Your Mandarin Duck and Your other Mandarin Duck', never a nickname", () => {
    const d = dialogue({species: "Mandarin Duck", who: MINE}, {species: "Mandarin Duck", who: MINE});
    assert.deepEqual(arkOverheardNames(d.speakers, WORDS), ["Your Mandarin Duck", "Your other Mandarin Duck"]);
    assert.equal(arkOverheardRowText(d, WORDS), "Overheard · Your Mandarin Duck and Your other Mandarin Duck · a recent conversation");
});

test("someone else's animals are their species only: no nickname, no owner, no person", () => {
    const d = dialogue({species: "Red Fox", who: OTHER}, {species: "European Hedgehog", who: WILD});
    const text = arkOverheardRowText(d, WORDS);
    assert.equal(text, "Overheard · Red Fox and European Hedgehog · a recent conversation");
    assert.doesNotMatch(text, /Sunny|Sam/);
    // One of each: the reader's own beside a stranger's.
    assert.equal(arkOverheardPair([{species: "Red Fox", who: MINE}, {species: "Red Fox", who: OTHER}], WORDS), "Your Red Fox and Red Fox");
    // Two strangers of one kind, the server telling nothing of them.
    assert.equal(arkOverheardPair([{species: "Mandarin Duck", who: UNKNOWN_WHO}, {species: "Mandarin Duck", who: UNKNOWN_WHO}], WORDS), "Mandarin Duck × 2");
});

test("a row is one conversation, with the first speaker's animal to fly to; nothing without one", () => {
    const d = dialogue({species: "Mandarin Duck", who: MINE}, {species: "Mandarin Duck", who: MINE});
    const row = arkOverheardRow(d, {a: "duck-1", b: "duck-2"}, WORDS, false);
    assert.deepEqual(row, {id: "d1", text: arkOverheardRowText(d, WORDS), animalId: "duck-1", species: "Mandarin Duck", voiced: false});
    assert.equal(arkOverheardRow(d, {b: "duck-2"}, WORDS, true)?.animalId, "duck-2");
    assert.equal(arkOverheardRow(d, {}, WORDS, true), null);
    assert.equal(arkOverheardRow({...d, id: ""}, {a: "duck-1"}, WORDS, true), null);
});

test("the log item: a row of the record's look, kept a while to be tapped, its sentence said as it is, others not touched", () => {
    const row = {id: "d1", text: "Overheard · Red Fox and Hedgehog · a recent conversation", animalId: "fox-1", species: "Red Fox", voiced: true};
    const item = overheardItem(row);
    assert.equal(item.id, "overheard:d1");
    assert.equal(item.kind, "overheard");
    assert.equal(item.source, "server");
    assert.equal(item.focus.animalId, "fox-1");
    assert.ok((item.stay ?? 0) >= 15_000);
    assert.equal(overheardText(item), row.text);
    assert.equal(overheardText({kind: "meal"}), null);
    assert.equal(overheardText({kind: "overheard"}), null, "no sentence, nothing said");
});

test("the scene's row reaches the log through the bus, once per listener, and a listener that throws does not stop the rest", () => {
    const seen: string[] = [];
    const off = onOverheardRow((row) => seen.push(row.id));
    const off2 = onOverheardRow(() => {
        throw new Error("a listener's trouble");
    });
    emitOverheardRow({id: "d9", text: "x", animalId: "a", species: "s", voiced: false});
    assert.deepEqual(seen, ["d9"]);
    off();
    off2();
    emitOverheardRow({id: "d10", text: "x", animalId: "a", species: "s", voiced: false});
    assert.deepEqual(seen, ["d9"]);
});

test("a silent bubble says so and offers to be heard; one being heard says nothing; a voiced one with the sound off is not 'not voiced'", () => {
    assert.equal(arkOverheardAffordance(false, false, WORDS), "Not voiced · Hear it");
    assert.equal(arkOverheardAffordance(true, false, WORDS), "Hear it");
    assert.equal(arkOverheardAffordance(true, true, WORDS), null);
    assert.equal(arkOverheardAffordance(false, true, WORDS), null);
});

test("words a server answered without are English, never empty", () => {
    const words = arkOverheardLogWords({});
    assert.equal(words.liveRow, ARK_OVERHEARD_LOG_ENGLISH.liveRow);
    assert.equal(words.hearIt, "Hear it");
    assert.equal(arkOverheardLogWords({liveRow: "  "}).liveRow, ARK_OVERHEARD_LOG_ENGLISH.liveRow);
});

test("the two new words are in all 45 languages with their slots, and the row's template keeps {pair}", () => {
    assert.ok(ARK_DIALOGUE_WORD_KEYS.includes("liveRow") && ARK_DIALOGUE_WORD_KEYS.includes("notVoiced"));
    const dir = path.join(process.cwd(), "src/data/locales");
    const files = [path.join(dir, "en.json"), path.join(dir, "id.json"), ...readdirSync(path.join(dir, "ark")).map((file) => path.join(dir, "ark", file))];
    assert.equal(files.length, 45);
    for (const file of files) {
        const words = JSON.parse(readFileSync(file, "utf8")).arkDialogue as Record<string, string>;
        assert.ok(words.liveRow?.includes("{pair}"), `${file} arkDialogue.liveRow keeps {pair}`);
        assert.ok(words.notVoiced?.trim(), `${file} arkDialogue.notVoiced`);
        assert.ok(words.liveRow.includes(words.heard), `${file}: the row begins from the locale's own "Overheard"`);
        assert.ok(words.notVoiced.endsWith(words.hearIt), `${file}: and the chip ends on the locale's own "Hear it"`);
    }
});

test("the wiring: the scene says a row when a conversation begins, a silent line carries the chip, the log hears the bus", () => {
    const scene = readFileSync("src/ark-scene/speech-scene.ts", "utf8");
    assert.match(scene, /const row = arkOverheardRow\(dialogue, ids, logWords, Boolean\(this\.acting\.voice\)\);\s*if \(row\) emitOverheardRow\(row\);/);
    assert.match(scene, /arkOverheardAffordance\(acting\.playable, false, acting\.words\)/);
    assert.match(scene, /\{unvoiced: \{label, onTap: open\}\}/);
    const controller = readFileSync("src/ark-scene/live/controller.ts", "utf8");
    assert.match(controller, /onOverheardRow\(\(row\) =>/);
    assert.match(controller, /this\.offOverheard\?\.\(\);/);
    assert.match(controller, /overheardText\(line\) \?\? this\.powers/);
    const bubbles = readFileSync("src/ark-scene/speech-bubbles.ts", "utf8");
    assert.match(bubbles, /data-on="0"\] \.ark-sb-hint\{pointer-events:none\}/);
    const index = readFileSync("src/ark-scene/index.ts", "utf8");
    assert.match(index, /openAnimal: \(id\) => \{\s*if \(!findEntry\(id\)\) return;/);
});
