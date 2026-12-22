/**
 * VOICE-CONTROL (2026-12-22): a web call speaks with Google Chirp 3 HD, as the apps' calls do (the apps' `animal-call-voice.ts`,
 * VOICE-LIVE, owner 2026-12-21 "yes on all": live calls on Google, ElevenLabs only for the chat's spoken replies).
 *
 * Until now the web's call was the one place still on ElevenLabs: every turn took one of the day's spoken replies, so a call ended on
 * "That's today's voice replies used" while the same call in the apps went on, and it spent the ElevenLabs quota. Here: the archetype's
 * Chirp voice (the table the Ark's dialogues, gatherings and moment clips speak with), each sentence synthesised whole as raw 16-bit
 * PCM at the call's rate, its words modelled from its length (Chirp gives no word times), one more try for a busy answer. A Google
 * voice takes none of the day's spoken replies. Without GOOGLE_TTS_API_KEY, with ARK_CALL_TTS=elevenlabs, or for a language Chirp
 * does not speak, the call is ElevenLabs' exactly as before.
 *
 * Server only (the stream route's call turn).
 */
import type {CallSpokenWord} from "@/lib/ask-animaldex/call-events";

/** Short Chirp 3 HD names by archetype (the apps' `ark-dialogue/google-voices.ts` DIALOGUE_GOOGLE_VOICES; a test pins it to the moment clips' table). */
export const CALL_GOOGLE_VOICES: Record<string, string> = {
    ocean_giant: "Algenib", apex_big_cat: "Charon", swift_hunter: "Rasalgethi", pack_canine: "Orus", trickster: "Puck", ocean_glider: "Despina",
    playful_marine: "Laomedeia", songbird: "Leda", raptor: "Alnilam", night_owl: "Umbriel", great_ape: "Iapetus", gentle_giant: "Gacrux", bear: "Fenrir",
    ancient_reptile: "Algieba", serpent: "Enceladus", tiny_worker: "Zephyr", delicate_flutter: "Achernar", small_forager: "Achird", cool_cat: "Kore",
    hooved_grazer: "Schedar", sleepy: "Sadaltager", cool_shark: "Zubenelgenubi", waterbird: "Aoede", quirky_amphibian: "Sadachbia"
};

/** The locales Chirp 3 HD speaks, by app language (the apps' `ark-dialogue/tts.ts` GOOGLE_LOCALES). */
const GOOGLE_LOCALES: Record<string, string> = {
    ar: "ar-XA", bn: "bn-IN", bg: "bg-BG", zh: "cmn-CN", cs: "cs-CZ", da: "da-DK", nl: "nl-NL", en: "en-US", et: "et-EE", fi: "fi-FI", fr: "fr-FR",
    de: "de-DE", el: "el-GR", gu: "gu-IN", he: "he-IL", hi: "hi-IN", hr: "hr-HR", hu: "hu-HU", id: "id-ID", it: "it-IT", ja: "ja-JP", kn: "kn-IN",
    ko: "ko-KR", lv: "lv-LV", lt: "lt-LT", ml: "ml-IN", mr: "mr-IN", nb: "nb-NO", no: "nb-NO", pl: "pl-PL", pt: "pt-BR", ro: "ro-RO", ru: "ru-RU",
    sr: "sr-RS", sk: "sk-SK", sl: "sl-SI", es: "es-ES", sw: "sw-KE", sv: "sv-SE", ta: "ta-IN", te: "te-IN", th: "th-TH", tr: "tr-TR", uk: "uk-UA",
    ur: "ur-IN", vi: "vi-VN"
};

export const CALL_GOOGLE_SAMPLE_RATE = 24_000;
const GOOGLE_TIMEOUT_MS = 20_000;

export type CallGoogleVoice = {
    /** The full voice name ("en-US-Chirp3-HD-Rasalgethi") and its language code. */
    name: string;
    locale: string;
};

/** Which provider speaks a live call (ARK_CALL_TTS): Google Chirp 3 HD unless ElevenLabs is asked for. */
export function callTtsMode(setting: string | null | undefined): "google" | "elevenlabs" {
    const value = (setting ?? "").trim().toLowerCase();
    return value === "elevenlabs" || value === "auto" ? "elevenlabs" : "google";
}

export function googleCallKey(env: Record<string, string | undefined> = process.env): string | null {
    return callTtsMode(env.ARK_CALL_TTS) === "google" ? env.GOOGLE_TTS_API_KEY?.trim() || null : null;
}

/** The Chirp voice for an archetype in the page's language, or null (no voice for it, or a language Chirp does not speak). */
export function googleCallVoice(voiceKey: string, locale: string | null | undefined): CallGoogleVoice | null {
    const voice = CALL_GOOGLE_VOICES[voiceKey];
    const tag = (locale ?? "").trim().replaceAll("_", "-").toLowerCase();
    const speaks = tag ? GOOGLE_LOCALES[tag.split("-")[0]] ?? null : "en-US";
    return voice && speaks ? {name: `${speaks}-Chirp3-HD-${voice}`, locale: speaks} : null;
}

