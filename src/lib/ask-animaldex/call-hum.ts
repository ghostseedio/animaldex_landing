/**
 * The soft "Hmm" an animal makes the moment a person stops talking on a call, in the voice it answers with (the apps'
 * `_shared/call-hum.ts`, keep the two in step). The words come a second or two later; until then nothing told a person they were heard.
 *
 * - The page keeps the takes and asks for them once per animal (`wants_hum` on `call_prepare`).
 * - Only a thinking sound. Never "Mhm" or "Mm-hm": that is a yes, and somebody may just have said something painful.
 * - The same in every language: spoken by the voice's English self, because "Hmm" is read out as letters by some others.
 * - A take that is too short or too long is something else than a hum and is left out; with none left the animal stays silent.
 *   Off for everybody: CALL_HUM=off.
 *
 * Server only.
 */
import {CALL_GOOGLE_SAMPLE_RATE, CALL_GOOGLE_VOICES, withoutWavHeader} from "@/lib/ask-animaldex/call-voice-google";

const TAKES = [{text: "Hmm.", speed: 0.95}, {text: "Hmm...", speed: 1}, {text: "Hmm,", speed: 1.05}];
/** Loudest point of a take, of 1: under the voice that follows. */
const PEAK = 0.32;
const SHORTEST_S = 0.18;
const LONGEST_S = 0.95;

export type CallHum = {voice: string; sample_rate: number; takes: string[]};

export function callHumOn(setting: string | undefined): boolean {
    return setting?.trim().toLowerCase() !== "off";
}

/** The sound itself, without the silence around it, soft at both ends and never loud. Null when it is no hum. */
export function humTake(pcm: Uint8Array): Uint8Array | null {
    const count = Math.floor(pcm.length / 2);
    const view = new DataView(pcm.buffer, pcm.byteOffset, count * 2);
    let peak = 0;
    for (let i = 0; i < count; i += 1) peak = Math.max(peak, Math.abs(view.getInt16(i * 2, true)));
    if (peak < 300) return null;
    const heard = peak * 0.04;
    let from = 0;
    let to = count - 1;
    while (from < to && Math.abs(view.getInt16(from * 2, true)) < heard) from += 1;
    while (to > from && Math.abs(view.getInt16(to * 2, true)) < heard) to -= 1;
    const length = to - from + 1;
    const seconds = length / CALL_GOOGLE_SAMPLE_RATE;
    if (seconds < SHORTEST_S || seconds > LONGEST_S) return null;
    const out = new Uint8Array(length * 2);
    const written = new DataView(out.buffer);
    const fade = Math.round(CALL_GOOGLE_SAMPLE_RATE * 0.02);
    const gain = (PEAK * 32_767) / peak;
    for (let i = 0; i < length; i += 1) {
        const edge = Math.min(1, i / fade, (length - 1 - i) / fade);
        written.setInt16(i * 2, Math.round(view.getInt16((from + i) * 2, true) * gain * edge), true);
    }
    return out;
}

/** Made once per voice and process; every reader gets the same takes. */
const made = new Map<string, Promise<CallHum | null>>();

/** Test seam. */
export function forgetHums(): void {
    made.clear();
}

export function callHum(params: {voiceKey: string; apiKey: string; fetchImpl?: typeof fetch}): Promise<CallHum | null> {
    const voice = CALL_GOOGLE_VOICES[params.voiceKey];
    if (!voice) return Promise.resolve(null);
    const before = made.get(voice);
    if (before) return before;
    const making = (async (): Promise<CallHum | null> => {
        const takes = await Promise.all(TAKES.map(async ({text, speed}) => {
            try {
                const response = await (params.fetchImpl ?? fetch)(
                    `https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(params.apiKey)}`,
                    {
                        method: "POST",
                        headers: {"Content-Type": "application/json"},
                        body: JSON.stringify({
                            input: {text},
                            voice: {languageCode: "en-US", name: `en-US-Chirp3-HD-${voice}`},
                            audioConfig: {audioEncoding: "LINEAR16", sampleRateHertz: CALL_GOOGLE_SAMPLE_RATE, speakingRate: speed}
                        }),
                        signal: AbortSignal.timeout(6_000)
                    }
                );
                if (!response.ok) return null;
                const body = await response.json() as {audioContent?: string};
                return humTake(withoutWavHeader(new Uint8Array(Buffer.from(body.audioContent ?? "", "base64"))));
            } catch (error) {
                console.warn("[ask-animaldex] call hum", error instanceof Error ? error.message : String(error));
                return null;
            }
        }));
        const good = takes.filter((take): take is Uint8Array => take !== null);
        return good.length > 0 ? {voice, sample_rate: CALL_GOOGLE_SAMPLE_RATE, takes: good.map((take) => Buffer.from(take).toString("base64"))} : null;
    })();
    made.set(voice, making);
    // Nothing came: asked again next time.
    void making.then((hum) => hum === null && made.delete(voice), () => made.delete(voice));
    return making;
}
