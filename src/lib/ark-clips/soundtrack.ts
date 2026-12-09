import {ambientCredits, selectAmbientBeds} from "@/ark-scene/ambient-beds";
import {weatherAt} from "@/lib/ark-clock";
import {type ArkSoundCredit, type ArkSoundManifest} from "@/lib/ark-sound";
import {soundBankHeld} from "@/lib/held-sound-banks";
import type {ArkMarks} from "@/lib/ark-clips/shots";

/**
 * An Ark clip's sound from the Ark itself (GROWTH lane: no commercial music in automated posts). Pure.
 *
 * - The ambient beds the Ark plays at that place and hour (`ambient-beds.ts`, the same choice and gains a viewer there
 *   hears), from the site's own files (`public/ark/sound/ambient/*.m4a`, credited in `ambient-beds.json`).
 * - The animals' own calls (`animal-chat-sounds` species banks, as `ark-sound.ts` allows them: own recordings only,
 *   never a held bank, never a habitat bank): the subject's call near the start and as the act begins, a hunt's prey
 *   just after.
 * - Every recording heard is credited (`credits`): the post's description carries them.
 */

export type ArkClipVoice = {
    role: "subject" | "other";
    speciesProfileId: string;
    manifest: ArkSoundManifest | null;
    /** The sprite's URL (`soundAudioUrl`). */
    audioUrl: string | null;
};

export type ArkSoundtrackBed = {id: string; file: string; gain: number; loopStart: number; loopSeconds: number};
export type ArkSoundtrackCall = {url: string; from: number; seconds: number; at: number; gain: number; speciesProfileId: string};

export type ArkSoundtrack = {beds: ArkSoundtrackBed[]; calls: ArkSoundtrackCall[]; credits: ArkSoundCredit[]};

/** The sound's levels against each other: the beds as a viewer hears them, under the calls. */
const BED_LEVEL = 0.55;
const CALL_LEVEL = 0.95;
const MAX_CALL_SECONDS = 3.2;

/** A call span of the bank, picked by a seed (the same clip gets the same calls). */
function callSpan(manifest: ArkSoundManifest, seed: number): [number, number] | null {
    if (!manifest.calls.length) return null;
    return manifest.calls[Math.abs(seed) % manifest.calls.length];
}

function usable(voice: ArkClipVoice): voice is ArkClipVoice & {manifest: ArkSoundManifest; audioUrl: string} {
    return Boolean(voice.manifest && voice.audioUrl && voice.manifest.kind === "species" && voice.manifest.calls.length && !soundBankHeld(voice.speciesProfileId));
}

export function planArkSoundtrack(input: {
    /** The subject's zone (its habitat on the island). */
    zone: string | null;
    /** The event's time (ms): its hour and weather. */
    atMs: number;
    voyageStartMs?: number | null;
    marks: ArkMarks;
    voices: ArkClipVoice[];
    /** Where the bed files are (default: the site's `public`). */
    publicDir: string;
    seed?: number;
}): ArkSoundtrack {
    const hour = (((input.atMs / 3_600_000) % 24) + 24) % 24;
    const weather = weatherAt(input.atMs, input.voyageStartMs ? {voyageStartMs: input.voyageStartMs} : {});
    const beds = selectAmbientBeds({
        zone: input.zone,
        hour,
        weather: {rain: weather.rain, wind: weather.wind, storm: weather.storm},
        cameraPos: {x: 0, y: 2, z: 0},
        format: "m4a",
        maxBeds: 3
    }).map((bed) => ({id: bed.id, file: `${input.publicDir.replace(/\/$/, "")}${bed.url}`, gain: Math.round(bed.gain * BED_LEVEL * 1000) / 1000, loopStart: bed.loopStart, loopSeconds: bed.loopSeconds}));

    const calls: ArkSoundtrackCall[] = [];
    const credits: ArkSoundCredit[] = [];
    const seed = input.seed ?? Math.floor(input.atMs / 1000);
    const end = Math.max(input.marks.end - 0.4, 0);
    const place = (voice: ArkClipVoice & {manifest: ArkSoundManifest; audioUrl: string}, at: number, n: number) => {
        const span = callSpan(voice.manifest, seed + n);
        if (!span || at < 0 || at >= end) return;
        const seconds = Math.min(span[1], MAX_CALL_SECONDS, end - at);
        if (seconds < 0.2) return;
        // Never two calls over each other.
        if (calls.some((call) => at < call.at + call.seconds + 0.3 && call.at < at + seconds + 0.3)) return;
        calls.push({url: voice.audioUrl, from: span[0], seconds: Math.round(seconds * 100) / 100, at: Math.round(at * 100) / 100, gain: CALL_LEVEL, speciesProfileId: voice.speciesProfileId});
        for (const credit of voice.manifest.credits) if (!credits.some((c) => c.recordist === credit.recordist && c.license === credit.license && c.source === credit.source)) credits.push(credit);
    };
    const subject = input.voices.find((voice) => voice.role === "subject");
    const other = input.voices.find((voice) => voice.role === "other");
    if (subject && usable(subject)) {
        place(subject, 1.0, 0);
        place(subject, Math.max(input.marks.act - 0.4, 4), 1);
    }
    if (other && usable(other)) place(other, input.marks.act + 1.2, 2);

    for (const credit of ambientCredits(beds.map((bed) => bed.id))) if (!credits.some((c) => c.recordist === credit.recordist && c.source === credit.source)) credits.push(credit);
    return {beds, calls, credits};
}

