import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";

// VOICE-CONTROL, web (owner 2026-12-22, the FABLE-VOICE-CONTROL audit): the sleep gate the apps' chat has, and a call that says why a
// turn failed and keeps what a talked-over reply brought.
import {arkAsleepBody, arkSleepGateOn, arkTalkBlockOf, readArkTalkBlock} from "@/lib/ask-animaldex/ark-talk-block";
import {callTurnFailureOf, failedTurnSince} from "@/lib/ask-animaldex/call-turn-failure";
import type {AskMessage} from "@/lib/ask-animaldex/thread";

const ANIMAL = "d0000000-0000-4000-8000-0000000000d1";
const KIND = "b0000000-0000-4000-8000-0000000000b1";
const row = (more: Record<string, unknown> = {}) => ({
    ok: true, status: "alive", animal_id: ANIMAL, kind_species_profile_id: KIND, species_profile_id: KIND, activity: "diurnal",
    started_at_ms: Date.UTC(2026, 10, 1), words: {asleep: "Tidur", dormant: "Tidur semusim", resting: "Beristirahat"}, ...more
});
// The island's clock is UTC: 02:00 is night for a day animal, 12:00 is day.
const NIGHT = Date.UTC(2026, 11, 22, 2, 0, 0);
const NOON = Date.UTC(2026, 11, 22, 12, 0, 0);

test("the sleep gate: a day animal at night is asleep and says when it wakes; at noon it talks", () => {
    const block = arkTalkBlockOf(row(), NIGHT, null as never);
    assert.equal(block?.reason, "asleep");
    assert.equal(block?.word, "Tidur");
    assert.equal(typeof block?.wakesInMinutes, "number");
    assert.equal((block?.wakesInMinutes ?? 0) > 0 && (block?.wakesInMinutes ?? 0) % 5 === 0, true);
    assert.equal(Date.parse(block?.wakesAt ?? ""), NIGHT + (block?.wakesInMinutes ?? 0) * 60_000);
    assert.equal(arkTalkBlockOf(row(), NOON, null as never), null);
    // A night animal is the other way round.
    assert.equal(arkTalkBlockOf(row({activity: "nocturnal"}), NOON, null as never)?.reason, "asleep");
    assert.equal(arkTalkBlockOf(row({activity: "nocturnal"}), NIGHT, null as never), null);
});

test("the sleep gate: recovering is resting, a dormant season is dormant; neither has a clock", () => {
    assert.deepEqual(arkTalkBlockOf(row({status: "recovering"}), NOON), {reason: "resting", wakesAt: null, wakesInMinutes: null, word: "Beristirahat"});
    assert.deepEqual(arkTalkBlockOf(row({season: "dormant"}), NOON), {reason: "dormant", wakesAt: null, wakesInMinutes: null, word: "Tidur semusim"});
});

test("the sleep gate fails open: not theirs, not aboard, no stored activity, an unreadable answer, a failed read, the switch off", async () => {
    for (const raw of [null, {ok: false, code: "not_yours"}, {ok: false, code: "not_aboard"}, row({activity: null}), row({activity: "sometimes"}), row({animal_id: ""}), "x", []]) {
        assert.equal(arkTalkBlockOf(raw, NIGHT), null);
    }
    assert.equal(await readArkTalkBlock({rpc: () => Promise.resolve({data: null, error: {message: "down"}})}, {userId: "u", captureId: "c"}), null);
    assert.equal(await readArkTalkBlock({rpc: () => Promise.reject(new Error("down"))}, {userId: "u", captureId: "c"}), null);
    const asked: Array<Record<string, unknown>> = [];
    const block = await readArkTalkBlock({rpc: (fn, args) => { asked.push({fn, ...args}); return Promise.resolve({data: row(), error: null}); }}, {userId: "u", captureId: "c", locale: "id", nowMs: NIGHT});
    assert.deepEqual(asked, [{fn: "voyage_animal_now_v1", p_user: "u", p_capture: "c", p_locale: "id"}]);
    assert.deepEqual(arkAsleepBody(block!), {error: "animal_asleep", reason: "asleep", wakes_at: block!.wakesAt, wakes_in_minutes: block!.wakesInMinutes, word: "Tidur"});
    assert.equal(arkSleepGateOn("off"), false);
    assert.equal(arkSleepGateOn(" OFF "), false);
    assert.equal(arkSleepGateOn(undefined), true);
});

