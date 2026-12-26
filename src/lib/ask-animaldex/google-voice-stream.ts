/**
 * Google Chirp 3 HD as it is spoken (TextToSpeech.StreamingSynthesize): the first sound comes while the rest of the piece is still being
 * made. `text:synthesize` gives a piece only once all of it is ready. The apps' `_shared/google-voice-stream.ts`, keep the two in step.
 *
 * The service speaks gRPC only, which needs HTTP/2: Node's `fetch` speaks HTTP/1.1 and loses the status at the end, so this goes
 * through `node:http2`, on one session kept open. All the words are known when it is asked, so one request carries them, and the answer
 * is read frame by frame. Fields from google/cloud/texttospeech/v1/cloud_tts.proto.
 *
 * Server only.
 */
import {connect, type ClientHttp2Session} from "node:http2";

const ORIGIN = "https://texttospeech.googleapis.com";
const PATH = "/google.cloud.texttospeech.v1.TextToSpeech/StreamingSynthesize";
const PCM = 7;
const IDLE_MS = 5 * 60_000;

export type GoogleVoiceStreamRequest = {text: string; voice: string; locale: string; speed: number; sampleRate: number};

const utf8 = new TextEncoder();

function varint(value: number): number[] {
    const out: number[] = [];
    let left = value;
    while (left > 127) {
        out.push((left & 127) | 128);
        left = Math.floor(left / 128);
    }
    out.push(left);
    return out;
}

const bytesField = (field: number, bytes: ArrayLike<number>): number[] => [...varint(field * 8 + 2), ...varint(bytes.length), ...Array.from(bytes)];
const textField = (field: number, text: string): number[] => bytesField(field, Array.from(utf8.encode(text)));
const numberField = (field: number, value: number): number[] => [...varint(field * 8), ...varint(value)];
const doubleField = (field: number, value: number): number[] => {
    const bytes = Buffer.alloc(8);
    bytes.writeDoubleLE(value);
    return [...varint(field * 8 + 1), ...Array.from(bytes)];
};