/** Google's LINEAR16 answer is a WAV file: the PCM after its "data" chunk header (or the bytes as they are when there is none). */
export function withoutWavHeader(bytes: Uint8Array): Uint8Array {
    if (bytes.length < 12 || String.fromCharCode(...bytes.subarray(0, 4)) !== "RIFF") return bytes;
    let at = 12;
    while (at + 8 <= bytes.length) {
        const id = String.fromCharCode(...bytes.subarray(at, at + 4));
        const size = (bytes[at + 4] | bytes[at + 5] << 8 | bytes[at + 6] << 16 | bytes[at + 7] << 24) >>> 0;
        if (id === "data") return bytes.subarray(at + 8, Math.min(bytes.length, at + 8 + size));
        at += 8 + size + (size % 2);
    }
    return bytes.subarray(44);
}

/** Aborts when either does (this repo's TypeScript has no AbortSignal.any). */
function eitherSignal(a: AbortSignal, b: AbortSignal): AbortSignal {
    const both = new AbortController();
    const stop = () => both.abort();
    if (a.aborted || b.aborted) stop();
    else {
        a.addEventListener("abort", stop, {once: true});
        b.addEventListener("abort", stop, {once: true});
    }
    return both.signal;
}

const WORD_BASE = 1.8;
const STOP_PAUSE = 7;
const COMMA_PAUSE = 3;

function pauseAfter(token: string): number {
    if (/[.!?…]["')\]]*$/u.test(token)) return STOP_PAUSE;
    if (/[,;:—–-]["')\]]*$/u.test(token)) return COMMA_PAUSE;
    return 0;
}

/** When each word of a line is said, modelled from the line's measured length (the apps' `ark-dialogue/word-times.ts`, rule for rule). */
export function modelledWords(text: string, durationMs: number): CallSpokenWord[] {
    const tokens = text.split(/\s+/u).filter((token) => /[\p{L}\p{N}]/u.test(token));
    if (tokens.length === 0 || !(durationMs > 0)) return [];
    const pauses = tokens.map(pauseAfter);
    const weights = tokens.map((token, index) => token.replace(/[^\p{L}\p{N}']/gu, "").length + WORD_BASE + pauses[index]);
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    const seconds = durationMs / 1000;
    const round = (n: number) => Math.round(n * 1000) / 1000;
    let at = 0;
    return tokens.map((token, index) => {
        const start = (at / total) * seconds;
        at += weights[index];
        return {text: token, start: round(start), end: round(((at - pauses[index]) / total) * seconds)};
    });
}

/**
 * One sentence in a Chirp voice: its PCM (16-bit, 24 kHz) and its words, or null when Google could not voice it. A busy or failing
 * answer (429, 5xx, a dropped connection) is asked once more; a refusal of the request itself is not. Throws only when aborted.
 */
export async function synthesiseGoogleSentence(params: {
    text: string;
    voice: CallGoogleVoice;
    apiKey: string;
    speakingRate: number;
    signal: AbortSignal;
    fetchImpl?: typeof fetch;
}): Promise<{pcm: Uint8Array; words: CallSpokenWord[]} | null> {
    const ask = () => (params.fetchImpl ?? fetch)(`https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(params.apiKey)}`, {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({
            input: {text: params.text},
            voice: {languageCode: params.voice.locale, name: params.voice.name},
            audioConfig: {audioEncoding: "LINEAR16", sampleRateHertz: CALL_GOOGLE_SAMPLE_RATE, speakingRate: Math.min(2, Math.max(0.5, params.speakingRate || 1))}
        }),
        signal: eitherSignal(params.signal, AbortSignal.timeout(GOOGLE_TIMEOUT_MS))
    });
    let response: Response | null = await ask().catch((error) => {
        if (params.signal.aborted) throw error;
        return null;
    });
    if (!params.signal.aborted && (!response || response.status === 429 || response.status >= 500)) {
        await response?.body?.cancel().catch(() => undefined);
        response = await ask().catch((error) => {
            if (params.signal.aborted) throw error;
            return null;
        });
    }
    if (!response || !response.ok) {
        console.warn("[ask-animaldex] call voice (google)", response?.status ?? "no answer", (await response?.text().catch(() => "") ?? "").slice(0, 200));
        return null;
    }
    const body = await response.json().catch(() => null) as {audioContent?: string} | null;
    const pcm = withoutWavHeader(new Uint8Array(Buffer.from(body?.audioContent ?? "", "base64")));
    const even = pcm.length - (pcm.length % 2);
    if (even === 0) return null;
    return {pcm: pcm.subarray(0, even), words: modelledWords(params.text, Math.round((even / (CALL_GOOGLE_SAMPLE_RATE * 2)) * 1000))};
}
