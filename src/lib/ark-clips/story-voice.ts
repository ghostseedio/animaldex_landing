import {mkdir, writeFile} from "node:fs/promises";
import path from "node:path";
import {ASK_CHAT_VOICE_KEYS, chooseAskChatVoiceKey, type AskChatVoiceKey, type AskSpeciesTaxonomy} from "@/lib/ask-animaldex/persona";
import {wavSeconds} from "@/lib/content-video/tts";
import {ARK_STORY_PRICES, arkStoryCanSpend, logArkStoryCost} from "@/lib/ark-clips/story-costs";
import {aiFetch} from "@/lib/ai-usage-context";

/**
 * The animal's own voice for its mini story (C34-MINISTORY). The voice is its chat voice (Talk to this animal): the
 * species' `species_chat_voice_overrides` row, else its archetype from taxonomy (`chooseAskChatVoiceKey`), whose
 * ElevenLabs voice is `animal_chat_voices` (one per body type: big cat, raptor, waterbird, small forager...).
 *
 * ElevenLabs only while the account's characters cover the whole clip (GET /v1/user/subscription before every clip; the
 * Starter plan resets monthly); else the Google Cloud TTS path (a Chirp 3 HD voice per archetype, below) and the clip
 * is marked `voice: google` so it can be voiced again later. One provider for a whole clip, never mixed.
 */

/** A Google Chirp 3 HD voice per chat archetype: one consistent voice per body type when ElevenLabs is out. */
export const ARK_STORY_GOOGLE_VOICES: Record<AskChatVoiceKey, string> = {
    ocean_giant: "en-US-Chirp3-HD-Algenib",
    apex_big_cat: "en-US-Chirp3-HD-Charon",
    swift_hunter: "en-US-Chirp3-HD-Rasalgethi",
    pack_canine: "en-US-Chirp3-HD-Orus",
    trickster: "en-US-Chirp3-HD-Puck",
    ocean_glider: "en-US-Chirp3-HD-Despina",
    playful_marine: "en-US-Chirp3-HD-Laomedeia",
    songbird: "en-US-Chirp3-HD-Leda",
    raptor: "en-US-Chirp3-HD-Alnilam",
    night_owl: "en-US-Chirp3-HD-Umbriel",
    great_ape: "en-US-Chirp3-HD-Iapetus",
    gentle_giant: "en-US-Chirp3-HD-Gacrux",
    bear: "en-US-Chirp3-HD-Fenrir",
    ancient_reptile: "en-US-Chirp3-HD-Algieba",
    serpent: "en-US-Chirp3-HD-Enceladus",
    tiny_worker: "en-US-Chirp3-HD-Zephyr",
    delicate_flutter: "en-US-Chirp3-HD-Achernar",
    small_forager: "en-US-Chirp3-HD-Achird",
    cool_cat: "en-US-Chirp3-HD-Kore",
    hooved_grazer: "en-US-Chirp3-HD-Schedar",
    sleepy: "en-US-Chirp3-HD-Sadaltager",
    cool_shark: "en-US-Chirp3-HD-Zubenelgenubi",
    waterbird: "en-US-Chirp3-HD-Aoede",
    quirky_amphibian: "en-US-Chirp3-HD-Sadachbia"
};

export type ArkStoryVoice = {voiceKey: AskChatVoiceKey; label: string | null; elevenlabsVoiceId: string | null; baseSpeed: number; googleVoice: string};

async function rest<T>(table: string, query: string): Promise<T[]> {
    const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
    if (!url || !key) return [];
    const response = await fetch(`${url}/rest/v1/${table}?${query}`, {headers: {apikey: key, Authorization: `Bearer ${key}`}});
    return response.ok ? (await response.json()) as T[] : [];
}

/** The species' chat voice (read-only reads, service role). */
export async function resolveArkStoryVoice(speciesProfileId: string, animalName: string): Promise<ArkStoryVoice> {
    const id = encodeURIComponent(speciesProfileId);
    const [taxonomy, override] = await Promise.all([
        rest<AskSpeciesTaxonomy>("species_taxonomy", `species_profile_id=eq.${id}&select=class_name,order_name,family_name&limit=1`),
        rest<{voice_key: string}>("species_chat_voice_overrides", `species_profile_id=eq.${id}&select=voice_key&limit=1`)
    ]);
    const wanted = override[0]?.voice_key;
    const voiceKey: AskChatVoiceKey = wanted && (ASK_CHAT_VOICE_KEYS as readonly string[]).includes(wanted) ? wanted as AskChatVoiceKey : chooseAskChatVoiceKey({animalName, taxonomy: taxonomy[0] ?? null, stats: null});
    const [row] = await rest<{label: string | null; elevenlabs_voice_id: string | null; base_speed: string | number | null; enabled: boolean | null}>("animal_chat_voices", `voice_key=eq.${voiceKey}&select=label,elevenlabs_voice_id,base_speed,enabled&limit=1`);
    return {
        voiceKey,
        label: row?.label ?? null,
        elevenlabsVoiceId: row?.enabled === false ? null : row?.elevenlabs_voice_id ?? null,
        baseSpeed: Number(row?.base_speed) || 1,
        googleVoice: ARK_STORY_GOOGLE_VOICES[voiceKey]
    };
}

/** The ElevenLabs characters left this month (null: the key cannot say, or no key). */
export async function elevenLabsCharactersLeft(key = process.env.ELEVENLABS_API_KEY?.trim()): Promise<number | null> {
    if (!key) return null;
    try {
        const response = await aiFetch("ark-clips/story-voice")("https://api.elevenlabs.io/v1/user/subscription", {headers: {"xi-api-key": key}, signal: AbortSignal.timeout(20_000)});
        if (!response.ok) return null;
        const body = await response.json() as {character_count?: number; character_limit?: number};
        return typeof body.character_count === "number" && typeof body.character_limit === "number" ? Math.max(body.character_limit - body.character_count, 0) : null;
    } catch {
        return null;
    }
}

