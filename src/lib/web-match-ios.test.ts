import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {createArkAboardStore} from "@/lib/ark-aboard";
import {arkInCare, arkPlaceLine, arkPlaceTile, decodeArkCapturePlace} from "@/lib/ark-capture-place";
import {ARK_LIFE_WORDS_EN} from "@/lib/ark-capture-lives";
import {cardDoneNote, cardNextStep} from "@/lib/card-level";
import {ARK_LEVELS_WORDS_EN} from "@/lib/card-level-words";
import {hasUsableIdentityGuess, resolveCaptureHeadlineDisplay} from "@/lib/capture-headline-display";
import {decodePastConversations} from "@/lib/ask-animaldex/chat-history";

// The web-match pass (2026-12-19): small behaviours taken from the iOS commits since release-3.6.

const ID = "0b6c3f1e-2d4a-4e7b-9a1c-5d6e7f8a9b0c";

test("the card's one path: learn its lesson, check what you learned, do the Trial, then talk", () => {
    const steps = (over: Record<string, unknown> = {}) => ({readLesson: true, trialsDone: 0, hasTraining: true, trainingPassed: false, powerEarned: false, ...over});
    assert.equal(cardNextStep(null), "talk");
    assert.equal(cardNextStep(steps({readLesson: false})), "lesson");
    assert.equal(cardNextStep(steps()), "check");
    assert.equal(cardNextStep(steps(), false), "trial", "an animal with no species to ask about skips the check");
    assert.equal(cardNextStep(steps({hasTraining: false})), "trial", "no quiz: skipped");
    assert.equal(cardNextStep(steps({trainingPassed: true})), "trial", "passed here or in the chat: skipped");
    assert.equal(cardNextStep(steps({trainingPassed: true, trialsDone: 1})), "talk");
    assert.equal(cardNextStep(steps({trainingPassed: true, powerEarned: true})), "talk", "the lesson is theirs: no Trial owed");
});

test("the done line under Talk: what is finished and how far the next level is", () => {
    const words = ARK_LEVELS_WORDS_EN;
    assert.equal(cardDoneNote("trial", {trialsDone: 0, powerEarned: false}, 10, words), null, "nothing before the last step");
    assert.equal(cardDoneNote("talk", {trialsDone: 0, powerEarned: false}, 10, words), null, "nothing finished yet");
    assert.match(cardDoneNote("talk", {trialsDone: 0, powerEarned: true}, 30, words) ?? "", /^Lesson learned \u00b7 \d+ XP to level \d+$/);
    assert.match(cardDoneNote("talk", {trialsDone: 2, powerEarned: false}, 30, words) ?? "", /^Trial done \u00b7 /);
    assert.equal(cardDoneNote("talk", {trialsDone: 1, powerEarned: false}, 10_000_000, words), "Trial done \u00b7 Max level");
});

test("the Discover post's Ark glyph: nothing until answered, grey once the server says not aboard, colour when aboard", async () => {
    const answers: Array<Record<string, string> | null> = [{}];
    const store = createArkAboardStore({fetchBatch: async () => answers.shift() ?? null, setTimer: () => 0});
    assert.equal(store.isNotAboard(ID), false, "unanswered: nothing drawn");
    store.request(ID);
    await store.flush();
    assert.equal(store.get(ID), null);
    assert.equal(store.isNotAboard(ID), true, "answered no: the grey glyph");
    const aboard = createArkAboardStore({fetchBatch: async () => ({[ID]: "11111111-1111-4111-8111-111111111111"}), setTimer: () => 0});
    aboard.request(ID);
    await aboard.flush();
    assert.equal(aboard.get(ID), "11111111-1111-4111-8111-111111111111");
    assert.equal(aboard.isNotAboard(ID), false);
    const failed = createArkAboardStore({fetchBatch: async () => null, setTimer: () => 0});
    failed.request(ID);
    await failed.flush();
    assert.equal(failed.isNotAboard(ID), false, "a failed read draws nothing");
});