/** One gRPC message: a zero (not packed), its length, itself. */
function framed(message: number[]): number[] {
    const n = message.length;
    return [0, (n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255, ...message];
}

export function googleVoiceStreamBody(request: GoogleVoiceStreamRequest): Uint8Array {
    const voice = [...textField(1, request.locale), ...textField(2, request.voice)];
    const audio = [...numberField(1, PCM), ...numberField(2, request.sampleRate), ...doubleField(3, request.speed)];
    const config = [...bytesField(1, voice), ...bytesField(4, audio)];
    return Uint8Array.from([...framed(bytesField(1, config)), ...framed(bytesField(2, textField(1, request.text)))]);
}

/** The sound in a StreamingSynthesizeResponse (field 1, bytes); empty when it carries none. */
function soundOf(message: Uint8Array): Uint8Array {
    let at = 0;
    const number = () => {
        let value = 0;
        let scale = 1;
        while (at < message.length) {
            const byte = message[at++];
            value += (byte & 127) * scale;
            if (byte < 128) break;
            scale *= 128;
        }
        return value;
    };
    while (at < message.length) {
        const tag = number();
        const wire = tag & 7;
        if (wire === 2) {
            const size = number();
            if (tag >>> 3 === 1) return message.subarray(at, at + size);
            at += size;
        } else if (wire === 0) number();
        else if (wire === 1) at += 8;
        else if (wire === 5) at += 4;
        else break;
    }
    return new Uint8Array(0);
}

/** Cuts the answer into its messages, however the network cut it. */
export class GrpcMessages {
    private rest = Buffer.alloc(0);

    push(bytes: Uint8Array): Uint8Array[] {
        const all = Buffer.concat([this.rest, bytes]);
        const out: Uint8Array[] = [];
        let at = 0;
        while (all.length - at >= 5) {
            const size = all.readUInt32BE(at + 1);
            if (all[at] !== 0) throw new Error("grpc_packed");
            if (all.length - at - 5 < size) break;
            out.push(all.subarray(at + 5, at + 5 + size));
            at += 5 + size;
        }
        this.rest = all.subarray(at);
        return out;
    }

    /** True when a message was cut off. */
    get broken(): boolean {
        return this.rest.length > 0;
    }
}

// The open sessions by origin, on globalThis so the route bundles share them.
const held = globalThis as typeof globalThis & {askVoiceSessions?: Map<string, ClientHttp2Session>};
const sessions = held.askVoiceSessions ??= new Map<string, ClientHttp2Session>();

/** No new request goes on it; those already on it finish. */
function retire(origin: string, session: ClientHttp2Session): void {
    if (sessions.get(origin) === session) sessions.delete(origin);
    if (!session.closed && !session.destroyed) session.close();
}

/** The session kept open to the voice, or a new one. Also opens it ahead of the first sentence (`call_prepare`). */
export function googleVoiceSession(origin: string = ORIGIN): ClientHttp2Session {
    const before = sessions.get(origin);
    if (before && !before.closed && !before.destroyed) return before;
    const session = connect(origin);
    // Every failure also reaches the request on it.
    session.on("error", () => retire(origin, session));
    session.on("goaway", () => retire(origin, session));
    session.on("close", () => retire(origin, session));
    session.setTimeout(IDLE_MS, () => retire(origin, session));
    // It never keeps the process alive by itself.
    session.unref();
    sessions.set(origin, session);
    return session;
}

export type GoogleVoiceStreamOptions = {apiKey: string; signal: AbortSignal; onSound: (pcm: Uint8Array) => void; origin?: string};

/**
 * Raw 16-bit sound, given on as it comes, always whole samples. Resolves with the bytes given on; rejects when it fails, also after some
 * of it went out (`onSound` says what did).
 */
export function streamGoogleVoice(request: GoogleVoiceStreamRequest, options: GoogleVoiceStreamOptions): Promise<number> {
    const origin = options.origin ?? ORIGIN;
    return new Promise((resolve, reject) => {
        if (options.signal.aborted) return reject(new Error("google_voice_stream_aborted"));
        const session = googleVoiceSession(origin);
        const call = session.request({
            ":method": "POST",
            ":path": PATH,
            "content-type": "application/grpc",
            te: "trailers",
            "x-goog-api-key": options.apiKey
        });
        const messages = new GrpcMessages();
        let odd = Buffer.alloc(0);
        let given = 0;
        let answered = false;
        let status: string | null = null;
        let http = 0;
        let done = false;
        const finish = (error: Error | null) => {
            if (done) return;
            done = true;
            options.signal.removeEventListener("abort", abort);
            if (error) {
                call.close();
                reject(error);
            } else resolve(given);
        };
        const abort = () => {
            // Nothing ever came on it: the next sentence gets a session of its own.
            if (!answered) retire(origin, session);
            finish(new Error("google_voice_stream_aborted"));
        };
        options.signal.addEventListener("abort", abort, {once: true});
        const read = (headers: Record<string, unknown>) => {
            if (typeof headers["grpc-status"] === "string") status = headers["grpc-status"];
        };
        call.on("response", (headers) => {
            answered = true;
            http = Number(headers[":status"]);
            read(headers);
        });
        call.on("trailers", read);
        call.on("data", (chunk: Buffer) => {
            if (done) return;
            try {
                for (const message of messages.push(chunk)) {
                    const sound = soundOf(message);
                    if (sound.length === 0) continue;
                    const all = Buffer.concat([odd, sound]);
                    const even = all.length - (all.length % 2);
                    odd = all.subarray(even);
                    if (even === 0) continue;
                    given += even;
                    options.onSound(Uint8Array.from(all.subarray(0, even)));
                }
            } catch (error) {
                finish(error instanceof Error ? error : new Error("google_voice_stream_bad"));
            }
        });
        call.on("error", (error) => finish(error));
        call.on("close", () => {
            if (http !== 200 || (status !== null && status !== "0")) return finish(new Error(`google_voice_stream_${http}_${status ?? "none"}`));
            if (given === 0) return finish(new Error("google_voice_stream_silent"));
            // Without its closing status it was cut off.
            if (status === null || messages.broken) return finish(new Error("google_voice_stream_cut"));
            finish(null);
        });
        call.end(googleVoiceStreamBody(request));
    });
}

/**
 * Whether to ask for the streamed voice: `CALL_VOICE_STREAM=off` turns it off, and a process where it failed twice in a row leaves it
 * for ten minutes and speaks piece by piece as before.
 */
export class VoiceStreamHealth {
    private failures = 0;
    private restUntil = 0;

    constructor(private readonly now: () => number = Date.now) {}

    usable(setting: string | undefined): boolean {
        return setting?.trim().toLowerCase() !== "off" && this.now() >= this.restUntil;
    }

    worked(): void {
        this.failures = 0;
    }

    failed(): void {
        this.failures += 1;
        if (this.failures >= 2) {
            this.failures = 0;
            this.restUntil = this.now() + 10 * 60_000;
        }
    }
}