/** The credits in one line for a post's description ("Sounds: A (CC BY 4.0, xeno-canto); …"). */
export function soundCreditsLine(credits: readonly ArkSoundCredit[], max = 4): string {
    if (!credits.length) return "";
    const shown = credits.slice(0, max).map((c) => `${c.recordist} (${c.license}, ${c.source})`);
    return `Sounds: ${shown.join("; ")}${credits.length > max ? `; +${credits.length - max} more at animaldex.app/ark` : ""}`;
}

/**
 * The ffmpeg inputs and filter for the soundtrack: `firstInput` is the index of the first audio input; the filter ends
 * in `[a]`. With nothing to play, a silent track (`anullsrc`).
 */
export function soundtrackFfmpeg(track: ArkSoundtrack, total: number, firstInput: number, out = "a"): {inputs: string[]; filter: string[]} {
    const inputs: string[] = [];
    const parts: string[] = [];
    const labels: string[] = [];
    let index = firstInput;
    for (const bed of track.beds) {
        inputs.push("-stream_loop", "-1", "-i", bed.file);
        parts.push(`[${index}:a]atrim=start=${bed.loopStart.toFixed(2)},asetpts=N/SR/TB,aresample=48000,aformat=channel_layouts=stereo,volume=${bed.gain.toFixed(3)},atrim=0:${total.toFixed(2)}[b${index}]`);
        labels.push(`[b${index}]`);
        index += 1;
    }
    for (const call of track.calls) {
        // (A call's sprite is read over the network: a stalled read fails after 20 s, not never: a v3 render hung 17 min on one.)
        inputs.push(...(/^https?:/i.test(call.url) ? ["-rw_timeout", "20000000"] : []), "-ss", call.from.toFixed(2), "-t", call.seconds.toFixed(2), "-i", call.url);
        const ms = Math.round(call.at * 1000);
        parts.push(`[${index}:a]aresample=48000,aformat=channel_layouts=stereo,afade=t=in:d=0.05,afade=t=out:st=${Math.max(call.seconds - 0.25, 0).toFixed(2)}:d=0.25,volume=${call.gain.toFixed(2)},adelay=${ms}|${ms}[c${index}]`);
        labels.push(`[c${index}]`);
        index += 1;
    }
    if (!labels.length) {
        inputs.push("-f", "lavfi", "-t", total.toFixed(2), "-i", "anullsrc=r=48000:cl=stereo");
        parts.push(`[${index}:a]anull[mix]`);
    } else {
        parts.push(`${labels.join("")}amix=inputs=${labels.length}:duration=longest:normalize=0[mix]`);
    }
    parts.push(`[mix]apad,atrim=0:${total.toFixed(2)},asetpts=N/SR/TB,afade=t=in:d=0.6,afade=t=out:st=${Math.max(total - 1.6, 0).toFixed(2)}:d=1.6,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000[${out}]`);
    return {inputs, filter: parts};
}
