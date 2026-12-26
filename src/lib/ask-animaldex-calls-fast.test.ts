import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createServer, type Http2Server, type ServerHttp2Stream} from "node:http2";
import type {AddressInfo} from "node:net";
import test from "node:test";

// Calls that answer sooner: the reads made while the person still talks, the voice taken as it is being made, and the animal's soft
// "Hmm". The shelf, the stream and the hum are the apps' own tests, ported; the rest is the page's rules.
import {CALL_SHELF_MS, callPrepareOn, CallShelf, callShelfKey, CallShelves, CallSignIns, callShelves, readFrom} from "@/lib/ask-animaldex/call-shelf";
import {GrpcMessages, googleVoiceStreamBody, streamGoogleVoice, VoiceStreamHealth} from "@/lib/ask-animaldex/google-voice-stream";
import {CallVoiceStream, withoutQuietStart, type CallVoice, type CallVoiceStreaming} from "@/lib/ask-animaldex/call-voice-stream";
import {callHum, callHumOn, forgetHums, humTake} from "@/lib/ask-animaldex/call-hum";
import {CallPrepareRules, callWordCount, humPlays, humsToDrop, isHum, nextHumTake, type CallHumTakes} from "@/lib/ask-animaldex/call-prepare";
import {VoiceCallController} from "@/components/ask-animaldex/voice-call/voice-call-controller";
import {callCopy} from "@/lib/ask-animaldex/call-copy";

// MARK: - The kept reads

const token = (exp: number | null) => `h.${Buffer.from(JSON.stringify({sub: "u", ...(exp === null ? {} : {exp})})).toString("base64url")}.s`;
const key = (userId: string | null, captureId: string | null = "c") => callShelfKey({userId, captureId, slug: "wolf", language: "en"});

test("a read started while they talked serves the turn, and the turn again when they went on; then it is read anew", async () => {
    let now = 1_000;
    let asked = 0;
    const load = () => Promise.resolve({place: `read ${++asked}`});
    const shelves = new CallShelves(() => now);
    const early = new CallShelf(() => now);
    void early.read("ark_call", load);
    shelves.keep(key("u")!, early);
    now += 3_000;
    const turn = shelves.find(key("u"))!;
    assert.deepEqual(await turn.read("ark_call", load), {place: "read 1"});
    now += 1_000;
    assert.deepEqual(await shelves.find(key("u"))!.read("ark_call", load), {place: "read 1"}, "they went on talking: nothing is read twice");
    assert.deepEqual([asked, turn.found], [1, 2]);
    shelves.drop(key("u"), turn);
    assert.equal(shelves.find(key("u")), null, "answered: the next turn reads anew");
});

test("a turn cut short leaves the kept read as it was", async () => {
    const shelf = new CallShelf();
    const load = () => Promise.resolve({lines: ["one"]});
    await shelf.read("loop", load);
    (await shelf.read("loop", load)).lines.push("changed by the turn that was cut short");
    assert.deepEqual((await shelf.read("loop", load)).lines, ["one"]);
});

test("too old, failed, another person, another animal: read in the turn as before", async () => {
    let now = 0;
    let asked = 0;
    const shelf = new CallShelf(() => now);
    await shelf.read("memory", () => Promise.reject(new Error("no answer"))).catch(() => undefined);
    assert.equal(await shelf.read("memory", () => Promise.resolve(++asked)), 1, "a failed read is made again");
    now += CALL_SHELF_MS;
    assert.equal(await shelf.read("memory", () => Promise.resolve(++asked)), 2, "too old");
    const shelves = new CallShelves(() => now);
    shelves.keep(key("u")!, shelf);
    assert.deepEqual([shelves.find(key("v")), shelves.find(key("u", "d")), shelves.find(null)], [null, null, null]);
    assert.equal(key(null), null, "nobody signed in: nothing is kept");
    now += CALL_SHELF_MS;
    assert.equal(shelves.find(key("u")), null);
    assert.equal(await readFrom(null, "x", () => Promise.resolve(5)), 5, "no shelf: just the read");
});