test("a guessed name instead of Uncertain animal; the badge only without a guess; grading is untouched", () => {
    const low = {animalName: "Red Fox", confidence: 0.2};
    assert.equal(resolveCaptureHeadlineDisplay(low).animalName, "Red Fox");
    assert.equal(hasUsableIdentityGuess(low), true, "low confidence alone no longer hides the name or draws the badge");
    assert.equal(resolveCaptureHeadlineDisplay({animalName: "Unknown animal", confidence: 0.9}).animalName, "Uncertain animal");
    assert.equal(hasUsableIdentityGuess({animalName: "Unknown animal", confidence: 0.9}), false);
    assert.equal(hasUsableIdentityGuess({animalName: "", confidence: 0.9}), false);
    assert.equal(hasUsableIdentityGuess({animalName: "Wing pattern", confidence: 0.9}), false, "a garbage descriptive label is not a name");
    assert.equal(resolveCaptureHeadlineDisplay({animalName: "Wing pattern", confidence: 0.9}).animalName, "Uncertain animal");
    const source = readFileSync("src/data/discover-timeline.ts", "utf8");
    assert.match(source, /const hasUncertaintyFallback = shouldShowUncertaintyFallback\(row\);/, "grading and trades still read the confidence");
    assert.match(source, /const isUncertain = !usableGuess;/);
});

test("earlier conversations: the person's first words, else the animal's; newest first; a row without an id or a time is dropped", () => {
    const rows = decodePastConversations([
        {conversation_id: ID, started_at: "2026-12-18T10:00:00Z", last_at: "2026-12-18T10:30:00Z", message_count: 6, first_user_line: " I cannot sleep ", first_assistant_line: "Hello"},
        {conversation_id: "11111111-1111-4111-8111-111111111111", started_at: "2026-12-19T10:00:00Z", last_at: "2026-12-19T10:05:00Z", message_count: 1, first_user_line: null, first_assistant_line: "Hello there"},
        {conversation_id: "bad", started_at: "2026-12-19T10:00:00Z", last_at: "2026-12-19T10:05:00Z"},
        {conversation_id: ID.replace("0b", "0c"), started_at: "nope", last_at: "nope"},
        null
    ]);
    assert.deepEqual(rows.map((row) => row.line), ["Hello there", "I cannot sleep"]);
    assert.equal(rows[1].messageCount, 6);
    assert.deepEqual(decodePastConversations("x"), []);
});

test("the zoo's care: the Ark line says why, and no upkeep warning while it lasts", () => {
    const base = {capture_id: ID, place: "zoo", area: "zoo", upkeep_credits: 8, upkeep_period_days: 30, upkeep_free_days: 7, upkeep_due_at: new Date(Date.now() + 86_400_000).toISOString(), upkeep_renews: false};
    const plain = decodeArkCapturePlace(base)!;
    assert.equal(arkInCare(plain), false);
    assert.notEqual(arkPlaceLine(plain, ARK_LIFE_WORDS_EN, "en", "dated"), ARK_LIFE_WORDS_EN.placeLineCare);
    assert.equal(arkPlaceTile(plain, "alive", ARK_LIFE_WORDS_EN, "en")?.warns, true, "an upkeep due tomorrow warns");
    const care = decodeArkCapturePlace({...base, care_reason: "extinct_wild", care_until: new Date(Date.now() + 5 * 86_400_000).toISOString()})!;
    assert.equal(arkInCare(care), true);
    assert.equal(arkPlaceLine(care, ARK_LIFE_WORDS_EN, "en", "dated"), "In the zoo's care \u00b7 its kind ran out in the wild");
    assert.equal(arkPlaceTile(care, "alive", ARK_LIFE_WORDS_EN, "en")?.warns, false, "nothing to pay while it lasts");
    assert.equal(arkInCare({...care, careUntil: new Date(Date.now() - 1000).toISOString()}), false, "the care has ended");
    assert.equal(arkInCare({...care, place: "wild"}), false);
});

test("no \"See my place on the Ark\" next chip: the web chat never offers the `ark` kind (the apps' server stopped too)", () => {
    const route = readFileSync("src/app/api/ask/stream/route.ts", "utf8");
    // (The input has no `arkAlive` any more: the app's server dropped the kind from NEXT_TYPES, and so did the web's next.ts.)
    assert.doesNotMatch(route, /arkAlive/);
});
