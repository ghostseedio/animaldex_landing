import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import {
    arkGatheringAsDialogue,
    arkGatheringFrame,
    arkGatheringNobody,
    arkGatheringPlayable,
    arkGatheringPrice,
    arkGatheringRefusal,
    arkGatheringRun,
    arkGatheringVoiced,
    arkGatheringWords,
    decodeArkGathering,
    decodeArkGatheringCandidates,
    decodeArkGatheringList,
    decodeArkGatheringOpen,
    decodeArkGatheringQuote,
    readArkGatheringStream,
    ARK_GATHERING_WORD_KEYS
} from "@/lib/ark-gathering";
import {forwardArkGathering, type ArkGatheringTurn} from "@/lib/ask-animaldex/ark-gathering-proxy";
import {askCreditOverflow} from "@/lib/ask-animaldex/overflow";

// Shapes frozen by the server lane (ark-talk-others/fixtures/gatherings), copied so CI reads them.
const file = (name: string) => fs.readFileSync(`tests/fixtures/ark-gatherings/${name}`, "utf8");
const json = (name: string) => JSON.parse(file(name));
const english = JSON.parse(fs.readFileSync("src/data/locales/en.json", "utf8")).arkGathering;
const indonesian = JSON.parse(fs.readFileSync("src/data/locales/id.json", "utf8")).arkGathering;
const words = arkGatheringWords(english, english);
const ME = "d0000000-0000-4000-8000-000000000001";

const body = (text: string, size = text.length) => new ReadableStream<Uint8Array>({
    start(controller) {
        const bytes = new TextEncoder().encode(text);
        for (let at = 0; at < bytes.length; at += size) controller.enqueue(bytes.slice(at, at + size));
        controller.close();
    }
});

test("words: every key in English and Indonesian, and nothing that is not used", () => {
    for (const [name, block] of [["en", english], ["id", indonesian]] as const) {
        assert.deepEqual(Object.keys(block).sort(), [...ARK_GATHERING_WORD_KEYS].sort(), name);
        for (const key of ARK_GATHERING_WORD_KEYS) assert.ok(String(block[key]).trim(), `${name} ${key}`);
        assert.ok(!JSON.stringify(block).includes("Power"), `${name}: the reader's word is Lesson`);
    }
    assert.equal(words.label.toLowerCase(), "imagined, based on where they really are");
});

test("open: may gather, or why not", () => {
    assert.deepEqual(decodeArkGatheringOpen(json("open.json")), {canGather: true, reason: null, animalId: ME, species: "Red Fox"});
    assert.equal(decodeArkGatheringOpen(json("open-off.json")).reason, "off");
    assert.equal(arkGatheringRefusal(decodeArkGatheringOpen(json("open-resting.json")).reason, words), words.animalResting);
    for (const reason of ["off", "restricted", "resting", "not_yours", "not_on_ark", "budget"]) {
        const found = decodeArkGatheringCandidates(json(`refusal-${reason}.json`));
        assert.equal(found.state, "refused");
        assert.ok(found.state === "refused" && arkGatheringRefusal(found.reason, words), reason);
    }
});

test("candidates: who can come, or that nobody can, in the reader's words", () => {
    const found = decodeArkGatheringCandidates(json("candidates.json"));
    assert.ok(found.state === "found");
    assert.deepEqual(found.companions.map((one) => [one.species, one.isYou, one.awakeNow]), [["European Hedgehog", false, true], ["Red Squirrel", false, false]]);
    assert.equal(found.linesMax, 8);
    const nobody = decodeArkGatheringCandidates(json("candidates-nobody.json"));
    assert.ok(nobody.state === "nobody");
    assert.equal(arkGatheringNobody(nobody, words), "Nobody’s close enough right now: the Eurasian Otter is across the water.");
    assert.equal(arkGatheringNobody({nearest: null, message: null}, words), words.nobody);
    assert.equal(arkGatheringNobody({nearest: {species: "Mole", why: "something_new"}, message: null}, words), words.nobody);
});

test("stream: turn by turn, in pieces of any size, to the finished talk", async () => {
    for (const size of [7, 4096]) {
        let run = arkGatheringRun("gather", null);
        await readArkGatheringStream(body(file("stream-start.sse"), size), (frame) => {
            run = arkGatheringFrame(run, frame);
        });
        assert.equal(run.finished, true);
        assert.equal(run.gathering.id, "e0000000-0000-4000-8000-000000000001");
        assert.deepEqual(run.gathering.participants.map((one) => one.isYou), [true, false, false]);
        assert.ok(run.gathering.lines.length >= 3);
        assert.equal(run.gathering.lines[0].text, "Evening, both. The beetles are slow by the old wall tonight, so I'm not.");
        assert.equal(run.gathering.lines[0].animalId, ME);
        assert.ok(run.gathering.lines.every((line) => line.text && !line.text.includes("[[")));
    }
});