test("the route asks the gate beside the first reads, gives the message back, and answers 409 before any model", () => {
    const route = readFileSync("src/app/api/ask/stream/route.ts", "utf8");
    assert.equal(route.includes("service && viewer.userId && subject.captureId && arkSleepGateOn() &&"), true);
    const gate = route.indexOf("const sleepBlock = await sleepBlockPending.catch(() => null);");
    assert.equal(gate > 0, true);
    const block = route.slice(gate, gate + 460);
    assert.equal(block.includes("await refund();") && block.includes("return askJson(arkAsleepBody(sleepBlock), 409);"), true);
    // An emergency gets its reply first, whoever sleeps.
    assert.equal(block.indexOf("return await crisisResponse(crisis);") > 0 && block.indexOf("return await crisisResponse(crisis);") < block.indexOf("await refund();"), true);
    // After the under-13 refusal and the day's limit, before the turn's own work.
    assert.equal(gate > route.indexOf('if (ageBand === "under_13") {') && gate > route.indexOf('error: "limit_reached"'), true);
    assert.equal(gate < route.indexOf("const ownsCapture = Boolean(card"), true);
    // The page says it in the Ark's own word, and a call ends its listening on it.
    const thread = readFileSync("src/components/ask-animaldex/use-ask-thread.ts", "utf8");
    assert.equal(thread.includes('if (refusal.error === "animal_asleep") throw new AskAsleepError('), true);
    assert.equal(thread.includes('if (error instanceof AskAsleepError) return "asleep";'), true);
});

const message = (more: Partial<AskMessage>): AskMessage => ({
    id: "m", role: "assistant", text: "Something went wrong.", status: "failed", createdAt: new Date(1_000_000).toISOString(), ...more
} as AskMessage);

test("a call finds the turn that failed since it was sent: the last message of a thread, the animal's, failed", () => {
    const failed = message({});
    assert.equal(failedTurnSince({a: [message({role: "user", status: "complete"}), failed]}, 1_000_000), failed);
    // An older failure, a complete reply, or a thread that ends on their own message is not it.
    assert.equal(failedTurnSince({a: [failed]}, 1_000_000 + 5_000), null);
    assert.equal(failedTurnSince({a: [message({status: "complete"})]}, 1_000_000), null);
    assert.equal(failedTurnSince({a: [failed, message({role: "user", status: "complete"})]}, 1_000_000), null);
    assert.equal(failedTurnSince({}, 0), null);
    // The newest of several.
    const newer = message({id: "n", createdAt: new Date(1_000_500).toISOString()});
    assert.equal(failedTurnSince({a: [failed], b: [newer]}, 1_000_000), newer);
});

test("what the call says: the chat's own words; the day's limit, no Credits and asleep end the listening, a hiccup does not", () => {
    const labels = {failedLimitSignedIn: "Pesan hari ini habis.", failedNoCredits: "Kredit habis.", errorOffline: "Kamu sedang offline.", errorGeneric: "Coba lagi."};
    assert.deepEqual(callTurnFailureOf(message({limitNotice: "free"}), labels), {message: "Pesan hari ini habis.", ends: true});
    assert.deepEqual(callTurnFailureOf(message({limitNotice: "credits"}), labels), {message: "Kredit habis.", ends: true});
    assert.deepEqual(callTurnFailureOf(message({failureKind: "offline"}), labels), {message: "Kamu sedang offline.", ends: false});
    assert.deepEqual(callTurnFailureOf(message({failureKind: "asleep", text: "Tidur"}), labels), {message: "Tidur", ends: true});
    // No words for it (or none given): the stored text stands in, never nothing.
    assert.deepEqual(callTurnFailureOf(message({failureKind: "timeout"}), labels), {message: "Something went wrong.", ends: false});
    assert.deepEqual(callTurnFailureOf(message({limitNotice: "pro"}), null), {message: "Something went wrong.", ends: true});
});

test("the call: a failed turn is said, a limit ends the listening, and a talked-over reply keeps its cards", () => {
    const controller = readFileSync("src/components/ask-animaldex/voice-call/voice-call-controller.ts", "utf8");
    const screen = readFileSync("src/components/ask-animaldex/voice-call/voice-call-screen.tsx", "utf8");
    assert.equal(screen.includes("const failed = failedTurnSince(askSessionStore.all(), asked);"), true);
    assert.equal(screen.includes("throw new CallTurnFailure(failure.message, failure.ends, failure.offer);"), true);
    assert.equal(controller.includes('this.set({phase: "failed", failure: failed.message, offer: failed.offer, ...this.saidSoFar("")});'), true);
    assert.equal(controller.includes("notice: failed?.message ?? null"), true);
    assert.equal(screen.includes("state.notice ?? copy.listening"), true);
    // Only a reply that is taken back is cancelled; the turn's last frame is kept after a talk-over.
    assert.equal(controller.includes("if (this.carriesOn) this.params.cancelAsk(\"taken back\");"), true);
    assert.equal(controller.includes("if (reply && !this.carriedOn) this.set({finished: {reply, done: this.turnDone}});"), true);
    const frames = controller.indexOf("if (frame.done === true) {");
    assert.equal(frames > 0 && frames < controller.indexOf("if (this.talkedOver) return;", frames), true);
    // The failure helper and the read of an order stay out of every page's first JS: only the call screen imports them.
    const button = readFileSync("src/components/ask-animaldex/voice-call/ask-voice-call-button.tsx", "utf8");
    assert.equal(button.includes("call-turn-failure"), false);
    assert.equal(button.includes('voice-call-controller"') && !/import type[^;]*voice-call-controller/.test(button) && /import \{[^}]*\} from "@\/components\/ask-animaldex\/voice-call\/voice-call-controller"/.test(button), false);
});