/** 16-bit mono PCM in a WAV header. */
function pcmToWav(pcm: Buffer, sampleRate: number): Buffer {
    const header = Buffer.alloc(44);
    header.write("RIFF", 0);
    header.writeUInt32LE(36 + pcm.length, 4);
    header.write("WAVE", 8);
    header.write("fmt ", 12);
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20);
    header.writeUInt16LE(1, 22);
    header.writeUInt32LE(sampleRate, 24);
    header.writeUInt32LE(sampleRate * 2, 28);
    header.writeUInt16LE(2, 32);
    header.writeUInt16LE(16, 34);
    header.write("data", 36);
    header.writeUInt32LE(pcm.length, 40);
    return Buffer.concat([header, pcm]);
}

async function elevenLine(text: string, voice: ArkStoryVoice, key: string): Promise<Buffer> {
    const response = await aiFetch("ark-clips/story-voice")(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice.elevenlabsVoiceId!)}?output_format=pcm_24000`, {
        method: "POST",
        headers: {"xi-api-key": key, "Content-Type": "application/json"},
        body: JSON.stringify({text, model_id: "eleven_multilingual_v2", voice_settings: {stability: 0.5, similarity_boost: 0.75, speed: Math.min(Math.max(voice.baseSpeed, 0.8), 1.15)}}),
        signal: AbortSignal.timeout(60_000)
    });
    if (!response.ok) throw new Error(`elevenlabs_${response.status}:${(await response.text()).slice(0, 200)}`);
    return pcmToWav(Buffer.from(await response.arrayBuffer()), 24000);
}

async function googleLine(text: string, voice: ArkStoryVoice, key: string): Promise<Buffer> {
    const call = (audioConfig: Record<string, unknown>) => aiFetch("ark-clips/story-voice")(`https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(key)}`, {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({input: {text}, voice: {languageCode: "en-US", name: voice.googleVoice}, audioConfig}),
        signal: AbortSignal.timeout(60_000)
    });
    const base = {audioEncoding: "LINEAR16", sampleRateHertz: 24000};
    let response = await call({...base, speakingRate: Math.min(Math.max(voice.baseSpeed * 1.02, 0.85), 1.15)});
    if (response.status === 400) response = await call(base);
    if (!response.ok) throw new Error(`google_tts_${response.status}:${(await response.text()).slice(0, 200)}`);
    const body = await response.json() as {audioContent?: string};
    if (!body.audioContent) throw new Error("google_tts_empty");
    return Buffer.from(body.audioContent, "base64");
}

export type ArkStorySpoken = {provider: "elevenlabs" | "google"; voice: ArkStoryVoice; lines: Array<{id: string; text: string; file: string; seconds: number}>; characters: number; usd: number; elevenLeft: number | null};

/**
 * Every line of one clip in one voice: ElevenLabs when its characters left cover them all (and a margin), else Google.
 * Writes `<outDir>/<id>.wav` per line; logs the cost. Throws when no provider can speak (the caller renders no clip).
 */
export async function speakArkStory(eventId: string, lines: ReadonlyArray<{id: string; text: string}>, voice: ArkStoryVoice, outDir: string, options: {log?: (line: string) => void; force?: "elevenlabs" | "google"} = {}): Promise<ArkStorySpoken> {
    const log = options.log ?? (() => undefined);
    const characters = lines.reduce((sum, l) => sum + l.text.length, 0);
    const elevenKey = process.env.ELEVENLABS_API_KEY?.trim();
    const googleKey = process.env.GOOGLE_TTS_API_KEY?.trim();
    const left = options.force === "google" ? null : await elevenLabsCharactersLeft(elevenKey);
    const useEleven = options.force !== "google" && Boolean(elevenKey && voice.elevenlabsVoiceId && left !== null && left >= characters + 20 && arkStoryCanSpend(characters * ARK_STORY_PRICES.elevenChar));
    log(`voice: ${voice.voiceKey} (${voice.label ?? "?"}); ${characters} characters; ElevenLabs left ${left ?? "unknown"} → ${useEleven ? "ElevenLabs" : `Google ${voice.googleVoice}`}`);
    const provider: ArkStorySpoken["provider"] = useEleven ? "elevenlabs" : "google";
    if (!useEleven && !googleKey) throw new Error("No voice: ElevenLabs has too few characters left and GOOGLE_TTS_API_KEY is not set");
    const usd = characters * (useEleven ? ARK_STORY_PRICES.elevenChar : ARK_STORY_PRICES.googleChar);
    if (!arkStoryCanSpend(usd)) throw new Error("The lane's $5 cap is reached: no voice");
    await mkdir(outDir, {recursive: true});
    const out: ArkStorySpoken["lines"] = [];
    for (const l of lines) {
        const wav = useEleven ? await elevenLine(l.text, voice, elevenKey!) : await googleLine(l.text, voice, googleKey!);
        const file = path.join(outDir, `${l.id}.wav`);
        await writeFile(file, wav);
        out.push({id: l.id, text: l.text, file, seconds: Math.round(wavSeconds(wav) * 1000) / 1000});
    }
    logArkStoryCost({what: "voice", provider: useEleven ? `elevenlabs:${voice.elevenlabsVoiceId}` : `google:${voice.googleVoice}`, event: eventId, units: characters, unit: "characters", usd});
    return {provider, voice, lines: out, characters, usd, elevenLeft: left};
}