test("stream: a cut connection is not finished, and a failed turn says so", () => {
    let run = arkGatheringRun("ask", "What now?");
    run = arkGatheringFrame(run, {turn: {index: 0, participant: ME, phase: "open"}});
    run = arkGatheringFrame(run, {participant: ME, turn_index: 0, error: "speaker_failed"});
    run = arkGatheringFrame(run, {something: "new"});
    assert.equal(run.finished, false);
    assert.deepEqual(run.gathering.lines.map((line) => [line.text, line.failed]), [["", true]]);
    assert.equal(run.gathering.question, "What now?");
});

test("an earlier gathering and the list", () => {
    const read = decodeArkGathering(json("gathering.json"))!;
    assert.equal(read.kind, "gather");
    assert.equal(read.lines[1].animalId, "d0000000-0000-4000-8000-000000000002");
    assert.equal(arkGatheringPlayable(read), false);
    assert.equal(decodeArkGathering(null), null);
    const list = decodeArkGatheringList(json("list.json"));
    assert.equal(list.length, 1);
    assert.ok(list[0].firstLine.startsWith("Evening"));
    assert.ok(list[0].participants.some((one) => one.isYou && one.animalId === ME));
});

test("voices: the price, the clips for the player, or why not", () => {
    assert.equal(arkGatheringPrice(decodeArkGatheringQuote(json("voice-quote.json")), words), "Free");
    assert.equal(arkGatheringPrice(decodeArkGatheringQuote(json("voice-quote-paid.json")), words), "1 Credit");
    assert.equal(decodeArkGatheringQuote(json("voice-quote-voiced.json")).voiced, true);
    assert.equal(decodeArkGatheringQuote({available: false}).available, false);
    const read = decodeArkGathering(json("gathering.json"))!;
    const voiced = arkGatheringVoiced(read, json("voice.json"));
    assert.ok("gathering" in voiced);
    assert.equal(arkGatheringPlayable(voiced.gathering), true);
    assert.equal(arkGatheringAsDialogue(voiced.gathering).lines[0].audioUrl, "https://example.invalid/signed/line-1.mp3");
    assert.deepEqual(arkGatheringVoiced(read, json("voice-insufficient.json")), {reason: "insufficient_credits"});
    assert.deepEqual(arkGatheringVoiced(read, null), {reason: "retry"});
});

const turn: ArkGatheringTurn = {
    action: "start", kind: "ask", animalId: null, captureId: "c0000000-0000-4000-8000-000000000001", animalIds: [],
    question: "I keep putting off a hard conversation. What would you do?", languageName: "English",
    requestId: "web-9a1f0c2d-0002", payWithCredits: false, countryCode: null
};
const answering = (value: unknown, status = 200) => new Response(JSON.stringify(value), {status, headers: {"Content-Type": "application/json"}});
const upstream = (answer: Response, seen: {body?: unknown; auth?: string | null} = {}) => ({
    url: "https://project.example", apiKey: "public", token: "reader",
    fetch: (async (_url: unknown, init?: RequestInit) => {
        seen.body = JSON.parse(String(init?.body));
        seen.auth = new Headers(init?.headers).get("authorization");
        return answer;
    }) as typeof fetch
});

test("proxy: the reader's own token, the contract's request, and the stream as it is", async () => {
    const seen: {body?: unknown; auth?: string | null} = {};
    const response = await forwardArkGathering(turn, upstream(new Response(file("stream-start.sse"), {headers: {"Content-Type": "text/event-stream"}}), seen));
    assert.deepEqual(seen.body, json("request-start-ask.json"));
    assert.equal(seen.auth, "Bearer reader");
    assert.equal(response.headers.get("x-accel-buffering"), "no");
    assert.equal(await response.text(), file("stream-start.sse"));
});

test("proxy: a voice unlock, the limit's offer, and errors", async () => {
    const seen: {body?: unknown} = {};
    await forwardArkGathering({action: "voice", gatheringId: "e0000000-0000-4000-8000-000000000001", requestId: "5f2c9b1e-0000-4000-8000-000000000009"}, upstream(answering(json("voice.json")), seen));
    assert.deepEqual(seen.body, {mode: "ark_gathering", ark_gathering: {...json("request-voice.json").ark_gathering, surface: "web"}});

    const limit = await (await forwardArkGathering(turn, upstream(answering(json("limit.json"))))).json();
    assert.equal(arkGatheringRefusal(limit.reason, words), words.limit);
    assert.equal(askCreditOverflow(limit.credit_overflow)?.available, true);

    const age = await forwardArkGathering(turn, upstream(answering({error: "age_restricted", detail: "kept back"}, 403)));
    assert.equal(age.status, 403);
    assert.deepEqual(await age.json(), {error: "age_restricted"});
    assert.equal((await forwardArkGathering(turn, upstream(new Response("boom", {status: 500})))).status, 502);
});