test("only the turn's own shelf is taken off; the switch turns it all off; bundles share it", () => {
    const shelves = new CallShelves();
    const first = new CallShelf();
    const later = new CallShelf();
    shelves.keep("k", later);
    shelves.drop("k", first);
    assert.equal(shelves.find("k"), later);
    assert.deepEqual([callPrepareOn(undefined), callPrepareOn("on"), callPrepareOn(" OFF ")], [true, true, false]);
    assert.equal((globalThis as {askCallShelves?: {shelves: unknown}}).askCallShelves?.shelves, callShelves);
});

test("a checked sign-in is taken again only for the same token, briefly, and never past the token's end", () => {
    let now = 1_000_000;
    const signIns = new CallSignIns(() => now);
    const good = token(now / 1000 + 3600);
    signIns.note(good, "u", true);
    signIns.note(token(null), "n", false);
    assert.deepEqual(signIns.find(good), {userId: "u", isPro: true});
    assert.equal(signIns.find(`${good}x`), null);
    assert.equal(signIns.find(token(null)), null);
    now += CALL_SHELF_MS;
    assert.equal(signIns.find(good), null);
    const ending = token(now / 1000 + 5);
    signIns.note(ending, "u", false);
    now += 6_000;
    assert.equal(signIns.find(ending), null);
});