// ---------------------------------------------------------------------------------------------------------------------
// VOICE-CONTROL: the web's call answers on Gemini 3.5 Flash and speaks with Google Chirp, as the apps' calls do.
import {callAnswerModel} from "@/lib/ask-animaldex/call-models";
import {CALL_GOOGLE_VOICES, callTtsMode, googleCallKey, googleCallVoice, modelledWords, synthesiseGoogleSentence, withoutWavHeader} from "@/lib/ask-animaldex/call-voice-google";
import {CallVoiceStream, type CallVoice} from "@/lib/ask-animaldex/call-voice-stream";
import {ARK_STORY_GOOGLE_VOICES} from "@/lib/ark-clips/story-voice";
import {geminiModelFor, thinkingLevelFor} from "@/lib/gemini-bridge";

test("a call's answer is written by Gemini 3.5 Flash with minimal thinking (never Flash-Lite), as in the apps", () => {
    assert.equal(callAnswerModel({}), "gemini-3.5-flash");
    assert.equal(callAnswerModel({ANIMAL_CALL_GEMINI_MODEL: "gemini-3.8-flash"}), "gemini-3.8-flash");
    assert.equal(callAnswerModel({LLM_PROVIDER: "anthropic"}), "claude-haiku-5-5");
    assert.equal(callAnswerModel({CLAUDE_ANIMAL_CALL_MODEL: "claude-sonnet-5-5", LLM_PROVIDER: "gemini"}), "claude-sonnet-5-5");
    // The bridge keeps a named Gemini model and gives 3.5 Flash its lowest thinking for a call (thinking off).
    assert.equal(geminiModelFor(callAnswerModel({}), () => undefined), "gemini-3.5-flash");
    assert.equal(thinkingLevelFor({thinking: {type: "disabled"}, output_config: {effort: "low"}}, "gemini-3.5-flash"), "minimal");
    assert.equal(thinkingLevelFor({thinking: {type: "disabled"}}, "gemini-3.8-flash"), "low");
    assert.equal(thinkingLevelFor({thinking: {type: "disabled"}}, "gemini-3.5-flash-lite"), "minimal");
});

test("a call's Google voice: the archetype's Chirp voice in the page's language; ElevenLabs when asked for or with no key", () => {
    // The same voice per archetype as the Ark's moment clips (their table holds the full en-US name).
    assert.deepEqual(Object.fromEntries(Object.entries(CALL_GOOGLE_VOICES).map(([key, name]) => [key, `en-US-Chirp3-HD-${name}`])), ARK_STORY_GOOGLE_VOICES);
    assert.deepEqual(googleCallVoice("swift_hunter", "en"), {name: "en-US-Chirp3-HD-Rasalgethi", locale: "en-US"});
    assert.deepEqual(googleCallVoice("waterbird", "id"), {name: "id-ID-Chirp3-HD-Aoede", locale: "id-ID"});
    assert.deepEqual(googleCallVoice("bear", "pt-BR"), {name: "pt-BR-Chirp3-HD-Fenrir", locale: "pt-BR"});
    assert.deepEqual(googleCallVoice("bear", null), {name: "en-US-Chirp3-HD-Fenrir", locale: "en-US"});
    // A language Chirp does not speak, or an archetype it has no voice for: none (the call is ElevenLabs').
    assert.equal(googleCallVoice("bear", "ms"), null);
    assert.equal(googleCallVoice("unknown_key", "en"), null);
    assert.equal(callTtsMode(undefined), "google");
    assert.equal(callTtsMode("ElevenLabs"), "elevenlabs");
    assert.equal(googleCallKey({GOOGLE_TTS_API_KEY: " k "}), "k");
    assert.equal(googleCallKey({GOOGLE_TTS_API_KEY: "k", ARK_CALL_TTS: "elevenlabs"}), null);
    assert.equal(googleCallKey({}), null);
});

const wav = (samples: number) => {
    const pcm = new Uint8Array(samples * 2).fill(7);
    const header = new Uint8Array(44);
    header.set([0x52, 0x49, 0x46, 0x46], 0);
    header.set([0x64, 0x61, 0x74, 0x61], 36);
    new DataView(header.buffer).setUint32(40, pcm.length, true);
    const all = new Uint8Array(44 + pcm.length);
    all.set(header, 0);
    all.set(pcm, 44);
    return all;
};