test("never kept: the safety rules, the age, asleep, gone, today's messages, the emergency check", () => {
    const route = readFileSync("src/app/api/ask/stream/route.ts", "utf8");
    const names = Array.from(route.matchAll(/reads\(\s*["`]([a-z_]+)/g), (found) => found[1]);
    assert.deepEqual(Array.from(new Set(names)).sort(), [
        "ark_snap", "ark_thread", "capture", "companion", "extras", "follow_up", "help_open", "help_qualities", "holds", "memory", "owner", "owner_context", "own_stories",
        "packet", "settings", "talk", "visitor_notes", "voice", "voice_quiz", "wild_profile"
    ].sort());
    const never = ["loadSafetyTurn", "loadGuestSafety", "loadAgeBand", "chatsClosed", "readArkTalkBlock", "arkTurnRefused", "takeAskTurn", "takeAskGreeting", "askForCrisis", "askCrisis"];
    for (const read of never) assert.doesNotMatch(route, new RegExp(`reads\\([^;\\n]*=>\\s*${read}\\(`), read);
    // And `call_prepare` takes nothing and starts no write.
    assert.match(route, /const ratePending = isGreeting \|\| preparing\n\s*\? null/);
    assert.match(route, /if \(service && !preparing && viewer\.userId && subject\.captureId && arkSnapAutoRequest/);
    const end = route.indexOf("if (preparing) {\n        if (!isCall || !shelf)");
    assert.ok(end > 0);
    for (const later of ["askCallTurn({", "await takeAskGreeting(", "resolveAskVisitorRelay({", "prestartAnswerSource("]) {
        assert.ok(route.indexOf(later) > end, `${later} comes after call_prepare has ended`);
    }
    const gate = readFileSync("src/lib/ask-animaldex/call-prepare-server.ts", "utf8");
    assert.match(gate, /ageBand === "under_13" \|\| closed \? no : null/);
});

// MARK: - The voice as a stream

const ask = {text: "Hé.", voice: "en-US-Chirp3-HD-Kore", locale: "en-US", speed: 1, sampleRate: 24_000};

/** A StreamingSynthesizeResponse in its frame. */
function answer(sound: number[]): number[] {
    const size = sound.length < 128 ? [sound.length] : [(sound.length & 127) | 128, sound.length >> 7];
    const message = [0x0a, ...size, ...sound];
    return [0, 0, 0, message.length >> 8, message.length & 255, ...message];
}

/** A stand-in for Google that speaks HTTP/2 without TLS. */
async function google(respond: (stream: ServerHttp2Stream) => void): Promise<{origin: string; server: Http2Server; sessions: () => number; close: () => void}> {
    const server = createServer();
    let sessions = 0;
    const open: Array<{destroy: () => void}> = [];
    server.on("session", (session) => {
        sessions += 1;
        open.push(session);
    });
    server.on("stream", (stream) => {
        stream.on("error", () => undefined);
        stream.resume();
        respond(stream);
    });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    return {
        origin: `http://localhost:${(server.address() as AddressInfo).port}`,
        server,
        sessions: () => sessions,
        close: () => {
            open.forEach((session) => session.destroy());
            server.close();
        }
    };
}

function served(pieces: number[][], status: string | null = "0") {
    return (stream: ServerHttp2Stream) => {
        stream.respond({":status": 200, "content-type": "application/grpc"}, {waitForTrailers: true});
        stream.on("wantTrailers", () => stream.sendTrailers(status === null ? {} : {"grpc-status": status}));
        for (const piece of pieces) stream.write(Uint8Array.from(piece));
        stream.end();
    };
}

const hear = async (origin: string, signal = AbortSignal.timeout(2_000)) => {
    const heard: number[][] = [];
    const given = await streamGoogleVoice(ask, {apiKey: "k", signal, origin, onSound: (pcm) => heard.push(Array.from(pcm))});
    return {given, heard};
};

test("the request is the setting and then the words, in Google's own numbering", () => {
    const [config, input] = new GrpcMessages().push(googleVoiceStreamBody(ask)).map((message) => Array.from(message));
    assert.equal(config[0], 0x0a, "streaming_config");
    assert.deepEqual([config[2], Buffer.from(config.slice(6, 11)).toString()], [0x0a, "en-US"]);
    // audio settings: encoding 7 (PCM), 24000, the speed as a double
    assert.deepEqual(config.slice(-17), [0x22, 15, 0x08, 7, 0x10, 0xc0, 0xbb, 0x01, 0x19, 0, 0, 0, 0, 0, 0, 0xf0, 0x3f]);
    assert.deepEqual(input, [0x12, 6, 0x0a, 4, 0x48, 0xc3, 0xa9, 0x2e]);
});

test("sound is given on as it comes, in whole samples, on one session kept open", async () => {
    const all = [...answer([1, 2, 3]), ...answer([4, 5, 6, 7, 8]), ...answer(Array.from({length: 300}, (_, i) => i % 250))];
    let size = 1;
    const server = await google((stream) => {
        const pieces: number[][] = [];
        for (let at = 0; at < all.length; at += size) pieces.push(all.slice(at, at + size));
        served(pieces)(stream);
    });
    for (size of [1, 7, 64, 1_000]) {
        const {given, heard} = await hear(server.origin);
        assert.equal(given, 308);
        assert.ok(heard.every((one) => one.length % 2 === 0));
        assert.deepEqual(heard.flat().slice(0, 10), [1, 2, 3, 4, 5, 6, 7, 8, 0, 1]);
    }
    assert.equal(server.sessions(), 1);
    server.close();
});

test("a refusal, an answer without sound and one that was cut are failures", async () => {
    let respond = served([], "3");
    const server = await google((stream) => respond(stream));
    await assert.rejects(hear(server.origin), /_3$/);
    respond = served([]);
    await assert.rejects(hear(server.origin), /silent/);
    respond = served([answer([1, 2]).concat([0, 0, 0, 0, 9, 1])]);
    await assert.rejects(hear(server.origin), /cut/);
    respond = served([answer([1, 2])], null);
    await assert.rejects(hear(server.origin), /cut/);
    respond = () => undefined;
    await assert.rejects(hear(server.origin, AbortSignal.timeout(100)), /aborted/);
    // Nothing ever came on that session: the next sentence gets its own.
    respond = served([answer([1, 2])]);
    assert.equal((await hear(server.origin)).given, 2);
    assert.equal(server.sessions(), 2);
    server.close();
});

test("two failures in a row rest it for ten minutes; the switch turns it off", () => {
    let now = 0;
    const health = new VoiceStreamHealth(() => now);
    assert.deepEqual([health.usable(undefined), health.usable("off")], [true, false]);
    health.failed();
    health.worked();
    health.failed();
    assert.equal(health.usable(undefined), true);
    health.failed();
    assert.equal(health.usable(undefined), false);
    now += 10 * 60_000;
    assert.equal(health.usable(undefined), true);
});

const VOICE: CallVoice = {
    voiceKey: "cool_cat", label: null, google: {name: "en-US-Chirp3-HD-Kore", locale: "en-US"}, elevenlabsVoiceId: "", model: "en-US-Chirp3-HD-Kore",
    settings: {speed: 1, stability: 0.5, similarity_boost: 0.75, style: 0} as CallVoice["settings"], rate: 1, pace: "measured"
};

/** One sentence said with a stand-in stream; `whole` counts the times the piece was asked for the old way. */
async function said(stream: CallVoiceStreaming["stream"], health = new VoiceStreamHealth()) {
    let whole = 0;
    let bytes = 0;
    const fetchImpl = (async () => {
        whole += 1;
        return new Response(JSON.stringify({audioContent: Buffer.alloc(480, 9).toString("base64")}));
    }) as unknown as typeof fetch;
    const voice = new CallVoiceStream(VOICE, "k", (event) => {
        if (typeof event.audio === "string") bytes += Buffer.from(event.audio, "base64").length;
    }, fetchImpl, {stream, health, firstSoundMs: 30});
    voice.say("Hello there.");
    await voice.finish();
    return {whole, bytes};
}

test("streamed: its sound goes out; nothing heard in time, a refusal or a break before any sound: the piece is asked for whole", async () => {
    assert.deepEqual(await said(async (_, options) => {
        options.onSound(new Uint8Array(960).fill(9));
        return 960;
    }), {whole: 0, bytes: 960});
    assert.deepEqual(await said((_, options) => new Promise((_resolve, reject) => options.signal.addEventListener("abort", () => reject(new Error("late"))))), {whole: 1, bytes: 480});
    assert.deepEqual(await said(async () => {
        throw new Error("google_voice_stream_200_3");
    }), {whole: 1, bytes: 480});
});

// A quarter of a second.
const QUARTER = 12_000;

test("an answer starts with a quarter of a second in hand: less, broken off, was never heard", async () => {
    let heard = 0;
    let release: () => void = () => undefined;
    let more: (sound: Uint8Array) => void = () => undefined;
    const events: unknown[] = [];
    const voice = new CallVoiceStream(VOICE, "k", (event) => {
        if (typeof event.audio === "string") events.push(event);
    }, (async () => new Response("")) as unknown as typeof fetch, {
        health: new VoiceStreamHealth(), firstSoundMs: 1_000,
        stream: (_, options) => new Promise((resolve) => {
            more = options.onSound;
            release = () => resolve(0);
        })
    });
    voice.say("Hello there.");
    const tick = () => new Promise((done) => setTimeout(done, 5));
    await tick();
    more(new Uint8Array(960).fill(9));
    await tick();
    heard = events.length;
    assert.equal(heard, 0, "too little to play on while the next piece comes");
    more(new Uint8Array(QUARTER).fill(9));
    await tick();
    assert.equal(events.length, 2, "heard before the piece is finished");
    release();
    await voice.finish();
    assert.deepEqual(await said(async (_, options) => {
        options.onSound(new Uint8Array(960).fill(9));
        throw new Error("google_voice_stream_cut");
    }), {whole: 1, bytes: 480}, "broken off before that: the whole piece");
});

test("cut off halfway is not said twice; after two failures in a row it is left alone; CALL_VOICE_STREAM=off", async () => {
    let tried = 0;
    const cut: CallVoiceStreaming["stream"] = async (_, options) => {
        tried += 1;
        options.onSound(new Uint8Array(QUARTER).fill(9));
        throw new Error("google_voice_stream_cut");
    };
    const health = new VoiceStreamHealth();
    assert.deepEqual(await said(cut, health), {whole: 0, bytes: QUARTER});
    assert.deepEqual(await said(cut, health), {whole: 0, bytes: QUARTER});
    assert.deepEqual(await said(cut, health), {whole: 1, bytes: 480});
    assert.equal(tried, 2);
    process.env.CALL_VOICE_STREAM = "off";
    try {
        assert.deepEqual(await said(cut, new VoiceStreamHealth()), {whole: 1, bytes: 480});
    } finally {
        delete process.env.CALL_VOICE_STREAM;
    }
});

const silence = (samples: number) => Buffer.alloc(samples * 2);
const loud = Buffer.from(new Int16Array([2_000, 2_000, 2_000, 2_000]).buffer);

test("an answer opens with its first sound: Google's quiet start is left out, the pauses after it stay", async () => {
    let asked = 0;
    const streamed = async (chunks: Buffer[]) => said(async (_, options) => {
        asked += 1;
        for (const chunk of chunks) options.onSound(new Uint8Array(chunk));
        return 0;
    });
    assert.deepEqual(await streamed([silence(9_000), silence(9_000), loud, silence(6_000)]), {whole: 0, bytes: 8 + 12_000});
    assert.deepEqual(await streamed([silence(9_000)]), {whole: 1, bytes: 480}, "nothing but quiet: the whole piece");
    assert.equal(asked, 2);
    // A soft start is kept: a fiftieth of a second before the first sound.
    const cut = withoutQuietStart(new Uint8Array(Buffer.concat([silence(1_000), loud])));
    assert.equal(cut.length, 960 + 8);
    assert.equal(withoutQuietStart(new Uint8Array(500)).length, 0);
});

test("only the answer's first sentence is cut to its first sound, and its words are timed over what is left", async () => {
    const events: Array<{audio?: string; words?: Array<{text: string; start: number; end: number}>}> = [];
    const piece = Buffer.concat([silence(12_000), Buffer.from(new Int16Array(12_000).fill(2_000).buffer)]);
    const fetchImpl = (async () => new Response(JSON.stringify({audioContent: piece.toString("base64")}))) as unknown as typeof fetch;
    const voice = new CallVoiceStream(VOICE, "k", (event) => events.push(event), fetchImpl);
    voice.say("I wait.");
    voice.say("Then I strike.");
    await voice.finish();
    const bytes = events.reduce((sum, event) => sum + (event.audio ? Buffer.from(event.audio, "base64").length : 0), 0);
    const pause = bytes - (24_960 + 48_000);
    assert.ok(pause > 0 && pause < 48_000, String(pause));
    const [first] = events.filter((event) => event.words);
    assert.ok(first.words!.at(-1)!.end <= 0.52, JSON.stringify(first.words));
});

// MARK: - The "Hmm"

/** 16-bit mono: silence, `seconds` of a tone at `level`, silence. */
function tone(seconds: number, level = 12_000): Uint8Array {
    const lead = 2_400;
    const count = Math.round(seconds * 24_000);
    const out = Buffer.alloc((lead * 2 + count) * 2);
    for (let i = 0; i < count; i += 1) out.writeInt16LE(Math.round(level * Math.sin(i / 8)), (lead + i) * 2);
    return new Uint8Array(out);
}

test("a take is cut to its sound, soft at both ends and never loud; what is no hum is left out", () => {
    const take = Buffer.from(humTake(tone(0.4))!);
    assert.ok(Math.abs(take.length / 2 / 24_000 - 0.4) < 0.01);
    assert.equal(take.readInt16LE(0), 0);
    let peak = 0;
    for (let at = 0; at < take.length; at += 2) peak = Math.max(peak, Math.abs(take.readInt16LE(at)));
    assert.ok(peak <= Math.round(0.32 * 32_767) && peak > 0.3 * 32_767);
    assert.deepEqual([humTake(tone(0.1)), humTake(tone(1.4)), humTake(tone(0.4, 100))], [null, null, null]);
});

test("made once per voice, only a thinking sound, in the voice's English self; CALL_HUM=off", async () => {
    forgetHums();
    const bodies: Array<{input: {text: string}; voice: {name: string}}> = [];
    const fetchImpl = (async (_url: unknown, init?: RequestInit) => {
        bodies.push(JSON.parse(String(init?.body)));
        return new Response(JSON.stringify({audioContent: Buffer.from(tone(0.4)).toString("base64")}));
    }) as typeof fetch;
    const hum = await callHum({voiceKey: "cool_cat", apiKey: "k", fetchImpl});
    assert.equal(await callHum({voiceKey: "cool_cat", apiKey: "k", fetchImpl}), hum);
    assert.deepEqual([hum?.voice, hum?.takes.length, bodies.length], ["Kore", 3, 3]);
    assert.ok(bodies.every((body) => /^Hmm(\.|\.\.\.|,)$/.test(body.input.text) && body.voice.name === "en-US-Chirp3-HD-Kore"));
    assert.equal(await callHum({voiceKey: "nobody", apiKey: "k", fetchImpl}), null);
    assert.deepEqual([callHumOn(undefined), callHumOn("Off")], [true, false]);
});

test("when it plays: every rule", () => {
    const yes = {words: "where do you sleep", tapped: false, muted: false, reconnecting: false, answerStarted: false, humOn: true, takes: 2};
    assert.equal(humPlays(yes), true);
    for (const no of [{words: "hi there"}, {tapped: true}, {muted: true}, {reconnecting: true}, {answerStarted: true}, {humOn: false}, {takes: 0}]) {
        assert.equal(humPlays({...yes, ...no}), false, JSON.stringify(no));
    }
    assert.ok(callWordCount("あなたはどこで寝ますか") >= 3, "written without spaces");
    let last = -1;
    for (let i = 0; i < 40; i += 1) {
        const next = nextHumTake(3, last);
        assert.ok(next !== last && next >= 0 && next < 3);
        last = next;
    }
    assert.equal(nextHumTake(1, 0), 0);
    for (const heard of ["Hmm.", "mm-hm", "うん", "うん、うん", "Хм.", "嗯。", "음", "हम्म", "همم", "อืม"]) assert.equal(isHum(heard), true, heard);
    for (const heard of ["", "hmm wait", "うん、明日", "yes", "Хм, нет"]) assert.equal(isHum(heard), false, heard);
    const kept = Array.from({length: 62}, (_, i) => ({key: `a${i}`, at: i}));
    assert.deepEqual(humsToDrop(kept.reverse()), ["a0", "a1"]);
});

test("once per turn, not while an answer is running, not again when they go on talking", () => {
    const rules = new CallPrepareRules();
    const first = {words: "so", muted: false, answering: false, wentOn: false};
    assert.equal(rules.firstWord({...first, words: "  "}), false, "a noise");
    assert.equal(rules.firstWord({...first, muted: true}), false);
    assert.equal(rules.firstWord(first), true);
    assert.equal(rules.firstWord({...first, words: "so I was"}), false, "never per partial word");
    rules.turnSent();
    assert.equal(rules.firstWord({...first, answering: true}), false);
    assert.equal(rules.firstWord({...first, wentOn: true}), false);
    assert.equal(rules.firstWord(first), true);
});

// MARK: - On the call

/** Enough of Web Audio to see what is played. */
function fakeAudio() {
    const playing: string[] = [];
    let made = 0;
    const context = {
        currentTime: 0, baseLatency: 0, destination: {},
        resume: () => Promise.resolve(), suspend: () => Promise.resolve(),
        createGain: () => ({connect: () => undefined, disconnect: () => undefined, gain: {value: 1}}),
        createBuffer: (_: number, length: number) => ({length, copyToChannel: () => undefined}),
        createBufferSource: () => {
            const id = ++made;
            return {
                buffer: null as {length: number} | null, onended: null, connect: () => undefined, disconnect: () => undefined,
                start() {
                    playing.push(`start ${id} ${this.buffer?.length}`);
                },
                stop: () => playing.push(`stop ${id}`)
            };
        }
    };
    return {context: context as unknown as AudioContext, playing};
}

const HUM: CallHumTakes = {voice: "Kore", sample_rate: 24_000, takes: [Buffer.alloc(9_600).toString("base64")]};
type Driven = {
    speakAnswer: (words: string, wentOn: boolean, tapped: boolean) => Promise<void>; openPrepare: () => Promise<void>; prepareTurn: (words: string) => void;
    listenWhileAnswering: () => void;
};

async function call(options: {humOn?: boolean; kept?: CallHumTakes | null} = {}) {
    const audio = fakeAudio();
    const sent: boolean[] = [];
    const kept: CallHumTakes[] = [];
    let frame: (value: Record<string, unknown>) => void = () => undefined;
    let done: (reply: string | null) => void = () => undefined;
    const controller = new VoiceCallController({
        context: audio.context, language: "en-US", hints: [], copy: callCopy("en"),
        ask: (_said, onEvent) => {
            frame = onEvent;
            return new Promise((resolve) => done = resolve);
        },
        cancelAsk: () => undefined,
        prepare: async (wantsHum) => {
            sent.push(wantsHum);
            return {prepared: true, hum_on: options.humOn ?? true, ...(wantsHum ? {hum: HUM} : {})};
        },
        hum: {load: async () => options.kept ?? null, keep: async (hum) => void kept.push(hum)}
    });
    const driven = controller as unknown as Driven;
    await driven.openPrepare();
    return {controller, driven, sent, kept, playing: audio.playing, frame: (value: Record<string, unknown>) => frame(value), done: (reply: string | null) => done(reply)};
}

test("a call asks for the takes it has not got, once, and keeps them; then once a turn", async () => {
    const first = await call();
    assert.deepEqual([first.sent, first.kept.length], [[true], 1]);
    first.driven.prepareTurn("so");
    first.driven.prepareTurn("so I");
    assert.deepEqual(first.sent, [true, false]);
    const again = await call({kept: HUM});
    assert.deepEqual([again.sent, again.kept.length], [[false], 0]);
});

test("the \"Hmm\" plays as the turn is sent, moves nothing on, and stops when the answer's voice begins", async () => {
    const run = await call({kept: HUM});
    const turn = run.driven.speakAnswer("where do you sleep", false, false);
    assert.deepEqual(run.playing, ["start 1 4800"]);
    assert.deepEqual([run.controller.snapshot().phase, run.controller.snapshot().spokenWords], ["thinking", []]);
    run.driven.prepareTurn("and");
    assert.equal(run.sent.length, 1, "nothing is asked while the answer is running");
    run.frame({call_voice: {available: true, rate: 1, sample_rate: 24_000}});
    assert.deepEqual(run.playing, ["start 1 4800"], "the voice being ready does not cut it");
    run.frame({audio: Buffer.alloc(9_600).toString("base64"), sample_rate: 24_000});
    assert.equal(run.playing[1], "stop 1");
    run.done(null);
    await turn;
});

test("no \"Hmm\" for a tap, or once the server says no; hanging up stops it", async () => {
    const tapped = await call({kept: HUM});
    void tapped.driven.speakAnswer("make this my trial", false, true);
    const off = await call({kept: HUM, humOn: false});
    void off.driven.speakAnswer("where do you sleep", false, false);
    assert.deepEqual([tapped.playing, off.playing], [[], []]);
    const closed = await call({kept: HUM});
    void closed.driven.speakAnswer("where do you sleep", false, false);
    closed.controller.end();
    assert.deepEqual(closed.playing, ["start 1 4800", "stop 1"]);
});

/** A call with a recognizer that hears what the test says it does, while the animal thinks. */
async function overheard() {
    const run = await call({kept: HUM});
    let partial: (heard: string) => void = () => undefined;
    const hearing = {
        hints: [], hearsSomeone: false, mayHearTheAnimal: false, cancelsEcho: true,
        wordsOverAnimal: (heard: string) => heard.split(/\s+/).filter(Boolean).length,
        listen: (_: string, onPartial: (heard: string) => void) => {
            partial = onPartial;
            return new Promise<string | null>(() => undefined);
        },
        setAnimalTalking: () => undefined, finishNow: () => undefined, cancelTurn: () => undefined, stop: () => undefined
    };
    (run.controller as unknown as {talkOverHearing: () => unknown}).talkOverHearing = () => hearing;
    void run.driven.speakAnswer("where do you sleep", false, false);
    run.driven.listenWhileAnswering();
    return {...run, hear: (heard: string) => partial(heard)};
}

test("the animal's own \"Hmm\" heard back is nothing; more than that is somebody going on", async () => {
    const run = await overheard();
    for (const heard of ["うん", "Хм.", "hmm hmm"]) run.hear(heard);
    assert.deepEqual([run.playing, run.controller.snapshot().heard, run.controller.snapshot().phase], [["start 1 4800"], "", "thinking"]);
    run.hear("うん、明日");
    assert.deepEqual([run.playing.at(-1), run.controller.snapshot().heard], ["stop 1", "うん、明日"]);
    // Just after it, still nothing; later, the same word counts as before (some of these also mean yes).
    run.hear("Хм.");
    assert.equal(run.controller.snapshot().heard, "うん、明日");
    const now = performance.now.bind(performance);
    performance.now = () => now() + 1_600;
    try {
        run.hear("うん");
        assert.equal(run.controller.snapshot().heard, "うん");
    } finally {
        performance.now = now;
    }
    run.controller.end();
});