test("a Chirp sentence: the WAV header is taken off, the words are modelled from its length, a busy answer is asked once more", async () => {
    assert.equal(withoutWavHeader(wav(2400)).length, 4800);
    assert.deepEqual(modelledWords("Hi there.", 1000).map((word) => word.text), ["Hi", "there."]);
    assert.equal(modelledWords("Hi there.", 1000)[0].start, 0);
    const body = JSON.stringify({audioContent: Buffer.from(wav(24_000)).toString("base64")});
    let asked = 0;
    const once = await synthesiseGoogleSentence({
        text: "The reeds are quiet tonight.", voice: {name: "en-US-Chirp3-HD-Aoede", locale: "en-US"}, apiKey: "k", speakingRate: 1, signal: new AbortController().signal,
        fetchImpl: (async () => { asked += 1; return asked === 1 ? new Response("busy", {status: 503}) : new Response(body); }) as typeof fetch
    });
    assert.equal(asked, 2);
    assert.equal(once?.pcm.length, 48_000);
    assert.equal(once?.words.map((word) => word.text).join(" "), "The reeds are quiet tonight.");
    assert.equal(once?.words.at(-1)!.end <= 1, true);
    // A refusal of the request itself is not asked again; two failures give the sentence up.
    for (const [status, tries] of [[400, 1], [500, 2]] as const) {
        let count = 0;
        const none = await synthesiseGoogleSentence({
            text: "Hello.", voice: {name: "en-US-Chirp3-HD-Aoede", locale: "en-US"}, apiKey: "k", speakingRate: 1, signal: new AbortController().signal,
            fetchImpl: (async () => { count += 1; return new Response("no", {status}); }) as typeof fetch
        });
        assert.equal(none, null);
        assert.equal(count, tries);
    }
});

test("a call on a Chirp voice streams the sentence's audio and its words; nothing asks ElevenLabs", async () => {
    const voice: CallVoice = {
        voiceKey: "waterbird", label: "Waterbird", google: {name: "en-US-Chirp3-HD-Aoede", locale: "en-US"}, elevenlabsVoiceId: "", model: "en-US-Chirp3-HD-Aoede",
        settings: {speed: 1, stability: 0.5, similarity_boost: 0.7, style: 0.1} as CallVoice["settings"], rate: 1, pace: "measured"
    };
    const urls: string[] = [];
    const audio: number[] = [];
    const words: string[] = [];
    const body = JSON.stringify({audioContent: Buffer.from(wav(12_000)).toString("base64")});
    const stream = new CallVoiceStream(voice, "google-key", (event) => {
        if (typeof event.audio === "string") audio.push(Buffer.from(event.audio, "base64").length);
        if (Array.isArray(event.words)) words.push(...(event.words as Array<{text: string}>).map((word) => word.text));
    }, (async (url: RequestInfo | URL) => { urls.push(String(url)); return new Response(body); }) as typeof fetch);
    stream.say("I keep to the reeds.");
    await stream.finish();
    assert.equal(urls.length, 1);
    assert.equal(urls[0].startsWith("https://texttospeech.googleapis.com/v1/text:synthesize?key=google-key"), true);
    assert.equal(audio.reduce((sum, bytes) => sum + bytes, 0), 24_000);
    // The first piece is half as long, so the voice starts sooner.
    assert.equal(audio[0], 2400);
    assert.deepEqual(words, ["I", "keep", "to", "the", "reeds."]);
    assert.equal(stream.spoke, true);
});

test("the call voice setup: a Chirp voice takes none of the day's spoken replies and is voiced with Google's key", () => {
    const setup = readFileSync("src/lib/ask-animaldex/call-voice.ts", "utf8");
    const voiced = readFileSync("src/lib/ask-animaldex/call-voice-stream.ts", "utf8");
    const chirp = setup.indexOf("if (early?.google) return {voice: early, allowed: true, allowance: null, refund: () => Promise.resolve()};");
    assert.equal(chirp > 0 && chirp < setup.indexOf('service.rpc("take_animal_chat_speech"'), true);
    assert.equal(setup.includes("const google = googleCallKey() ? googleCallVoice(voiceKey, params.locale) : null;"), true);
    assert.equal(setup.includes("const model = callAnswerModel();"), true);
    assert.equal(voiced.includes("const apiKey = value.voice?.google ? options.googleKey ?? null : options.apiKey;"), true);
    assert.equal(readFileSync("src/app/api/ask/stream/route.ts", "utf8").includes('locale: typeof body.locale === "string" ? body.locale : null,\n            signal: request.signal'), true);
});
